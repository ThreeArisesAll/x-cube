import { original } from '../shared/analytics.ts'
import type { Post } from '../shared/types.ts'
import { originals } from './pool.ts'
import { changesSince, db, get, revision } from './store.ts'

const searchable = db.prepare(`SELECT id,json_extract(value,'$.at') AS at,
 json_extract(value,'$.text') AS text,json_extract(value,'$.title') AS title,
 json_extract(value,'$.handle') AS handle FROM docs INDEXED BY post_activity WHERE ${originals}
 AND json_extract(value,'$.at')>=? AND json_extract(value,'$.at')<? ORDER BY json_extract(value,'$.at') DESC`)

type Source = Pick<Post, 'id' | 'at' | 'text' | 'title' | 'handle'>
type Entry = Pick<Source, 'id' | 'at' | 'text'>
type Index = { version: number; size: number; rows: Map<string, Entry>; cachedFrom: number }
const budget = 512 * 1024 * 1024
let index: Index | undefined
let expiry: NodeJS.Timeout | undefined

function entry(p: Source): Entry {
  return { id: p.id, at: p.at, text: [p.text, p.title, p.handle].join(' ').toLowerCase() }
}
const sizeOf = (row: Entry) => 160 + 2 * row.text.length
const newest = (a: Entry, b: Entry) => b.at - a.at || (a.id < b.id ? 1 : a.id > b.id ? -1 : 0)

function refresh(from: number) {
  const version = revision()
  const changes = index && changesSince(index.version, version)
  if (index && changes) {
    for (const id of changes.posts) {
      const previous = index.rows.get(id)
      if (previous) {
        index.size -= sizeOf(previous)
        index.rows.delete(id)
      }
      const post = get<Post>('post', id)
      if (!post || post.at < from || post.at < index.cachedFrom || !original(post)) continue
      const row = entry(post)
      index.size += sizeOf(row)
      if (index.size > budget) break
      index.rows.set(id, row)
    }
    if (index.size <= budget) {
      index.version = version
      return index
    }
  }
  return { version, size: 0, rows: new Map<string, Entry>(), cachedFrom: Number.MAX_SAFE_INTEGER }
}

export function searchPosts(query: string, from: number, limit: number) {
  const needle = query.toLowerCase()
  const matches: Entry[] = []
  let total = 0
  function consider(row: Entry) {
    if (!row.text.includes(needle)) return
    total++
    if (matches.length === limit && newest(row, matches[limit - 1]) >= 0) return
    matches.push(row)
    matches.sort(newest)
    if (matches.length > limit) matches.pop()
  }
  const current = refresh(from)
  index = undefined
  for (const row of current.rows.values()) {
    if (row.at < from) {
      current.rows.delete(row.id)
      current.size -= sizeOf(row)
    } else consider(row)
  }
  const end = current.cachedFrom
  current.cachedFrom = from
  if (end > from) {
    let full = false
    for (const data of searchable.iterate(from, end)) {
      const row = entry(data as unknown as Source)
      if (row.at >= end - 1 && current.rows.has(row.id)) continue
      consider(row)
      if (full) continue
      if (current.size + sizeOf(row) > budget * 0.95) {
        current.cachedFrom = Math.min(end, Math.floor(row.at) + 1)
        full = true
      } else {
        current.rows.set(row.id, row)
        current.size += sizeOf(row)
      }
    }
  }
  index = current
  clearTimeout(expiry)
  expiry = setTimeout(() => {
    index = undefined
  }, 5 * 60_000).unref()
  return { total, items: matches.map(({ id }) => get<Post>('post', id)!) }
}
