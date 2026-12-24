import { DAY, HOUR, same } from './types.ts'
import type { Draft, Post, Workshop } from './types.ts'
import { original } from './analytics.ts'
import { authorOf } from './creator.ts'
import { locked } from './delivery.ts'
import { reading, windows } from './feedback.ts'
import type { ObservationWindow } from './feedback.ts'
import { similarity } from './originality.ts'

export const conversionFields = {
  impressions: '曝光',
  visits: '主页访问',
  clicks: '链接点击',
  follows: '新增关注',
  engagements: '互动总数',
  leads: '咨询',
  orders: '成交',
}
export type ResultKey = keyof typeof conversionFields
export type Conversion = Partial<Record<ResultKey, number>> & { handle: string; at: number }
export type PollIssue = { from: number; to: number; reason: string }
export type Tracking = {
  enabled: boolean
  since?: number
  gaps: PollIssue[]
  errors: Record<string, string>
  issues: Record<string, PollIssue[]>
}

export function mine(w: Pick<Workshop, 'posts' | 'me' | 'creator'>, now: number, days = 90) {
  const author = authorOf(w)
  return w.posts
    .filter(
      (p) => author && same(p.handle, author) && original(p) && p.at <= now && p.at >= now - days * DAY,
    )
    .sort((a, b) => b.at - a.at)
}
export function matchDrafts(p: Post, drafts: Draft[]) {
  return drafts
    .flatMap((d) => {
      if (d.url || d.status !== '草稿' || d.at > p.at + 60000 || locked(d.delivery)) return []
      const text = (d.parts?.[0]?.text || d.text).trim()
      const exact = text === p.text.trim()
      const score = exact
        ? 100
        : Math.min(99, similarity(text.slice(0, 2500), p.text.slice(0, 2500)).coverage)
      return score >= 55 ? [{ d, score, exact }] : []
    })
    .sort((a, b) => b.score - a.score || b.d.updated - a.d.updated)
}
export function publicationIds(d: Draft) {
  const first = d.url?.split('/').at(-1)
  return [
    ...new Set([...(first ? [first] : []), ...(d.publication?.sections || []), ...(d.delivery?.ids || [])]),
  ]
}
export function measurementGap(p: Post, window: ObservationWindow, now: number, tracking?: Tracking) {
  const target = p.at + window.hours * HOUR
  const end = target + window.tolerance * 60000
  if (target > now) return '未到时间'
  if (reading(p, window, now)) return ''
  if (p.unavailableAt && p.unavailableAt <= end) return '原帖不可用'
  if (end >= now) return tracking?.errors[p.id] || '等待观测'
  const issue =
    tracking?.issues[p.id]?.find((g) => g.from <= end && g.to >= target) ||
    tracking?.gaps.find((g) => g.from <= end && g.to >= target)
  if (issue) return issue.reason
  if (tracking?.since && tracking.since > end) return '追踪开始前已过期'
  if (p.history.length && p.history.every((s) => s.at > end)) return '首次读数过晚'
  return '窗口内无实测曝光'
}
export function coverage(posts: Post[], now: number) {
  return windows.map((w) => {
    const due = posts.filter((p) => p.at + w.hours * HOUR <= now)
    const measured = due.flatMap((p) => reading(p, w, now) ?? [])
    return {
      window: w,
      due: due.length,
      measured: measured.length,
      usable: measured.filter((s) => s.views > 0 && s.bookmarks != null && s.replies != null).length,
    }
  })
}
// Never postpone an observation window because earlier totals stopped changing.
export function nextCheck(p: Post | undefined, at: number, now: number) {
  if (at > now || now - at > 7 * DAY + 12 * HOUR || p?.unavailableAt) return
  if (!p || p.source === 'X Search') return { due: at, priority: 1 }
  for (const w of windows) {
    const target = at + w.hours * HOUR
    if (target <= now && now <= target + w.tolerance * 60000 && !reading(p, w, now))
      return { due: target, priority: 0 }
  }
  if (p.fetched > now - 5 * 60000 || now - at > 7 * DAY) return
  let flat = 0
  for (let i = p.history.length - 1; i > 0 && flat < 3; i--) {
    const a = p.history[i],
      b = p.history[i - 1]
    if (
      a.views !== b.views ||
      a.likes !== b.likes ||
      a.replies !== b.replies ||
      a.bookmarks !== b.bookmarks ||
      a.reposts !== b.reposts ||
      a.quotes !== b.quotes
    )
      break
    flat++
  }
  const age = (now - at) / HOUR
  const due = p.fetched + HOUR * (age < 6 ? 1 : age < 24 ? 3 : age < 72 ? 12 : 24) * 2 ** flat
  return due <= now ? { due, priority: 2 } : undefined
}
