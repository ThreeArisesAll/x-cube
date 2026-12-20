import { originals } from '../pool.ts'
import { directoryAt, rememberDirectory, type DirectoryEntry } from '../directoryEvidence.ts'
import { z } from 'zod'
import { parseLink, snowflake } from '../ingest.ts'
import { HOUR, DAY, same } from '../../shared/types.ts'
import { feedPlan, seedAuthor, setFeed } from './roster.ts'
import { transaction, db, put, get, recordChanges } from '../store.ts'
import PQueue from 'p-queue'

const account = z.object({ handle: z.string().regex(/^\w{1,15}$/), track: z.string().max(50).nullish() })
const identity = z.object({ url: z.string(), created_at: z.string(), id: z.string(), account })
export function directoryRows(body: unknown, now: number, age = DAY) {
  const { rows } = z.object({ rows: z.array(z.unknown()).max(30) }).parse(body)
  const valid = new Map<string, { handle: string; id: string }>()
  for (const source of rows) {
    const entry = identity.safeParse(source)
    if (!entry.success) continue
    const { id, account, url, created_at } = entry.data,
      link = parseLink(url),
      time = snowflake(id)
    if (
      !link ||
      link.id !== id ||
      !same(link.handle, account.handle) ||
      !Number.isFinite(time) ||
      time > now ||
      time < now - age ||
      !(Math.abs(time - Date.parse(created_at)) < 2000)
    )
      continue
    const key = account.handle.toLowerCase()
    const previous = valid.get(key)
    if (!previous || snowflake(previous.id) < time) valid.set(key, link)
  }
  return [...valid.values()]
}
// Discovery and new watchlist authors share a single request budget.
const queue = new PQueue({ concurrency: 1, intervalCap: 1, interval: 1250, strict: true })
type DirectoryState = { day: number; accounts: number; pausedUntil: number }
async function readDirectory(path: string, signal: AbortSignal | undefined, start: number) {
  return queue.add(
    async () => {
      const now = Date.now(),
        day = Math.floor(now / DAY)
      if (now - start > 65000) throw Error('目录读取时间到达本轮上限')
      const state = get<DirectoryState>('meta', 'directory-usage') ?? { day, accounts: 0, pausedUntil: 0 }
      if (state.pausedUntil > now) throw Error('目录正在冷却')
      if (state.day !== day) {
        state.day = day
        state.accounts = 0
      }
      if (path.startsWith('account/')) {
        if (state.accounts >= 280) throw Error('目录今日账号查询额度已用完')
        state.accounts++
        put('meta', 'directory-usage', state)
      }
      const response = await fetch('https://lanbuzhu.org/api/open/v1/' + path, {
        headers: {
          accept: 'application/json',
          'user-agent': 'Local-Creator-Workshop/1.0 (public directory)',
        },
        credentials: 'omit',
        redirect: 'error',
        signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(12000)]) : AbortSignal.timeout(12000),
      })
      if (response.status === 404 && path.startsWith('account/')) return { top: [] }
      if (!response.ok) {
        if ([429, 503, 401, 403, 451].includes(response.status)) {
          const retry = response.headers.get('retry-after')
          const after =
            retry && /^\d+$/.test(retry) ? Date.now() + Number(retry) * 1000 : Date.parse(retry || '')
          const stop = response.status === 503 ? Date.now() + 30000 : (day + 1) * DAY
          state.pausedUntil = Math.max(stop, Number.isFinite(after) ? after : 0)
          put('meta', 'directory-usage', state)
        }
        throw Error('目录暂不可用 HTTP ' + response.status)
      }
      return response.json()
    },
    { signal },
  )
}
export async function publicProof(handle: string, signal?: AbortSignal, start = Date.now()) {
  if (!/^\w{1,15}$/.test(handle)) return
  const data = await readDirectory('account/' + handle, signal, start)
  return directoryRows({ rows: data.top }, Date.now(), 30 * DAY).find((p) => same(p.handle, handle))?.id
}
export async function directoryProfile(handle: string, signal?: AbortSignal, start = Date.now()) {
  if (!/^\w{1,15}$/.test(handle)) throw Error('无效作者')
  const data = await readDirectory('account/' + handle, signal, start)
  if (!data?.account) return null
  const info = account
    .extend({
      track: z.string().nullable(),
      is_blue: z.boolean().optional(),
      suspected_limited: z.boolean().optional(),
      status: z.string().optional(),
    })
    .parse(data.account)
  if (!same(handle, info.handle)) throw Error('目录作者不符')
  return info
}
// Only send handles already observed on public original posts to the public directory.
export function directoryCandidates(now: number, already: Set<string>) {
  const candidates = db.prepare(`WITH top AS MATERIALIZED (
 SELECT rowid AS rid, json_extract(value,'$.views') AS views FROM docs INDEXED BY post_activity
 WHERE ${originals} AND json_extract(value,'$.at') BETWEEN ? AND ?
 AND json_extract(value,'$.region') IS NOT 'overseas'
 AND json_extract(value,'$.views')>=10000
 ORDER BY views DESC,rowid LIMIT 400)
 SELECT lower(json_extract(value,'$.handle')) AS handle FROM top JOIN docs ON docs.rowid=top.rid
 WHERE json_extract(value,'$.source')='FxEmbed'
 GROUP BY handle ORDER BY max(views) DESC,handle LIMIT 200`)
  const known = directoryAt(db, now)
  const recent = get<Record<string, number>>('meta', 'directory-checked') ?? {}
  return candidates
    .all(now - DAY, now)
    .map((r) => String(r.handle))
    .filter((h) => !already.has(h) && !known.has(h) && !(recent[h] > now - 7 * DAY))
}
export async function refreshDirectory(signal: AbortSignal) {
  const now = Date.now()
  let issue: string | undefined
  const leads = new Map<string, { handle: string; id: string }>()
  const ranked = new Set<string>()
  const members: DirectoryEntry[] = []
  const read = (path: string) => readDirectory(path, signal, now)
  try {
    for (const track of ['', 'ai', 'finance', 'media', 'crypto']) {
      for (const [hours, sort] of [
        ['24', 'views'],
        ['6', 'heat'],
      ]) {
        const query = new URLSearchParams({ hours, sort, limit: '30' })
        if (track) query.set('track', track)
        const body = await read('hot?' + query)
        const entries = directoryRows(body, now)
        const handles = new Set(entries.map((row) => row.handle.toLowerCase()))
        for (const row of entries) leads.set(row.handle.toLowerCase(), row)
        for (const raw of body.rows) {
          const parsed = identity.safeParse(raw)
          if (parsed.success && handles.has(parsed.data.account.handle.toLowerCase()))
            members.push({ handle: parsed.data.account.handle, track: parsed.data.account.track ?? null })
        }
      }
    }
    for (const by of ['views', 'posts', 'gain']) {
      const raw = await read('rank?when=today&by=' + by + '&limit=50')
      const data = z.object({ rows: z.array(z.object({ account })).max(50) }).parse(raw)
      for (const item of data.rows) {
        ranked.add(item.account.handle.toLowerCase())
        members.push({ handle: item.account.handle, track: item.account.track ?? null })
      }
    }
    const known = db.prepare('SELECT userId,proof FROM feed_authors WHERE handle=?')
    let lookups = 0
    for (const handle of ranked) {
      if (leads.has(handle) || known.get(handle) || lookups >= 4) continue
      lookups++
      const proof = await publicProof(handle, signal, now)
      if (proof) leads.set(handle, { handle, id: proof })
    }
  } catch (err) {
    issue = err instanceof Error && err.message.startsWith('目录') ? err.message : '本轮未读完公开目录'
  }
  if (signal.aborted) return
  transaction(() => {
    if (members.length) {
      rememberDirectory(db, members, Date.now())
      recordChanges({ posts: [], people: [] })
    }
    for (const { handle, id } of leads.values())
      seedAuthor(handle, null, id, '蓝不住 lanbuzhu.org', 70, now)
    const promote = db.prepare('UPDATE feed_authors SET priority=max(priority,68) where handle=?')
    for (const handle of ranked) promote.run(handle)
    setFeed({
      directoryAt: now,
      directoryCount: leads.size,
      directoryIssue: issue,
      nextDirectory: now + 2 * HOUR,
    })
  })
}

