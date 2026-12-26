import { audience, postScope } from './audience.ts'
import { setImmediate } from 'node:timers/promises'
import { DAY, HOUR, metrics, windows } from '../shared/types.ts'
import type { Post, Workshop, Person, Metric } from '../shared/types.ts'
import { classify, rankPosts, measuredSurge, surgeLeaders, velocity } from '../shared/analytics.ts'
import { changesSince, db, get, workspace, revision } from './store.ts'

// A 120-minute freshness limit plus a 90-minute comparison needs at most four hours.
// The full history stays on disk. Keep the last reading even if old, so it cannot pass as a new estimate.
function boardRow(p: Post, cutoff: number) {
  if (p.history.length > 1) {
    const recent = p.history.filter((s) => s.at >= cutoff - 4 * HOUR)
    p.history = recent.length ? recent : p.history.slice(-1)
  }
  return p
}
const interval = db.prepare(`SELECT value FROM docs INDEXED BY post_published WHERE collection='post'
 AND json_extract(value,'$.at')>=? AND json_extract(value,'$.at')<?`)
let index: { since: number; version: number; values: Map<string, Post> } | undefined
function loadWindow(from: number, cutoff: number) {
  const v = revision()
  const since = Math.floor(from / HOUR) * HOUR
  if (index && index.version !== v) {
    const changes = changesSince(index.version, v)
    if (!changes) index = undefined
    else
      for (const id of changes.posts) {
        const p = get<Post>('post', id)
        if (p && p.at >= index.since) index.values.set(id, boardRow(p, cutoff))
        else index.values.delete(id)
      }
  }
  index ??= { since: Number.MAX_SAFE_INTEGER, version: v, values: new Map() }
  index.version = v
  if (index.since > since) {
    // Expand only the missing interval. Do not hold a second copy of the entire query while parsing it.
    for (const row of interval.iterate(since, index.since)) {
      const p = boardRow(JSON.parse(String(row.value)), cutoff)
      index.values.set(p.id, p)
    }
    index.since = since
  }
  if (index.since < cutoff - 14 * DAY - HOUR) {
    index.since = Math.floor((cutoff - 14 * DAY) / HOUR) * HOUR
    for (const [id, p] of index.values) if (p.at < index.since) index.values.delete(id)
  }
  return index.values
}
// Give the HTTP server a turn between hours on a cold start. A request that arrives
// during this pass still loads its complete window and incorporates any intervening writes.
export async function preloadDay(signal: AbortSignal) {
  const at = get<number>('meta', 'dataAt')
  if (!at) return
  const span = get<{ mode: string }>('meta', 'ranking-policy')?.mode === 'auto' ? 7 * DAY : DAY
  for (let from = at; from >= at - span; from -= HOUR) {
    if (signal.aborted || (index && index.since <= at - span)) return
    loadWindow(from, at)
    await setImmediate()
  }
}
export function rollingPosts(from: number) {
  const cutoff = get<number>('meta', 'dataAt') || Date.now()
  const rows: Post[] = []
  for (const p of loadWindow(from, cutoff).values()) if (p.at >= from && p.at <= cutoff) rows.push(p)
  return rows
}
export function liveBoard(
  id: string,
  providers: Workshop['providers'],
  origin: string,
  search: string,
): Workshop {
  const attrs = workspace(id, providers, origin)
  const person = get<Person>('person', attrs.me.handle.toLowerCase())
  return { ...attrs, people: person ? [person] : [], editions: [], ...boardPage(attrs.dataAt, search) }
}
function rankBoard(at: number, q: URLSearchParams, include?: (p: Post) => boolean) {
  const range = q.get('window') || '24h'
  const window = ['1h', '6h', '24h', '7d'].includes(range) ? range : '24h'
  const surge = q.get('tab') === 'surge',
    key = q.get('sort') || ''
  const sort = Object.hasOwn(metrics, key) ? (key as Metric) : surge ? 'surge' : 'views'
  const start = at - windows[window] * HOUR
  const pool = rollingPosts(surge ? at - 7 * DAY : start)
  const raw = include ? pool.filter(include) : pool
  const group = audience(at)
  const scope = postScope(q.get('scope'), group.mode, surge)
  const data = group.select(raw, scope, !surge)
  const structure = q.get('structure') || ''
  const rows = rankPosts(
    structure ? data.map((p) => (p.structure ? p : { ...classify(p), ...p })) : data,
    at,
    {
      window,
      sort,
      q: q.get('q') || '',
      channel: q.get('channel') || 'all',
      tab: surge ? 'surge' : 'hot',
      structure,
    },
  )
  const leaderIds = surge ? surgeLeaders(group.select(raw, 'ai', false), at) : new Set<string>()
  let searchOnly = 0,
    indexedOnly = 0
  for (const p of rows) {
    if (!p.hotOnly) continue
    if (group.reason(p, scope) === 'index') indexedOnly++
    else searchOnly++
  }
  return {
    rows,
    leaderIds,
    group,
    scope,
    high: rows.length ? (sort === 'surge' ? velocity(rows[0], at) : rows[0][sort]) || 1 : 1,
    admitted:
      scope === 'indexed'
        ? [...group.tracked].filter((h) => group.member(h, 'indexed')).length
        : group.tracked.size,
    searchOnly,
    indexedOnly,
    measured: surge ? data.filter((p) => measuredSurge(p, at)).length : 0,
  }
}

let lastBoard:
  | {
      key: string
      include?: (p: Post) => boolean
      result: ReturnType<typeof rankBoard>
    }
  | undefined

export function boardPage(at: number, search: string, include?: (p: Post) => boolean) {
  const q = new URLSearchParams(search)
  const rank = Number(q.get('start'))
  q.delete('start')
  const key = q.toString()
  if (
    !lastBoard ||
    lastBoard.key !== key ||
    lastBoard.include !== include ||
    lastBoard.result.group !== audience(at)
  ) {
    lastBoard = { key, include, result: rankBoard(at, q, include) }
  }
  const { rows, leaderIds, group, scope, high, admitted, searchOnly, indexedOnly, measured } =
    lastBoard.result
  const offset = Number.isSafeInteger(rank) && rank > 1 ? Math.max(0, Math.min(rows.length, rank) - 1) : 0
  const visible = rows.slice(offset, offset + 100)
  return {
    posts: visible.map((p) => ({
      ...classify(p),
      ...p,
      history: p.history.filter((v) => v.at >= at - 4 * HOUR),
    })),
    liveBoard: {
      search,
      scope,
      mode: group.mode,
      basis: Object.fromEntries(
        visible.map((p) => [
          p.id,
          {
            kind: group.reason(p, scope),
            hotAt: group.first.get(p.id),
            lastHit: group.lastHit.get(p.id),
            searchReading: group.searchReading(p),
            indexed: group.reason(p, scope) === 'index' ? group.index.get(p.id) : undefined,
            observed: p.history.at(-1)?.at ?? p.fetched,
          },
        ]),
      ),
      admitted,
      ai: group.core.size,
      searchOnly,
      indexedOnly,
      total: rows.length,
      offset,
      high,
      measured,
      leaders: visible.filter((p) => leaderIds.has(p.id)).map((p) => p.id),
    },
  }
}
