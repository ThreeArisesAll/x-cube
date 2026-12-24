import { publicLine, publicLines } from './feed/replies.ts'
import { z } from 'zod'
import Papa from 'papaparse'
import { mentionsMe, readerLabels, type ReaderMessage } from '../shared/readers.ts'
import { DAY, same, type Post } from '../shared/types.ts'
import { authorOf } from '../shared/creator.ts'
import { get, postsFor, requireThat, type UserData } from './store.ts'
import { rollingPosts } from './liveBoard.ts'
import { normalized, parseLink, snowflake } from './ingest.ts'

export function saveReader(u: UserData, body: Record<string, unknown>, now: number) {
  const fields = z
    .object({
      handle: z.string().regex(/^\w{1,15}$/),
      label: z.enum(readerLabels),
      tags: z.array(z.string().trim().min(1).max(32)).max(12),
      memo: z.string().trim().max(1200),
    })
    .parse(body)
  requireThat(!same(fields.handle, authorOf(u)), '不能给自己创建读者档案')
  const rows = (u.readers ??= [])
  const prev = rows.find((r) => same(r.handle, fields.handle))
  requireThat(body.expected === prev?.updated, '档案已变化，请刷新')
  if (body.delete === true) {
    u.readers = rows.filter((r) => r !== prev)
    return true
  }
  const r = { ...fields, tags: [...new Set(fields.tags)], updated: Math.max(now, (prev?.updated || 0) + 1) }
  if (prev) Object.assign(prev, r)
  else rows.unshift(r)
  return r
}
export function commentImport(u: UserData, csv: unknown, now: number) {
  const { data, errors } = Papa.parse<Record<string, string>>(
    z
      .string()
      .max(3_000_000)
      .parse(csv)
      .replace(/^\uFEFF/, ''),
    { header: true, skipEmptyLines: 'greedy', transformHeader: (h) => h.trim().toLowerCase() },
  )
  requireThat(
    !errors.length && data.length && data.length <= 2000,
    '请使用带表头的 CSV，一次最多 2,000 条评论',
  )
  const rows = new Map(u.clips?.map((p) => [p.id, p]))
  for (const [i, r] of data.entries()) {
    const link = parseLink(r.url || r['评论链接'] || '')
    const parent = parseLink(r.parent || r['父帖链接'] || '')
    const text = (r.text || r['评论正文'] || '').trim()
    const at = link && snowflake(link.id)
    const line = '第 ' + (i + 2) + ' 行'
    requireThat(
      link &&
        parent &&
        text &&
        text.length <= 6000 &&
        at &&
        at <= now &&
        snowflake(parent.id) < at &&
        !same(link.handle, 'i') &&
        !same(parent.handle, 'i'),
      line + '需包含完整的评论链接、父帖链接和正文',
    )
    const known = get<Post>('post', link.id)
    const root = get<Post>('post', parent.id)
    requireThat(
      (!known ||
        (same(known.handle, link.handle) &&
          (!known.relation?.parent || known.relation.parent === parent.id))) &&
        (!root || same(root.handle, parent.handle)),
      line + '的作者或父帖与收录记录不符',
    )
    const existing = rows.get(link.id)
    requireThat(
      !existing || (same(existing.handle, link.handle) && existing.relation?.parent === parent.id),
      line + '的作者或父帖与既有导入不符',
    )
    const p = normalized(
      {
        id: link.id,
        handle: link.handle,
        text,
        type: '回复',
        at,
        relation: { parent: parent.id, handle: parent.handle, type: '回复', at: now },
      },
      '个人导入',
      now,
    )
    rows.set(p.id, lineOf(p))
  }
  requireThat(rows.size <= 5000, '最多保存 5,000 条私有评论')
  u.clips = Array.from(rows.values())
  return data.length
}
function lineOf(p: ReaderMessage): ReaderMessage {
  const { id, text, url, handle, at, relation, quoted, type } = p
  return { id, text, url, handle, at, relation, quoted, type }
}
export function clipped(u: UserData, id: string) {
  const row = publicLine(u, id) || u.clips?.find((r) => r.id === id)
  return row && normalized(row, '个人导入')
}
export function readerHistory(u: UserData, at: number) {
  const author = authorOf(u)
  const manual = new Set(u.conversations?.map((c) => c.id))
  const related = new Map<string, ReaderMessage>()
  const recent = rollingPosts(at - 3 * DAY)
  const own = author ? postsFor([author]) : []
  const ownIds = new Set(own.map((p) => p.id))
  const index = new Map<string, ReaderMessage>()
  for (const id of get<string[]>('reader-history', u.me.id + ':' + author.toLowerCase()) || []) {
    const p = get<Post>('post', id)
    if (p && !p.unavailableAt && !p.sponsored && mentionsMe(p, author)) {
      index.set(id, lineOf(p))
      related.set(id, lineOf(p))
    }
  }
  for (const p of [...recent, ...own]) {
    if (p.unavailableAt || p.sponsored || p.type === '转发') continue
    if (p.type === '回复' || p.quoted || ownIds.has(p.id) || manual.has(p.id) || mentionsMe(p, author))
      index.set(p.id, lineOf(p))
    if (
      manual.has(p.id) ||
      (!same(p.handle, author) && mentionsMe(p, author)) ||
      (same(p.handle, author) && p.relation?.parent && p.type === '回复' && p.at >= at - 3 * DAY)
    )
      related.set(p.id, index.get(p.id)!)
  }
  for (const p of [...(u.clips || []), ...publicLines(u)]) {
    index.set(p.id, p)
    related.set(p.id, p)
  }
  for (const id of manual) {
    const post = get<Post>('post', id)
    if (post && !related.has(id)) related.set(post.id, lineOf(post))
  }
  const children = Map.groupBy(
    [...index.values()].filter((p) => p.relation?.parent),
    (p) => p.relation!.parent!,
  )
  const queue = [...related.values()]
  for (let i = 0; i < queue.length; i++) {
    const p = queue[i]
    const ref = p.relation?.parent ? { id: p.relation.parent, handle: p.relation.handle } : p.quoted
    if (ref && !related.has(ref.id)) {
      const ancestor = index.get(ref.id) || get<Post>('post', ref.id)
      if (ancestor && same(ancestor.handle, ref.handle) && ancestor.at <= p.at) {
        const parent = lineOf(ancestor)
        related.set(ref.id, parent)
        queue.push(parent)
      }
    }
    for (const child of children.get(p.id) || []) {
      if (!related.has(child.id) && same(child.relation!.handle, p.handle) && child.at > p.at) {
        related.set(child.id, child)
        queue.push(child)
      }
    }
  }
  return [...related.values()]
}
