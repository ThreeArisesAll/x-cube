import { db, get } from '../store.ts'
import type { Post } from '../../shared/types.ts'
import { knownPage } from './pages.ts'
import { HOUR } from '../../shared/types.ts'
import { timelinePath, readPublic, FeedError } from './http.ts'
import { measurePost, sourceName } from './parse.ts'
import { nextObservation } from '../sources.ts'

type Group = { authorId: string; handle: string; posts: Map<string, Post>; cursor?: string }
let resumeAt = 0
export function groupOutcome(now: number, requests: number, matches: number, failures: number) {
  if (requests >= 3 && (matches < requests || failures * 3 >= requests)) resumeAt = now + 10 * 60000
}
const last = new Map<string, number>()
export function groupDue(ids: string[], now: number, occupied: ReadonlySet<string>) {
  const groups: Group[] = []
  if (now < resumeAt) return groups
  const ticket = db.prepare('select id from post_checks where id=? and due<=? and expires>? and failures=0')
  const seen = new Set<string>()
  const actor = db.prepare('SELECT userId FROM feed_authors WHERE handle=? AND failures=0')
  for (const [name, stamp] of last) if (stamp < now - HOUR) last.delete(name)
  for (const id of ids) {
    if (groups.length >= 12) break
    const p = get<Post>('post', id)
    if (!p || p.source !== sourceName || p.hotOnly || p.unavailableAt) continue
    const key = p.handle.toLowerCase()
    if (occupied.has(key) || seen.has(key) || last.has(key)) continue
    const uid = actor.get(key)?.userId
    if (typeof uid !== 'string') continue
    const confirmed = knownPage(id, uid, now)
    if (!confirmed) continue
    const jobs = confirmed.ids.filter((pid) => ticket.get(pid, now, now))
    if (jobs.length < 3) continue
    const posts = new Map<string, Post>()
    for (const job of jobs) {
      const row = get<Post>('post', job)
      if (
        row?.source === sourceName &&
        row.handle.toLowerCase() === key &&
        !row.hotOnly &&
        !row.unavailableAt &&
        nextObservation(row, now) <= now
      )
        posts.set(row.id, row)
    }
    if (posts.size < 3 || !posts.has(id)) continue
    seen.add(key)
    groups.push({ authorId: uid, handle: key, posts, cursor: confirmed.cursor })
    last.set(key, now)
  }
  return groups
}
// An absent post is not a new reading and a timeline error never invalidates an individual post.
export async function measureGroup(g: Group, signal: AbortSignal, read = readPublic) {
  const result: Post[] = []
  try {
    const page = (await read(timelinePath(g.authorId, g.cursor), signal)) as {
      code: number
      results?: unknown[]
    }
    const seen = new Set<string>()
    if (page.code !== 200 || !Array.isArray(page.results)) return { result }
    for (const entry of page.results) {
      const row = entry as { id?: string; author?: { id?: string } }
      if (typeof row?.id !== 'string' || row.author?.id !== g.authorId || seen.has(row.id)) continue
      const stored = g.posts.get(row.id)
      if (!stored) continue
      try {
        const post = measurePost({ code: 200, status: row }, stored, Date.now())
        result.push(post)
        seen.add(row.id)
      } catch {
        /* Leave the original ticket for independent verification. */
      }
    }
    return { result }
  } catch (e) {
    return { result, retryAt: e instanceof FeedError ? e.retryAt : undefined, failed: true }
  }
}
