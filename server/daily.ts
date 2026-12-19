import { audience } from './audience.ts'
import { DAY, dateKey, dayAt } from '../shared/types.ts'
import type { Workshop, Post, Edition, Person } from '../shared/types.ts'
import { channelMatches, dailyWindow, growthLeaders, isChinese, rankAccounts } from '../shared/analytics.ts'
import {
  championHistory,
  editionAccounts,
  editionPosts,
  findEdition,
  boardNames,
} from '../shared/editions.ts'
import type { DailyBoard } from '../shared/editions.ts'
import { db, get, all, workspace } from './store.ts'
import { accountActivity, articleView } from './liveAccounts.ts'
import { originals } from './pool.ts'

const period = db.prepare(`SELECT value FROM docs INDEXED BY post_published WHERE collection='post'
 AND json_extract(value,'$.at') BETWEEN ? AND ? ORDER BY json_extract(value,'$.at') DESC,id DESC`)
export function periodPosts(day: string, weekly: boolean) {
  const range = dailyWindow(day, weekly)
  return Array.from(period.iterate(range.from, range.to), (row) => JSON.parse(String(row.value)) as Post)
}
// Only open boards can use current view counts. Historical reconstruction needs the earlier readings.
const byViews = db.prepare(`SELECT rowid ref,json_extract(value,'$.views') views
 FROM docs INDEXED BY post_activity WHERE ${originals} AND json_extract(value,'$.at') BETWEEN ? AND ?
 AND NOT coalesce(json_extract(value,'$.hotOnly'),0)
 AND coalesce(json_extract(value,'$.region'),'zh')<>'overseas' ORDER BY views DESC`)
const readPost = db.prepare('SELECT value FROM docs WHERE rowid=?')
export function periodCandidates(
  day: string,
  weekly: boolean,
  at: number,
  channel: string,
  visible?: (p: Post) => Post | undefined,
) {
  const { from, to, freeze } = dailyWindow(day, weekly)
  if (at > freeze) {
    const rows = audience(at).select(periodPosts(day, weekly), 'all', false)
    return visible ? rows.flatMap((p) => visible(p) ?? []) : rows
  }
  const { member } = audience(at)
  const rows: Post[] = []
  for (const row of byViews.iterate(from, Math.min(to, at))) {
    // Include every tie at the cutoff. The shared sorter breaks ties by the full status ID.
    if (rows.length >= 100 && row.views !== rows.at(-1)!.views) break
    const post = JSON.parse(String(readPost.get(row.ref!)!.value)) as Post
    const candidate = visible ? visible(post) : post
    if (
      candidate &&
      member(candidate.handle) &&
      channelMatches(candidate, channel) &&
      isChinese(candidate.text)
    )
      rows.push(candidate)
  }
  return rows
}
export function boardRows(
  editions: Edition[],
  at: number,
  day: string,
  weekly: boolean,
  channel: string,
  articles?: Post[],
) {
  const edition = findEdition(editions, day, weekly)
  const board = articles ? 'articles' : weekly || !Object.hasOwn(boardNames, channel) ? 'all' : channel
  const posts = edition
    ? (edition.posts[board] || []).flatMap((pid) => get<Post>('post', pid) ?? [])
    : articles
      ? audience(at).select(articles, 'all', false)
      : periodCandidates(day, weekly, at, board)
  return editionPosts({ people: [], posts, dataAt: at, editions }, day, weekly, !!articles, board)
}
export function boardAccounts(
  editions: Edition[],
  at: number,
  day: string,
  weekly: boolean,
  growth: boolean,
) {
  const locked = findEdition(editions, day, weekly)
  const group = locked ? null : audience(at)
  const people = locked
    ? (growth || weekly ? locked.growth : locked.impact).flatMap(
        (a) => get<Person>('person', a.handle.toLowerCase()) ?? [],
      )
    : all<Person>('person').filter((p) => group!.member(p.handle))
  if (locked) return editionAccounts({ people, posts: [], dataAt: at, editions }, day, weekly, growth)
  const { from, to, freeze } = dailyWindow(day, weekly)
  if (weekly || growth)
    return growthLeaders(people, accountActivity(from, to), Math.min(at, freeze), from, weekly)
  if (at <= freeze)
    return rankAccounts(
      people,
      accountActivity(from, to),
      Math.min(to, at),
      'total_views',
      '24h',
      from,
    ).slice(0, 100)
  return editionAccounts(
    { people, posts: periodPosts(day, weekly), dataAt: at, editions },
    day,
    weekly,
    growth,
  )
}

export function dailyView(
  id: string,
  providers: Workshop['providers'],
  origin: string,
  kind: DailyBoard['kind'],
  search: string,
): Workshop {
  const articles = kind === 'articles'
  const w = articles
    ? articleView(id, providers, origin)
    : { ...workspace(id, providers, origin), people: [], editions: [], posts: [] }
  const params = new URLSearchParams(search)
  const weekly = params.get('period') === 'week'
  const candidate = params.get('date') || ''
  const date =
    /^\d{4}-\d\d-\d\d$/.test(candidate) && Number.isFinite(dayAt(candidate)) ? candidate : dateKey(w.dataAt)
  const range = dailyWindow(date, weekly)
  const key = params.get('channel') || 'all'
  const channel = !weekly && Object.hasOwn(boardNames, key) ? key : 'all'
  const editions = all<Edition>('edition').filter((e) => e.weekly === weekly)
  const locked = findEdition(editions, range.key, weekly)
  const summary: DailyBoard = {
    kind,
    search,
    rows: [],
    accounts: [],
    champions: [],
    issues: editions
      .filter((e) => e.state !== 'missing')
      .map((e) => e.key)
      .sort()
      .reverse(),
  }
  if (locked)
    summary.locked = {
      state: locked.state,
      key: locked.key,
      sourceAt: locked.sourceAt,
      sealed: locked.sealed,
    }
  if (kind === 'accounts') {
    const growth = params.get('board') === 'growth'
    summary.accounts = boardAccounts(editions, w.dataAt, range.key, weekly, growth).map((r) => ({
      ...r,
      person: { ...r.person, history: [] },
    }))
  } else {
    const boardFor = (day: string) =>
      boardRows(editions, w.dataAt, day, weekly, channel, articles ? w.posts : undefined)
    summary.rows = boardFor(range.key)
    const previous = findEdition(editions, dateKey(range.from - DAY * (weekly ? 7 : 1)), weekly)
    if (previous && previous.state !== 'missing')
      summary.previous = boardFor(previous.key)
        .slice(0, 20)
        .map((p) => p.handle.toLowerCase())
    summary.champions = championHistory(
      editions,
      w.dataAt,
      range.key,
      weekly,
      articles,
      channel,
      (day) => (day === range.key ? summary.rows[0] : boardFor(day)[0]),
      (pid) => get<Post>('post', pid)?.handle,
    )
  }
  const me = get<Person>('person', w.me.handle.toLowerCase())
  return { ...w, people: me ? [me] : [], daily: summary }
}
