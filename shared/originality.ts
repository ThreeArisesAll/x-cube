import type { Draft, Post, Workshop } from './types.ts'
import { same } from './types.ts'
import { authorOf } from './creator.ts'
import { topicOf } from './radar.ts'

const clean = (s: string) =>
  Array.from(
    s
      .normalize('NFKC')
      .toLowerCase()
      .replace(/https?:\/\/[^\s，。！？]+|@\w+/gi, '')
      .replace(/[^\p{L}\p{N}]/gu, ''),
  )
function grams(chars: string[], size: number) {
  const chunks = new Set<string>()
  for (let i = 0; i <= chars.length - size; i++) chunks.add(chars.slice(i, i + size).join(''))
  return chunks
}
// Asymmetric coverage catches a short excerpt pasted from a much longer article.
function overlap(chars: string[], reference: string) {
  const src = clean(reference)
  const length = chars.length
  const size = chars.some((c) => /\p{Script=Han}/u.test(c)) ? 6 : 14
  if (length < size || src.length < size) return { coverage: 0, excerpt: '', high: false }
  const index = grams(src, size)
  let end = 0,
    covered = 0,
    start = 0,
    best = ''
  for (let i = 0; i + size <= length; i++) {
    if (!index.has(chars.slice(i, i + size).join(''))) continue
    if (i + size !== end + 1) start = i
    covered += i + size - Math.max(i, end)
    end = i + size
    if (end - start > best.length && best.length < 90) best = chars.slice(start, end).join('')
  }
  const coverage = Math.round((100 * covered) / length)
  return { coverage, excerpt: best, high: coverage >= 65 || best.length >= size * 4 }
}
export const similarity = (text: string, reference: string) => overlap(clean(text), reference)
export const factTokens = (text: string) =>
  new Set(text.match(/https?:\/\/[^\s，。！？]+|\d+(?:[.,]\d+)*(?:%|％|万|亿|元|小时|天)?/g) || [])
export function reviewOriginality(d: Draft, w: Pick<Workshop, 'me' | 'creator' | 'posts'>) {
  const handle = authorOf(w)
  const references = new Set([d.source, ...(d.brief?.references || [])].filter(Boolean))
  const chars = clean(d.text)
  const selected = w.posts.filter((p) => references.has(p.id))
  const previous = w.posts
    .filter(
      (p) =>
        same(p.handle, handle) &&
        p.type === '原创' &&
        !p.unavailableAt &&
        p.source !== 'X Search' &&
        !references.has(p.id) &&
        !d.url?.endsWith('/' + p.id),
    )
    .sort((a, b) => b.at - a.at)
    .slice(0, 200)
  const hits = [...selected, ...previous]
    .flatMap((p) => {
      const o = overlap(chars, p.text.slice(0, 10000))
      return o.high || o.coverage >= 20 || o.excerpt.length >= 12
        ? [{ id: p.id, url: p.url, handle: p.handle, own: same(p.handle, handle), ...o }]
        : []
    })
    .sort(
      (a, b) =>
        Number(b.high) - Number(a.high) || b.coverage - a.coverage || b.excerpt.length - a.excerpt.length,
    )
  const forbidden = [
    ...new Set(
      (w.creator?.avoid || '')
        .split(/[\n,，;；、]+/)
        .map((k) => k.trim())
        .filter(Boolean),
    ),
  ].filter((k) => d.text.toLowerCase().includes(k.toLowerCase()))
  const topic = d.brief?.topic?.trim().toLowerCase()
  const repeated = topic
    ? previous
        .filter((p) => topicOf(p).toLowerCase() === topic)
        .slice(0, 3)
        .map((p) => ({ url: p.url, id: p.id, text: p.text.slice(0, 96) }))
    : []
  const claims = [...factTokens(d.text)].slice(0, 24)
  const facts = claims.map((claim) => ({
    claim,
    source: selected.find((p) => p.text.includes(claim))?.url,
  }))
  const experience = /(?:我|我们)(?:亲自|自己|实测|用过|发现|试|花|做|用了|买|开发|曾)/.test(d.text)
  return {
    repeated,
    hits: hits.slice(0, 6),
    forbidden,
    facts,
    experience,
    own: previous.length,
    checked: selected.length,
    missing: references.size - selected.length,
  }
}
export function similarPublications(d: Draft, posts: Post[], handle: string) {
  if (!handle || d.url) return []
  return posts
    .filter((p) => same(p.handle, handle) && p.at >= d.at - 60000 && p.type !== '转发' && !p.unavailableAt)
    .slice(0, 150)
    .map((p) => {
      const body = d.parts?.[0]?.text || d.text
      const result = similarity(body, p.text)
      return { p, ...result, coverage: body.trim() === p.text.trim() ? 100 : result.coverage }
    })
    .filter((row) => row.coverage >= 55)
    .sort((a, b) => b.coverage - a.coverage)
    .slice(0, 3)
}
