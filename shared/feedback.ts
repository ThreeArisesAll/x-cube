import { HOUR, DAY, same } from './types.ts'
import type { Draft, Post, Sample, Workshop } from './types.ts'
import { classify, median, original } from './analytics.ts'
import { publishedPost, authorOf } from './creator.ts'
import type { Goal } from './creator.ts'
import { topicOf } from './radar.ts'

export const windows = [
  { hours: 1, tolerance: 15, label: '1 小时' },
  { hours: 6, tolerance: 45, label: '6 小时' },
  { hours: 24, tolerance: 120, label: '24 小时' },
  { hours: 168, tolerance: 720, label: '7 天' },
] as const
export type ObservationWindow = (typeof windows)[number]
export const daily = windows[2]
export function reading(post: Post, window: ObservationWindow, now: number): Sample | undefined {
  const target = post.at + window.hours * HOUR
  if (target > now) return
  let chosen: Sample | undefined
  let closest = window.tolerance * 60000
  for (const s of post.history) {
    if (s.at > now || s.at < post.at || s.views == null) continue
    const diff = Math.abs(s.at - target)
    if (diff <= closest) {
      closest = diff
      chosen = s
    }
  }
  return chosen
}
export function rate(s: Sample | undefined, goal: Goal) {
  if (!s || !s.views || goal === 'leads') return null
  const total = s[goal]
  return total == null ? null : (1000 * total) / s.views
}
export function goalReading(
  draft: Draft,
  post: Post | undefined,
  results: Workshop['results'],
  now: number,
) {
  const goal = draft.brief?.goal || 'bookmarks'
  const item = post && draft.publication && same(post.handle, draft.publication.handle) ? post : undefined
  if (goal === 'leads')
    return { label: '累计咨询', value: (item && results?.[item.id]?.leads) ?? draft.review?.leads }
  return {
    label: goal === 'replies' ? '24 小时每千曝光回复' : '24 小时每千曝光收藏',
    value: rate(item && reading(item, daily, now), goal),
  }
}
export function baseline(p: Post, posts: Post[], goal: Goal, window: ObservationWindow, now: number) {
  const samples = posts.flatMap((peer) => {
    if (
      !same(peer.handle, p.handle) ||
      peer.id === p.id ||
      peer.at >= p.at ||
      p.at - peer.at > 90 * DAY ||
      !original(peer) ||
      peer.form !== p.form ||
      peer.type !== p.type
    )
      return []
    const result = rate(reading(peer, window, Math.min(now, p.at)), goal)
    return result == null ? [] : [{ peer, result }]
  })
  const sameTopic = samples.filter((s) => topicOf(s.peer) === topicOf(p))
  const similar = sameTopic.length >= 3 ? sameTopic : samples
  const values = similar.map((s) => s.result)
  return {
    n: values.length,
    sameTopic: similar === sameTopic,
    median: values.length >= 3 ? median(values) : null,
  }
}

