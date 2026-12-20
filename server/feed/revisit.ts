import { groupDue, measureGroup, groupOutcome } from './grouped.ts'
import { rollingPosts } from '../liveBoard.ts'
import { db, get, put, publishedSince, ingestBatch, transaction, markUnavailable } from '../store.ts'
import { growing, nextObservation } from '../sources.ts'
import { snowflake } from '../ingest.ts'
import { original, isChinese } from '../../shared/analytics.ts'
import { originals, outsideTimeline } from '../pool.ts'
import { DAY, HOUR, same } from '../../shared/types.ts'
import type { Post } from '../../shared/types.ts'
import { FeedError, postPath, readPublic, StatusNotFound } from './http.ts'
import { measurePost, ValidationIssue, sourceName } from './parse.ts'

db.exec(`
CREATE TABLE IF NOT EXISTS post_checks(
 id TEXT PRIMARY KEY,due INTEGER,expires INTEGER,priority INTEGER, failures INTEGER DEFAULT 0);
CREATE INDEX IF NOT EXISTS check_time ON post_checks(due);
CREATE TABLE IF NOT EXISTS check_runs(
 seq INTEGER PRIMARY KEY,at INTEGER,requested INTEGER,measured INTEGER,skipped INTEGER,failed INTEGER,issue TEXT);
CREATE INDEX IF NOT EXISTS check_clock ON check_runs(at);
CREATE TABLE IF NOT EXISTS check_errors(at INTEGER,reason TEXT,failures INTEGER);
CREATE INDEX IF NOT EXISTS check_error_time ON check_errors(at);
CREATE INDEX IF NOT EXISTS relation_by_time ON docs(json_extract(value,'$.relation.at'))
 WHERE collection='post' AND json_extract(value,'$.relation.at') IS NOT NULL;
`)
const upsert = db.prepare(`INSERT INTO post_checks(id,due,expires,priority) VALUES(?,?,?,?)
 ON CONFLICT(id) DO UPDATE SET due=excluded.due,expires=excluded.expires,priority=excluded.priority,failures=0`)
