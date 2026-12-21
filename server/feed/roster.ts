import { recordGap, saveTail } from './gaps.ts'
import { observeBadge } from './badges.ts'
import { outsideTimeline } from '../pool.ts'
import { queueEarlier } from './history.ts'
import { scheduleReadings } from './revisit.ts'
import { sumExclusions, exclusions } from '../../shared/coverage.ts'
import { nextObservation } from '../sources.ts'
import type { FeedPlan } from '../../shared/coverage.ts'

import { db, get, ingestBatch, put, transaction, all, user, requireThat, revision } from '../store.ts'
import type { UserData } from '../store.ts'
import { DAY, HOUR, same } from '../../shared/types.ts'
import type { Post } from '../../shared/types.ts'
import { sourceName } from './parse.ts'
import type { Page, Identity } from './parse.ts'

db.exec(`
CREATE TABLE IF NOT EXISTS feed_authors(
 handle TEXT PRIMARY KEY COLLATE NOCASE, userId TEXT, proof TEXT, origin TEXT NOT NULL,
 priority INTEGER NOT NULL, discovered INTEGER NOT NULL, checked INTEGER DEFAULT 0,
 succeeded INTEGER DEFAULT 0, due INTEGER DEFAULT 0, latest INTEGER DEFAULT 0, volume INTEGER DEFAULT 0,
 failures INTEGER DEFAULT 0, reason TEXT, active INTEGER DEFAULT 0);
CREATE INDEX IF NOT EXISTS feed_schedule ON feed_authors(due,priority DESC);
CREATE INDEX IF NOT EXISTS feed_priority ON feed_authors(priority DESC,discovered) WHERE due=0;
CREATE INDEX IF NOT EXISTS feed_waiting ON feed_authors(discovered,priority DESC) WHERE due=0;
CREATE INDEX IF NOT EXISTS feed_uid ON feed_authors(userId);
CREATE TABLE IF NOT EXISTS feed_batches(seq INTEGER PRIMARY KEY, started INTEGER,finished INTEGER,
 attempted INTEGER, success INTEGER,requests INTEGER, received INTEGER, rejected INTEGER, eligible INTEGER,
 added INTEGER, updated INTEGER,discovered INTEGER, sample TEXT, issue TEXT);
CREATE INDEX IF NOT EXISTS feed_clock ON feed_batches(finished);
CREATE TABLE IF NOT EXISTS feed_windows(
 handle TEXT PRIMARY KEY COLLATE NOCASE, oldest INTEGER, newest INTEGER, scanned INTEGER,
 cursor TEXT, pages INTEGER, incomplete INTEGER, repeated INTEGER);
CREATE INDEX IF NOT EXISTS feed_windows_incomplete ON feed_windows(incomplete, scanned);
`)
export type Target = {
  sample?: boolean
  dueIds?: string[]
  gapFill?: boolean
  incomplete?: number
  oldest?: number
  newest?: number
  cursor?: string
  pages?: number
  scanned?: number
  handle: string
  userId: string | null
  proof: string | null
  priority: number
  checked: number
  succeeded: number
  due: number
  latest: number
  volume: number
  failures: number
  active: number
}
export type Scanned = {
  changedName?: Page['changedName']
  depth?: {
    oldest: number
    newest: number
    pages: number
    cursor?: string
    incomplete: boolean
    repeated: boolean
  }
  target: Target
  account?: Identity
  page?: Page
  calls: number
  error?: string
  retryAt?: number
  refused?: boolean
}
const betterEvidence = `excluded.proof IS NOT NULL AND
 (feed_authors.proof IS NULL OR length(excluded.proof)>length(feed_authors.proof) OR
 (length(excluded.proof)=length(feed_authors.proof) AND excluded.proof>feed_authors.proof))`