// Eight profile checks per hour leave room for four ranked leads per two hours
// and individual watchlist lookups in the shared 280/day account budget.
export async function reviewCandidates(signal: AbortSignal) {
  const now = Date.now()
  const plan = feedPlan()
  if (!plan.enabled || signal.aborted || (plan.nextReview ?? 0) > now) return
  const handles = directoryCandidates(now, new Set()).slice(0, 8)
  const checked = new Map<string, number>()
  const members: DirectoryEntry[] = []
  let reviewIssue: string | undefined
  try {
    for (const handle of handles) {
      if (signal.aborted || !feedPlan().enabled) break
      const info = await directoryProfile(handle, signal, now)
      checked.set(handle, Date.now())
      if (info) members.push({ handle, track: info.track })
    }
  } catch (e) {
    reviewIssue = e instanceof Error && e.message.startsWith('目录') ? e.message : '本轮未读完作者资料'
  }
  if (signal.aborted || !feedPlan().enabled) return
  const at = Date.now()
  transaction(() => {
    const past = get<Record<string, number>>('meta', 'directory-checked') ?? {}
    put(
      'meta',
      'directory-checked',
      Object.fromEntries([...Object.entries(past).filter(([, t]) => t > now - 7 * DAY), ...checked]),
    )
    if (members.length) {
      rememberDirectory(db, members, at)
      recordChanges({ posts: [], people: [] })
    }
    setFeed({
      reviewAt: at,
      reviewed: checked.size,
      verified: members.length,
      nextReview: now + HOUR,
      reviewIssue,
    })
  })
  return { at, checked: checked.size, members: members.length, reviewIssue }
}
