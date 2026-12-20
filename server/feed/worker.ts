import { audience } from '../audience.ts'
import { gapJobs } from './gaps.ts'
import { activePause, setCatchUp, idleSlots } from './http.ts'
import { planChecks, dueChecks, runChecks, claimChecks } from './revisit.ts'
import { earlierJobs, readEarlier, settleHistory } from './history.ts'

import { db, get, put, transaction, uid } from '../store.ts'
import { preloadDay } from '../liveBoard.ts'
import type { FeedPlan } from '../../shared/coverage.ts'

import { recordCoverage, refreshIndex } from './coverage.ts'
import { scanAuthor } from './reader.ts'
import {
  authorBatchSize,
  commitPages,
  dueAuthors,
  feedPlan,
  releaseTargets,
  reserveFirstReads,
  seedFromPosts,
  setFeed,
} from './roster.ts'
import { refreshDirectory, publicProof, reviewCandidates } from './directory.ts'
import type { Scanned, Target } from './roster.ts'

const minute = 60_000
const leaseKey = 'public-timeline-lease'
type Lease = { holder: string; until: number }
export function acquireLease(holder: string, now: number) {
  return transaction(() => {
    const prior = get<Lease>('meta', leaseKey)
    if (prior && prior.holder !== holder && prior.until > now) return false
    put('meta', leaseKey, { holder, until: now + 5 * minute })
    return true
  })
}
export function releaseLease(holder: string) {
  transaction(() => {
    if (get<Lease>('meta', leaseKey)?.holder === holder) put('meta', leaseKey, { holder: '', until: 0 })
  })
}
// Upstream holds are shared. A burst of ordinary request failures affects just that route.
export function backoff(results: Scanned[], now: number, recovering = false): Partial<FeedPlan> {
  const until = results.reduce((latest, r) => Math.max(latest, r.retryAt || 0), 0)
  if (until > now) return { cooldown: until, warning: '上游要求限流或暂停，请按冷却时间恢复。' }
  if (
    results.length >= (recovering ? 1 : 6) &&
    results.filter((r) => r.page || r.refused).length < results.length / 3
  ) {
    return { timelineUntil: now + 5 * minute, cooldown: undefined, warning: undefined }
  }
  return {
    cooldown: undefined,
    warning: undefined,
    ...(results.length ? { timelineUntil: undefined } : {}),
  }
}
export function detailBackoff(
  result: Awaited<ReturnType<typeof runChecks>>,
  now: number,
  recovering: boolean,
): Partial<FeedPlan> {
  if (!result?.requests || result.retryAt > now) return {}
  const down = result.requests >= (recovering ? 1 : 6) && result.transient * 3 > result.requests * 2
  return { detailsUntil: down ? now + 5 * minute : undefined }
}
export function roomForHistory(authors: number, checks: number, behind = false) {
  // One light batch may finish before the next one arrives without ever being completely empty.
  return !behind && authors < 18 && authors + checks <= 26
}
// A live author sweep typically consumes two reads. With a healthy upstream,
// use unoccupied slots for already-due posts, without increasing the network rate.
export function revisitBudget(targets: Pick<Target, 'sample'>[], healthyCatchUp: boolean) {
  if (!healthyCatchUp) return 60
  // A discovery page does not follow the cursor. Charge one read for it,
  // leaving the unused part of the normal two-page reservation for overdue posts.
  const cost = targets.reduce((sum, t) => sum + (t.sample ? 1 : 2), 0)
  return 60 + Math.max(0, 72 - cost)
}
// Continuously arriving live work must not starve old cursors. On busy batches
// with a healthy source, charge a small share against the existing detail budget.
export function backfillBatch(
  now: number,
  targets: Target[],
  checks: number,
  behind: boolean,
  healthy: boolean,
  gapAt: number,
  historyAt: number,
) {
  const spare = roomForHistory(targets.length, checks, behind)
  const gaps =
    now < gapAt || (behind && !healthy)
      ? []
      : gapJobs(behind ? now - 15 * minute : now, targets, checks).slice(0, behind ? 1 : 6)
  const occupied = new Set([...targets, ...gaps].map((t) => t.handle.toLowerCase()))
  const historical =
    now < historyAt || (!spare && !healthy)
      ? []
      : earlierJobs(now, spare ? 3 : 2, spare ? now : now - 30 * minute).filter(
          (job) => !occupied.has(job.handle.toLowerCase()),
        )
  const cost = (behind ? gaps.length * 4 : 0) + (spare ? 0 : historical.length)
  return { gaps, historical, details: Math.max(Math.min(3, checks), checks - cost) }
}
export function startPublicFeed() {
  const holder = uid()
  let stopped = false,
    busy = false,
    lastBatchHealthy = false,
    seedAt = 0,
    gapAt = 0,
    historyAt = 0
  let pool: ReturnType<typeof audience> | undefined,
    poolUntil = 0
  let timer: ReturnType<typeof setTimeout> | undefined
  let abort: AbortController | undefined
  function schedule(delay: number) {
    if (stopped) return
    clearTimeout(timer)
    timer = setTimeout(tick, delay)
    timer.unref()
  }
  async function tick() {
    if (stopped || busy) return
    const start = Date.now(),
      state = feedPlan()
    if (!state.enabled) return schedule(15000)
    if (state.cooldown && state.cooldown > start) return schedule(Math.min(60000, state.cooldown - start))
    const hold = activePause(start)
    if (hold) {
      setFeed({
        lastPause: hold,
        cooldown: hold.until,
        warning: '公开数据服务已暂停（HTTP ' + hold.code + '）',
      })
      return schedule(Math.min(60000, hold.until - start))
    }
    if (!acquireLease(holder, start)) return schedule(15000)
    busy = true
    abort = new AbortController()
    let delay = 250
    try {
      if (!seedAt) {
        await preloadDay(abort.signal)
        if (abort.signal.aborted || !feedPlan().enabled) return
      }
      if (start >= seedAt) {
        planChecks(start)
        settleHistory(start)
        seedFromPosts()
        seedAt = start + 15 * minute
      }
      if (start >= (state.nextDirectory || 0)) await refreshDirectory(abort.signal)
      else if (start >= (state.nextReview || 0)) await reviewCandidates(abort.signal)
      if (abort.signal.aborted || !feedPlan().enabled) return
      const now = Date.now()
      const timelines = (state.timelineUntil ?? 0) <= now
      const recovering = !!state.cooldown || (timelines && !!state.timelineUntil)
      const details = (state.detailsUntil ?? 0) <= now
      const resumeDetails = details && (!!state.detailsUntil || (!timelines && !lastBatchHealthy))
      refreshIndex(now)
      recordCoverage(now)
      const catchingUp = details && !!dueChecks(now, 1, minute).length
      const behindDetails = catchingUp && !!dueChecks(now, 1, 15 * minute).length
      if (!pool || now >= poolUntil) {
        pool = audience(get<number>('meta', 'dataAt') || now)
        poolUntil = now + 15 * minute
      }
      const group = pool
      function prepare(batch: Target[]) {
        for (const t of batch)
          if (t.priority < 1000 && !t.cursor && t.userId && !group.member(t.handle)) t.sample = true
        return batch
      }
      const targets = transaction(() => {
        setFeed({ started: now, heartbeat: now })
        if (!timelines) return []
        if (!details)
          db.prepare('UPDATE feed_authors SET due=? WHERE userId IS NULL AND due<?').run(
            state.detailsUntil!,
            state.detailsUntil!,
          )
        const size = recovering ? 3 : authorBatchSize(now)
        // When details are paused the query above already defers anyone
        // needing a status proof. Known numeric IDs can still be visited.
        const batch = dueAuthors(now, size, 0)
        const sampleBudget =
          recovering || resumeDetails
            ? Math.max(0, 3 - batch.length)
            : behindDetails
              ? Math.max(8, 48 - batch.length)
              : Math.max(20, (catchingUp ? 56 : 88) - Math.floor(batch.length / 2))
        const first = reserveFirstReads(now, sampleBudget)
        return prepare([...batch, ...first])
      })
      // A deeper queue keeps the same rate limiter busy even if one detail request is slow.
      const healthyCatchUp =
        lastBatchHealthy &&
        !recovering &&
        !resumeDetails &&
        (targets.length > 36 || (catchingUp && !!dueChecks(now, 1, 5 * minute).length))
      const checks = !details
        ? []
        : claimChecks(
            now,
            recovering
              ? targets.length
                ? 0
                : 3
              : resumeDetails
                ? 3
                : catchingUp
                  ? revisitBudget(
                      targets,
                      healthyCatchUp && !targets.some((t) => t.due > 0 && t.due <= now - 5 * minute),
                    )
                  : 20,
            new Set(targets.flatMap((t) => t.dueIds ?? [])),
            !recovering && !resumeDetails,
          )
      const behind = targets.some((t) => t.due > 0 && t.due <= now - minute) || catchingUp
      const extra =
        !timelines || recovering || resumeDetails
          ? { gaps: [], historical: [], details: checks.length }
          : backfillBatch(
              now,
              targets,
              checks.length,
              behind,
              lastBatchHealthy && details,
              gapAt,
              historyAt,
            )
      const { gaps, historical } = extra
      if (gaps.length) gapAt = now + (behind ? 20000 : 10000)
      if (historical.length) historyAt = now + 20000
      if (!targets.length && !gaps.length && !checks.length && !historical.length) {
        delay = 15000
        return
      }
      setCatchUp(healthyCatchUp)
      lastBatchHealthy = false
      const scan = (t: Target) => scanAuthor(t, undefined, abort!.signal, publicProof)
      const pages = Promise.all([...targets, ...gaps].map(scan))
      const initial = Promise.all([
        pages,
        runChecks(
          checks.slice(0, extra.details),
          abort.signal,
          undefined,
          timelines && !recovering && !resumeDetails
            ? new Set(targets.map((t) => t.handle.toLowerCase()))
            : undefined,
          (handle) => !group.member(handle),
        ),
        readEarlier(historical, abort.signal),
      ])
      // One discovery slice may use the gap left by slow, already running details.
      // Never reserve ahead during recovery, a hold, or a degraded timeline batch.
      let additional: Promise<Scanned[]> = Promise.resolve([])
      if (healthyCatchUp && timelines && behindDetails && targets.length) {
        const slots = await Promise.race([
          initial.then(() => 0),
          pages.then((results) => (results.some((r) => r.error || r.retryAt) ? 0 : idleSlots())),
        ])
        if (slots && !abort.signal.aborted && feedPlan().enabled && !activePause()) {
          const first = transaction(() => prepare(reserveFirstReads(Date.now(), slots)))
          targets.push(...first)
          additional = Promise.all(first.map(scan))
        }
      }
      const [[primary, detailResult, historyPause], more] = await Promise.all([initial, additional])
      const results = primary.concat(more)
      const pause = Math.max(detailResult?.retryAt || 0, historyPause)
      lastBatchHealthy =
        !pause &&
        (detailResult?.transient ?? 0) <= Math.floor((detailResult?.requests ?? 0) / 10) &&
        results.filter((r) => r.error && !r.refused).length <= Math.floor(results.length / 10)
      if (abort.signal.aborted || !feedPlan().enabled) {
        transaction(() => releaseTargets(targets))
        return
      }
      const finished = Date.now()
      if (results.length) commitPages(results, now, finished)
      const change = backoff(results, finished, recovering)
      if (pause && pause > (change.cooldown || 0)) {
        change.cooldown = pause
        change.warning = '原帖服务要求暂停，稍后再检查。'
      }
      const block = activePause(finished)
      if (block) {
        change.cooldown = block.until
        change.warning = '公开数据服务已暂停（HTTP ' + block.code + '）'
      }
      transaction(() =>
        setFeed({
          ...change,
          ...detailBackoff(detailResult, finished, resumeDetails),
          ...(block ? { lastPause: block } : {}),
          heartbeat: finished,
        }),
      )
    } catch (e) {
      if (!abort.signal.aborted) {
        console.error('时间线更新未完成', e instanceof Error ? e.message.slice(0, 120) : '读取失败')
        setFeed({ warning: '批次未完成，保留原记录，稍后恢复。', cooldown: Date.now() + minute })
      }
    } finally {
      setCatchUp(false)
      busy = false
      abort = undefined
      releaseLease(holder)
      schedule(delay)
    }
  }
  schedule(200)
  return {
    changed() {
      poolUntil = 0
      if (!feedPlan().enabled) abort?.abort()
      else schedule(100)
    },
    close() {
      stopped = true
      clearTimeout(timer)
      abort?.abort()
      // All asynchronous readers stop on abort and every commit rechecks the signal.
      // A process may exit before the pending promises reach finally.
      releaseLease(holder)
    },
  }
}