const remove = db.prepare('DELETE FROM post_checks WHERE id=?')
const delay = db.prepare('UPDATE post_checks SET due=?,failures=failures+1 WHERE id=?')
const minute = 60000
const enqueueReference = db.prepare(
  'INSERT OR IGNORE INTO post_checks(id,due,expires,priority) VALUES(?,?,?,0)',
)
const expiresAt = (p: Post) => p.at + (p.hotOnly ? 3 : 7) * DAY
function pendingReference(p: Post, now: number) {
  return (
    p.source === 'X Search' &&
    original(p) &&
    (p.form !== '长文' || p.type === '原创') &&
    !p.article &&
    !p.unavailableAt &&
    expiresAt(p) > now &&
    p.at <= now &&
    p.at === snowflake(p.id)
  )
}
function readyForRead(p: Post, now: number) {
  return p.source === sourceName ? nextObservation(p, now) <= now : pendingReference(p, now)
}
function priorityAt(p: Post, now: number, next: number) {
  const observed = p.history.at(-1)?.at ?? p.fetched
  const hourly = next === observed + HOUR && now - p.at < DAY
  return (hourly ? 100 : 0) + Math.min(99, Math.round(Math.log1p(p.views || 0) * 4))
}
// A fresh timeline measurement can disprove a prior status 404. Leave the next
// normal sweep its existing grace, and avoid racing it with an early detail check.
function recoveredFromMissing(p: Post, now: number) {
  const receipt = get<{ at: number; code: number }>('post-absence', p.id)
  return receipt?.code === 404 && receipt.at > now - DAY && p.fetched > receipt.at && !p.unavailableAt
}
function register(p: Post, now: number) {
  const next = nextObservation(p, now)
  if (!Number.isFinite(next)) {
    remove.run(p.id)
    return
  }
  // Leave time for the batched author sweep. Per-post lookups fill gaps in that sweep.
  const grace =
    now - p.at < DAY && !p.hotOnly && (now - p.at < 6 * HOUR || !growing(p) || recoveredFromMissing(p, now))
      ? 9 * minute
      : 0
  const expiry = expiresAt(p)
  upsert.run(p.id, Math.min(expiry, next + grace), expiry, priorityAt(p, now, next))
}
export function trackObserved(ids: Iterable<string>, now: number) {
  for (const id of ids) {
    const p = get<Post>('post', id)
    if (p?.source === sourceName) register(p, now)
    else if (p && pendingReference(p, now)) enqueueReference.run(p.id, now, expiresAt(p))
  }
}
// A discovery outside the roster is normally measured on its author's public page.
// Only consolidate the *next* visit after verifying the current ticket's own reading.
export function scheduleReadings(incoming: Post[], now: number, discovery?: (handle: string) => boolean) {
  const actor = db.prepare(
    'SELECT 1 FROM feed_authors WHERE handle=? AND userId IS NOT NULL AND succeeded>0 AND failures=0 AND priority<1000',
  )
  let consolidated = 0
  for (const row of incoming) {
    if (row.at <= now - 7 * DAY) continue
    const p = get<Post>('post', row.id)
    if (!p || p.source !== sourceName || p.fetched !== row.fetched) continue
    if (
      discovery &&
      original(p) &&
      row.views != null &&
      !p.hotOnly &&
      !p.unavailableAt &&
      p.form !== '长文' &&
      p.views != null &&
      p.views < 1800 &&
      (p.likes ?? 0) < 200 &&
      !growing(p) &&
      discovery(p.handle) &&
      actor.get(p.handle)
    ) {
      consolidated += Number(remove.run(row.id).changes)
    } else register(p, now)
  }
  if (consolidated) put('timeline-renewals', String(now), { consolidated })
}
export function planChecks(now: number) {
  transaction(() => {
    db.prepare('DELETE FROM post_checks WHERE expires<=?').run(now)
    db.prepare('DELETE FROM check_runs WHERE at<?').run(now - 7 * DAY)
    db.prepare("DELETE FROM docs WHERE collection='timeline-renewals' AND id<?").run(String(now - DAY))
    db.prepare("DELETE FROM docs WHERE collection='post-absence' AND json_extract(value,'$.at')<?").run(
      now - 7 * DAY,
    )
    db.prepare('DELETE FROM check_errors WHERE at<?').run(now - 7 * DAY)
    // A busy post can already be scheduled for a four-hour visit. Never lift a retry hold.
    const delayed = db
      .prepare(
        `SELECT c.id FROM docs INDEXED BY post_activity JOIN post_checks c ON c.id=docs.id
      WHERE ${originals} AND json_extract(value,'$.at') BETWEEN ? AND ? AND json_extract(value,'$.views')>=1800
      AND c.priority<100 AND c.failures=0 AND c.due>?`,
      )
      .all(now - DAY, now - 6 * HOUR, now)
    for (const { id } of delayed) {
      const p = get<Post>('post', String(id))
      if (p?.source === sourceName && !p.hotOnly && p.region !== 'overseas' && growing(p)) register(p, now)
    }
    if (!db.prepare('SELECT 1 FROM post_checks LIMIT 1').get()) {
      for (const p of publishedSince(now - 7 * DAY)) if (p.source === sourceName) register(p, now)
    } else if (
      db.prepare('SELECT 1 FROM post_checks WHERE due<=? AND failures=0 LIMIT 1').get(now - 10 * minute)
    ) {
      // Re-evaluate age boundaries locally without moving explicit failure retry times.
      const overdue = db
        .prepare('SELECT id,priority FROM post_checks WHERE due<=? AND expires>? AND failures=0')
        .all(now, now)
      for (const job of overdue) {
        const row = get<Post>('post', String(job.id))
        if (row && pendingReference(row, now)) continue
        if (!row || row.source !== sourceName) {
          remove.run(String(job.id))
          continue
        }
        const next = nextObservation(row, now)
        if (next > now || priorityAt(row, now, next) !== job.priority) register(row, now)
      }
    }
    // Search may have run with this feed disabled. Only add missing checks, preserving retry times.
    const references = db.prepare(`SELECT value FROM docs INDEXED BY post_external WHERE ${outsideTimeline}
      AND json_extract(value,'$.source')='X Search' AND json_extract(value,'$.at')>?
      AND NOT EXISTS(SELECT 1 FROM post_checks WHERE post_checks.id=docs.id)`)
    for (const row of references.iterate(now - 7 * DAY)) {
      const post = JSON.parse(String(row.value)) as Post
      if (pendingReference(post, now)) enqueueReference.run(post.id, now, expiresAt(post))
    }
  })
}
type Job = { id: string; failures: number; slot?: number }
export function canAlign(p: Post, now: number, slot: number) {
  const observed = p.history.at(-1)?.at ?? p.fetched
  return (
    p.source === sourceName &&
    !p.unavailableAt &&
    !p.hotOnly &&
    original(p) &&
    p.region !== 'overseas' &&
    p.at <= now &&
    p.at >= now - DAY &&
    p.fetched < slot &&
    observed < slot &&
    now - observed >= 40 * minute &&
    nextObservation(p, now) === observed + HOUR
  )
}
let candidates: { slot: number; ids: string[] } | undefined
const scheduled = db.prepare('SELECT failures FROM post_checks WHERE id=? AND expires>?')
// Reserve part of the ordinary detail budget near the hour. No separate network lane.
export function alignedChecks(now: number, limit: number, onTimeline?: ReadonlySet<string>) {
  const slot = Math.floor(now / HOUR) * HOUR + 3 * minute
  if (now < slot || now >= slot + 9 * minute || limit < 5) return []
  if (candidates?.slot !== slot) {
    const ids = rollingPosts(now - DAY)
      .filter(
        (p) =>
          p.source === sourceName &&
          original(p) &&
          !p.unavailableAt &&
          !p.hotOnly &&
          p.region !== 'overseas' &&
          p.views &&
          isChinese(p.text),
      )
      .sort((a, b) => b.views! - a.views! || b.id.localeCompare(a.id))
      .slice(0, 100)
      .map((p) => p.id)
    candidates = { slot, ids }
  }
  const list: Job[] = []
  for (const id of candidates.ids) {
    if (onTimeline?.has(id) || scheduled.get(id, now)?.failures !== 0) continue
    const p = get<Post>('post', id)
    if (!p || !canAlign(p, now, slot) || recoveredFromMissing(p, now)) continue
    list.push({ id, failures: 0, slot })
    if (list.length >= Math.min(8, Math.floor(limit / 5))) break
  }
  return list
}
const due = db.prepare(`SELECT id,failures FROM post_checks WHERE due<=? AND expires>?
 ORDER BY due ASC, priority DESC LIMIT ?`)
