import { mentionsMe } from './readers.ts'
import { same, HOUR } from './types.ts'
import type { Post, Workshop } from './types.ts'
import { original, pace } from './analytics.ts'
import { promotional } from './radar.ts'
import { authorOf } from './creator.ts'
import { keywords, mentionsTopic } from './ideas.ts'

export type Conversation = {
  id: string
  handle: string
  state: '待回复' | '待跟进' | '已回复' | '忽略'
  note: string
  reply?: string
  next?: number
  updated: number
  repliedAt?: number
  outcome?: string
  credit?: { post: string; stage: '咨询' | '成交' }
}
export type Opportunity = {
  post: Post
  reason: string
  score: number
  direct: boolean
}
export function interactions(
  w: Pick<Workshop, 'me' | 'creator' | 'dataAt' | 'watched' | 'conversations'>,
  recent: Post[],
  saved: Post[],
) {
  const who = authorOf(w)
  const tracks = keywords(w.creator?.pillars).slice(0, 24)
  const watching = new Set(w.watched.map((s) => s.toLowerCase()))
  const rows: Opportunity[] = []
  const explicit = new Set(saved.map((p) => p.id))
  const seen = new Set<string>()
  for (const p of [...saved, ...recent]) {
    if (seen.has(p.id) || same(p.handle, who) || p.type === '转发') continue
    seen.add(p.id)
    const kept = explicit.has(p.id)
    if (!kept && (p.unavailableAt || promotional(p))) continue
    const direct = !!mentionsMe(p, who)
    const watched = watching.has(p.handle.toLowerCase())
    const age = (w.dataAt - p.at) / HOUR
    if (!kept && !direct && (!original(p) || age > 24)) continue
    const field = tracks.find((k) => mentionsTopic(p, k))
    const speed = pace(p, w.dataAt)
    const rising = speed && !speed.estimated ? speed.value : 0
    if (!kept && !direct && !watched && !field && rising < 100 && (p.replies || 0) < 5) continue
    const score =
      (direct ? 1000 : 0) +
      (watched ? 80 : 0) +
      (field ? 40 : 0) +
      Math.max(0, 24 - age) * 2 +
      Math.log1p(Math.max(0, rising)) * 2 +
      Math.log1p(p.replies || 0)
    const reason = [
      direct ? '提及或回应我' : '',
      watched ? '正在观察' : '',
      field ? '匹配「' + field + '」' : '',
      rising > 0 ? '每小时增加 ' + rising + ' 次曝光' : '',
      age >= 0 && age < 2 ? '刚发布' : '',
    ]
      .filter(Boolean)
      .join(' · ')
    rows.push({ post: p, reason: reason || (kept ? '已记录' : '讨论活跃'), score, direct })
  }
  const sorted = rows.sort((a, b) => b.score - a.score || b.post.at - a.post.at)
  const counts = new Map<string, number>()
  const kept = sorted.filter((s) => explicit.has(s.post.id))
  const offers = sorted
    .filter((s) => {
      if (explicit.has(s.post.id)) return false
      const h = s.post.handle.toLowerCase(),
        n = counts.get(h) || 0
      counts.set(h, n + 1)
      return s.direct || n < 3
    })
    .slice(0, 80)
  return [...kept, ...offers].map((s) => ({
    ...s,
    post: { ...s.post, article: undefined, history: [], text: s.post.text.slice(0, 1600) },
  }))
}
