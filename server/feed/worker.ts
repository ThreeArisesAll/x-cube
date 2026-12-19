import { gapJobs } from './gaps.ts'
import { activePause, setCatchUp } from './http.ts'
import { planChecks, dueChecks, runChecks, claimChecks } from './revisit.ts'
import { earlierJobs, readEarlier, settleHistory } from './history.ts'

import { db, get, put, transaction, uid } from '../store.ts'
import { preloadDay } from '../liveBoard.ts'
import { dailyTarget } from '../../shared/coverage.ts'
import type { FeedPlan } from '../../shared/coverage.ts'

import { rankingVolume, recordCoverage } from './coverage.ts'
import { scanAuthor } from './reader.ts'
import {
  authorBatchSize,
  commitPages,
  dueAuthors,
  feedPlan,
  releaseTargets,
  seedFromPosts,
  setFeed,
} from './roster.ts'
import { refreshDirectory, publicProof } from './directory.ts'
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
export function revisitBudget(authors: number, healthyCatchUp: boolean) {
  return healthyCatchUp ? 60 + Math.max(0, 36 - authors) * 2 : 60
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
    discoveryAt = 0,
    gapAt = 0,
    historyAt = 0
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
      if (abort.signal.aborted || !feedPlan().enabled) return
      const now = Date.now()
      const timelines = (state.timelineUntil ?? 0) <= now
      const recovering = !!state.cooldown || (timelines && !!state.timelineUntil)
      const details = (state.detailsUntil ?? 0) <= now
      const resumeDetails = details && (!!state.detailsUntil || (!timelines && !lastBatchHealthy))
      recordCoverage(now)
      // The reference volume changes the discovery pace, never eligibility or result count.
      const growing = rankingVolume(now).posts < dailyTarget
      const grow =
        timelines && (growing || now >= discoveryAt) && (!details || !dueChecks(now, 1, 2 * minute).length)
      const targets = transaction(() => {
        setFeed({ started: now, heartbeat: now })
        if (!timelines) return []
        if (!details)
          db.prepare('UPDATE feed_authors SET due=? WHERE userId IS NULL AND due<?').run(
            state.detailsUntil!,
            state.detailsUntil!,
          )
        return dueAuthors(now, recovering ? 3 : authorBatchSize(now), grow || recovering)
      })
      // A deeper queue keeps the same rate limiter busy even if one detail request is slow.
      const catchingUp = details && !!dueChecks(now, 1, minute).length
      const healthyCatchUp =
        lastBatchHealthy &&
        !recovering &&
        !resumeDetails &&
        catchingUp &&
        !!dueChecks(now, 1, 5 * minute).length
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
                  ? revisitBudget(targets.length, healthyCatchUp)
                  : grow && growing
                    ? 10
                    : 20,
            new Set(targets.flatMap((t) => t.dueIds ?? [])),
          )
      if (grow) discoveryAt = now + 5 * minute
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
      const [results, detailResult, historyPause] = await Promise.all([
        Promise.all([...targets, ...gaps].map((t) => scanAuthor(t, undefined, abort!.signal, publicProof))),
        runChecks(checks.slice(0, extra.details), abort.signal),
        readEarlier(historical, abort.signal),
      ])
      const pause = Math.max(detailResult?.retryAt || 0, historyPause)
      lastBatchHealthy = !pause && !detailResult?.transient && results.every((r) => !r.error)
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
      if (!feedPlan().enabled) abort?.abort()
      else schedule(100)
    },
    close() {
      stopped = true
      clearTimeout(timer)
      abort?.abort()
      if (!busy) releaseLease(holder)
    },
  }
}
