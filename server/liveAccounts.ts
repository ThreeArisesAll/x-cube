import { audience, rankScope, type RankingScope } from './audience.ts'
import { savedRating } from './articleRating.ts'
import { rankAccounts, classify } from '../shared/analytics.ts'
import type { AccountPost } from '../shared/analytics.ts'
import { HOUR, windows } from '../shared/types.ts'
import type { Person, Workshop, Post } from '../shared/types.ts'
import { db, get, workspace } from './store.ts'
import { originals, authorPool } from './pool.ts'

const recent = db.prepare(`SELECT json_extract(value,'$.handle') handle,json_extract(value,'$.type') type,
 json_extract(value,'$.at') AS at,json_extract(value,'$.views') AS views,json_extract(value,'$.replies') replies,
 json_extract(value,'$.followers') followers FROM docs INDEXED BY post_activity
 WHERE ${originals} AND json_extract(value,'$.at') BETWEEN ? AND ?
 AND NOT coalesce(json_extract(value,'$.hotOnly'),0)
 ORDER BY json_extract(value,'$.at') DESC`)
const profiles = db.prepare("SELECT value FROM docs WHERE collection='person' ORDER BY id")
function* people() {
  for (const row of profiles.iterate()) yield JSON.parse(String(row.value)) as Person
}
export function accountActivity(from: number, to: number) {
  return recent.iterate(from, to) as unknown as Iterable<AccountPost>
}
export function rankedAccounts(at: number, board = 'posts', window = '24h', scope: RankingScope = 'ai') {
  const group = audience(at)
  return rankAccounts(
    Array.from(people()).filter((p) => group.member(p.handle, scope)),
    accountActivity(at - (windows[window] ?? 24) * HOUR, at),
    at,
    board,
    window,
  )
}

export function liveAccounts(
  id: string,
  providers: Workshop['providers'],
  origin: string,
  search: string,
): Workshop {
  const attrs = workspace(id, providers, origin),
    at = attrs.dataAt
  const q = new URLSearchParams(search)
  const win = q.get('window') || '24h',
    key = q.get('board') || 'posts'
  const window = ['1h', '24h', '7d', '30d'].includes(win) ? win : '24h'
  const board = ['posts', 'replies', 'received', 'growth', 'total_views'].includes(key) ? key : 'posts'
  const scope = rankScope(q.get('scope'), true)
  const ranked = rankedAccounts(at, board, window, scope)
  const me = get<Person>('person', attrs.me.handle.toLowerCase())
  return {
    ...attrs,
    people: me ? [me] : [],
    posts: [],
    editions: [],
    liveAccounts: {
      search,
      scope,
      mode: audience(at).mode,
      total: ranked.length,
      rows: ranked.slice(0, 50),
    },
  }
}

db.exec(`CREATE INDEX IF NOT EXISTS articles_by_date ON docs(json_extract(value,'$.at'))
 WHERE collection='post' AND json_extract(value,'$.form')='长文'`)
const articles = db.prepare(`SELECT value FROM docs INDEXED BY articles_by_date
 WHERE collection='post' AND json_extract(value,'$.form')='长文' ORDER BY json_extract(value,'$.at') DESC`)
export function articleRows(at: number) {
  const { baselines } = authorPool(at)
  return Array.from(articles.iterate(), (row) => {
    const p = JSON.parse(String(row.value)) as Post
    const rating = savedRating(p)
    if (rating) p.rating = rating
    return { ...classify(p), ...p, baseline: baselines.get(p.handle.toLowerCase()) }
  })
}
export function articleView(id: string, providers: Workshop['providers'], origin: string): Workshop {
  const attrs = workspace(id, providers, origin)
  const posts = articleRows(attrs.dataAt)
  const me = get<Person>('person', attrs.me.handle.toLowerCase())
  return { ...attrs, people: me ? [me] : [], posts, editions: [] }
}
