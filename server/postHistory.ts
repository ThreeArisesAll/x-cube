import { audience } from './audience.ts'
import { db, get } from './store.ts'
import type { LeaderSnapshot } from '../shared/coverage.ts'
import { DAY, type Post } from '../shared/types.ts'
import { original, isChinese } from '../shared/analytics.ts'

const samples = db.prepare(
  "SELECT value FROM docs WHERE collection='ranking-head' AND id BETWEEN ? AND ? ORDER BY id DESC",
)
function lastInterruption(post: Post, at: number) {
  const status = get<{ at: number; code: number }>('post-absence', post.id)
  if (!status || status.at > at || status.at < at - 7 * DAY) return
  const resumed = post.history.find((r) => r.source === 'FxEmbed' && r.at > status.at && r.at <= at)?.at
  return { ...status, resumed }
}
export function postHistory(post: Post, at: number) {
  const group = audience(at)
  const name = post.handle.toLowerCase()
  const check = (scope: 'all' | 'indexed') => {
    const [selected] = group.select([post], scope, true)
    if (!original(post)) return { why: '回复或转帖' }
    if (post.at < at - DAY || post.at > at) return { why: '不在 24 小时窗口内' }
    if (post.region === 'overseas' || !isChinese(post.text)) return { why: '非中文区作品' }
    if (group.role(name) === 'excluded') return { why: '作者已排除' }
    if (!selected || (selected.hotOnly && post.unavailableAt))
      return { why: post.unavailableAt ? '公开原帖不可用' : '作者或单帖证据不足' }
    const kind = group.reason(selected, scope)
    return {
      why: {
        tracked: '跟踪池',
        directory: '目录佐证',
        search: '热门检索',
        likes: '千赞补充',
        expanded: '扩展库',
        index: '本地检索候选',
      }[kind],
      views: selected.views,
      observed: selected.history.at(-1)?.at ?? selected.fetched,
    }
  }
  const history = []
  if (post.source === 'FxEmbed' || post.source === 'X Search') {
    for (const row of samples.iterate(
      String(Math.max(at - 7 * DAY, post.at)),
      String(Math.min(at, post.at + DAY + 3600000)),
    )) {
      const record = JSON.parse(String(row.value)) as LeaderSnapshot
      if (record.at < post.at || record.at > post.at + DAY || record.at > at) continue
      const strict = record.method === 'public-index' ? record.strictTop! : record.top
      const combined = record.method === 'public-index' ? record.top : record.indexedTop
      const rank = strict.findIndex((p) => p.id === post.id)
      const trial = record.comparisons?.indexed?.ids.indexOf(post.id)
      const broad = record.comparisons?.expanded?.ids.indexOf(post.id)
      history.push({
        at: record.at,
        rank: rank + 1 || null,
        trial: trial === undefined ? undefined : trial + 1 || null,
        broad: broad === undefined ? undefined : broad + 1 || null,
        views: strict[rank]?.views,
        observed: strict[rank]?.observed,
        trialViews: trial === undefined ? undefined : combined?.[trial]?.views,
        trialObserved: trial === undefined ? undefined : combined?.[trial]?.observed,
      })
    }
  }
  return {
    interruption:
      post.source === 'FxEmbed' || post.source === 'X Search' ? lastInterruption(post, at) : undefined,
    unavailableAt: post.unavailableAt && post.unavailableAt <= at ? post.unavailableAt : undefined,
    current: check('all'),
    experimental: group.mode === 'auto' ? check('indexed') : undefined,
    directoryAt: group.directory.get(name)?.at,
    firstSearch: group.first.get(post.id),
    lastSearch: group.lastHit.get(post.id),
    local: group.index.get(post.id),
    history,
  }
}
