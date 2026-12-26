import { db, postsSince, revision } from './store.ts'
import { DAY } from '../shared/types.ts'
import type { Post } from '../shared/types.ts'
import { baselines, median } from '../shared/analytics.ts'

// Author scoring and baselines need five small values, never bodies or observation histories.
export const originals = `collection='post' AND json_extract(value,'$.type') IN ('原创','引用')`
export const outsideTimeline = `collection='post' AND json_extract(value,'$.source')<>'FxEmbed'`
db.exec(`CREATE INDEX IF NOT EXISTS post_activity ON docs(
 json_extract(value,'$.at'),json_extract(value,'$.handle'),json_extract(value,'$.views'),
 json_extract(value,'$.bookmarks'),json_extract(value,'$.hotOnly'),json_extract(value,'$.region'),
 json_extract(value,'$.type'),json_extract(value,'$.followers'),json_extract(value,'$.replies')
 ) WHERE ${originals};
 CREATE INDEX IF NOT EXISTS post_external ON docs(json_extract(value,'$.at')) WHERE ${outsideTimeline};`)
const authorRows =
  db.prepare(`SELECT json_extract(value,'$.at') AS at,json_extract(value,'$.handle') AS handle,
 json_extract(value,'$.views') AS views,json_extract(value,'$.bookmarks') AS bookmarks,
 json_extract(value,'$.hotOnly') AS hot,json_extract(value,'$.region') AS region
 FROM docs INDEXED BY post_activity WHERE ${originals} AND json_extract(value,'$.at') BETWEEN ? AND ?`)
type Author = { handle: string; score: number; count: number; views: number[]; tracked: boolean }
let cache:
  | {
      at: number
      version: number
      ranked: { handle: string; score: number; count: number }[]
      baselines: Map<string, number>
    }
  | undefined
const authorViews = db.prepare(`SELECT json_extract(value,'$.at') AS at,
 json_extract(value,'$.handle') AS handle,json_extract(value,'$.type') AS type,
 json_extract(value,'$.views') AS views FROM docs INDEXED BY post_author
 WHERE collection='post' AND lower(json_extract(value,'$.handle'))=?`)

export function baselineLookup(at: number) {
  const version = revision()
  const selected = new Map<string, number | undefined>()
  return (handle: string) => {
    const key = handle.toLowerCase()
    if (cache?.at === at && cache.version === version) return cache.baselines.get(key)
    if (!selected.has(key)) {
      const rows = authorViews.iterate(key) as unknown as Iterable<
        Pick<Post, 'at' | 'handle' | 'type' | 'views'>
      >
      selected.set(key, baselines(rows, at).get(key))
    }
    return selected.get(key)
  }
}

export function authorPool(now: number) {
  const version = revision()
  if (cache && cache.at === now && cache.version === version) return cache
  const authors = new Map<string, Author>()
  for (const row of authorRows.iterate(now - 30 * DAY, now)) {
    const handle = String(row.handle),
      key = handle.toLowerCase(),
      age = now - Number(row.at)
    const record = authors.get(key) ?? ({ handle, score: 0, count: 0, views: [], tracked: false } as Author)
    const mature = age >= DAY && row.views != null
    if (mature) record.views.push(Number(row.views))
    if (!row.hot && row.region !== 'overseas') {
      record.score +=
        Math.log2(1 + Number(row.views)) +
        Math.log2(1 + Number(row.bookmarks)) * 2 +
        Math.max(0, 7 - age / DAY)
      if (mature) record.count++
      record.tracked = true
    }
    authors.set(key, record)
  }
  const ranked: { handle: string; score: number; count: number }[] = []
  const baselines = new Map<string, number>()
  for (const [key, { handle, score, count, views, tracked }] of authors) {
    if (tracked) ranked.push({ handle, score, count })
    if (views.length >= 10) baselines.set(key, Math.max(200, median(views)))
  }
  ranked.sort((a, b) => b.score - a.score)
  cache = { at: now, version, ranked, baselines }
  return cache
}

export function searchRevisits(at: number, publicEnabled: boolean) {
  return publicEnabled
    ? db
        .prepare(
          `SELECT value FROM docs INDEXED BY post_external WHERE ${outsideTimeline}
 AND json_extract(value,'$.at')>=? AND json_extract(value,'$.source')<>'X Search'`,
        )
        .all(at)
        .map((row) => JSON.parse(String(row.value)) as Post)
    : postsSince(at)
}
