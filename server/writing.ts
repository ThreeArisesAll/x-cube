import { threadOptions } from './feed/replies.ts'
import { readerHistory, clipped } from './readers.ts'
import { reviewOriginality, similarity, similarPublications } from '../shared/originality.ts'
import { summary } from './spending.ts'
import { canPublish, accessState } from './publishing.ts'
import { interactions } from '../shared/engagement.ts'
import { feedPlan } from './feed/roster.ts'
import { publicationStatus, trackingLog } from './feed/publications.ts'
import { recommend } from '../shared/ideas.ts'
import { authorOf, goalFor } from '../shared/creator.ts'
import { discussion } from './topics.ts'
import { same, DAY } from '../shared/types.ts'
import type { Person, Post, Workshop } from '../shared/types.ts'
import { enrich, sum } from '../shared/analytics.ts'
import { examplesByAuthor, promotional, topics } from '../shared/radar.ts'
import { parseLink } from './ingest.ts'
import { get, postsFor, workspace, user, requireThat } from './store.ts'
import { authorPool } from './pool.ts'
import { researchPool } from './research.ts'
import { rollingPosts } from './liveBoard.ts'

type Base = ReturnType<typeof workspace>
const personFor = (w: Base) => get<Person>('person', w.me.handle.toLowerCase())

export function topicView(
  id: string,
  providers: Workshop['providers'],
  origin: string,
  filter: string,
): Workshop {
  const w = workspace(id, providers, origin)
  const q = new URLSearchParams(filter)
  const name = q.get('name') || ''
  const span = q.get('window')
  const days = span === '24h' ? 1 : span === '72h' ? 3 : span === '30d' ? 30 : 7
  const row = discussion(w, name, days)
  const person = personFor(w)
  const base = { ...w, people: person ? [person] : [], editions: [] }
  if (!row) return { ...base, posts: [] }
  const handles = examplesByAuthor(
    row.rows.filter((p) => !promotional(p)),
    row.authors,
  ).map((p) => p.handle)
  const sort = q.get('sort')
  if (sort === 'time') row.rows.sort((a, b) => b.at - a.at)
  if (sort === 'bookmarks' || sort === 'replies') row.rows.sort((a, b) => (b[sort] ?? 0) - (a[sort] ?? 0))
  const requested = Number(q.get('start'))
  const offset = Number.isSafeInteger(requested) && requested > 1 ? Math.min(row.count, requested) - 1 : 0
  const { baselines } = authorPool(w.dataAt)
  return {
    ...base,
    topic: {
      name,
      handles,
      offset,
      first: row.first,
      starter: row.starter,
      count: row.count,
      views: row.views,
      bookmarks: sum(row.rows, (p) => p.bookmarks),
      examples: row.rows.slice(0, 14).map((p) => p.text.slice(0, 120) + ' ' + p.url),
    },
    posts: row.rows.slice(offset, offset + 50).map((p) => ({
      ...p,
      baseline: baselines.get(p.handle.toLowerCase()),
      history: [],
      article: undefined,
    })),
  }
}
export function writingMaterials(
  handle: string,
  ids: Array<string | undefined>,
  at: number,
  mine: boolean,
) {
  const list = new Map((mine ? postsFor([handle]) : []).map((p) => [p.id, p]))
  for (const key of ids) {
    if (!key || list.has(key)) continue
    const p = get<Post>('post', key)
    if (p) list.set(key, p)
  }
  return enrich([...list.values()], at)
}
export function writingView(
  id: string,
  providers: Workshop['providers'],
  origin: string,
  filter?: string,
): Workshop {
  const w = workspace(id, providers, origin)
  const person = personFor(w)
  const q = new URLSearchParams(filter)
  const ref = q.get('ref') || undefined
  const formula = q.get('formula')
  const topic = q.get('topic')
  const chosen = w.ideas?.find((i) => i.id === q.get('idea'))
  const links = (chosen?.links || []).flatMap((l) => {
    const link = parseLink(l)
    const post = link && get<Post>('post', link.id)
    return post && same(post.handle, link!.handle) ? [post.id] : []
  })
  const sources = w.drafts.map((d) => (d.url ? parseLink(d.url)?.id : undefined))
  const handle = authorOf(w)
  const tab = q.get('tab')
  const includeMine =
    filter !== undefined &&
    !!handle &&
    !['board', 'calendar', 'engage', 'ops', 'versions'].includes(tab || '')
  const posts = writingMaterials(handle, [ref, ...sources, ...links], w.dataAt, includeMine)
  const publishing =
    tab === 'ops' || filter === undefined
      ? { access: accessState(w), ...summary(w, Date.now(), tab === 'ops') }
      : undefined
  const base = {
    ...w,
    publishing,
    canPublish: canPublish(w),
    people: person ? [person] : [],
    posts,
    editions: [],
  }
  if (q.get('tab') === 'engage') {
    if (q.get('view') === 'readers')
      return { ...base, posts: [], readerLines: readerHistory(w, w.dataAt), replyOptions: threadOptions(w) }
    const older = (w.conversations || []).flatMap((r) => get<Post>('post', r.id) ?? clipped(w, r.id) ?? [])
    const post = q.get('post')
    const target = post && (get<Post>('post', post) || clipped(w, post))
    if (target) older.unshift(target)
    const opportunities = interactions(w, rollingPosts(w.dataAt - 3 * DAY), older)
    const replies = (w.conversations || []).flatMap((c) => (c.reply ? (parseLink(c.reply)?.id ?? []) : []))
    return { ...base, posts: writingMaterials('', replies, w.dataAt, false), opportunities }
  }
  if (q.get('tab') === 'review') {
    const checks: NonNullable<Workshop['followup']>['checks'] = {}
    for (const draft of w.drafts) {
      const key = draft.url?.split('/').at(-1)
      const status = key && publicationStatus(key)
      if (status) checks[draft.id] = status
    }
    const log = trackingLog()
    const enabled = feedPlan().enabled
    const issues: Record<string, import('../shared/tracking').PollIssue[]> = {}
    const errors: Record<string, string> = {}
    for (const p of posts) {
      if (p.at < Date.now() - 90 * DAY) continue
      const rows = get<import('../shared/tracking').PollIssue[]>('publication-issues', p.id)
      if (rows?.length) issues[p.id] = rows
      const check = publicationStatus(p.id)
      if (check) errors[p.id] = check.message
    }
    return {
      ...base,
      tracking: { enabled, since: log?.since, gaps: log?.gaps || [], issues, errors },
      followup: { enabled, checks },
    }
  }
  if (q.get('tab') === 'ideas') {
    const rows = rollingPosts(w.dataAt - 2 * DAY)
    return {
      ...base,
      posts: ref ? posts.filter((p) => p.id === ref) : [],
      suggestions: recommend(w, rows, posts, goalFor(q.get('goal') || w.prefs.goal)),
    }
  }
  if (tab === 'voice')
    return { ...base, posts: posts.map((p) => ({ ...p, history: [], article: undefined })) }
  if (
    filter === undefined ||
    tab === 'board' ||
    tab === 'calendar' ||
    tab === 'ops' ||
    tab === 'trials' ||
    tab === 'versions'
  )
    return base
  const cards = formula ? researchPool(w).cards.filter((c) => c.id === formula) : []
  const related = chosen
    ? links.flatMap((id) => posts.find((p) => p.id === id) ?? [])
    : topic
      ? discussion(w, topic, 30, true)
          ?.rows.filter((p) => !same(p.handle, handle))
          .slice(0, 3) || []
      : []
  return { ...base, research: { cards, writing: { related } } }
}

