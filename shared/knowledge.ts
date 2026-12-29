import { goals, type Goal } from './creator.ts'
import { relatedWords } from './radar.ts'
import { factTokens } from './originality.ts'
import type { Draft } from './types.ts'

export const layers = { material: '素材库', insight: '认知库', voice: '表达库', review: '复盘库' } as const
export type Layer = keyof typeof layers
export const statuses = {
  pending: '待确认',
  active: '已确认',
  paused: '已停用',
  archived: '已归档',
} as const
export type Status = keyof typeof statuses
export const roles = ['个人笔记', '本人实测', '外部资料', '他人观点', '读者提问', '模拟示例'] as const
export type Reference = { id: string; version: number }
export type Trace = {
  stamp: string
  sourceId?: string
  label: string
  quote: string
  links?: string[]
  title?: string
  draft?: string
  idea?: string
  trial?: string
  account?: string
  samples?: { draft: string; before: string; after: string }[]
}
export type KnowledgeInput = {
  layer: Layer
  title: string
  body: string
  topic: string
  scope: string
  limits: string
  role: (typeof roles)[number]
  by: string
  date: string
  until: string
  question?: string
  links: string[]
  goal?: Goal
  evidence: Reference[]
}
export type Entry = KnowledgeInput &
  Reference & {
    updated: number
    status: Status
    reason: string
    trace?: Trace
  }
export type KnowledgeItem = Entry & {
  warnings: string[]
  latest?: Trace
  blocked?: string
  conflicts?: string[]
}
export const blankKnowledge = (layer: Layer): KnowledgeInput => ({
  layer,
  title: '',
  body: '',
  topic: '',
  scope: '',
  limits: '',
  role: '个人笔记',
  by: '',
  date: '',
  until: '',
  links: [],
  evidence: [],
})
export function entryPath(id: string) {
  return '/studio?tab=knowledge&entry=' + encodeURIComponent(id)
}
export const refOf = ({ id, version }: Reference) => ({ id, version })
export function ready(item: KnowledgeItem) {
  return item.status === 'active' && !item.warnings.length
}
export function unavailableReviews(items: KnowledgeItem[]) {
  return new Set(
    items
      .filter(
        (item) =>
          item.layer === 'review' &&
          (item.warnings.length || item.status === 'paused' || item.status === 'archived'),
      )
      .map((item) => item.id),
  )
}
export const maxSelections = 8
export const maxContext = 12000

export function citedEntries(items: KnowledgeItem[], references: Reference[], goal?: Goal) {
  return references.map((ref) => {
    const item = items.find((i) => i.id === ref.id)
    const current =
      item && item.version === ref.version && ready(item) && (!item.goal || item.goal === goal)
    const usable = current ? item : undefined
    const facts =
      usable?.layer === 'material' && !['模拟示例', '读者提问', '他人观点'].includes(usable.role)
        ? factTokens([usable.body, ...usable.links].join('\n'))
        : undefined
    return { ref, item: usable, facts }
  })
}

export function excerptLines(source: string) {
  const lines = source
    .split(/\n+|(?<=[。！？])(?=[^」”’）])/u)
    .map((line) => line.trim())
    .filter((line) => line.length >= 5)
  const selected = new Set<string>()
  for (const line of lines) {
    if (
      /[「“"].{3,}?[」”"]|\d|实测|实际|原话|根据|显示|记录|结果|发现|认为|需要|必须|限制|只有|如果/u.test(
        line,
      )
    )
      selected.add(line)
    if (selected.size >= 8) break
  }
  return [...(selected.size ? selected : new Set(lines.slice(0, 3)))]
}

export function writingDetails(draft: Draft) {
  const notes = draft.brief?.details || ''
  const parts = notes.split(/\n(?=实测：|判断和限制：|问题：)/)
  const part = (label: string) =>
    parts
      .find((s) => s.startsWith(label))
      ?.slice(label.length)
      .trim()
  return { measure: part('实测：'), claim: part('判断和限制：'), question: part('问题：') }
}

export function needsRevisionReason(item: KnowledgeItem, input: KnowledgeInput) {
  return (
    !!item.latest ||
    (item.layer === 'insight' &&
      item.version > 0 &&
      !!item.body &&
      (item.body !== input.body.trim() ||
        item.scope !== input.scope.trim() ||
        item.limits !== input.limits.trim() ||
        item.goal !== input.goal ||
        item.evidence.length !== input.evidence.length ||
        item.evidence.some((r) => !input.evidence.some((v) => v.id === r.id && v.version === r.version))))
  )
}

