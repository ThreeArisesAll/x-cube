import type { Edition, Workshop, LockedAccount, Post, Person } from './types.ts'
import { dateKey, DAY, same } from './types.ts'
import { dailyWindow, dailyPosts, dailyAccounts } from './analytics.ts'

export const boardNames: Record<string, string> = {
  all: '全站',
  image: '图片',
  video: '视频',
  article: '长文',
  prompt: '提示词',
  deal: '羊毛',
  tutorial: '教程',
  dark: '黑马',
}
export function findEdition(editions: Edition[], date: string, weekly = false) {
  const key = dailyWindow(date, weekly).key
  return editions.find((e) => e.weekly === weekly && e.key === key)
}
export function makeEdition(
  people: Person[],
  posts: Post[],
  asOf: number,
  date: string,
  weekly: boolean,
  sealed: number,
): Edition {
  const { key, freeze } = dailyWindow(date, weekly)
  // Never use the first measurement made after the selected close as evidence for an earlier rank.
  const measured = posts.filter((p) => p.fetched <= asOf || p.history.some((s) => s.at <= asOf))
  const values: Edition['values'] = {},
    orders: Edition['posts'] = {}
  for (const channel of [...(weekly ? ['all'] : Object.keys(boardNames)), 'articles']) {
    const list = dailyPosts(
      measured,
      asOf,
      date,
      weekly,
      channel === 'articles',
      channel === 'articles' ? 'all' : channel,
      asOf,
    )
    orders[channel] = list.map((p) => p.id)
    for (const { id, fetched, views, likes, replies, reposts, quotes, bookmarks } of list) {
      values[id] = { fetched, views, likes, replies, reposts, quotes, bookmarks }
    }
  }
  const accounts = (growth: boolean) =>
    dailyAccounts(people, measured, asOf, date, weekly, growth, asOf).map(({ person, ...stats }) => ({
      handle: person.handle,
      ...stats,
    }))
  return {
    state: asOf > freeze ? 'delayed' : 'sealed',
    key,
    weekly,
    cutoff: freeze,
    sourceAt: asOf,
    sealed,
    posts: orders,
    values,
    impact: weekly ? [] : accounts(false),
    growth: accounts(true),
  }
}
type Source = Pick<Workshop, 'posts' | 'people' | 'dataAt' | 'editions'>
export function editionPosts(w: Source, date: string, weekly = false, articles = false, channel = 'all') {
  const e = findEdition(w.editions, date, weekly)
  if (!e) return dailyPosts(w.posts, w.dataAt, date, weekly, articles, weekly ? 'all' : channel)
  if (e.state === 'missing') return []
  const ids =
    e.posts[articles ? 'articles' : weekly ? 'all' : Object.hasOwn(boardNames, channel) ? channel : 'all']
  const posts = new Map(w.posts.map((p) => [p.id, p]))
  return ids.flatMap((id) => {
    const p = posts.get(id)
    return p ? [{ ...p, ...e.values[id], history: p.history.filter((s) => s.at <= e.sourceAt) }] : []
  })
}
export function editionAccounts(w: Source, date: string, weekly = false, growth = false) {
  const e = findEdition(w.editions, date, weekly)
  if (!e) return dailyAccounts(w.people, w.posts, w.dataAt, date, weekly, growth)
  const accounts = weekly || growth ? e.growth : e.impact
  const index = new Map(w.people.map((p) => [p.handle.toLowerCase(), p]))
  return accounts.map(({ handle, ...stats }: LockedAccount) => ({
    person: index.get(handle.toLowerCase()) ?? { handle, name: handle, history: [] },
    ...stats,
  }))
}
export function boardWinners(edition: Edition, posts: Post[]) {
  const results = new Map<string, { name: string; rank: number; path: string }[]>()
  const once = (handles: string[], name: string, path: string) => {
    const seen = new Set<string>()
    handles.slice(0, 10).forEach((h, i) => {
      const key = h.toLowerCase()
      if (!h || seen.has(key)) return
      seen.add(key)
      const current = results.get(key) ?? []
      current.push({ name, rank: i + 1, path })
      results.set(key, current)
    })
  }
  const index = new Map(posts.map((p) => [p.id, p.handle]))
  const period = edition.weekly ? '周榜' : '日榜'
  const url = (route: string, extra = '') =>
    '/rankings/daily' + route + '?date=' + edition.key + (edition.weekly ? '&period=week' : '') + extra
  for (const [channel, ids] of Object.entries(edition.posts)) {
    const article = channel === 'articles'
    once(
      ids.map((id) => index.get(id) || ''),
      (article ? '长文' : channel === 'all' ? '帖子' : boardNames[channel] + '分类') + period,
      url(article ? '/articles' : '', article || channel === 'all' ? '' : '&channel=' + channel),
    )
  }
  once(
    edition.impact.map((a) => a.handle),
    '影响力' + period,
    url('/accounts'),
  )
  once(
    edition.growth.map((a) => a.handle),
    '涨粉' + period,
    url('/accounts', '&board=growth'),
  )
  return results
}

