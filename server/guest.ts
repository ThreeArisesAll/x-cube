import { publicBio } from './feed/roster.ts'
import { postHistory } from './postHistory.ts'
import { audience, rankScope } from './audience.ts'
import { DAY, HOUR, dateKey, dayAt, windows } from '../shared/types.ts'
import type { Workshop, Post, Person, Edition } from '../shared/types.ts'
import {
  typeAt,
  rankAccounts,
  appearances,
  enrich,
  dailyAccounts,
  dailyPosts,
  dailyWindow,
} from '../shared/analytics.ts'
import type { AccountPost } from '../shared/analytics.ts'
import { boardHonors, championHistory, boardNames, findEdition } from '../shared/editions.ts'
import { boardPage } from './liveBoard.ts'
import { articleRows } from './liveAccounts.ts'
import { periodCandidates, periodPosts } from './daily.ts'
import { entryReferences } from './insight.ts'
import { db, all, get, revision, postsFor, publishedSince } from './store.ts'
import { sourceName } from './feed/parse.ts'

export const publicSource = (row: { source?: string }) =>
  row.source === sourceName || row.source === 'X Search'
function excerpt(p: Post): Post {
  const { article, rating, analysis, baseline, ...item } = p
  return { ...item, text: p.text.slice(0, 280), history: p.history.filter(publicSource) }
}
function publicPerson(p: Post): Person {
  return { handle: p.handle, name: p.name, avatar: p.avatar, history: [] }
}
function publicPeriod(date: string, weekly: boolean) {
  return periodPosts(date, weekly).filter(publicSource).map(excerpt)
}

// A sealed ranking must never reveal imported records or use later readings.
function publicLockedPost(edition: Edition, id: string) {
  const p = get<Post>('post', id)
  const frozen = edition.values[id]
  if (!p || !frozen || !publicSource(p)) return
  const sample = p.history.find((s) => s.at === frozen.fetched && publicSource(s))
  if (!sample || sample.at > edition.sourceAt || sample.views !== frozen.views) return
  return excerpt({
    ...p,
    type: typeAt(p, edition.sourceAt),
    views: sample.views,
    likes: sample.likes ?? null,
    bookmarks: sample.bookmarks ?? null,
    reposts: sample.reposts ?? null,
    quotes: sample.quotes ?? null,
    replies: sample.replies ?? null,
    fetched: sample.at,
    history: p.history.filter((s) => s.at <= sample.at),
  })
}

function publicWinners(edition: Edition, board: string) {
  return (edition.posts[board] ?? []).flatMap((id) => publicLockedPost(edition, id) ?? [])
}

function publicAccounts(edition: Edition, growth: boolean) {
  const accounts = growth || edition.weekly ? edition.growth : edition.impact
  if (!accounts.length) return []
  const { from, to } = dailyWindow(edition.key, edition.weekly)
  const posts = postsFor(accounts.map((r) => r.handle)).flatMap((p) => {
    if (!publicSource(p) || p.at < from || p.at > to) return []
    const observed = p.history.findLast((s) => s.at <= edition.sourceAt && publicSource(s))
    if (!observed) return []
    return [
      {
        ...p,
        type: typeAt(p, edition.sourceAt),
        fetched: observed.at,
        views: observed.views,
        replies: observed.replies ?? null,
      },
    ]
  })
  const people = new Map(posts.map((p) => [p.handle.toLowerCase(), publicPerson(p)]))
  for (const { handle } of accounts) {
    const key = handle.toLowerCase()
    const history =
      get<Person>('person', key)?.history.filter((s) => s.at <= edition.sourceAt && publicSource(s)) ?? []
    if (history.length) people.set(key, { ...(people.get(key) ?? { handle, name: handle }), history })
  }
  const visible = dailyAccounts(
    [...people.values()],
    posts,
    edition.sourceAt,
    edition.key,
    edition.weekly,
    growth,
    edition.sourceAt,
  )
  const rows = new Map(visible.map((row) => [row.person.handle.toLowerCase(), row]))
  return accounts.flatMap((r) => {
    const current = rows.get(r.handle.toLowerCase())
    return current && r.value === current.value ? [current] : []
  })
}

// Rebuild only boards on which this author's public work was actually listed.
// Filter before indexing the result, so private imports do not reveal a position.
function publicFinishes(edition: Edition, handle: string, eligible: Set<string>): Edition {
  const posts: Edition['posts'] = { all: [] }
  const values: Edition['values'] = {}
  for (const [board, ids] of Object.entries(edition.posts)) {
    if (!ids.some((id) => eligible.has(id))) continue
    const top: string[] = []
    for (const id of ids) {
      const p = publicLockedPost(edition, id)
      if (!p) continue
      top.push(p.id)
      if (eligible.has(id)) values[id] = edition.values[id]
      if (top.length === (board === 'all' ? 20 : 10)) break
    }
    posts[board] = top
  }
  const accounts = (growth: boolean) => {
    const stored = growth ? edition.growth : edition.impact
    if (!stored.some((r) => r.handle.toLowerCase() === handle.toLowerCase())) return []
    const verified = new Set(publicAccounts(edition, growth).map((p) => p.person.handle.toLowerCase()))
    return stored.filter((r) => verified.has(r.handle.toLowerCase())).slice(0, 10)
  }
  return { ...edition, posts, values, impact: accounts(false), growth: accounts(true) }
}