export function knowledgeText(item: KnowledgeInput) {
  return [
    '【' + layers[item.layer] + ' · ' + item.title + '】',
    item.title !== item.body && item.body,
    item.layer === 'material' && [item.role, item.by, item.date].filter(Boolean).join(' · '),
    item.scope && '适用范围：' + item.scope,
    item.limits && '限制或反例：' + item.limits,
    item.question && '尚待核实的问题：' + item.question,
    item.goal && '适用目标：' + goals[item.goal],
    item.until && '有效至：' + item.until,
    ...item.links,
  ]
    .filter(Boolean)
    .join('\n')
}

export function knowledgeContext(items: KnowledgeInput[]) {
  return items.map(knowledgeText).join('\n\n')
}

export function matchKnowledge(
  items: KnowledgeItem[],
  query: string,
  goal?: Goal,
  ideaId?: string,
  pending = false,
) {
  const text = query.trim().toLowerCase().slice(0, 1600)
  const keywords = relatedWords(text).slice(0, 64)
  return items
    .flatMap((item) => {
      if (
        (pending ? item.status !== 'pending' || !!item.warnings.length : !ready(item)) ||
        (goal && item.goal && goal !== item.goal)
      )
        return []
      const title = (item.title + ' ' + item.topic).toLowerCase()
      const content = [title, item.body, item.scope, item.question, item.by, ...item.links]
        .join(' ')
        .toLowerCase()
      const matches = keywords.filter((k) => content.includes(k))
      const direct =
        ideaId && (item.trace?.idea === ideaId || item.evidence.some((e) => e.id === 'idea:' + ideaId))
      const exact = text && content.includes(text)
      const rank =
        (direct ? 100 : 0) + (exact ? 40 : 0) + matches.reduce((n, k) => n + (title.includes(k) ? 4 : 1), 0)
      const reason = direct
        ? '来自当前选题'
        : matches.length
          ? matches.slice(0, 3).join(' · ')
          : exact
            ? text.slice(0, 32)
            : item.layer === 'voice' && !item.topic
              ? '常用表达'
              : goal && item.goal === goal && !item.topic
                ? '相同目标'
                : ''
      return [{ item, rank, reason }]
    })
    .sort((a, b) => b.rank - a.rank || b.item.updated - a.item.updated)
}

export function recommendations(
  items: KnowledgeItem[],
  query: string,
  goal: Goal,
  ideaId?: string,
  selected: Reference[] = [],
  origins: Reference[] = [],
) {
  const picked = new Set(selected.map((r) => r.id))
  const chosen = items.filter(
    (i) =>
      ready(i) &&
      (!i.goal || i.goal === goal) &&
      selected.some((r) => r.id === i.id && r.version === i.version),
  )
  const supports = new Set(chosen.flatMap((i) => i.evidence.map((e) => e.id)))
  const words = [query, ...chosen.map((i) => [i.topic, i.title].join(' '))].filter(Boolean).join(' ')
  const hits = matchKnowledge(items, words, goal, ideaId)
    .filter((h) => !picked.has(h.item.id))
    .map((h) => {
      if (origins.some((r) => r.id === h.item.id && r.version === h.item.version))
        return { ...h, reason: '本次选题的依据', rank: h.rank + 250 }
      if (supports.has(h.item.id)) return { ...h, reason: '已选判断的依据', rank: h.rank + 200 }
      if (h.item.evidence.some((e) => picked.has(e.id)))
        return { ...h, reason: '引用了所选素材', rank: h.rank + 100 }
      return h
    })
    .filter((h) => h.reason)
    .sort((a, b) => b.rank - a.rank)
  const first = new Map<Layer, (typeof hits)[number]>()
  for (const hit of hits) if (!first.has(hit.item.layer)) first.set(hit.item.layer, hit)
  return [...new Set([...first.values(), ...hits])].slice(0, maxSelections)
}

export function flagOpposingClaims(items: KnowledgeItem[]) {
  const positive = new Map<string, KnowledgeItem[]>()
  const text = (i: KnowledgeItem) => i.body.replace(/[\s。！？.!?，,]/gu, '')
  const claims = items.filter((i) => i.layer === 'insight' && ready(i))
  for (const claim of claims) {
    const key = text(claim)
    if (key.length >= 5) positive.set(key, [...(positive.get(key) || []), claim])
  }
  for (const claim of claims) {
    const key = text(claim)
    const inverse = key.replace(
      /不(?=建议|适合|允许|应|能|可|是|需要|必|支持|推荐|值得)|无需|没有/u,
      (s) => (s === '无需' ? '需要' : s === '没有' ? '有' : ''),
    )
    if (inverse === key) continue
    for (const other of positive.get(inverse) || []) {
      if (other.scope !== claim.scope || (other.goal && claim.goal && other.goal !== claim.goal)) continue
      for (const [a, b] of [
        [claim, other],
        [other, claim],
      ]) {
        if (!a.conflicts) {
          a.conflicts = []
          a.warnings.push('存在相反判断，请区分适用范围或停用一条')
        }
        a.conflicts.push(b.id)
      }
    }
  }
}
