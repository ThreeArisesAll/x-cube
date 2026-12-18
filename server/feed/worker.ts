import { gapJobs } from './gaps.ts'
import { activePause } from './http.ts'
import { planChecks, dueChecks, runChecks, claimChecks } from './revisit.ts'
import { earlierJobs, readEarlier } from './history.ts'

import { db, get, put, transaction, uid } from '../store.ts'
import { dailyTarget } from '../../shared/coverage.ts'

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
import type { Scanned } from './roster.ts'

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
export function backoff(results: Scanned[], now: number, recovering = false) {
  const until = results.reduce((latest, r) => Math.max(latest, r.retryAt || 0), 0)
  if (until > now) return { cooldown: until, warning: '上游要求限流或暂停，请按冷却时间恢复。' }
  if (
    results.length >= (recovering ? 1 : 6) &&
    results.filter((r) => r.page || r.refused).length < results.length / 3
  ) {
    return { cooldown: now + 5 * minute, warning: '时间线暂时不可用，五分钟后再检查。' }
  }
  return { cooldown: undefined, warning: undefined }
}
export function roomForHistory(authors: number, checks: number, behind = false) {
  // One light batch may finish before the next one arrives without ever being completely empty.
  return !behind && authors < 18 && authors + checks <= 26
}
export function startPublicFeed() {
  const holder = uid()
  let stopped = false,
    busy = false,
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
      if (start >= seedAt) {
        planChecks(start)
        seedFromPosts()
        seedAt = start + 15 * minute
      }
      if (start >= (state.nextDirectory || 0)) await refreshDirectory(abort.signal)
      if (abort.signal.aborted || !feedPlan().enabled) return
      const now = Date.now()
      const recovering = !!state.cooldown
      const details = (state.detailsUntil ?? 0) <= now
      const resumeDetails = details && !!state.detailsUntil
      recordCoverage(now)
      // The reference volume changes the discovery pace, never eligibility or result count.
      const growing = rankingVolume(now).posts < dailyTarget
      const grow = (growing || now >= discoveryAt) && (!details || !dueChecks(now, 1, 2 * minute).length)
      const targets = transaction(() => {
        setFeed({ started: now, heartbeat: now })
        if (!details)
          db.prepare('UPDATE feed_authors SET due=? WHERE userId IS NULL AND due<?').run(
            state.detailsUntil!,
            state.detailsUntil!,
          )
        return dueAuthors(now, recovering ? 3 : authorBatchSize(now), grow || recovering)
      })
      // A deeper queue keeps the same rate limiter busy even if one detail request is slow.
      const catchingUp = details && !!dueChecks(now, 1, minute).length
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
                  ? 60
                  : grow && growing
                    ? 10
                    : 20,
            new Set(targets.flatMap((t) => t.dueIds ?? [])),
          )
      if (grow) discoveryAt = now + 5 * minute
      // The live window has priority. Small gap-filling reads run only with spare capacity.
      const behind = targets.some((t) => t.due > 0 && t.due <= now - minute) || catchingUp
      const gaps = !recovering && !behind && now >= gapAt ? gapJobs(now, targets, checks.length) : []
      if (gaps.length) gapAt = now + 10000
      const spare = !recovering && now >= historyAt && roomForHistory(targets.length, checks.length, behind)
      const historical = spare ? earlierJobs(now) : []
      if (spare) historyAt = now + 20000
      if (!targets.length && !gaps.length && !checks.length && !historical.length) {
        delay = 15000
        return
      }
      const [results, checkPause, historyPause] = await Promise.all([
        Promise.all([...targets, ...gaps].map((t) => scanAuthor(t, undefined, abort!.signal, publicProof))),
        runChecks(checks, abort.signal),
        readEarlier(historical, abort.signal),
      ])
      const pause = Math.max(checkPause || 0, historyPause)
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
          ...(block ? { lastPause: block } : {}),
          ...(resumeDetails ? { detailsUntil: undefined } : {}),
          heartbeat: finished,
        }),
      )
    } catch (e) {
      if (!abort.signal.aborted) {
        console.error('时间线更新未完成', e instanceof Error ? e.message.slice(0, 120) : '读取失败')
        setFeed({ warning: '批次未完成，保留原记录，稍后恢复。', cooldown: Date.now() + minute })
      }
    } finally {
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
