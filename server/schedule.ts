import { channels, defaultCeiling, defaultQuery } from '../shared/collection.ts'
import type {
  Backfill,
  AccountBackfill,
  AuthorBackfill,
  Channel,
  CollectionRun,
  Feed,
  FeedState,
} from '../shared/collection.ts'
import { DAY, HOUR, same, dayAt } from '../shared/types.ts'
import type { Person, Post, Signal } from '../shared/types.ts'
import { trackedOriginal } from '../shared/analytics.ts'
import { revisitSelection } from './sources.ts'
import type { Acquisition } from './sources.ts'
import { all, get } from './store.ts'
import type { UserData } from './store.ts'
import { pacedIntervals } from './cadence.ts'
import { patternSources } from './patterns.ts'

export const minute = 60000
export const stores = 'collectors'
export type Book = {
  timeline?: AccountBackfill
  pending?: Signal[]
  archive?: Backfill
  baselines?: AuthorBackfill
  feeds: Record<string, FeedState>
  running?: CollectionRun
  recent: CollectionRun[]
  attempts: Record<string, number>
  rotation: Record<string, number>
  blocked?: string
  resumeAfter?: number
  used?: number
  reset?: number
}
export function bookFor(id: string): Book {
  return get<Book>(stores, id) ?? { feeds: {}, recent: [], attempts: {}, rotation: {} }
}
export function keyOf(feed: Feed) {
  return feed.kind + ':' + feed.target.toLowerCase()
}
export function handleList(u: UserData) {
  return [...new Map([u.me.handle, ...u.watched].map((h) => [h.toLowerCase(), h])).values()]
}
export function feedsFor(u: UserData, book: Book, now = Date.now()): FeedState[] {
  const tasks: Feed[] = [
    { kind: 'recent', target: u.prefs.query?.trim() || defaultQuery },
    ...handleList(u).map((target) => ({ kind: 'author' as const, target })),
    ...(['refresh', 'hot', 'profile', 'articles', 'overseas', 'discovery', 'history'] as const).map(
      (kind) => ({ kind, target: '' }),
    ),
  ]
  if (u.me.owner) tasks.push({ kind: 'reports', target: '' }, { kind: 'patterns', target: '' })
  if (book.archive?.days.length) tasks.push({ kind: 'archive', target: book.archive.days[0] })
  if (book.timeline?.remaining.length && handleList(u).some((h) => same(h, book.timeline!.handle)))
    tasks.push({ kind: 'timeline', target: book.timeline.handle })
  for (const f of Object.values(book.feeds)) {
    if (
      f.once &&
      (f.queued || (book.running && keyOf(book.running) === f.key)) &&
      !tasks.some((t) => keyOf(t) === f.key)
    )
      tasks.push(f)
  }
  const pace = u.prefs.balancedCollection
    ? pacedIntervals(
        tasks.filter((f) => !book.feeds[keyOf(f)]?.once),
        book.recent,
        u.prefs.collectionLimit ?? defaultCeiling,
        book.used,
        book.reset,
        now,
      )
    : undefined
  return tasks.map((task) => {
    const key = keyOf(task)
    const state: FeedState = book.feeds[key] ?? {
      ...task,
      key,
      due:
        task.kind === 'archive' ? book.archive!.next : task.kind === 'timeline' ? book.timeline!.next : 0,
    }
    const interval = pace?.[task.kind] ?? channels[task.kind].minutes
    const adjusted =
      state.last &&
      task.kind !== 'patterns' &&
      !state.once &&
      !state.queued &&
      !(task.kind === 'history' && book.baselines?.remaining.length)
        ? state.last.started + interval * minute
        : 0
    return { ...state, interval, due: Math.max(state.due, adjusted) }
  })
}

