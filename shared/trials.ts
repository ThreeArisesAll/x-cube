import { authorOf } from './creator.ts'
import { same } from './types.ts'
import type { Post, Workshop } from './types.ts'
import { median, original } from './analytics.ts'
import { daily, rate, reading } from './feedback.ts'
export const criteria = {
  bookmarks: '24 小时每千曝光收藏',
  replies: '24 小时每千曝光回复',
  views: '24 小时曝光',
  follows: '累计新增关注',
  clicks: '累计链接点击',
  leads: '累计咨询',
  orders: '累计成交',
}
export type Criterion = keyof typeof criteria
export type Arm = 'A' | 'B'
export type Trial = {
  id: string
  author: string
  title: string
  A: string
  B: string
  metric: Criterion
  factors: string
  minimum: number
  target: number
  note: string
  samples: Record<string, Arm | 'skip'>
  created: number
  updated: number
  decision?: {
    at: number
    verdict: string
    adopted: boolean
    lesson: string
    evidence: { id: string; arm: Arm; value: number | null }[]
  }
}
export function goalForTrial(m: Criterion) {
  return m === 'replies' ? 'replies' : m === 'orders' || m === 'leads' ? 'leads' : 'bookmarks'
}
type Space = Pick<Workshop, 'posts' | 'drafts' | 'me' | 'creator' | 'results'>
export function trialReport(w: Space, trial: Trial, now: number) {
  const roster = new Map<string, Arm>()
  const drafts = new Map(
    w.drafts.filter((d) => d.url && d.status === '已发布').map((d) => [d.url!.split('/').at(-1)!, d]),
  )
  for (const [id, d] of drafts) {
    if (d.brief?.trial === trial.id && d.brief.arm) roster.set(id, d.brief.arm)
  }
  for (const [id, arm] of Object.entries(trial.samples)) {
    if (arm === 'skip') roster.delete(id)
    else roster.set(id, arm)
  }
  const byId = new Map(w.posts.map((p) => [p.id, p]))
  const metric = trial.metric
  function result(p: Post) {
    if (!original(p) || p.at > now || !same(p.handle, trial.author) || !same(authorOf(w), trial.author))
      return null
    if (metric === 'views') return reading(p, daily, now)?.views ?? null
    if (metric === 'bookmarks' || metric === 'replies') return rate(reading(p, daily, now), metric)
    return (
      w.results?.[p.id]?.[metric] ??
      (metric === 'leads' ? drafts.get(p.id)?.review?.leads : undefined) ??
      null
    )
  }
  const evidence = Array.from(roster, ([id, arm]) => {
    const p = byId.get(id)
    return { id, arm, value: p ? result(p) : null }
  })
  function summary(arm: Arm) {
    const group = evidence.filter((e) => e.arm === arm)
    const values = group.flatMap((row) => row.value ?? [])
    return { n: values.length, total: group.length, median: values.length ? median(values) : null }
  }
  const A = summary('A'),
    B = summary('B')
  const sufficient = Math.min(A.n, B.n) >= trial.minimum
  const delta = A.median != null && B.median != null ? A.median - B.median : null
  const verdict =
    !sufficient || delta == null
      ? '证据不足'
      : delta > 0 && delta >= trial.target
        ? '支持假设'
        : delta < 0
          ? '结果相反'
          : '未见目标提升'
  return { A, B, delta, verdict, evidence, sufficient }
}