// The per-board record is one top-ten finish per author and edition, unlike
// the main board's top-twenty history, which counts each post separately.
export function boardHonors(editions: Edition[], posts: Post[], handle: string) {
  const entries = new Map<
    string,
    {
      name: string
      best: number
      gold: number
      silver: number
      bronze: number
      history: { date: string; rank: number; path: string; ordinal: number }[]
    }
  >()
  const own = posts.filter((p) => same(p.handle, handle))
  const closed = editions.filter((e) => e.state !== 'missing').sort((a, b) => a.cutoff - b.cutoff)
  for (const e of closed) {
    const results = boardWinners(e, own).get(handle.toLowerCase()) || []
    for (const { name, rank, path } of results) {
      let record = entries.get(name)
      if (!record) {
        record = { name, best: rank, gold: 0, silver: 0, bronze: 0, history: [] }
        entries.set(name, record)
      }
      record.best = Math.min(record.best, rank)
      if (rank === 1) record.gold++
      if (rank === 2) record.silver++
      if (rank === 3) record.bronze++
      record.history.push({ date: e.key, rank, path, ordinal: record.history.length + 1 })
    }
  }
  return Array.from(entries.values(), (entry) => ({ ...entry, history: entry.history.reverse() }))
}
export function recentWinners(w: Source, day: string, weekly: boolean, articles: boolean, channel: string) {
  const handles = new Map(w.posts.map((p) => [p.id, p.handle]))
  return championHistory(
    w.editions,
    w.dataAt,
    day,
    weekly,
    articles,
    channel,
    (date) => editionPosts(w, date, weekly, articles, channel)[0],
    (id) => handles.get(id),
  )
}
export function championHistory(
  editions: Edition[],
  at: number,
  day: string,
  weekly: boolean,
  articles: boolean,
  channel: string,
  firstPost: (day: string) => Post | undefined,
  author: (id: string) => string | undefined,
) {
  const end = dailyWindow(day, weekly).from
  return Array.from({ length: 7 }, (_, i) => dateKey(end - i * DAY * (weekly ? 7 : 1)))
    .filter((date) => dailyWindow(date, weekly).freeze <= at || !!findEdition(editions, date, weekly))
    .flatMap((date) => {
      const p = firstPost(date)
      const e = findEdition(editions, date, weekly)
      if (!p) return []
      const key = articles ? 'articles' : weekly ? 'all' : channel
      const previous = editions.filter(
        (x) => x.state !== 'missing' && x.weekly === weekly && x.cutoff < (e?.cutoff ?? 0),
      )
      const first =
        previous.length >= 14 &&
        !previous.some((x) => {
          const id = x.posts[key]?.[0]
          return id && same(author(id) || '', p.handle)
        })
      return [{ date, p, first, locked: !!e }]
    })
}

export type DailyBoard = {
  search: string
  kind: 'posts' | 'articles' | 'accounts'
  locked?: Pick<Edition, 'key' | 'sealed' | 'sourceAt' | 'state'>
  rows: Post[]
  accounts: ReturnType<typeof editionAccounts>
  champions: ReturnType<typeof recentWinners>
  previous?: string[]
}
