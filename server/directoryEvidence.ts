import type { DatabaseSync } from 'node:sqlite'
import { DAY } from '../shared/types.ts'

export type DirectoryEntry = { handle: string; track: string | null }
export function rememberDirectory(db: DatabaseSync, records: DirectoryEntry[], time: number) {
  const handles = new Map<string, string | null>()
  for (const r of records) {
    if (!/^\w{1,15}$/.test(r.handle)) continue
    const key = r.handle.toLowerCase()
    handles.set(key, handles.get(key) ?? r.track)
  }
  if (handles.size)
    db.prepare("INSERT INTO docs(collection,id,value) VALUES('rank-roster',?,?)").run(
      String(time),
      JSON.stringify([...handles]),
    )
  db.prepare("DELETE FROM docs WHERE collection='rank-roster' AND id<?").run(String(time - 14 * DAY))
}

// Recognition is prospective. A directory response cannot change an earlier edition.
export function directoryAt(db: DatabaseSync, at: number) {
  const seen = new Map<string, { at: number; track: string | null }>()
  const select = db.prepare(
    "SELECT id,value FROM docs WHERE collection='rank-roster' AND id BETWEEN ? AND ? ORDER BY id",
  )
  for (const row of select.iterate(String(at - 7 * DAY), String(at))) {
    for (const [key, track] of JSON.parse(String(row.value))) seen.set(key, { at: Number(row.id), track })
  }
  return seen
}
