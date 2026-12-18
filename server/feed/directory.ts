import { z } from 'zod'
import { parseLink, snowflake } from '../ingest.ts'
import { HOUR, DAY, same } from '../../shared/types.ts'
import { seedAuthor, setFeed } from './roster.ts'
import { transaction, db, put, get } from '../store.ts'
import PQueue from 'p-queue'

const account = z.object({ handle: z.string().regex(/^\w{1,15}$/) })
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
export async function refreshDirectory(signal: AbortSignal) {
  const now = Date.now()
  let issue: string | undefined
  const leads = new Map<string, { handle: string; id: string }>()
  const ranked = new Set<string>()
  const read = (path: string) => readDirectory(path, signal, now)
  try {
    for (const track of ['', 'ai', 'finance', 'media', 'crypto']) {
      for (const [hours, sort] of [
        ['24', 'views'],
        ['6', 'heat'],
      ]) {
        const query = new URLSearchParams({ hours, sort, limit: '30' })
        if (track) query.set('track', track)
        for (const row of directoryRows(await read('hot?' + query), now))
          leads.set(row.handle.toLowerCase(), row)
      }
    }
    for (const by of ['views', 'posts', 'gain']) {
      const raw = await read('rank?when=today&by=' + by + '&limit=50')
      const data = z.object({ rows: z.array(z.object({ account })).max(50) }).parse(raw)
      for (const item of data.rows) ranked.add(item.account.handle.toLowerCase())
    }
    const known = db.prepare('SELECT userId,proof FROM feed_authors WHERE handle=?')
    let lookups = 0
    for (const handle of ranked) {
      if (leads.has(handle) || known.get(handle) || lookups >= 8) continue
      lookups++
      const proof = await publicProof(handle, signal, now)
      if (proof) leads.set(handle, { handle, id: proof })
    }
  } catch (err) {
    issue = err instanceof Error && err.message.startsWith('目录') ? err.message : '本轮未读完公开目录'
  }
  if (signal.aborted) return
  transaction(() => {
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
