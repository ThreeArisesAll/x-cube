import { DAY, dateKey, dayAt } from '../shared/types.ts'
import type { Workshop, Post, Edition, Person } from '../shared/types.ts'
import { dailyWindow } from '../shared/analytics.ts'
import {
  championHistory,
  editionAccounts,
  editionPosts,
  findEdition,
  boardNames,
} from '../shared/editions.ts'
import type { DailyBoard } from '../shared/editions.ts'
import { db, get, all, workspace } from './store.ts'
import { articleView } from './liveAccounts.ts'

const period = db.prepare(`SELECT value FROM docs INDEXED BY post_published WHERE collection='post'
 AND json_extract(value,'$.at') BETWEEN ? AND ? ORDER BY json_extract(value,'$.at') DESC,id DESC`)
export function periodPosts(day: string, weekly: boolean) {
  const range = dailyWindow(day, weekly)
  return Array.from(period.iterate(range.from, range.to), (row) => JSON.parse(String(row.value)) as Post)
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
    : (articles ?? periodPosts(day, weekly))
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
  const people = locked
    ? (growth || weekly ? locked.growth : locked.impact).flatMap(
        (a) => get<Person>('person', a.handle.toLowerCase()) ?? [],
      )
    : all<Person>('person')
  const posts = locked ? [] : periodPosts(day, weekly)
  return editionAccounts({ people, posts, dataAt: at, editions }, day, weekly, growth)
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
  const summary: DailyBoard = { kind, search, rows: [], accounts: [], champions: [] }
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
