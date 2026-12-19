import { HOUR, dateKey, dayAt, windows } from '../shared/types.ts'
import type { Workshop, Post, Person } from '../shared/types.ts'
import {
  rankAccounts,
  appearances,
  enrich,
  dailyAccounts,
  dailyPosts,
  dailyWindow,
} from '../shared/analytics.ts'
import type { AccountPost } from '../shared/analytics.ts'
import { championHistory, boardNames } from '../shared/editions.ts'
import { boardPage } from './liveBoard.ts'
import { articleRows } from './liveAccounts.ts'
import { periodCandidates, periodPosts } from './daily.ts'
import { entryReferences } from './insight.ts'
import { get, revision, postsFor, publishedSince } from './store.ts'
import { sourceName } from './feed/parse.ts'

export const publicSource = (row: { source?: string }) =>
  row.source === sourceName || row.source === 'X Search'
function excerpt(p: Post): Post {
  const { article, analysis, baseline, ...item } = p
  return { ...item, text: p.text.slice(0, 280), history: p.history.filter(publicSource) }
}
function publicPerson(p: Post): Person {
  return { handle: p.handle, name: p.name, avatar: p.avatar, history: [] }
}
function publicPeriod(date: string, weekly: boolean) {
  return periodPosts(date, weekly).filter(publicSource).map(excerpt)
}

// Never load a private workspace to render an anonymous page.
export function guestView(origin: string, screen?: string, key?: string, search = ''): Workshop {
  const dataAt = get<number>('meta', 'dataAt') || Date.now()

  const view: Workshop = {
    patternCopies: [],
    editions: [],
    revision: revision(),
    me: { id: '', handle: '', name: '', field: '', created: 0, code: '', bio: '', owner: false },
    posts: [],
    people: [],
    dataAt,
    alerts: [],
    drafts: [],
    prefs: {},
    watched: [],
    ledger: [],
    groups: [],
    members: [],
    rewards: [],
    referred: [],
    signals: [],
    keys: [],
    visits: [],
    prompts: [],
    checkins: [],
    tasks: {},
    videos: [],
    providers: { video: false, grok: false, email: false },
    origin,
  }
  const q = new URLSearchParams(search)
  if (screen === 'live-board') {
    const { posts, liveBoard } = boardPage(dataAt, search, publicSource)
    return { ...view, liveBoard, posts: posts.map(excerpt) }
  }
  if (screen === 'live-accounts') {
    const span = q.get('window') || '24h'
    const range = ['1h', '24h', '7d', '30d'].includes(span) ? span : '24h'
    const board = q.get('board') || 'posts'
    const people = new Map<string, Person>()
    const stream = function* (): IterableIterator<AccountPost> {
      for (const p of publishedSince(dataAt - windows[range] * HOUR)) {
        if (!publicSource(p)) continue
        people.set(p.handle.toLowerCase(), publicPerson(p))
        yield p
      }
    }
    const profiles = function* () {
      for (const [h, p] of people) {
        p.history = get<Person>('person', h)?.history.filter(publicSource) ?? []
        yield p
      }
    }
    const ranked = rankAccounts(profiles(), stream(), dataAt, board, range)
    view.liveAccounts = {
      search,
      total: ranked.length,
      rows: ranked.slice(0, 50).map((r) => ({ ...r, person: { ...r.person, history: [] } })),
    }
  }
  if (screen === 'article-view') view.posts = articleRows(dataAt).filter(publicSource).map(excerpt)
  if (screen === 'creator' || screen === 'entry') {
    const ref = screen === 'entry' && key && /^\d{5,23}$/.test(key) ? get<Post>('post', key) : undefined
    if (screen === 'entry' && (!ref || !publicSource(ref))) return view
    const handle = ref?.handle || key
    if (!handle || !/^\w{1,15}$/.test(handle)) return view
    const posts = enrich(postsFor([handle]).filter(publicSource).map(excerpt), dataAt)
    view.posts = posts
    view.people = posts.length ? [publicPerson(posts[0])] : []
    if (ref) {
      const refs = entryReferences(ref)
      view.insight = {
        related: refs.related.filter(publicSource).map(excerpt),
        quotes: refs.quotes.filter(publicSource).map(excerpt),
      }
      const day = dateKey(ref.at)
      view.selectedRank = {
        id: ref.id,
        rank: dailyPosts(publicPeriod(day, false), dataAt, day).findIndex((p) => p.id === ref.id) + 1,
      }
    } else {
      view.authorBoards = {
        day: appearances(posts, dataAt, handle, 'day', [], publicPeriod),
        week: appearances(posts, dataAt, handle, 'week', [], publicPeriod),
      }
    }
  }
  if (screen === 'daily-board') {
    const kind = key === 'accounts' || key === 'articles' ? key : 'posts'
    const date = q.get('date') || ''
    const weekly = q.get('period') === 'week'
    const channel = q.get('channel') || 'all'
    const tag = weekly || !Object.hasOwn(boardNames, channel) ? 'all' : channel
    const day = dailyWindow(
      /^\d{4}-\d\d-\d\d$/.test(date) && Number.isFinite(dayAt(date)) ? date : dateKey(dataAt),
      weekly,
    ).key
    const summary: NonNullable<Workshop['daily']> = { kind, search, rows: [], accounts: [], champions: [] }
    if (kind === 'accounts') {
      const rows = publicPeriod(day, weekly)
      const people = new Map(rows.map((p) => [p.handle.toLowerCase(), publicPerson(p)]))
      for (const [h, p] of people) p.history = get<Person>('person', h)?.history.filter(publicSource) ?? []
      summary.accounts = dailyAccounts(
        [...people.values()],
        rows,
        dataAt,
        day,
        weekly,
        q.get('board') === 'growth',
      ).map((r) => ({ ...r, person: { ...r.person, history: [] } }))
    } else {
      const articles = kind === 'articles'
      if (articles) view.posts = articleRows(dataAt).filter(publicSource).map(excerpt)
      const board = (d: string) =>
        dailyPosts(
          articles
            ? view.posts
            : periodCandidates(d, weekly, dataAt, tag, (p) => (publicSource(p) ? excerpt(p) : undefined)),
          dataAt,
          d,
          weekly,
          articles,
          tag,
        )
      summary.rows = board(day)
      summary.champions = championHistory(
        [],
        dataAt,
        day,
        weekly,
        articles,
        tag,
        (d) => (d === day ? summary.rows[0] : board(d)[0]),
        () => undefined,
      )
    }
    view.daily = summary
  }
  return view
}
