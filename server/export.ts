import Papa from 'papaparse'
import type { Post, Person } from '../shared/types.ts'
import { HOUR, dateKey } from '../shared/types.ts'
import { archiveData, maxZipBytes } from '../shared/archive.ts'
import { db, get, requireThat, user } from './store.ts'
export type ExportRange = '24' | '168' | '720' | 'all'
export type ExportFormat = 'zip' | 'json' | 'csv'

export function exportFile(id: string, hours: ExportRange, format: ExportFormat) {
  const at = get<number>('meta', 'dataAt') || Date.now()
  const from = hours === 'all' ? 0 : at - Number(hours) * HOUR
  const authors = new Set([user(id).me.handle.toLowerCase()])
  let posts = 0,
    people = 0
  function* postRows() {
    const q =
      db.prepare(`SELECT value FROM docs INDEXED BY post_published WHERE collection='post' AND json_extract(value,'$.at') BETWEEN ? AND ?
  ORDER BY json_extract(value,'$.at') DESC`)
    for (const row of q.iterate(from, at)) {
      const { analysis, ...p } = JSON.parse(String(row.value)) as Post
      posts++
      if (format !== 'zip') requireThat(posts <= 20000, '这个时段超过 20,000 条，请使用分卷 ZIP。')
      authors.add(p.handle.toLowerCase())
      yield p
    }
  }
  function* profiles() {
    const query =
      hours === 'all'
        ? db.prepare("SELECT value FROM docs WHERE collection='person'").iterate()
        : db
            .prepare(
              "SELECT value FROM docs WHERE collection='person' AND id IN (SELECT value FROM json_each(?))",
            )
            .iterate(JSON.stringify([...authors]))
    for (const row of query) {
      const { handle, name, avatar, history, dailyFollowers } = JSON.parse(String(row.value)) as Person
      people++
      yield { handle, name, avatar, history, dailyFollowers }
    }
  }
  let data: Buffer, contentType: string
  if (format === 'zip') {
    data = Buffer.from(archiveData(postRows(), profiles()))
    requireThat(data.byteLength <= maxZipBytes, '文件过大，请缩短导出时段。')
    contentType = 'application/zip'
  } else if (format === 'json') {
    data = Buffer.from(JSON.stringify({ posts: [...postRows()], people: [...profiles()] }))
    requireThat(data.byteLength <= 20000000 && people <= 5000, '文件较大，请使用分卷 ZIP。')
    contentType = 'application/json'
  } else {
    const rows = [...postRows()].map((p) => ({
      url: p.url,
      handle: p.handle,
      text: p.text,
      form: p.form,
      type: p.type,
      date: dateKey(p.at),
      views: p.views,
      likes: p.likes,
      replies: p.replies,
      reposts: p.reposts,
      quotes: p.quotes,
      bookmarks: p.bookmarks,
      title: p.title,
      article: p.article,
    }))
    requireThat(rows.length, '该时间段没有帖子可导出。')
    data = Buffer.from('\uFEFF' + Papa.unparse(rows, { escapeFormulae: true }))
    requireThat(data.byteLength <= 20000000, '文件较大，请使用分卷 ZIP。')
    contentType = 'text/csv;charset=utf-8'
  }
  return {
    at,
    posts,
    people,
    data,
    contentType,
    filename: 'workshop-' + dateKey(at) + '-' + hours + '.' + format,
  }
}
