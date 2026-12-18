import { withOrigins } from './topics.ts'
import { DAY, same } from '../shared/types.ts'
import type { Post, Person, Workshop } from '../shared/types.ts'
import { classify, enrich, trackedOriginal, rankPosts, multiple, inRange } from '../shared/analytics.ts'
import {
  coverage,
  patternStats,
  examplesByAuthor,
  matchedEffect,
  promotional,
  trendingTopics,
} from '../shared/radar.ts'
import type { Axis } from '../shared/radar.ts'
import type { Research, EvidenceRow } from '../shared/research.ts'
import { formulas } from '../shared/formulas.ts'
import { get, workspace, postsFor, postsSince } from './store.ts'
import { rollingPosts } from './liveBoard.ts'
import { authorPool } from './pool.ts'

function preview(p: Post): Post {
  const { article, analysis, ...rest } = p
  return { ...rest, history: [], text: p.text.slice(0, 360) }
}
let cache: { revision: number; posts: Post[]; cards: Research['cards'] } | undefined
export function researchPool(w: Pick<Workshop, 'dataAt' | 'revision' | 'patternCopies'>) {
  if (cache && cache.revision === w.revision) return cache
  cache = undefined
  const at = w.dataAt
  const { baselines } = authorPool(at)
  const posts = rollingPosts(at - 14 * DAY)
    .filter(trackedOriginal)
    .sort((a, b) => b.at - a.at || b.id.localeCompare(a.id))
  // The board cache holds disposable objects. Fill its derived fields once per new text,
  // then apply the current cutoff's baseline without cloning every post and measurement.
  for (const p of posts) {
    if (!p.structure || !p.opening || !p.closing) {
      const labels = classify(p)
      p.structure ??= labels.structure
      p.opening ??= labels.opening
      p.closing ??= labels.closing
    }
    p.baseline = baselines.get(p.handle.toLowerCase())
  }
  const cards = formulas(posts, at, w.patternCopies).map((card) => ({
    ...card,
    examples: card.examples.map(preview),
  }))
  cache = { revision: w.revision, posts, cards }
  return cache
}
function overview(rows: Post[], at: number, days: number): Research['radar'] {
  const weekly = coverage(rows, at)
  const table: Record<string, ReturnType<typeof patternStats>> = {}
  for (const axis of ['structure', 'opening', 'form', 'topic'] as const) {
    table[axis] = patternStats(rows, at, axis)
      .slice(0, 8)
      .map((row) => ({ ...row, rows: row.rows.slice(0, 15).map(preview) }))
  }
  const topics = withOrigins(trendingTopics(rows, at, days), at - 14 * DAY).map((topic) => ({
    ...topic,
    rows: examplesByAuthor(topic.rows.filter((p) => !promotional(p))).map(preview),
  }))
  return { weekly, compare: days === 7 ? weekly : coverage(rows, at, days), days, table, topics }
}
function brief(pool: Post[], handle: string, at: number): Research['brief'] {
  const others = pool.filter((p) => !same(p.handle, handle))
  const topics = trendingTopics(others, at, 1)
    .sort((a, b) => Number(b.rising) - Number(a.rising) || b.authors - a.authors)
    .slice(0, 4)
    .map((t) => ({ ...t, rows: [] }))
  const replies = rankPosts(others, at, { sort: 'replies', window: '24h' }).slice(0, 5).map(preview)
  const recent = others.filter((p) => inRange(p, at, 3))
  const hot = recent
    .sort((a, b) => (multiple(b, at) ?? 0) - (multiple(a, at) ?? 0) || (b.views ?? 0) - (a.views ?? 0))
    .slice(0, 6)
    .map(preview)
  const scores = [
    (p: Post) => p.replies ?? 0,
    (p: Post) => p.bookmarks ?? 0,
    (p: Post) => ((p.bookmarks ?? 0) * 2 + (p.replies ?? 0)) / Math.max(p.views ?? 0, 200),
  ]
  const suggestions = others.length
    ? scores.map((score) => others.reduce((best, p) => (score(p) > score(best) ? p : best)))
    : []
  return {
    authors: new Set(others.map((p) => p.handle.toLowerCase())).size,
    recent: recent.length,
    topics,
    replies,
    hot,
    suggestions,
  }
}

export function researchView(
  id: string,
  providers: Workshop['providers'],
  origin: string,
  screen: 'radar' | 'brief' | 'account',
  days = 7,
): Workshop {
  const attrs = workspace(id, providers, origin)
  const pool = researchPool(attrs)
  const handles = screen === 'account' ? [attrs.me.handle, ...attrs.watched] : [attrs.me.handle]
  const people = handles.flatMap((h) => get<Person>('person', h.toLowerCase()) ?? [])
  const posts = enrich(postsFor(handles), attrs.dataAt)
  const research: Research = { cards: pool.cards }
  if (screen === 'brief') research.brief = brief(pool.posts, attrs.me.handle, attrs.dataAt)
  if (screen === 'radar') research.radar = overview(pool.posts, attrs.dataAt, days)
  return { ...attrs, people, posts, editions: [], research }
}
export function evidenceFor(axis: Axis): EvidenceRow[] {
  const at = get<number>('meta', 'dataAt') || Date.now()
  const rows = enrich(postsSince(at - 30 * DAY).filter(trackedOriginal), at)
  return patternStats(rows, at, axis).map(({ rows: examples, ...data }) => ({
    ...data,
    ...matchedEffect(rows, at, axis, data.name),
  }))
}
