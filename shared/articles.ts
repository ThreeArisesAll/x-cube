import { diceCoefficient } from 'dice-coefficient'
import { bigram } from 'n-gram'
import { DAY, same } from './types.ts'
import type { Post } from './types.ts'

const clean = (s: string | undefined) =>
  (s || '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/https?:\/\/\S+/g, '')
    .replace(/[\s\p{P}\p{Symbol}]/gu, '')
function closeTitle(a: string, b: string) {
  if (!a || !b) return false
  if (a === b) return true
  const small = Math.min(a.length, b.length),
    large = Math.max(a.length, b.length)
  return small >= 8 && (2 * small) / (small + large) >= 0.86 && diceCoefficient(a, b) >= 0.86
}
export const sameHeadline = (a: string, b: string) => closeTitle(clean(a), clean(b))

type Body = { text: string; counts?: Map<string, number> }
// dice-coefficient scans the other array for every bigram. Reuse the same
// tokenizer, but count repeated pairs once per long body in each ranking.
function countsOf(body: Body) {
  if (body.counts) return body.counts
  const counts = new Map<string, number>()
  for (const pair of bigram(body.text)) counts.set(pair, (counts.get(pair) ?? 0) + 1)
  return (body.counts = counts)
}
function closeBody(a: Body, b: Body) {
  if (a.text === b.text) return true
  const total = a.text.length + b.text.length - 2
  const small = a.text.length <= b.text.length ? a : b
  let remaining = small.text.length - 1
  if ((2 * remaining) / total < 0.9) return false
  const other = countsOf(small === a ? b : a)
  let hits = 0
  for (const [pair, count] of countsOf(small)) {
    hits += Math.min(count, other.get(pair) ?? 0)
    remaining -= count
    if ((2 * (hits + remaining)) / total < 0.9) return false
  }
  return (2 * hits) / total >= 0.9
}
export function distinctArticles(rows: Post[], corpus: Post[], score: (p: Post) => number) {
  const cleanTitle = new Map<string, string>(),
    bodies = new Map<string, Body>()
  for (const p of corpus) {
    if (p.form !== '长文') continue
    if (p.title) cleanTitle.set(p.id, clean(p.title))
    if (p.article) {
      const text = clean(p.article)
      if (text.length >= 200) bodies.set(p.id, { text })
    }
  }
  const sameText = (p: Post, q: Post) => {
    const a = bodies.get(p.id),
      b = bodies.get(q.id)
    return !!a && !!b && closeBody(a, b)
  }
  const full = corpus.filter((p) => bodies.has(p.id))
  const unique = rows.filter(
    (p) => !p.article || !full.some((q) => !same(q.handle, p.handle) && q.at < p.at && sameText(q, p)),
  )
  const kept = new Set<string>()
  for (const group of Object.values(Object.groupBy(unique, (p) => p.handle.toLowerCase()))) {
    if (!group?.length) continue
    if (group.length === 1) {
      kept.add(group[0].id)
      continue
    }
    const similar = new Map<string, Set<string>>()
    const link = (a: string, b: string) => {
      const neighbours = similar.get(a) ?? new Set<string>()
      neighbours.add(b)
      similar.set(a, neighbours)
    }
    group.sort((a, b) => a.at - b.at)
    for (let i = 0; i < group.length; i++) {
      const p = group[i]
      for (let j = i + 1; j < group.length; j++) {
        const q = group[j]
        if (q.at - p.at >= 7 * DAY) break
        const sameTitle = closeTitle(cleanTitle.get(p.id) || '', cleanTitle.get(q.id) || '')
        const sameSummary = !p.title && !q.title && !!p.text && clean(p.text) === clean(q.text)
        if (!sameTitle && !sameSummary && !sameText(p, q)) continue
        link(p.id, q.id)
        link(q.id, p.id)
      }
    }
    for (const p of group) if (!similar.has(p.id)) kept.add(p.id)
    const ordered = group
      .filter((p) => similar.has(p.id))
      .map((p) => ({ p, score: score(p) }))
      .sort(
        (a, b) =>
          b.score - a.score ||
          (b.p.bookmarks ?? 0) - (a.p.bookmarks ?? 0) ||
          (b.p.views ?? 0) - (a.p.views ?? 0) ||
          a.p.at - b.p.at ||
          a.p.id.localeCompare(b.p.id),
      )
    for (const { p } of ordered) {
      if (![...similar.get(p.id)!].some((id) => kept.has(id))) kept.add(p.id)
    }
  }
  return rows.filter((p) => kept.has(p.id))
}