function chooseAuthors(order: string[], book: Book, kind: string, n: number) {
  return order
    .sort(
      (a, b) =>
        (book.rotation[kind + ':' + a.toLowerCase()] || 0) -
        (book.rotation[kind + ':' + b.toLowerCase()] || 0),
    )
    .slice(0, n)
}
export function rankedAuthors(pool: Post[], priority: string[], now: number) {
  const authors = new Map<string, { handle: string; score: number; count: number }>()
  for (const p of pool) {
    if (!trackedOriginal(p)) continue
    const key = p.handle.toLowerCase()
    const prior = authors.get(key) || { handle: p.handle, score: 0, count: 0 }
    prior.score +=
      Math.log2(1 + (p.views ?? 0)) +
      Math.log2(1 + (p.bookmarks ?? 0)) * 2 +
      Math.max(0, 7 - (now - p.at) / DAY)
    if (now - p.at >= DAY && p.views != null) prior.count++
    authors.set(key, prior)
  }
  return [...authors.values()]
    .sort((a, b) => b.score - a.score)
    .filter((a) => !priority.some((h) => same(a.handle, h)))
}
export function plan(u: UserData, book: Book, feed: FeedState, now: number, pool: Post[]): Acquisition {
  const { kind, target } = feed
  const priority = handleList(u)
  const query = u.prefs.query?.trim() || defaultQuery
  const last = feed.success
  const from: Record<Channel, number> = {
    patterns: now - 7 * DAY,
    timeline: book.timeline?.remaining[0]?.from ?? 0,
    reports: now - 30 * DAY,
    lookup: now - (feed.days || 7) * DAY,
    archive: dayAt(target),
    recent: last ? Math.max(now - DAY, Math.min(now - HOUR, last - 15 * minute)) : now - HOUR,
    hot: now - DAY,
    author: now - (feed.days || 7) * DAY,
    refresh: now - 7 * DAY,
    articles: now - 7 * DAY,
    overseas: now - 7 * DAY,
    profile: now - 30 * DAY,
    discovery: now - 36 * HOUR,
    history: now - 30 * DAY,
  }
  const task: Acquisition = { kind, target, from: from[kind], to: now, handles: [], targets: [], query }
  if (kind === 'lookup') task.query = target
  if (kind === 'patterns') task.patterns = patternSources(pool, now)
  if (kind === 'timeline') {
    task.handles = [target]
    task.to = book.timeline!.remaining[0].to
  }
  if (kind === 'archive') {
    task.to = task.from + DAY - 1
    task.reviewDate = book.recent.some(
      (r) => r.kind === 'archive' && r.target === target && !['complete', 'partial'].includes(r.status),
    )
  }
  if (kind === 'author') task.handles = [target]
  if (kind === 'refresh') task.targets = revisitSelection(pool, priority, now, book.attempts)
  if (['profile', 'discovery', 'history'].includes(kind)) {
    const ranked = rankedAuthors(pool, priority, now)
    const active = ranked.map((p) => p.handle)
    if (kind === 'profile') {
      // Keep a stable subset for hour-over-hour comparisons, plus a rotating set of emerging authors.
      const activeNames = new Set(active.map((h) => h.toLowerCase()))
      const core = all<Person>('person')
        .filter(
          (p) => p.history.some((s) => s.followers != null) && activeNames.has(p.handle.toLowerCase()),
        )
        .sort((a, b) => b.history.length - a.history.length || a.handle.localeCompare(b.handle))
        .slice(0, 10)
        .map((p) => p.handle)
      const fixed = [u.me.handle, ...core]
      const rotate = chooseAuthors(
        [...u.watched, ...active.filter((h) => !core.includes(h))],
        book,
        kind,
        5,
      )
      task.handles = [...new Set([...fixed, ...rotate])]
    }
    if (kind === 'discovery') task.handles = chooseAuthors(active, book, kind, 6)
    if (kind === 'history') {
      const lacking = ranked.filter((a) => a.count < 10).map((a) => a.handle)
      const fresh = priority.filter((h) => !book.rotation[kind + ':' + h.toLowerCase()])
      const choice =
        book.baselines?.remaining[0] ||
        fresh[0] ||
        chooseAuthors(
          [...lacking, ...priority, ...ranked.filter((a) => a.count >= 10).map((a) => a.handle)],
          book,
          kind,
          1,
        )[0]
      task.handles = [choice]
      task.to = now - DAY
    }
  }
  return task
}
