import { diceCoefficient } from 'dice-coefficient'
import { DAY, same } from './types.ts'
import type { Post } from './types.ts'

const clean = (s: string | undefined) =>
  (s || '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/https?:\/\/\S+/g, '')
    .replace(/[\s\p{P}\p{Symbol}]/gu, '')
function closeText(a: string, b: string, minimum: number, threshold: number) {
  if (!a || !b) return false
  if (a === b) return true
  const small = Math.min(a.length, b.length),
    large = Math.max(a.length, b.length)
  return (
    small >= minimum && (2 * small) / (small + large) >= threshold && diceCoefficient(a, b) >= threshold
  )
}
export function distinctArticles(rows: Post[], corpus: Post[], score: (p: Post) => number) {
  const cleanTitle = new Map<string, string>(),
    bodies = new Map<string, string>()
  for (const p of corpus) {
    if (p.form !== '长文') continue
    if (p.title) cleanTitle.set(p.id, clean(p.title))
    if (p.article) bodies.set(p.id, clean(p.article))
  }
  const sameText = (p: Post, q: Post) => {
    const a = bodies.get(p.id),
      b = bodies.get(q.id)
    return !!a && !!b && Math.min(a.length, b.length) >= 200 && closeText(a, b, 200, 0.9)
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
        const sameTitle = closeText(cleanTitle.get(p.id) || '', cleanTitle.get(q.id) || '', 8, 0.86)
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
