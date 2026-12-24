import { same, HOUR, DAY } from '../../shared/types.ts'
import type { Post } from '../../shared/types.ts'
import { original } from '../../shared/analytics.ts'
import { authorOf } from '../../shared/creator.ts'
import { nextCheck, publicationIds, type PollIssue } from '../../shared/tracking.ts'
import type { FeedPlan } from '../../shared/coverage.ts'
import { all, db, get, put, ingest, remove, user, requireThat } from '../store.ts'
import type { UserData } from '../store.ts'
import { parseLink, snowflake } from '../ingest.ts'
import { readPublic, postPath, activePause, FeedError } from './http.ts'
import { resolveIdentity, parseTimeline, sourceName } from './parse.ts'

type Check = { next: number; failures: number; message: string }
export const publicationStatus = (key: string) => get<Check>('publication-check', key)
type Pulse = { since: number; last: number; gaps: PollIssue[] }
export const trackingLog = () => get<Pulse>('meta', 'tracking-log')
export function trackingPulse(state: FeedPlan, now: number) {
  const log = trackingLog() ?? { since: now, last: now, gaps: [] }
  if (log.last !== now && log.last > now - 60000) return
  const pause = state.lastPause
  if (pause && pause.until >= log.last && pause.at <= now && !log.gaps.some((g) => g.from === pause.at))
    log.gaps.unshift({ from: pause.at, to: pause.until, reason: '公开服务限流或暂停' })
  if (now - log.last >= 5 * 60000)
    log.gaps.unshift({ from: log.last, to: now, reason: '采集心跳中断（服务停止、休眠或阻塞）' })
  if (state.detailsUntil && state.detailsUntil > now && !log.gaps.some((g) => g.to === state.detailsUntil))
    log.gaps.unshift({ from: now, to: state.detailsUntil, reason: '原帖读取失败，正在退避' })
  log.last = now
  log.gaps = log.gaps.filter((g) => g.to >= now - 90 * DAY).slice(0, 300)
  put('meta', 'tracking-log', log)
}
async function readRegistered(
  id: string,
  job: { handle: string; at: number },
  signal: AbortSignal,
  read: typeof readPublic,
) {
  const data = await read(postPath(id), signal)
  if (signal.aborted) return
  const measured = Date.now()
  const identity = resolveIdentity(data, id, job.handle, measured)
  const page = parseTimeline(
    { code: 200, results: [(data as { status: unknown }).status] },
    identity,
    measured,
    job.at,
    { tracked: true, active: true },
  )
  const row = page.posts[0] || page.accountPosts[0]
  if (!row || row.views == null) throw Error('无有效公开读数')
  ingest({ posts: [row] }, sourceName)
  remove('publication-check', id)
}
export async function refreshRegistered(uid: string, draftId: string, read = readPublic) {
  const d = user(uid).drafts.find((row) => row.id === draftId)
  const link = d?.url && parseLink(d.url)
  requireThat(d?.status === '已发布' && link, '请先登记本工作区的已发布链接')
  const at = snowflake(link.id)
  requireThat(Number.isFinite(at) && at <= Date.now(), '该编号无法用于公开读取，可通过导入文件补充')
  requireThat(!activePause(), '公开服务暂时限流，请稍后再试')
  const signal = AbortSignal.timeout(30000)
  await readRegistered(link.id, { handle: link.handle, at }, signal, read)
  requireThat(!signal.aborted, '公开读取超时，请稍后重试')
}
export async function checkPublications(signal: AbortSignal, read = readPublic, now = Date.now()) {
  const targets = new Map<string, { handle: string; at: number; due: number; priority: number }>()
  function enqueue(id: string, handle: string, known?: Post) {
    if (targets.has(id)) return
    const at = snowflake(id)
    if (!Number.isFinite(at) || at > now || at < now - 7 * DAY - 12 * HOUR) return
    const p = known ?? get<Post>('post', id)
    if (p && (!same(p.handle, handle) || p.at !== at)) return
    const plan = nextCheck(p, at, now)
    if (!plan || (publicationStatus(id)?.next ?? 0) > now) return
    targets.set(id, { handle, at, ...plan })
  }
  const owners = new Set<string>()
  for (const u of all<UserData>('user')) {
    const author = authorOf(u)
    if (
      author &&
      (u.me.browserOnly ? u.prefs.trackWorks : u.me.owner || u.prefs.autoRefresh || u.prefs.trackWorks)
    )
      owners.add(author.toLowerCase())
    for (const d of u.drafts) {
      if (d.status !== '已发布' || !d.url) continue
      const link = parseLink(d.url)
      if (link) for (const id of publicationIds(d)) enqueue(id, link.handle)
    }
  }
  if (owners.size)
    for (const { value } of db
      .prepare(
        `SELECT value FROM docs INDEXED BY post_author
    WHERE collection='post' AND lower(json_extract(value,'$.handle')) IN (SELECT value FROM json_each(?))
    AND json_extract(value,'$.at') >= ?`,
      )
      .iterate(JSON.stringify([...owners]), now - 7 * DAY - 12 * HOUR)) {
      const p: Post = JSON.parse(String(value))
      if (original(p) && (p.source === sourceName || p.source === 'X Search')) enqueue(p.id, p.handle, p)
    }
  const jobs = [...targets].sort(([, a], [, b]) => a.priority - b.priority || a.due - b.due)
  for (const [id, job] of jobs.slice(0, 6)) {
    if (signal.aborted || activePause()) return
    try {
      await readRegistered(id, job, signal, read)
    } catch (e) {
      if (signal.aborted) return
      const failures = (publicationStatus(id)?.failures || 0) + 1
      const retry = e instanceof FeedError ? e.retryAt || 0 : 0
      put('publication-check', id, {
        failures,
        next: Math.max(now + Math.min(360, 5 * 2 ** Math.min(failures - 1, 7)) * 60000, retry),
        message: e instanceof FeedError ? '公开读取暂时失败' : '未取得相符的公开原帖和有效读数',
      })
      const issues = get<PollIssue[]>('publication-issues', id) ?? []
      issues.unshift({
        from: now,
        to: publicationStatus(id)!.next,
        reason: retry ? '原帖读取限流' : '原帖读取或身份核对失败',
      })
      put('publication-issues', id, issues.slice(0, 24))
      if (retry) return
    }
  }
}
