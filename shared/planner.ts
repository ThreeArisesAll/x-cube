import type { Draft, Workshop } from './types.ts'
import { DAY } from './types.ts'
import { publishedPost } from './creator.ts'
import { ideaStages } from './ideas.ts'
import type { Idea } from './ideas.ts'

export const columns = [...ideaStages, '写作中', '待发布', '已发布', '待复盘'] as const
export type Stage = (typeof columns)[number]
export type PlanItem = {
  id: string
  title: string
  stage: Stage
  at?: number
  idea?: Idea
  draft?: Draft
}
export function planItems(w: Pick<Workshop, 'drafts' | 'ideas' | 'posts'>, now: number): PlanItem[] {
  const rows: PlanItem[] = []
  const active = w.drafts.filter((d) => d.status !== '归档')
  const linked = new Set(active.map((d) => d.brief?.ideaId))
  const chosen = new Set(
    active.filter((d) => d.selected || d.url || d.scheduled || d.ready).map((d) => d.group),
  )
  for (const i of w.ideas || []) {
    if (i.kind === '选题' && !linked.has(i.id))
      rows.push({ id: i.id, title: i.title, stage: i.stage, at: i.due, idea: i })
  }
  for (const d of active) {
    if (chosen.has(d.group) && !d.selected && !d.url && !d.scheduled && !d.ready) continue
    const published = d.status === '已发布'
    const at = published
      ? publishedPost(d, w.posts)?.at || d.publication?.registered || d.updated
      : d.scheduled || d.planned
    const stage = published
      ? !d.review && now - at! >= DAY
        ? '待复盘'
        : '已发布'
      : d.ready || d.scheduled
        ? '待发布'
        : '写作中'
    rows.push({ id: d.id, title: d.brief?.topic || d.text.slice(0, 70), stage, at, draft: d })
  }
  return rows.sort((a, b) => (a.at || Infinity) - (b.at || Infinity))
}
export const dayStamp = (d: Date) =>
  [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join(
    '-',
  )
export function monthDays(month: Date) {
  const y = month.getFullYear(),
    m = month.getMonth()
  const offset = (new Date(y, m, 1).getDay() + 6) % 7
  const count = Math.ceil((offset + new Date(y, m + 1, 0).getDate()) / 7) * 7
  return Array.from({ length: count }, (_, i) => new Date(y, m, i - offset + 1, 12))
}