const hourly = db.prepare(
  'SELECT id,failures FROM post_checks WHERE due<=? AND expires>? AND priority>=100 ORDER BY due ASC,priority DESC LIMIT ?',
)
export function dueChecks(now: number, limit: number, waiting = 0) {
  return due.all(now - waiting, now, limit) as unknown as Job[]
}
// An hour-old ticket can cross the 6-hour or one-day threshold before dispatch.
// Move those tickets to their new due time without using the network budget.
export function claimChecks(now: number, limit: number, onTimeline?: ReadonlySet<string>, align = false) {
  if (!limit) return []
  const extra = align ? alignedChecks(now, limit, onTimeline) : []
  const oldest = dueChecks(now, limit * 3)
  const urgent =
    limit > 1 && dueChecks(now, 1, 5 * minute).length
      ? (hourly.all(now, now, Math.floor(limit / 2)) as unknown as Job[])
      : []
  // During catch-up, reserve half of each batch for hourly checks without starving old records.
  const candidates = urgent.length
    ? [...new Map([...urgent, ...oldest].map((job) => [job.id, job])).values()]
    : oldest
  if (!candidates.length) return extra
  return transaction(() => {
    const ready: Job[] = [...extra]
    for (const job of candidates) {
      if (onTimeline?.has(job.id) || extra.some((x) => x.id === job.id)) continue
      const post = get<Post>('post', job.id)
      if (post && readyForRead(post, now)) ready.push(job)
      else if (post?.source === sourceName) register(post, now)
      else remove.run(job.id)
      if (ready.length === limit) break
    }
    return ready
  })
}
export async function runChecks(
  jobs: Job[],
  signal: AbortSignal,
  read = readPublic,
  occupied?: ReadonlySet<string>,
  discovery?: (handle: string) => boolean,
) {
  if (!jobs.length) return
  const measured: Post[] = [],
    failed: Job[] = [],
    skip: string[] = []
  const unavailable = new Map<string, number>()
  const responseCode = new Map<string, number>()
  const reasons = new Map<string, number>()
  let retryAt = 0,
    transient = 0,
    issue = ''
  const groups = occupied
    ? groupDue(
        jobs.filter((j) => !j.slot && !j.failures).map((j) => j.id),
        Date.now(),
        occupied,
      )
    : []
  const grouped = new Set(groups.flatMap((g) => [...g.posts.keys()]))
  const singles = jobs.filter((j) => j.slot || !grouped.has(j.id))
  const bundled = Promise.all(groups.map((g) => measureGroup(g, signal, read)))
  let directRequests = 0
  await Promise.all(
    singles.map(async (job) => {
      const p = get<Post>('post', job.id),
        at = Date.now()
      if (
        !p ||
        !(job.slot
          ? canAlign(p, at, job.slot) && scheduled.get(job.id, at)?.failures === 0
          : readyForRead(p, at))
      ) {
        skip.push(job.id)
        return
      }
      try {
        directRequests++
        const data = await read(postPath(job.id), signal)
        measured.push(measurePost(data, p, Date.now()))
      } catch (e) {
        const reason = e instanceof FeedError || e instanceof ValidationIssue ? e.message : '原帖暂未核实'
        reasons.set(reason, (reasons.get(reason) || 0) + 1)
        if (e instanceof FeedError) {
          retryAt = Math.max(retryAt, e.retryAt || 0)
          if (!e.retryAt && (e.code === 0 || e.code >= 500)) transient++
          if ((e.code === 401 && !e.retryAt) || e instanceof StatusNotFound) {
            unavailable.set(job.id, p.fetched)
            responseCode.set(job.id, e.code)
          }
          if (e.code === 404) job.failures = Math.max(5, job.failures)
          if (!issue || e.retryAt) issue = e.message
        } else {
          if (p.source === 'X Search') job.failures = 6
          issue ||= reason
        }
        failed.push(job)
      }
    }),
  )
  const responses = await bundled
  for (const group of responses) {
    retryAt = Math.max(retryAt, group.retryAt || 0)
    measured.push(...group.result)
  }
  if (signal.aborted) return
  const now = Date.now()
  transaction(() => {
    const accepted = measured.filter((p) => {
      const old = get<Post>('post', p.id)
      if (
        old &&
        (old.source === sourceName || pendingReference(old, now)) &&
        same(p.handle, old.handle) &&
        p.fetched > old.fetched
      )
        return true
      skip.push(p.id)
      return false
    })
    if (accepted.length) ingestBatch({ posts: accepted }, sourceName)
    if (groups.length) {
      const matches = accepted.filter((p) => grouped.has(p.id)).length
      const failures = responses.filter((r) => r.failed).length
      groupOutcome(now, groups.length, matches, failures)
      put('timeline-checks', String(now), {
        requests: groups.length,
        targets: grouped.size,
        confirmed: matches,
        failed: failures,
      })
      db.prepare("DELETE FROM docs WHERE collection='timeline-checks' AND id<?").run(String(now - DAY))
    }
    const closed = markUnavailable(unavailable, now)
    if (closed.size) {
      for (const id of closed) put('post-absence', id, { at: now, code: responseCode.get(id) })
    }
    const slot = jobs.find((job) => job.slot)?.slot
    if (slot) {
      const checks = jobs.filter((j) => j.slot === slot)
      const history =
        get<{ observed: number; id: string; success: boolean }[]>('head-revisit', String(slot)) ?? []
      for (const job of checks) {
        const row = accepted.find((p) => p.id === job.id)
        if (row || failed.some((f) => f.id === job.id))
          history.push({ id: job.id, observed: row?.fetched ?? now, success: !!row })
      }
      put('head-revisit', String(slot), history)
      db.prepare("DELETE FROM docs WHERE collection='head-revisit' AND id<?").run(String(now - 7 * DAY))
    }
    scheduleReadings(accepted, now, discovery)
    for (const id of skip) {
      if (jobs.some((j) => j.id === id && j.slot)) continue
      const p = get<Post>('post', id)
      if (p?.source === sourceName) register(p, now)
      else remove.run(id)
    }
    for (const job of failed) {
      if (unavailable.has(job.id)) {
        if (closed.has(job.id)) remove.run(job.id)
        continue
      }
      delay.run(
        Math.max(retryAt, now + Math.min(12 * HOUR, minute * 15 * 2 ** Math.min(job.failures, 6))),
        job.id,
      )
    }
    const record = db.prepare('INSERT INTO check_errors(at,reason,failures) VALUES(?,?,?)')
    for (const [reason, n] of reasons) record.run(now, reason, n)
    db.prepare(
      'INSERT INTO check_runs(at,requested,measured,skipped,failed,issue) VALUES(?,?,?,?,?,?)',
    ).run(now, directRequests + groups.length, accepted.length, skip.length, failed.length, issue)
  })
  return { retryAt, transient, requests: directRequests + groups.length }
}
export function checkStats(now: number) {
  const current = db
    .prepare(
      'SELECT count(*) n,count(*) filter(where due<=? AND expires>?) due, count(*) filter(where due<=? AND expires>?) overdue, count(*) filter(where due<=? AND expires>? AND priority>=100) urgent FROM post_checks',
    )
    .get(now, now, now - 15 * minute, now, now, now)!
  const grouped = db
    .prepare(
      `SELECT total(json_extract(value,'$.requests')) requests,
    total(json_extract(value,'$.confirmed')) confirmed,total(json_extract(value,'$.targets')) targets,
    total(json_extract(value,'$.failed')) failed FROM docs WHERE collection='timeline-checks' AND id>=?`,
    )
    .get(String(now - HOUR))!
  const references = db
    .prepare(
      `SELECT count(*) n,count(*) FILTER (WHERE c.failures>0) retry
    FROM docs INDEXED BY post_external JOIN post_checks c ON c.id=docs.id WHERE ${outsideTimeline}
    AND json_extract(value,'$.source')='X Search' AND json_extract(value,'$.at')>? AND c.expires>?`,
    )
    .get(now - 7 * DAY, now)!
  const runs = db
    .prepare(
      'SELECT total(requested) requests,total(measured) measured,total(measured) FILTER (WHERE at>=?) measuredHour,total(failed) failed FROM check_runs WHERE at>=?',
    )
    .get(now - HOUR, now - DAY)!
  return {
    pendingReferences: Number(references.n),
    retryReferences: Number(references.retry),
    reclassified: Number(
      db
        .prepare(
          `SELECT count(*) n FROM docs INDEXED BY relation_by_time
     WHERE collection='post' AND json_extract(value,'$.relation.at') IS NOT NULL AND json_extract(value,'$.relation.at')>=?`,
        )
        .get(now - DAY)!.n,
    ),
    issues: db
      .prepare(
        'SELECT reason,sum(failures) n FROM check_errors WHERE at>=? GROUP BY reason ORDER BY n DESC',
      )
      .all(now - DAY) as { reason: string; n: number }[],
    consolidated: Number(
      db
        .prepare(
          "SELECT total(json_extract(value,'$.consolidated')) n FROM docs WHERE collection='timeline-renewals' AND id>=?",
        )
        .get(String(now - HOUR))!.n,
    ),
    overdue: Number(current.overdue),
    urgent: Number(current.urgent),
    grouped: {
      requests: Number(grouped.requests),
      confirmed: Number(grouped.confirmed),
      targets: Number(grouped.targets),
      failed: Number(grouped.failed),
    },
    planned: Number(current.n),
    due: Number(current.due),
    requests: Number(runs.requests),
    measured: Number(runs.measured),
    measuredHour: Number(runs.measuredHour),
    failed: Number(runs.failed),
  }
}
