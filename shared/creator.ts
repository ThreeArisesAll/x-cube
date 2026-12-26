import type { Draft, Post, Workshop } from './types.ts'
import { same } from './types.ts'
import { classify, median } from './analytics.ts'

export const goals = { bookmarks: '收藏', replies: '讨论', leads: '咨询' } as const
export type Goal = keyof typeof goals
export function goalFor(value?: string | null): Goal {
  return value === 'leads' || value === 'replies' ? value : 'bookmarks'
}
export type Voice = {
  at: number
  count: number
  sourceIds: string[]
  postSummary?: string
  summary: string
}
export type Creator = {
  habits?: import('./habits.ts').Habit[]
  publicHandle: string
  positioning: string
  audience: string
  pillars: string
  tone: string
  rules: string
  avoid: string
  examples: string[]
  usePosts: boolean
  version: number
  learned?: Voice
}
export const emptyCreator: Creator = {
  publicHandle: '',
  positioning: '',
  audience: '',
  pillars: '',
  tone: '',
  rules: '',
  avoid: '',
  examples: [],
  usePosts: true,
  version: 0,
}
export type Brief = {
  ideaId?: string
  goal: Goal
  topic?: string
  angle?: string
  reason?: string
  structure?: string
  formula?: string
  details?: string
  references?: string[]
  profileVersion?: number
  experiment?: string
  trial?: string
  arm?: import('./trials').Arm
}
export type Published = {
  handle: string
  registered: number
  sections?: string[]
  firstSection?: string
  text: string
  // This is the submitted copy. Public observations are kept separately.
  observed?: { text: string; at: number; source: string }
}
export function authorOf(w: Pick<Workshop, 'me' | 'creator'>) {
  return w.me.browserOnly ? w.creator?.publicHandle || '' : w.me.handle
}
export function ownExamples(posts: Post[], handle: string, creator?: Creator) {
  if (!handle || creator?.usePosts === false) return []
  const chosen = creator?.examples || []
  return posts
    .filter(
      (p) =>
        same(p.handle, handle) &&
        p.type === '原创' &&
        !p.unavailableAt &&
        p.text.trim() &&
        p.source !== 'X Search',
    )
    .sort((a, b) => {
      const x = chosen.indexOf(a.id),
        y = chosen.indexOf(b.id)
      if (x >= 0 || y >= 0) return (x < 0 ? Infinity : x) - (y < 0 ? Infinity : y)
      return (b.bookmarks ?? 0) - (a.bookmarks ?? 0) || (b.views ?? 0) - (a.views ?? 0) || b.at - a.at
    })
}
export function deriveVoice(posts: Post[], drafts: Draft[], at: number): Voice {
  const sample = posts.slice(0, 60)
  const labels = sample.map((p) => classify(p))
  const top = (axis: 'opening' | 'structure' | 'closing') => {
    const counts = new Map<string, number>()
    for (const l of labels) if (l[axis] !== '未识别') counts.set(l[axis], (counts.get(l[axis]) || 0) + 1)
    return Array.from(counts)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 2)
      .map(([s, n]) => s + '（' + n + '）')
      .join('、')
  }
  const summary = []
  if (sample.length) {
    summary.push(
      '正文长度中位数 ' +
        median(sample.map((p) => Array.from(p.text).length)) +
        ' 字，段落中位数 ' +
        median(sample.map((p) => p.text.split(/\n+/).length)) +
        ' 段。',
    )
    for (const [axis, name] of [
      ['opening', '开头'],
      ['structure', '结构'],
      ['closing', '收尾'],
    ] as const) {
      const row = top(axis)
      if (row) summary.push(name + '常用' + row + '。')
    }
  }
  // Summarize repeat editing choices without forwarding private draft text.
  const postSummary = summary.join('\n')
  const edits = drafts
    .filter((d) => d.versions?.length && d.status !== '归档' && !d.edits?.some((e) => e.kind !== 'manual'))
    .slice(0, 80)
  if (edits.length >= 3) {
    const changes = edits.map((d) => ({ before: d.firstText || d.versions!.at(-1)!, after: d.text }))
    for (const [label, fn] of [
      ['缩短正文', (s: string) => s.length],
      ['减少感叹号', (s: string) => s.match(/[!！]/g)?.length || 0],
      ['减少表情', (s: string) => s.match(/\p{Extended_Pictographic}/gu)?.length || 0],
      ['增加分段', (s: string) => -s.split(/\n+/).length],
    ] as const) {
      const n = changes.filter((c) => fn(c.before) > fn(c.after)).length
      if (n >= 3 && n / changes.length >= 0.6)
        summary.push('最近 ' + changes.length + ' 次改稿中有 ' + n + ' 次' + label + '。')
    }
  }
  return {
    at,
    count: sample.length,
    sourceIds: sample.map((p) => p.id),
    summary: summary.join('\n'),
    postSummary,
  }
}
export const publishedPost = (draft: Draft, posts: Post[]) =>
  draft.url
    ? posts.find((p) => draft.url!.endsWith('/' + p.id) && same(draft.url!.split('/')[3], p.handle))
    : undefined