// The preference withdraws a local registration, not independently collected public sources.
function hiddenRegistrations(at: number) {
  const hidden = db
    .prepare(
      "SELECT lower(json_extract(value,'$.me.handle')) h FROM docs WHERE collection='user' AND json_extract(value,'$.prefs.rankRegistration')=0",
    )
    .all()
  return new Set(hidden.map((r) => String(r.h)).filter((h) => !audience(at).member(h)))
}
function withheld(index: number): Post {
  return {
    id: 'withheld-' + index,
    handle: '',
    name: '该账号未公开',
    at: 0,
    fetched: 0,
    text: '',
    form: '纯文字',
    type: '原创',
    source: '',
    url: '',
    history: [],
    views: null,
    likes: null,
    replies: null,
    reposts: null,
    quotes: null,
    bookmarks: null,
  }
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
    const group = audience(dataAt),
      scope = rankScope(q.get('scope'), true)
    const people = new Map<string, Person>()
    const stream = function* (): IterableIterator<AccountPost> {
      for (const p of publishedSince(dataAt - windows[range] * HOUR)) {
        if (!publicSource(p) || !group.member(p.handle, scope)) continue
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
      scope,
      mode: group.mode,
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
    if (!ref && posts.length) view.authorScope = audience(dataAt).role(handle)
    view.people = posts.length ? [publicPerson(posts[0])] : []
    if (hiddenRegistrations(dataAt).has(handle.toLowerCase())) return view
    const editions = all<Edition>('edition')
    if (ref) {
      const refs = entryReferences(ref)
      view.insight = {
        ranking: postHistory(ref, dataAt),
        related: refs.related.filter(publicSource).map(excerpt),
        quotes: refs.quotes.filter(publicSource).map(excerpt),
      }
      const day = dateKey(ref.at)
      const frozen = findEdition(editions, day)
      const rows = frozen
        ? publicWinners(frozen, 'all')
        : dailyPosts(audience(dataAt).select(publicPeriod(day, false), 'all', false), dataAt, day)
      view.selectedRank = { id: ref.id, rank: rows.findIndex((p) => p.id === ref.id) + 1 }
    } else {
      if (posts.length) {
        view.people[0].bio = publicBio(handle, dataAt)
        const publicHistory =
          get<Person>('person', handle.toLowerCase())?.history.filter(
            (r) => publicSource(r) && r.at <= dataAt && r.at >= dataAt - 92 * DAY,
          ) ?? []
        view.people[0].history = publicHistory.map(({ at, source, followers, posts, following }) => ({
          at,
          source,
          followers,
          posts,
          following,
        }))
      }
      const eligible = new Set(posts.map((p) => p.id))
      const visible = editions.map((e) => publicFinishes(e, handle, eligible))
      view.honors = posts.length ? boardHonors(visible, posts, handle) : []
      const period = (d: string, w: boolean) => audience(dataAt).select(publicPeriod(d, w), 'all', false)
      view.authorBoards = {
        day: appearances(posts, dataAt, handle, 'day', visible, period),
        week: appearances(posts, dataAt, handle, 'week', visible, period),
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
    const editions = all<Edition>('edition').filter((e) => e.weekly === weekly)
    const summary: NonNullable<Workshop['daily']> = {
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
    const locked = findEdition(editions, day, weekly)
    if (locked) {
      const { state, key, sourceAt, sealed } = locked
      summary.locked = { state, key, sourceAt, sealed }
    }
    if (kind === 'accounts' && locked) {
      summary.accounts = publicAccounts(locked, q.get('board') === 'growth')
    } else if (kind === 'accounts') {
      const rows = audience(dataAt).select(publicPeriod(day, weekly), 'all', false)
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
      if (articles)
        view.posts = audience(dataAt).select(
          articleRows(dataAt).filter(publicSource).map(excerpt),
          'all',
          false,
        )
      const board = (d: string) => {
        const e = findEdition(editions, d, weekly)
        if (e) return publicWinners(e, articles ? 'articles' : tag)
        return dailyPosts(
          articles
            ? view.posts
            : periodCandidates(d, weekly, dataAt, tag, (p) => (publicSource(p) ? excerpt(p) : undefined)),
          dataAt,
          d,
          weekly,
          articles,
          tag,
        )
      }
      summary.rows = board(day)
      const prev = findEdition(
        editions,
        dateKey(dailyWindow(day, weekly).from - DAY * (weekly ? 7 : 1)),
        weekly,
      )
      if (prev && prev.state !== 'missing')
        summary.previous = board(prev.key)
          .slice(0, 20)
          .map((p) => p.handle.toLowerCase())
      summary.champions = championHistory(
        editions,
        dataAt,
        day,
        weekly,
        articles,
        tag,
        (d) => (d === day ? summary.rows[0] : board(d)[0]),
        (id) => {
          const p = get<Post>('post', id)
          return p && publicSource(p) ? p.handle : undefined
        },
      )
    }
    const hidden = hiddenRegistrations(dataAt)
    if (hidden.size) {
      const redact = (p: Post, i: number) => (hidden.has(p.handle.toLowerCase()) ? withheld(i) : p)
      summary.rows = summary.rows.map(redact)
      summary.accounts = summary.accounts.map((p) =>
        hidden.has(p.person.handle.toLowerCase())
          ? {
              person: { name: '该账号未公开', handle: '', history: [] },
              views: 0,
              received: 0,
              growth: null,
              pair: null,
              sent: null,
              value: null,
              posts: 0,
              followers: null,
            }
          : p,
      )
      summary.champions = summary.champions.map((r, i) => ({ ...r, p: redact(r.p, i) }))
      summary.previous = summary.previous?.filter((h) => !hidden.has(h))
    }
    view.daily = summary
  }
  return view
}
