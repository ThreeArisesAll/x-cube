import { db, get, postsFor, workspace } from './store.ts'
import type { Person, Workshop } from '../shared/types.ts'
import { enrich, original } from '../shared/analytics.ts'
import { dateKey } from '../shared/types.ts'

type Services = Workshop['providers']
export function personalView(id: string, providers: Services, origin: string, groupId?: string): Workshop {
  const w = workspace(id, providers, origin)
  const group = w.groups.find((g) => g.id === groupId)
  const handles = group
    ? w.members.filter((m) => group.members.includes(m.id)).map((m) => m.handle)
    : [w.me.handle]
  const people = handles.flatMap((h) => get<Person>('person', h.toLowerCase()) ?? [])
  return { ...w, people, editions: [], posts: group ? enrich(postsFor(handles), w.dataAt) : [] }
}
const daily =
  db.prepare(`SELECT json_extract(value,'$.key') AS day, json_extract(value,'$.posts.all') AS ids
 FROM docs WHERE collection='edition' AND json_extract(value,'$.weekly')=0 AND json_extract(value,'$.state')<>'missing'
 ORDER BY day DESC`)

// Use the actual sealed positions. Filtering the board to a single author first would renumber the results.
function awardFor(posts: Workshop['posts']): Workshop['award'] {
  const own = new Map(posts.map((p) => [p.id, dateKey(p.at)]))
  let award: Workshop['award']
  for (const row of daily.iterate()) {
    const list = JSON.parse(String(row.ids ?? '[]')) as string[]
    const index = list.slice(0, 10).findIndex((key) => own.get(key) === row.day)
    if (index >= 0 && (!award || index + 1 < award.rank)) award = { day: String(row.day), rank: index + 1 }
    if (award?.rank === 1) break
  }
  return award
}

export function peerPosts(handle: string, at: number) {
  return enrich(postsFor([handle]).filter(original), at).map((p) => ({
    ...p,
    article: undefined,
    history: [],
  }))
}

const creators = db.prepare(`SELECT json_extract(person.value,'$.handle') AS handle,
  json_extract(person.value,'$.name') AS name,json_extract(person.value,'$.avatar') AS avatar
  FROM docs person WHERE person.collection='person' AND person.id <> ? AND EXISTS (
   SELECT 1 FROM docs INDEXED BY post_author WHERE collection='post' AND lower(json_extract(value,'$.handle'))=lower(person.id)
    AND json_extract(value,'$.type') IN ('原创','引用'))
  ORDER BY person.id`)
export function cardView(id: string, providers: Services, origin: string): Workshop {
  const w = personalView(id, providers, origin)
  const mine = enrich(postsFor([w.me.handle]), w.dataAt)
  const peers = creators.all(w.me.handle.toLowerCase()).map((r) => ({
    handle: String(r.handle),
    name: String(r.name),
    avatar: r.avatar ? String(r.avatar) : undefined,
    history: [],
  }))
  const starred = new Set(w.watched.map((h) => h.toLowerCase()))
  peers.sort(
    (a, b) => Number(starred.has(b.handle.toLowerCase())) - Number(starred.has(a.handle.toLowerCase())),
  )
  const opponent = peers.length ? peerPosts(peers[0].handle, w.dataAt) : []
  const shares = db
    .prepare(
      `SELECT id,json_extract(value,'$.title') title,json_extract(value,'$.at') AS at FROM docs
    WHERE collection='share' AND json_extract(value,'$.handle')=? AND json_extract(value,'$.code')=? ORDER BY at DESC,id DESC`,
    )
    .all(w.me.handle, w.me.code) as Workshop['shares']
  return {
    ...w,
    shares,
    award: awardFor(mine),
    people: [...w.people, ...peers],
    posts: [...mine, ...opponent],
  }
}
