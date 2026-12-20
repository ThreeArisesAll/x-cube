import { publicBio } from './feed/roster.ts'
import { postHistory } from './postHistory.ts'
import { audience } from './audience.ts'
import type { Edition, Person, Post, Workshop } from '../shared/types.ts'
import { dateKey } from '../shared/types.ts'
import { boardHonors } from '../shared/editions.ts'
import { dailyPosts, enrich, quotesPost, classify, appearances } from '../shared/analytics.ts'
import { all, db, get, postsFor, wordIndex, workspace } from './store.ts'
import { periodPosts, periodCandidates } from './daily.ts'
import { authorPool } from './pool.ts'

const quoting = db.prepare(`SELECT value FROM docs INDEXED BY quoted_posts
 WHERE collection='post' AND json_extract(value,'$.type')='引用'
 AND (json_extract(value,'$.quoted.id')=? OR (json_extract(value,'$.quoted.id') IS NULL AND instr(json_extract(value,'$.text'),?)>0))
 ORDER BY json_extract(value,'$.at') DESC,id DESC`)
export function dailyRank(p: Post, at: number) {
  const key = dateKey(p.at)
  const edition = get<Edition>('edition', 'day-' + key)
  if (edition) return (edition.posts.all?.indexOf(p.id) ?? -1) + 1
  return (
    dailyPosts(periodCandidates(key, false, at, 'all'), at, key).findIndex((row) => row.id === p.id) + 1
  )
}
export function authorView(
  id: string,
  providers: Workshop['providers'],
  origin: string,
  handle?: string,
  selected?: string,
): Workshop {
  const w = workspace(id, providers, origin)
  const name = handle || w.me.handle
  const authors = new Set([name.toLowerCase(), w.me.handle.toLowerCase()])
  const people = Array.from(authors).flatMap((h) => get<Person>('person', h) ?? [])
  for (const person of people) person.bio ??= publicBio(person.handle, w.dataAt)
  const posts = enrich(postsFor([name]), w.dataAt)
  const result: Workshop = { ...w, posts, people, editions: [] }
  if (handle) {
    const editions = all<Edition>('edition')
    result.authorScope = audience(w.dataAt).role(handle)
    result.honors = boardHonors(editions, posts, name)
    result.authorBoards = {
      day: appearances(posts, w.dataAt, name, 'day', editions, periodPosts),
      week: appearances(posts, w.dataAt, name, 'week', editions, periodPosts),
    }
  }
  const p = selected && posts.find((row) => row.id === selected)
  if (p) result.selectedRank = { id: p.id, rank: dailyRank(p, w.dataAt) }
  return result
}
export function insightView(
  id: string,
  providers: Workshop['providers'],
  origin: string,
  postId: string,
): Workshop {
  const w = workspace(id, providers, origin)
  const ref = get<Post>('post', postId)
  const authors = new Set([w.me.handle.toLowerCase()])
  if (ref) authors.add(ref.handle.toLowerCase())
  const people = [...authors].flatMap((h) => get<Person>('person', h) ?? [])
  const attrs = { ...w, people, editions: [] }
  if (!ref) return { ...attrs, posts: [] }
  const posts = enrich(postsFor([ref.handle]), w.dataAt)
  const { baselines } = authorPool(w.dataAt)
  const preview = (p: Post): Post => ({
    ...classify(p),
    ...p,
    article: undefined,
    history: [],
    baseline: baselines.get(p.handle.toLowerCase()),
  })
  const { related, quotes } = entryReferences(ref)
  return {
    ...attrs,
    posts,
    selectedRank: { id: postId, rank: dailyRank(ref, w.dataAt) },
    insight: {
      ranking: postHistory(ref, w.dataAt),
      related: related.map(preview),
      quotes: quotes.map(preview),
    },
  }
}

export function entryReferences(ref: Post) {
  const quotes = quoting
    .all(ref.id, ref.id)
    .map((r) => JSON.parse(String(r.value)) as Post)
    .filter((p) => quotesPost(p, ref))
  return { related: wordIndex.related(ref), quotes }
}