type Axis = '开头' | '结构' | '选题' | '时段' | '形式' | '角度'
export type Finding = {
  axis: Axis
  label: string
  median: number
  n: number
  other: number
  otherN: number
  examples: { id: string; url: string }[]
}
export type HistoryView = Pick<Workshop, 'drafts' | 'posts' | 'me' | 'creator' | 'results'>
export function citationReport(w: HistoryView, id: string, now: number) {
  const author = authorOf(w)
  const posts = new Map(w.posts.map((p) => [p.id, p]))
  const groups = new Map<
    string,
    { owner: string; version: number; label: string; total: number; values: number[] }
  >()
  const seen = new Set<string>()
  const works = w.drafts.flatMap<{
    draft: Draft
    version: number
    reading?: ReturnType<typeof goalReading>
  }>((d) => {
    const ref = d.citations?.find((r) => r.id === id)
    if (!ref) return []
    const urlId = d.url?.split('/').at(-1)
    const owner = d.publication?.handle
    if (d.status !== '已发布' || !urlId || !owner || (author && !same(owner, author)) || seen.has(urlId))
      return [{ draft: d, version: ref.version, reading: undefined }]
    seen.add(urlId)
    const reading = goalReading(d, posts.get(urlId), w.results, now)
    const key = [owner.toLowerCase(), ref.version, reading.label].join('/')
    const group = groups.get(key) || {
      owner,
      version: ref.version,
      label: reading.label,
      total: 0,
      values: [] as number[],
    }
    group.total++
    if (reading.value != null) group.values.push(reading.value)
    groups.set(key, group)
    return [{ draft: d, version: ref.version, reading }]
  })
  const summaries = [...groups.values()].map(({ owner, version, label, total, values }) => ({
    owner,
    version,
    label,
    total,
    measured: values.length,
    median: values.length >= 3 ? median(values) : null,
  }))
  return { works, summaries }
}
// Compare mutually exclusive groups within one author, goal, and observation window.
export function performanceReview(w: HistoryView, goal: Goal, now: number) {
  const handle = authorOf(w)
  const receipts = new Map(
    w.drafts.flatMap((d) => (d.url && d.status !== '归档' ? [[d.url.split('/').at(-1)!, d] as const] : [])),
  )
  const eligible = w.posts.filter(
    (p) => handle && same(p.handle, handle) && original(p) && p.at <= now - DAY && p.at >= now - 90 * DAY,
  )
  const measured = eligible.flatMap((p) => {
    const draft = receipts.get(p.id)
    const leads =
      w.results?.[p.id]?.leads ?? (draft?.brief?.goal === 'leads' ? draft.review?.leads : undefined)
    const value = goal === 'leads' ? leads : rate(reading(p, daily, now), goal)
    if (value == null) return []
    const hours = new Date(p.at + 8 * HOUR).getUTCHours()
    const first = Math.floor(hours / 6) * 6
    const labels = classify(p)
    const dims: Record<Axis, string> = {
      开头: labels.opening,
      结构: labels.structure,
      选题: draft?.brief?.topic || topicOf(p),
      时段: String(first).padStart(2, '0') + '–' + String(first + 6).padStart(2, '0') + ' 时',
      形式: p.form,
      角度: draft?.brief?.angle || '',
    }
    return [{ p, value, dims }]
  })
  const findings: Finding[] = []
  for (const axis of ['开头', '结构', '选题', '时段', '形式', '角度'] as const) {
    const rows = measured.filter((r) => r.dims[axis] && r.dims[axis] !== '未识别')
    for (const [label, g] of Object.entries(Object.groupBy(rows, (r) => r.dims[axis]))) {
      if (!g || g.length < 3 || rows.length - g.length < 3) continue
      const other = rows.filter((r) => r.dims[axis] !== label).map((r) => r.value)
      findings.push({
        axis,
        label,
        n: g.length,
        median: median(g.map((r) => r.value)),
        otherN: other.length,
        other: median(other),
        examples: g
          .slice()
          .sort((a, b) => b.value - a.value)
          .slice(0, 3)
          .map(({ p }) => ({ id: p.id, url: p.url })),
      })
    }
  }
  findings.sort((a, b) => b.median - b.other - (a.median - a.other) || b.n - a.n)
  return { eligible: eligible.length, measured: measured.length, findings }
}
export function nextExperiment(f: Finding) {
  if (f.axis === '时段') return '安排一篇在北京时间 ' + f.label + ' 发布，保留其他条件作对照。'
  return '下次试试' + f.axis + '「' + f.label + '」，保持其他条件尽量相同。'
}
export function writingHint(w: HistoryView, goal: Goal, now: number) {
  if (!authorOf(w)) return
  const f = performanceReview(w, goal, now).findings.find(
    (f) => f.median > f.other && ['开头', '结构', '角度'].includes(f.axis),
  )
  return f ? nextExperiment(f) : undefined
}
export function scorecard(d: Draft, posts: Post[], now: number) {
  const post = publishedPost(d, posts)
  const goal = d.brief?.goal || 'bookmarks'
  const milestones = windows.map((window) => {
    const sample = post && reading(post, window, now)
    const due = post ? post.at + window.hours * HOUR : null
    const pending = due !== null && now <= due + window.tolerance * 60000
    const actual = rate(sample, goal)
    const comparison = post && actual != null ? baseline(post, posts, goal, window, now) : null
    return { window, sample, pending, actual, comparison, due }
  })
  return { post, goal, milestones }
}
