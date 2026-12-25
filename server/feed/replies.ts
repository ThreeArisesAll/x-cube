import { DAY, same, type Post } from '../../shared/types.ts'
import { authorOf } from '../../shared/creator.ts'
import { original } from '../../shared/analytics.ts'
import { all, db, workspaceDb, get, put, requireThat, transaction, user, type UserData } from '../store.ts'
import { readPublic, activePause, FeedError } from './http.ts'
import { conversationPage } from './parse.ts'
import type { ReaderMessage } from '../../shared/readers.ts'

type Receipt = { at: number; count: number; cursor?: string; total: number; next: number; message?: string }
type Comment = ReaderMessage & { rootId: string }
const group = (u: UserData) => 'replies:' + u.me.id + ':' + authorOf(u).toLowerCase()
const checks = (u: UserData) => 'reply-checks:' + u.me.id + ':' + authorOf(u).toLowerCase()
const active = new Set<string>()
export function publicLine(u: UserData, id: string) {
  return get<Comment>(group(u), id)
}
export function publicLines(u: UserData) {
  return workspaceDb(u.me.id)
    .prepare('SELECT value FROM docs WHERE collection=? ORDER BY rowid DESC LIMIT 3000')
    .all(group(u))
    .map((r) => JSON.parse(String(r.value)) as Comment)
}
export function threadOptions(u: UserData) {
  const author = authorOf(u)
  if (!author) return []
  const rows = db
    .prepare(
      `SELECT value FROM docs INDEXED BY post_author WHERE collection='post' AND lower(json_extract(value,'$.handle'))=? AND json_extract(value,'$.type') IN ('原创','引用') AND length(id) BETWEEN 16 AND 20 ORDER BY json_extract(value,'$.at') DESC LIMIT 150`,
    )
    .all(author.toLowerCase())
  return rows.flatMap(({ value }) => {
    const p: Post = JSON.parse(String(value))
    if (p.unavailableAt) return []
    const receipt = get<Receipt>(checks(u), p.id)
    return [
      {
        id: p.id,
        text: p.text.slice(0, 72),
        replies: p.replies,
        at: p.at,
        loaded: receipt?.count || 0,
        more: !!receipt?.cursor,
        updated: receipt?.at,
        message: receipt?.message,
      },
    ]
  })
}
export async function collectReplies(
  id: string,
  key: string,
  more = false,
  signal = AbortSignal.timeout(30000),
  read = readPublic,
  automatic = false,
) {
  const u = user(id),
    owner = authorOf(u)
  const p = get<Post>('post', key)
  requireThat(
    /^\d{16,20}$/.test(key) && p && owner && same(p.handle, owner) && original(p) && !p.unavailableAt,
    '请选择已收录的本人原帖',
  )
  requireThat(!activePause(), '公开服务处于冷却期')
  const previous = get<Receipt>(checks(u), key)
  const cursor = more ? previous?.cursor : undefined
  requireThat(!more || cursor, '没有下一页')
  const lock = group(u) + ':' + key
  requireThat(!active.has(lock), '正在读取这篇作品的讨论')
  active.add(lock)
  try {
    const url =
      '/2/conversation/' +
      key +
      '?ranking_mode=recency' +
      (cursor ? '&cursor=' + encodeURIComponent(cursor) : '')
    const raw = await read(url, signal)
    const now = Date.now()
    requireThat(
      !signal.aborted && same(owner, authorOf(user(id))) && (!automatic || user(id).prefs.trackReplies),
      '讨论读取已停止，或工作区账号发生变化',
    )
    const known = new Map<string, string>()
    const entries = workspaceDb(u.me.id).prepare(
      "SELECT id,json_extract(value,'$.handle') h FROM docs WHERE collection=? AND json_extract(value,'$.rootId')=?",
    )
    for (const row of entries.iterate(group(u), key)) known.set(String(row.id), String(row.h))
    const { rows, cursor: next, received } = conversationPage(raw, p, known, now)
    let added = 0
    transaction(() => {
      for (const post of rows) {
        if (!known.has(post.id)) added++
        const { id, handle, text, at, url, type, relation } = post
        put(group(u), id, { rootId: key, id, handle, text, at, url, type, relation })
      }
      put(checks(u), key, {
        at: now,
        count: known.size + added,
        cursor: next !== cursor ? next : undefined,
        total: p.replies ?? 0,
        next: now + 30 * 60000,
      })
    })
    return { read: received, checked: rows.length, added }
  } catch (e) {
    if (!signal.aborted) {
      const now = Date.now()
      const rate = e instanceof FeedError ? e.retryAt : undefined
      put(checks(u), key, {
        ...previous,
        count: previous?.count || 0,
        next: Math.max(rate || 0, now + 30 * 60000),
        message: e instanceof FeedError ? e.message : '本次未能核对讨论，已保留上次结果',
      })
    }
    throw Error(e instanceof FeedError ? e.message : '本次未能核对讨论，已保留上次结果')
  } finally {
    active.delete(lock)
  }
}
export async function refreshDiscussions(signal: AbortSignal, now: number) {
  const queue = all<UserData>('user')
    .filter((u) => u.prefs.trackReplies && authorOf(u))
    .flatMap((u) =>
      threadOptions(u).flatMap((p) => {
        if (p.at < now - 7 * DAY || !p.replies) return []
        const old = get<Receipt>(checks(u), p.id)
        if (old && (old.next > now || (old.total === p.replies && old.at > now - 6 * 3600000))) return []
        return [{ uid: u.me.id, id: p.id, at: old?.at || 0 }]
      }),
    )
  const first = queue.sort((a, b) => a.at - b.at)[0]
  if (first && !signal.aborted && !activePause())
    await collectReplies(first.uid, first.id, false, signal, readPublic, true).catch(() => {})
}
