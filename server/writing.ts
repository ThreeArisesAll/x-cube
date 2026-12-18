import { discussion } from './topics.ts'
import { same, DAY } from '../shared/types.ts'
import type { Person, Post, Workshop } from '../shared/types.ts'
import { enrich, sum } from '../shared/analytics.ts'
import { examplesByAuthor, promotional, topics } from '../shared/radar.ts'
import { parseLink } from './ingest.ts'
import { get, postsFor, workspace } from './store.ts'
import { authorPool } from './pool.ts'
import { researchPool } from './research.ts'
import { rollingPosts } from './liveBoard.ts'

type Base = ReturnType<typeof workspace>
const personFor = (w: Base) => get<Person>('person', w.me.handle.toLowerCase())

export function topicView(
  id: string,
  providers: Workshop['providers'],
  origin: string,
  filter: string,
): Workshop {
  const w = workspace(id, providers, origin)
  const q = new URLSearchParams(filter)
  const name = q.get('name') || ''
  const span = q.get('window')
  const days = span === '24h' ? 1 : span === '72h' ? 3 : span === '30d' ? 30 : 7
  const row = discussion(w, name, days)
  const person = personFor(w)
  const base = { ...w, people: person ? [person] : [], editions: [] }
  if (!row) return { ...base, posts: [] }
  const handles = examplesByAuthor(
    row.rows.filter((p) => !promotional(p)),
    row.authors,
  ).map((p) => p.handle)
  const sort = q.get('sort')
  if (sort === 'time') row.rows.sort((a, b) => b.at - a.at)
  if (sort === 'bookmarks' || sort === 'replies') row.rows.sort((a, b) => (b[sort] ?? 0) - (a[sort] ?? 0))
  const requested = Number(q.get('start'))
  const offset = Number.isSafeInteger(requested) && requested > 1 ? Math.min(row.count, requested) - 1 : 0
  const { baselines } = authorPool(w.dataAt)
  return {
    ...base,
    topic: {
      name,
      handles,
      offset,
      first: row.first,
      starter: row.starter,
      count: row.count,
      views: row.views,
      bookmarks: sum(row.rows, (p) => p.bookmarks),
      examples: row.rows.slice(0, 14).map((p) => p.text.slice(0, 120) + ' ' + p.url),
    },
    posts: row.rows.slice(offset, offset + 50).map((p) => ({
      ...p,
      baseline: baselines.get(p.handle.toLowerCase()),
      history: [],
      article: undefined,
    })),
  }
}
export function writingMaterials(
  handle: string,
  ids: Array<string | undefined>,
  at: number,
  mine: boolean,
) {
  const list = new Map((mine ? postsFor([handle]) : []).map((p) => [p.id, p]))
  for (const key of ids) {
    if (!key || list.has(key)) continue
    const p = get<Post>('post', key)
    if (p) list.set(key, p)
  }
  return enrich([...list.values()], at)
}
export function writingView(
  id: string,
  providers: Workshop['providers'],
  origin: string,
  filter?: string,
): Workshop {
  const w = workspace(id, providers, origin)
  const person = personFor(w)
  const q = new URLSearchParams(filter)
  const ref = q.get('ref') || undefined
  const formula = q.get('formula')
  const topic = q.get('topic')
  const sources = w.drafts.map((d) => (d.url ? parseLink(d.url)?.id : undefined))
  const posts = writingMaterials(w.me.handle, [ref, ...sources], w.dataAt, filter !== undefined)
  const base = { ...w, people: person ? [person] : [], posts, editions: [] }
  if (filter === undefined) return base
  const cards = formula ? researchPool(w).cards.filter((c) => c.id === formula) : []
  const related = topic ? discussion(w, topic, 30, true)?.rows.slice(0, 3) || [] : []
  const ideas =
    topic || posts.some((p) => p.id === ref)
      ? []
      : topics(
          rollingPosts(w.dataAt - 2 * DAY).filter((p) => !same(p.handle, w.me.handle)),
          w.dataAt,
          1,
        )
          .slice(0, 2)
          .map(({ id, name, authors }) => ({ id, name, authors }))
  return { ...base, research: { cards, writing: { ideas, related } } }
}