export function writingTopics(id: string) {
  const at = get<number>('meta', 'dataAt') || Date.now()
  const handle = authorOf(user(id))
  return topics(
    rollingPosts(at - 2 * DAY).filter((p) => !same(p.handle, handle)),
    at,
    1,
  )
    .slice(0, 2)
    .map(({ id, name, authors }) => ({ id, name, authors }))
}

export function draftChecks(
  id: string,
  key: string,
  kind: 'match' | 'original',
  alternatives: string[] = [],
) {
  const u = user(id)
  const draft = u.drafts.find((d) => d.id === key)
  requireThat(draft, '找不到指定草稿')
  const handle = authorOf(u)
  const posts = writingMaterials(
    handle,
    [draft.source, ...(draft.brief?.references || [])],
    Date.now(),
    !!handle,
  )
  if (kind === 'match') {
    const matches = similarPublications(draft, posts, handle)
      .filter((row) => !u.drafts.some((other) => other.url?.endsWith('/' + row.p.id)))
      .map(({ p, coverage }) => ({ id: p.id, text: p.text.slice(0, 360), url: p.url, coverage }))
    return { matches }
  }
  const scope = { ...u, posts }
  const check = reviewOriginality(draft, scope)
  const candidate = alternatives.find(
    (text) =>
      !similarity(text, draft.text).high &&
      !reviewOriginality({ ...draft, text }, scope).hits.some((m) => m.high),
  )
  return { check, candidate }
}
