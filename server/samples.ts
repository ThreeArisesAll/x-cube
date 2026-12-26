import { DAY } from '../shared/types.ts'
import { baselines, classify, inRange, original, rankPosts, sum } from '../shared/analytics.ts'
import { topics } from '../shared/radar.ts'
import type { SampleRequest, SampleResult } from '../shared/research.ts'
import { get, postsFor, user, wordIndex } from './store.ts'
import { rollingPosts } from './liveBoard.ts'
import { baselineLookup } from './pool.ts'

export function samplesFor(id: string, request: SampleRequest): SampleResult {
  const at = get<number>('meta', 'dataAt') || Date.now()
  const mine = request.kind === 'week' ? postsFor([user(id).me.handle]) : []
  const rows =
    request.kind === 'week'
      ? mine
          .filter((p) => original(p) && inRange(p, at, 7))
          .sort((a, b) => (b.views ?? 0) - (a.views ?? 0) || b.at - a.at || b.id.localeCompare(a.id))
      : request.kind === 'morning'
        ? rankPosts(rollingPosts(at - DAY), at, { window: '24h', sort: 'bookmarks' })
        : wordIndex.matching(
            request.query,
            at - (request.kind === 'examples' ? 30 : request.days) * DAY,
            at,
          )
  if (request.kind === 'playbook') rows.sort((a, b) => (b[request.metric] ?? 0) - (a[request.metric] ?? 0))
  const own = request.kind === 'week' && baselines(mine, at)
  const baseline = own ? (handle: string) => own.get(handle.toLowerCase()) : baselineLookup(at)
  const items = rows.slice(0, request.kind === 'playbook' ? 20 : 6).map((p) => ({
    ...classify(p),
    ...p,
    baseline: baseline(p.handle),
    history: [],
    article: undefined,
  }))
  const trends =
    request.kind === 'playbook'
      ? []
      : topics(rows, at, request.kind === 'morning' ? 1 : 30)
          .slice(0, 5)
          .map(({ id, name, count }) => ({ id, name, count }))
  return {
    items,
    total: rows.length,
    authors: new Set(rows.map((p) => p.handle.toLowerCase())).size,
    views: sum(rows, (p) => p.views),
    bookmarks: sum(rows, (p) => p.bookmarks),
    trends,
  }
}