const seed = db.prepare(`INSERT INTO feed_authors (handle,userId,proof,origin,priority,discovered)
 VALUES(?,?,?,?,?,?) ON CONFLICT(handle) DO UPDATE SET
 due=CASE WHEN feed_authors.failures>0 AND feed_authors.userId IS NULL AND
 (excluded.userId IS NOT NULL OR (${betterEvidence})) THEN 0 ELSE feed_authors.due END,
 priority=max(feed_authors.priority,excluded.priority),userId=coalesce(feed_authors.userId,excluded.userId),
 proof=CASE WHEN ${betterEvidence} THEN excluded.proof ELSE feed_authors.proof END`)
export function seedAuthor(
  handle: string,
  id: string | null,
  proof: string | null,
  origin: string,
  priority: number,
  now: number,
) {
  if (
    !/^\w{1,15}$/.test(handle) ||
    (!id && !proof) ||
    (id != null && !/^\d{1,20}$/.test(id)) ||
    (proof != null && !/^\d{16,20}$/.test(proof))
  )
    return
  seed.run(handle, id, proof, origin, priority, now)
}
export function syncWatchlist(link?: { handle: string; id: string } | null) {
  const active = all<UserData>('user').filter((u) => u.me.browserOnly || u.me.owner || u.prefs.autoRefresh)
  const tracked = [
    ...new Set(
      active
        .flatMap((u) => (u.me.browserOnly ? u.watched : [u.me.handle, ...u.watched]))
        .map((h) => h.toLowerCase()),
    ),
  ]
  const known = db.prepare('SELECT userId,proof FROM feed_authors WHERE handle=?')
  const owned = db.prepare(`SELECT id FROM docs INDEXED BY post_author WHERE collection='post'
 AND lower(json_extract(value,'$.handle'))=lower(?) AND json_extract(value,'$.source') IN ('FxEmbed','X Search')
 AND length(id) BETWEEN 16 AND 20 AND id NOT GLOB '*[^0-9]*' ORDER BY json_extract(value,'$.at') DESC LIMIT 1`)
  const mark =
    db.prepare(`INSERT INTO feed_authors(handle,origin,priority,discovered,proof) VALUES(?,'跟踪账号',1000,?,?)
 ON CONFLICT(handle) DO UPDATE SET priority=1000, proof=coalesce(excluded.proof,feed_authors.proof),
 due=CASE WHEN priority<1000 OR (userId IS NULL AND excluded.proof IS NOT NULL AND excluded.proof IS NOT feed_authors.proof)
 THEN 0 ELSE due END`)
  transaction(() => {
    db.prepare(
      "DELETE FROM feed_authors WHERE origin='跟踪账号' AND lower(handle) NOT IN (SELECT value FROM json_each(?))",
    ).run(JSON.stringify(tracked))
    db.prepare(
      'UPDATE feed_authors SET priority=60 WHERE priority>=1000 AND lower(handle) NOT IN (SELECT value FROM json_each(?))',
    ).run(JSON.stringify(tracked))
    for (const h of tracked) {
      if (!/^\w{1,15}$/.test(h)) continue
      const row = known.get(h)
      const manual = link && same(h, link.handle) && /^\d{16,20}$/.test(link.id) ? link.id : undefined
      const proof = manual ?? (!row?.userId && !row?.proof ? owned.get(h)?.id : null)
      mark.run(h, Date.now(), proof ?? null)
    }
  })
}
// Public profile observations are kept separate from imported or self-authored biographies.
type Bio = { userId: string; at: number; text: string }
export function publicBio(handle: string, at: number) {
  const ref = get<Bio>('public-bio', handle.toLowerCase())
  if (!ref || ref.at > at || ref.at < at - 7 * DAY || !ref.text) return
  const match = db
    .prepare('SELECT 1 FROM feed_authors WHERE handle=? AND userId=? AND active=1')
    .get(handle, ref.userId)
  return match ? ref.text : undefined
}
export function trackedTimes(handles: string[]) {
  const f = db.prepare(
    'SELECT handle,succeeded,due,reason FROM feed_authors WHERE handle=? AND priority>=1000',
  )
  return handles.flatMap((h) => {
    const row = f.get(h)
    return row
      ? [
          {
            handle: String(row.handle),
            succeeded: Number(row.succeeded),
            due: Number(row.due),
            reason: row.reason ? String(row.reason) : undefined,
          },
        ]
      : []
  })
}
export function requestTimeline(id: string, handle: string, now = Date.now()) {
  const u = user(id)
  requireThat(
    [u.me.handle, ...u.watched].some((h) => same(h, handle)),
    '只能优先检查本人或观察名单中的账号。',
  )
  requireThat(feedPlan().enabled, '请先开启公开作者池。')
  syncWatchlist()
  const job = db
    .prepare('SELECT checked,due,failures FROM feed_authors WHERE handle=? AND priority>=1000')
    .get(handle)
  requireThat(job, '请先开启当前工作区的账号跟踪。')
  requireThat(!Number(job.failures) || Number(job.due) <= now, '上次读取失败，请等到下次检查时间。')
  requireThat(now - Number(job.checked) >= 60000, '刚刚已检查，请稍后再试。')
  db.prepare('UPDATE feed_authors SET due=0 WHERE handle=? AND priority>=1000').run(handle)
}
export function seedFromPosts() {
  const rows = db
    .prepare(
      `SELECT json_extract(value,'$.handle') handle,id,
 max(json_extract(value,'$.at')) FROM docs INDEXED BY post_external WHERE ${outsideTimeline}
 AND json_extract(value,'$.source')='X Search' AND coalesce(json_extract(value,'$.region'),'zh')='zh'
 GROUP BY lower(json_extract(value,'$.handle'))`,
    )
    .all()
  transaction(() => {
    for (const p of rows) seedAuthor(String(p.handle), null, String(p.id), '公开原帖', 60, Date.now())
  })
  syncWatchlist()
}
const delayedAuthors = db.prepare('SELECT 1 FROM feed_authors WHERE due>0 AND due<=? LIMIT 1 OFFSET 17')
export function authorBatchSize(now: number) {
  // Reassign four discovery slots to returning readers on sustained delay.
  if (delayedAuthors.get(now - 5 * 60000)) return 40
  return delayedAuthors.get(now - 60000) ? 36 : 18
}
// Reserve half of each independent discovery batch in arrival order.
// This also bounds waiting when high-scoring new mentions keep arriving.
function firstReads(now: number, size: number) {
  if (!size) return []
  const oldest =
    size >= 2
      ? (db
          .prepare(
            'SELECT * FROM feed_authors INDEXED BY feed_waiting WHERE due=0 AND priority<1000 AND discovered<? ORDER BY discovered,priority DESC,rowid LIMIT ?',
          )
          .all(now - 15 * 60000, Math.floor(size / 2)) as unknown as Target[])
      : []
  const strongest = db
    .prepare(
      'SELECT * FROM feed_authors INDEXED BY feed_priority WHERE due=0 AND priority<1000 ORDER BY priority DESC,discovered ASC,rowid LIMIT ?',
    )
    .all(size) as unknown as Target[]
  const chosen = new Map([...oldest, ...strongest].map((t) => [t.handle.toLowerCase(), t]))
  return [...chosen.values()].slice(0, size)
}
export function reserveFirstReads(now: number, limit: number) {
  const rows = firstReads(now, limit)
  const reserve = db.prepare('UPDATE feed_authors SET due=? WHERE handle=? AND due=0')
  for (const t of rows) reserve.run(now + 3 * 60000, t.handle)
  return rows
}
export function dueAuthors(now: number, n: number, newSlots = n) {
  const returning = db
    .prepare(
      `SELECT a.*,p.oldest,p.newest,p.pages,p.cursor,p.scanned,p.incomplete FROM feed_authors a LEFT JOIN feed_windows p ON a.handle=p.handle WHERE due>0 AND due<=?
 ORDER BY (priority>=1000) DESC, (p.cursor IS NULL OR due<=?) DESC,due ASC,volume DESC LIMIT ?`,
    )
    .all(now, now - 12 * 60000, n) as unknown as Target[]
  const fresh = db
    .prepare(
      'SELECT * FROM feed_authors WHERE due=0 AND priority>=1000 ORDER BY priority DESC, discovered ASC LIMIT ?',
    )
    .all(n) as unknown as Target[]
  const priority = returning.filter((t) => t.priority >= 1000).concat(fresh)
  const regular = returning.filter((t) => t.priority < 1000)
  const space = Math.max(0, n - priority.length)
  const late = regular.some((t) => t.due <= now - 2 * 60000)
  const cap = late ? Math.min(newSlots, 4, Math.floor(n / 8)) : Math.min(newSlots, n)
  const slots = Math.min(space, cap, Math.max(space - regular.length, Math.floor(space / 3)))
  const discovered = firstReads(now, slots)
  const targets = [...priority, ...regular.slice(0, space - discovered.length), ...discovered].slice(0, n)
  const reserveTarget = db.prepare('UPDATE feed_authors SET due=? WHERE handle=?')
  const recentWindow = db.prepare(`SELECT id
 FROM docs INDEXED BY post_author WHERE collection='post'
 AND lower(json_extract(value,'$.handle'))=lower(?)
 AND json_extract(value,'$.at')>=? AND coalesce(json_extract(value,'$.history[#-1].at'),json_extract(value,'$.fetched'))<=?
 AND json_extract(value,'$.source')='FxEmbed' AND json_extract(value,'$.type') IN ('原创','引用')
 AND NOT coalesce(json_extract(value,'$.hotOnly'),0)
 AND json_extract(value,'$.unavailableAt') IS NULL
 AND NOT EXISTS(SELECT 1 FROM post_checks c WHERE c.id=docs.id AND c.failures>0 AND c.due>?)`)
  const dueToday = db.prepare(`SELECT d.id FROM docs d INDEXED BY post_author
 JOIN post_checks c ON c.id=d.id
 WHERE d.collection='post' AND lower(json_extract(d.value,'$.handle'))=lower(?)
 AND json_extract(d.value,'$.at')>=? AND json_extract(d.value,'$.at')<?
 AND c.due<=? AND c.expires>c.due AND c.failures=0
 AND NOT coalesce(json_extract(d.value,'$.hotOnly'),0)`)
  for (const t of targets) {
    if (t.succeeded && !t.cursor && t.latest >= now - DAY) {
      t.dueIds = recentWindow.all(t.handle, now - 6 * HOUR, now - 55 * 60000, now).map((r) => String(r.id))
      // Three extra pages are the maximum cost of extending a regular sweep.
      // Continue for older posts only if that can replace at least four direct checks.
      const older = dueToday.all(t.handle, now - DAY, now - 6 * HOUR, now + 14 * 60000)
      if (older.length >= 4) t.dueIds.push(...older.map((r) => String(r.id)))
    }
    reserveTarget.run(now + 3 * 60000, t.handle)
  }
  return targets
}
export function releaseTargets(targets: Target[]) {
  const release = db.prepare('UPDATE feed_authors SET due=? WHERE handle=?')
  for (const t of targets) release.run(t.due, t.handle)
}
export function commitPages(batch: Scanned[], start: number, now = Date.now()) {
  return transaction(() => {
    const allPosts = new Map<string, Post>(),
      profiles = new Map<string, Page['people'][0]>()
    const history = new Map<string, Post>(),
      accountOnly = new Map<string, Post>()
    const sampled = new Set(batch.filter((b) => b.target.sample).map((b) => b.target.handle.toLowerCase()))
    const ticket = db.prepare('SELECT 1 FROM post_checks WHERE id=?')
    let accountUpdates = 0,
      historyUpdates = 0
    const leads = new Map<string, { handle: string; id: string; strength: number }>()
    const drop = exclusions()
    let rows = 0,
      invalid = 0,
      ok = 0,
      calls = 0
    const update = db.prepare(
      `UPDATE feed_authors SET userId=coalesce(?,userId),checked=?,succeeded=?,due=?,latest=?,volume=?,failures=?,reason=?,active=? WHERE handle=?`,
    )
    for (const result of batch) {
      const { target: t, page, account } = result
      observeBadge(result)
      calls += result.calls
      if (t.gapFill) recordGap(result, now)
      if (result.changedName && t.userId && account?.id === t.userId && !t.gapFill) {
        const { handle, proof } = result.changedName
        const owner = db.prepare('SELECT userId FROM feed_authors WHERE handle=?')
        const prior = owner.get(t.handle),
          current = owner.get(handle)
        if (prior?.userId !== t.userId) continue
        if (!same(t.handle, handle) && (!current?.userId || current.userId === t.userId)) {
          seedAuthor(handle, t.userId, proof, '公开原帖核名', 80, now)
          db.prepare(
            'UPDATE feed_authors SET due=? WHERE handle=? AND userId=? AND due=0 AND failures=0',
          ).run(now, handle, t.userId)
        } else {
          result.error = '新用户名已有不同数字账号，暂不合并'
        }
        // Leave previous posts, editions, owner identity and personal watchlists intact.
        update.run(
          t.userId,
          now,
          t.succeeded,
          now + 7 * DAY,
          t.latest,
          0,
          1,
          result.error ?? '作者用户名变更',
          0,
          t.handle,
        )
        continue
      }
      if (!page) {
        if (t.gapFill) continue
        const failures = t.failures + 1
        const delay = result.refused ? DAY : Math.min(6 * HOUR, 5 * 60000 * 2 ** Math.min(failures, 7))
        update.run(
          account?.id ?? null,
          now,
          t.succeeded,
          result.retryAt ?? now + delay,
          t.latest,
          t.volume,
          failures,
          result.error ?? '请求未完成',
          t.active,
          t.handle,
        )
        continue
      }
      ok++
      rows += page.rows
      invalid += page.invalid
      sumExclusions(drop, page.drop)
      const recent = page.posts.filter((p) => p.at > now - DAY)
      const accountEntries = page.accountPosts.filter(
        (p) => p.at > now - DAY && (p.type !== '回复' || t.priority >= 1000),
      )
      const volume = recent.length + accountEntries.filter((p) => p.type !== '回复').length
      drop.outside += page.posts.length - recent.length
      const active = page.hasChinese || (t.active && now - t.latest < 7 * DAY)
      const depth = result.depth
      if (!t.gapFill) {
        if (!t.sample) saveTail(result, now)
        // A 204 response has no new range. It cannot close an unfinished older window.
        if (depth && (Number.isFinite(depth.oldest) || depth.cursor || !t.oldest))
          db.prepare(
            `INSERT INTO feed_windows(handle,oldest,newest,scanned,cursor,pages,incomplete,repeated)
 VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(handle) DO UPDATE SET oldest=excluded.oldest,newest=excluded.newest,scanned=excluded.scanned,
 cursor=excluded.cursor,pages=excluded.pages,incomplete=excluded.incomplete,repeated=excluded.repeated`,
          ).run(
            t.handle,
            Number.isFinite(depth.oldest) ? depth.oldest : 0,
            depth.newest,
            now,
            depth.cursor ?? null,
            depth.pages,
            Number(depth.incomplete),
            Number(depth.repeated),
          )
        // High-interest posts already carry their own hourly or four-hour checks.
        // Keep scanning for new posts separately; the first active sample gets a second look.
        const relevant = recent.some((p) => (p.views ?? 0) >= 1800 || (p.likes ?? 0) >= 200)
        const every = t.sample
          ? relevant || (!t.succeeded && volume > 0)
            ? 4 * HOUR
            : DAY
          : depth?.cursor
            ? 2 * 60000
            : t.priority >= 1000
              ? 15 * 60000
              : volume >= 1 || t.cursor || t.dueIds?.length
                ? HOUR
                : active
                  ? 3 * HOUR
                  : DAY
        const nextAt = result.error
          ? Math.max(result.retryAt || 0, now + Math.min(60, 10 * 2 ** Math.min(t.failures, 3)) * 60000)
          : now + every
        update.run(
          account?.id ?? null,
          now,
          now,
          nextAt,
          Math.max(t.latest, page.latest),
          t.cursor ? Math.max(t.volume, volume) : volume,
          result.error ? t.failures + 1 : 0,
          result.error || null,
          Number(!!active),
          t.handle,
        )
      }
      const profile = page.people[0]
      if (
        !t.gapFill &&
        !t.cursor &&
        account &&
        profile &&
        page.description !== undefined &&
        same(profile.handle, t.handle) &&
        same(account.handle, t.handle) &&
        (!t.userId || account.id === t.userId)
      ) {
        const at = profile.history[0]?.at
        const key = t.handle.toLowerCase()
        if (at && at > (get<Bio>('public-bio', key)?.at ?? 0))
          put('public-bio', key, { userId: account.id, at, text: page.description })
      }
      for (const p of recent) {
        const previous = get<Post>('post', p.id)
        if (previous && !same(previous.handle, p.handle)) {
          invalid++
          continue
        }
        if (
          allPosts.has(p.id) ||
          (previous &&
            previous.source === sourceName &&
            !previous.hotOnly &&
            !previous.unavailableAt &&
            !(p.quoted && !previous.quoted) &&
            nextObservation(previous, now) > now + 5 * 60000 &&
            t.priority < 1000)
        ) {
          drop.duplicate++
          continue
        }
        allPosts.set(p.id, p)
      }
      for (const p of page.earlier) {
        if (history.has(p.id)) continue
        const old = get<Post>('post', p.id)
        if (t.sample && (!old || !ticket.get(p.id))) continue
        if (old) {
          if (
            old.source !== sourceName ||
            old.hotOnly ||
            !same(p.handle, old.handle) ||
            old.fetched >= p.fetched ||
            nextObservation(old, now) > now + 5 * 60000
          )
            continue
          historyUpdates++
        }
        history.set(p.id, p)
      }
      for (const p of accountEntries) {
        if (accountOnly.has(p.id) || allPosts.has(p.id)) continue
        const previous = get<Post>('post', p.id)
        if (previous && (!same(previous.handle, p.handle) || previous.fetched >= p.fetched - 5 * 60000))
          continue
        if (
          t.priority < 1000 &&
          previous?.source === sourceName &&
          !previous.hotOnly &&
          !previous.unavailableAt &&
          nextObservation(previous, now) > now + 5 * 60000
        )
          continue
        if (previous) accountUpdates++
        accountOnly.set(p.id, p)
      }
      for (const p of page.people)
        if (volume || t.active || t.priority >= 60) profiles.set(p.handle.toLowerCase(), p)
      // Discover from tracked authors and substantiated, recent contexts only.
      // A one-page candidate cannot recursively enqueue its mentions.
      if (t.sample) continue
      for (const peer of page.peers) {
        if (
          t.priority < 1000 &&
          peer.strength < 18 &&
          recent.filter((p) => p.mentions?.some((h) => same(h, peer.handle))).length < 2
        )
          continue
        const old = leads.get(peer.id)
        if (!old || old.strength < peer.strength) leads.set(peer.id, peer)
      }
    }
    const upsertLead =
      db.prepare(`INSERT INTO feed_authors(handle,userId,origin,priority,discovered) VALUES(?,?,'公开提及或引用',?,?)
 ON CONFLICT(handle) DO UPDATE SET priority=max(excluded.priority,feed_authors.priority,min(45,feed_authors.priority+excluded.priority)),
 due=CASE WHEN feed_authors.failures>0 AND feed_authors.userId IS NULL THEN 0 ELSE feed_authors.due END,
 userId=coalesce(feed_authors.userId,excluded.userId)`)
    const before = Number(db.prepare('SELECT count(*) n FROM feed_authors').get()!.n)
    for (const peer of leads.values()) upsertLead.run(peer.handle, peer.id, peer.strength, now)
    const discovered = Number(db.prepare('SELECT count(*) n FROM feed_authors').get()!.n) - before
    const posts = [...allPosts.values()],
      people = [...profiles.values()]
    const incoming =
      history.size || accountOnly.size
        ? posts.concat([...history.values(), ...accountOnly.values()])
        : posts
    const result =
      incoming.length || people.length
        ? ingestBatch({ posts: incoming, people }, sourceName)
        : { added: 0, updates: 0 }
    for (const scan of batch) if (!scan.target.gapFill && !scan.target.sample) queueEarlier(scan, now)
    const backfilled = history.size - historyUpdates
    result.added -= backfilled + accountOnly.size - accountUpdates
    result.updates -= accountUpdates + historyUpdates
    scheduleReadings(incoming, now, (h) => sampled.has(h.toLowerCase()))
    const plan = feedPlan()
    setFeed({
      lastDrop: drop,
      historyAdded: (plan.historyAdded || 0) + backfilled,
      historyUpdated: (plan.historyUpdated || 0) + historyUpdates,
    })
    const first = batch.filter((x) => !x.target.checked && !x.target.gapFill)
    if (first.length)
      put('first-visits', String(now), {
        attempted: first.length,
        success: first.filter((t) => !!t.page).length,
      })
    db.prepare("DELETE FROM docs WHERE collection='first-visits' AND id<?").run(String(now - DAY))
    const issue = batch.find((t) => t.error)?.error ?? ''
    const sample = posts.slice(0, 5).map((p) => p.id)
    db.prepare(
      `INSERT INTO feed_batches(started,finished,attempted,success,requests,received,rejected,eligible,added,updated,discovered,sample,issue) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    ).run(
      start,
      now,
      batch.length,
      ok,
      calls,
      rows,
      invalid,
      posts.length,
      result.added,
      result.updates,
      discovered,
      JSON.stringify(sample),
      issue,
    )
    db.prepare('DELETE FROM feed_batches WHERE finished<?').run(now - 7 * DAY)
    return {
      checked: batch.length,
      ok,
      calls,
      rows,
      invalid,
      added: result.added,
      backfilled,
      historyUpdates,
      updated: result.updates,
      discovered,
    }
  })
}
export function feedPlan(): FeedPlan {
  return get<FeedPlan>('meta', 'feed-status') ?? { enabled: false }
}
export function setFeed(change: Partial<FeedPlan>) {
  const state = feedPlan()
  put('meta', 'feed-status', { ...state, ...change })
}
export function activate(value: boolean) {
  transaction(() => {
    if (value && !get('meta', 'ranking-policy')) {
      put('meta', 'ranking-policy', { mode: 'auto', ai: [], general: [], excluded: [] })
      put('meta', 'revision', revision() + 1)
    }
    setFeed({ enabled: value })
  })
}

// Suppress a retired handle for automated rotation only. Do not rewrite
// saved profiles, explicit requests, old rankings or the personal watchlist.
export function retiredHandles() {
  const rows = db
    .prepare(
      `SELECT lower(a.handle) AS h FROM feed_authors a
 WHERE a.active=0 AND a.userId IS NOT NULL AND a.succeeded>0 AND EXISTS(
   SELECT 1 FROM feed_authors b WHERE b.userId=a.userId AND b.handle<>a.handle
    AND b.active=1 AND b.succeeded>a.succeeded)`,
    )
    .all()
  return new Set(rows.map((r) => String(r.h)))
}

// Candidates for the next public profile check, never a source of current metrics.
export function profileLinks(handles: string[], from: number, to: number) {
  const recent = db.prepare(`SELECT value FROM docs INDEXED BY post_author WHERE collection='post'
 AND lower(json_extract(value,'$.handle'))=? AND json_extract(value,'$.source')='FxEmbed'
 AND json_extract(value,'$.unavailableAt') IS NULL AND json_extract(value,'$.at') BETWEEN ? AND ?
 AND json_extract(value,'$.type') IN ('原创','引用')
 AND NOT EXISTS(SELECT 1 FROM post_checks WHERE post_checks.id=docs.id AND failures>0)
 ORDER BY json_extract(value,'$.at') DESC LIMIT 1`)
  return handles.flatMap((h) => {
    const row = recent.get(h.toLowerCase(), from, to)
    if (!row) return []
    const p = JSON.parse(String(row.value)) as Post
    return [p.url]
  })
}
