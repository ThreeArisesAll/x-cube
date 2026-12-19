import { audience } from './audience.ts'
import { same, DAY } from '../shared/types.ts'
import type { Post, Workshop } from '../shared/types.ts'
import { classify } from '../shared/analytics.ts'
import { topics, topicOf } from '../shared/radar.ts'
import type { Topic } from '../shared/research.ts'
import { db } from './store.ts'
import { originals } from './pool.ts'

// Match the same population as trackedOriginal. The sort key follows enrich for ties.
const pool = `${originals} AND NOT coalesce(json_extract(value,'$.hotOnly'),0)
  AND coalesce(json_extract(value,'$.region'),'zh')<>'overseas'`
const subject = "coalesce(json_extract(value,'$.analysis.subject'),'')"
const published = "json_extract(value,'$.at')"
db.exec(`CREATE INDEX IF NOT EXISTS post_subject ON docs(${subject}, ${published}, id DESC) WHERE ${pool}`)
const byTopic = db.prepare(
  `SELECT value FROM docs INDEXED BY post_subject WHERE ${pool} AND ${subject} IN (?, '')`,
)
const earliest = db.prepare(`SELECT ${published} AS at,json_extract(value,'$.handle') AS handle
  FROM docs INDEXED BY post_subject WHERE ${pool} AND ${subject}=? AND ${published}<=?
  ORDER BY ${published},id DESC`)
const unlabelled = db.prepare(`SELECT value FROM docs INDEXED BY post_subject WHERE ${pool}
  AND ${subject}='' AND ${published}<=? ORDER BY ${published},id DESC`)

// The comparison has a finite window, but the first observation spans the full local archive.
export function withOrigins(groups: Topic[], before: number) {
  if (!groups.length) return groups
  const group = audience(before + 14 * DAY)
  const names = new Map(groups.map((t) => [t.name, t]))
  for (const t of groups) {
    for (const row of earliest.iterate(t.name, before)) {
      if (Number(row.at) >= t.first) break
      if (!group.member(String(row.handle))) continue
      t.first = Number(row.at)
      t.starter = String(row.handle)
      break
    }
  }
  for (const raw of unlabelled.iterate(before)) {
    const post = JSON.parse(String(raw.value)) as Post
    if (!group.member(post.handle)) continue
    const t = names.get(topicOf({ ...classify(post), ...post }))
    if (t && post.at < t.first) {
      t.first = post.at
      t.starter = post.handle
    }
  }
  return groups
}
export function discussion(
  w: Pick<Workshop, 'me' | 'dataAt'>,
  name: string,
  days: number,
  excludeSelf = false,
) {
  const group = audience(w.dataAt)
  const rows: Post[] = []
  for (const raw of byTopic.iterate(name)) {
    const p = JSON.parse(String(raw.value)) as Post
    if (!group.member(p.handle)) continue
    if (excludeSelf && same(p.handle, w.me.handle)) continue
    const classified = { ...classify(p), ...p }
    if (topicOf(classified) === name) rows.push(classified)
  }
  rows.sort((a, b) => b.at - a.at || b.id.localeCompare(a.id))
  return topics(rows, w.dataAt, days)[0]
}
