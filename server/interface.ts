import { capture, captureTargets } from './capture.ts'
import { publicBio } from './feed/roster.ts'
import { params } from '../shared/toolParams.ts'
import { audience, postScope, rankScope } from './audience.ts'
import { withOrigins } from './topics.ts'
import { coverageFor } from './feed/coverage.ts'
import { findEdition, boardHonors, boardNames } from '../shared/editions.ts'
import { boardAccounts, boardRows, periodPosts } from './daily.ts'
import { articleRows, rankedAccounts } from './liveAccounts.ts'
import { rollingPosts } from './liveBoard.ts'
import { authorPool, originals } from './pool.ts'
import { researchPool } from './research.ts'
import { statusFor } from './collection.ts'
import express from 'express'
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js'
import { studioInputs, studioTool } from './studioTools.ts'
import { keyRight } from './store.ts'
import { tools, isPostTool, studioTools, studioAllowed, type KeyRight } from '../shared/interface.ts'
import {
  appearances,
  classify,
  rankPosts,
  engagement,
  multiple,
  pace,
  quality,
  original,
  trackedOriginal,
  articleActions,
  dailyWindow,
} from '../shared/analytics.ts'
import { patternStats, trendingTopics, coverage } from '../shared/radar.ts'
import { DAY, HOUR, windows, dateKey, slug } from '../shared/types.ts'
import type { Person, Edition, Post, Workshop } from '../shared/types.ts'
import { byKey, hash, get, put, requireThat, logCall, db, all, postsSince, postsFor } from './store.ts'
import { codexReady } from './codex.ts'
import { generate, aiRequest } from './grok.ts'
export async function breakdown(p: Post, provider: 'codex' | 'grok' = 'grok') {
  const id = hash((provider === 'codex' ? 'codex:' : '') + p.id + '|' + (p.article || p.text))
  const cached = get<string>('breakdown', id)
  if (cached) return cached
  const result = await generate({
    op: 'breakdown',
    provider,
    text: JSON.stringify({
      title: p.title,
      text: (p.article || p.text).slice(0, 22000),
      source: p.source,
      views: p.views,
      bookmarks: p.bookmarks,
      quotes: p.quotes,
      replies: p.replies,
    }),
  })
  put('breakdown', id, result)
  return result
}
type ToolContext = Pick<Workshop, 'dataAt' | 'revision' | 'me' | 'patternCopies' | 'visits'>
const countDocs = db.prepare('SELECT count(*) n FROM docs WHERE collection=?')
const searchable =
  db.prepare(`SELECT id,json_extract(value,'$.text') AS text,json_extract(value,'$.title') AS title,
 json_extract(value,'$.handle') AS handle FROM docs INDEXED BY post_published WHERE ${originals}
 AND json_extract(value,'$.at')>=? ORDER BY json_extract(value,'$.at') DESC,id DESC`)
export async function queryTool(name: string, input: unknown, w: ToolContext) {
  const q = params.parse(input),
    at = w.dataAt,
    limit = q.limit ?? 20
  const who = w.me
  let articles: Post[] | undefined
  const longReads = () => (articles ??= articleRows(at))
  function item(p: Post, index: number) {
    const { views, likes, replies, reposts, quotes, bookmarks } = p
    const rate = pace(p, at)
    p = { ...p, baseline: authorPool(at).baselines.get(p.handle.toLowerCase()) }
    return {
      rank: index + 1,
      id: p.id,
      url: p.url,
      created_at: new Date(p.at).toISOString(),
      author: { handle: p.handle, name: p.name, followers: p.followers ?? null },
      form: p.form,
      text: p.text.slice(0, 280),
      text_truncated: p.text.length > 280,
      metrics: { views, likes, replies, reposts, quotes, bookmarks },
      weighted_engagement: engagement(p),
      mult: multiple(p, at, false),
      surge_per_hour: rate?.value ?? null,
      surge_method: !rate ? null : rate.estimated ? 'estimated_from_publish_time' : 'measured',
      surge_interval_minutes: rate ? Math.round(rate.elapsed / 60000) : null,
      last_observed_at: new Date(p.fetched).toISOString(),
      source: p.source,
      ...(p.form === '长文'
        ? {
            title: p.title,
            quality: quality(p, longReads(), at),
            actions: articleActions(p, longReads(), at),
          }
        : {}),
    }
  }
  const paged = (items: unknown[]) => ({
    total: items.length,
    truncated: items.length > limit,
    items: items.slice(0, limit),
  })
  const pack = (rows: Post[]) => ({ ...paged(rows), items: rows.slice(0, limit).map(item) })
  const date = q.date || dateKey(at)
  switch (name) {
    case 'whoami':
      return { handle: who.handle, name: who.name, access: 'local', read_only: true }
    case 'get_data_status': {
      const { enabled, running, paused, totals, queue } = statusFor(who.id)
      const coverage = coverageFor()
      return {
        public_feed: {
          enabled: coverage.plan.enabled,
          ranking_mode: audience(at).mode,
          local_search: coverage.plan.indexedAt
            ? {
                at: new Date(coverage.plan.indexedAt).toISOString(),
                candidates: coverage.plan.indexedCount,
                hits: coverage.plan.indexedHits,
                minimum_terms: coverage.plan.indexedThreshold,
              }
            : null,
          directory_review: coverage.plan.reviewAt
            ? {
                at: new Date(coverage.plan.reviewAt).toISOString(),
                checked: coverage.plan.reviewed,
                verified: coverage.plan.verified,
              }
            : null,
          paused_until:
            (coverage.plan.cooldown ?? 0) > coverage.now
              ? new Date(coverage.plan.cooldown!).toISOString()
              : null,
          timeline_paused_until:
            (coverage.plan.timelineUntil ?? 0) > coverage.now
              ? new Date(coverage.plan.timelineUntil!).toISOString()
              : null,
          detail_paused_until:
            (coverage.plan.detailsUntil ?? 0) > coverage.now
              ? new Date(coverage.plan.detailsUntil!).toISOString()
              : null,
          last_service_pause: coverage.plan.lastPause ?? null,
          authors: coverage.roster,
          first_visits: coverage.firstVisits,
          ranking_24h: coverage.selected,
          expanded_24h: coverage.ranking,
          last_24h: coverage.lastDay,
          post_checks: coverage.checks,
          queue_delay: coverage.delay,
          deep_pages: coverage.gapPages,
        },
        collection: {
          enabled,
          paused: !!paused,
          running: running?.kind ?? null,
          last_24h: totals,
          sources: queue
            .filter((f) => f.kind !== 'reports')
            .map((f) => ({
              kind: f.kind,
              last_success: f.success ? new Date(f.success).toISOString() : null,
              status: f.last?.status ?? null,
              interval_minutes: f.interval,
              next: enabled && !paused && f.due ? new Date(f.due).toISOString() : null,
            })),
        },
        revision: w.revision,
        sealed_editions: all<Edition>('edition').filter((e) => e.state !== 'missing').length,
        posts: Number(countDocs.get('post')!.n),
        accounts: Number(countDocs.get('person')!.n),
        as_of: new Date(at).toISOString(),
        calls: w.visits.filter((v) => dateKey(v.at) === dateKey()).length,
      }
    }
    case 'search_posts': {
      requireThat(q.q?.trim(), '请指定关键词 q')
      const needle = q.q!.toLowerCase()
      const items: Post[] = []
      let total = 0
      for (const row of searchable.iterate(at - 30 * DAY)) {
        const text = [row.text, row.title, row.handle].join(' ').toLowerCase()
        if (!text.includes(needle)) continue
        if (++total <= limit) items.push(get<Post>('post', String(row.id))!)
      }
      return { total, truncated: total > limit, items: items.map(item) }
    }
    case 'get_hot_posts':
    case 'get_post_ranking': {
      const hours = windows[q.window || '24h']
      const since = at - hours * HOUR
      let posts = hours <= 168 ? rollingPosts(q.tab === 'surge' ? at - 7 * DAY : since) : postsSince(since)
      const group = audience(at)
      const scope = postScope(q.scope, group.mode, q.tab === 'surge')
      posts = group.select(posts, scope, q.tab !== 'surge')
      if (q.structure) posts = posts.map((p) => (p.structure ? p : { ...classify(p), ...p }))
      if (q.sort === 'mult' || q.sort === 'quality') {
        const { baselines } = authorPool(at)
        posts = posts.map((p) => ({ ...p, baseline: baselines.get(p.handle.toLowerCase()) }))
      }
      const ordered = rankPosts(posts, at, q)
      return {
        ...paged(ordered),
        scope,
        items: ordered.slice(0, limit).map((p, i) => {
          const basis = group.reason(p, scope)
          return {
            ...item(p, i),
            basis,
            observed_at: new Date(p.history.at(-1)?.at ?? p.fetched).toISOString(),
            search_hit: group.hot.has(p.id),
            search_reading: group.searchReading(p),
            last_search_at: group.lastHit.has(p.id)
              ? new Date(group.lastHit.get(p.id)!).toISOString()
              : null,
            local_hit: basis === 'index' ? group.index.get(p.id) : undefined,
          }
        }),
      }
    }
    case 'get_article_ranking':
      return pack(rankPosts(longReads(), at, { ...q, articles: true }))
    case 'get_account_ranking': {
      const rows = rankedAccounts(at, q.board, q.window, rankScope(q.scope, true))
      if (q.board === 'growth' && rows.length < 10)
        return { ...paged([]), accumulating: true, observed: rows.length, minimum: 10 }
      return paged(rows.slice(0, 50))
    }
    case 'get_account': {
      const h = slug(q.handle ?? ''),
        person = get<Person>('person', h.toLowerCase())
      requireThat(person, '未找到这个账号')
      const posts = postsFor([h]).sort((a, b) => b.at - a.at || b.id.localeCompare(a.id))
      const editions = all<Edition>('edition')
      return {
        profile: { ...person, bio: person.bio ?? publicBio(h, at) },
        achievements: appearances(posts, at, h, 'day', editions, periodPosts),
        board_finishes: boardHonors(editions, posts, h),
        ...pack(posts.filter(original).sort((a, b) => (b.views ?? 0) - (a.views ?? 0))),
      }
    }
    case 'get_post':
    case 'breakdown_post': {
      const p = q.id && get<Post>('post', q.id)
      requireThat(p, '未找到此帖')
      return name === 'get_post'
        ? {
            ...item(p, 0),
            history: p.history,
            appearances: appearances(
              postsFor([p.handle]),
              at,
              p.handle,
              'day',
              all<Edition>('edition'),
              periodPosts,
            ).items.filter((x) => x.postId === p.id),
          }
        : { id: p.id, report: await breakdown(p, q.provider) }
    }
    case 'get_daily_board': {
      const weekly = q.period === 'week'
      const editions = all<Edition>('edition')
      const edition = findEdition(editions, date, weekly)
      const { freeze } = dailyWindow(date, weekly)
      const period = {
        state: edition?.state ?? (freeze > at ? 'live' : 'reconstructed'),
        cutoff: new Date(freeze).toISOString(),
        sealed_at: edition?.sealed ? new Date(edition.sealed).toISOString() : null,
      }
      if (q.board === 'accounts' || q.board === 'growth')
        return { period, ...paged(boardAccounts(editions, at, date, weekly, q.board === 'growth')) }
      return {
        period,
        ...pack(
          boardRows(
            editions,
            at,
            date,
            weekly,
            q.channel || 'all',
            q.board === 'articles' ? longReads() : undefined,
          ),
        ),
      }
    }
    case 'get_daily_champions': {
      const weekly = q.period === 'week'
      const end = dailyWindow(date, weekly).from
      const accounts = q.board === 'accounts' || q.board === 'growth'
      const board = accounts
        ? weekly || q.board === 'growth'
          ? 'growth'
          : 'impact'
        : q.board === 'articles'
          ? 'articles'
          : !weekly && q.channel && Object.hasOwn(boardNames, q.channel)
            ? q.channel
            : 'all'
      const from = end - (limit - 1) * (weekly ? 7 : 1) * DAY
      const closed = all<Edition>('edition')
        .filter(
          (e) =>
            e.weekly === weekly && e.state !== 'missing' && e.key >= dateKey(from) && e.key <= dateKey(end),
        )
        .sort((a, b) => b.cutoff - a.cutoff)
      const appearances = new Map<string, number>(),
        ten = new Map<string, number>()
      const champions = []
      for (const edition of closed) {
        const key = edition.key
        const winner = board === 'growth' ? edition.growth[0] : edition.impact[0]
        const ids = edition.posts[board] ?? []
        const handles = accounts
          ? (board === 'growth' ? edition.growth : edition.impact).slice(0, 10).map((a) => a.handle)
          : ids.slice(0, 20).map((id) => get<Post>('post', id)?.handle)
        for (const h of new Set(handles.slice(0, 10).flatMap((h) => (h ? [h.toLowerCase()] : []))))
          ten.set(h, (ten.get(h) ?? 0) + 1)
        if (!weekly && board === 'all')
          for (const handle of handles) {
            if (!handle) continue
            const h = handle.toLowerCase()
            appearances.set(h, (appearances.get(h) ?? 0) + 1)
          }
        if (accounts) {
          if (winner)
            champions.push({
              date: key,
              sealed: true,
              state: edition.state,
              champion: { rank: 1, ...winner },
            })
        } else if (ids.length) {
          const first = boardRows(
            [edition],
            at,
            key,
            weekly,
            board,
            board === 'articles' ? [] : undefined,
          )[0]
          if (first?.id === ids[0])
            champions.push({ date: key, sealed: true, state: edition.state, champion: item(first, 0) })
        }
      }
      return {
        board,
        champions,
        appearances: Object.fromEntries(appearances),
        top_ten_editions: Object.fromEntries(ten),
      }
    }
    case 'get_radar_patterns': {
      const { posts, cards } = researchPool(w)
      const days = q.window === '24h' ? 1 : q.window === '72h' ? 3 : 7
      return {
        coverage: coverage(posts, at),
        topic_window_days: days,
        axis: q.axis || 'structure',
        formulas: cards
          .filter((f) => f.live)
          .slice(0, limit)
          .map(
            ({
              name,
              authors,
              count,
              measured,
              winners,
              delta,
              examples,
              generatedAt,
              flow,
              opening,
              template,
            }) => ({
              name,
              generated_at: generatedAt ? new Date(generatedAt).toISOString() : null,
              flow,
              opening,
              template,
              authors,
              count,
              measured,
              winners,
              delta,
              examples: examples.map((p) => p.url),
            }),
          ),
        topics: withOrigins(trendingTopics(posts, at, days).slice(0, limit), at - 14 * DAY).map(
          ({ rows, ...t }) => t,
        ),
        patterns: patternStats(posts.filter(trackedOriginal), at, q.axis || 'structure')
          .slice(0, limit)
          .map(({ rows, ...t }) => t),
      }
    }
    case 'rewrite_text':
    case 'humanize_text':
    case 'translate_text':
      return {
        provider: q.provider || 'grok',
        text: await generate(
          aiRequest.parse({
            ...q,
            op: name === 'rewrite_text' ? 'rewrite' : name === 'translate_text' ? 'translate' : 'human',
          }),
        ),
      }
    default:
      throw new Error('没有这个工具')
  }
}
export function apiRouter(context: (id: string) => ToolContext) {
  const router = express.Router()
  router.use((req, res, next) => {
    const token = req.headers.authorization?.match(/^Bearer (.+)$/i)?.[1]
    const id = token && byKey(token)
    if (!id) {
      res.status(401).json({ ok: false, error: '需要有效的本地 API Key' })
      return
    }
    res.locals.right = keyRight(token!)
    res.locals.uid = id
    next()
  })
  router.all('/v1/studio/capture', (req, res) => {
    if (res.locals.right !== 'write')
      return void res.status(403).json({ ok: false, error: '请使用具备创作写入权限的本机密钥' })
    if (!['GET', 'POST'].includes(req.method)) return void res.sendStatus(405)
    const id = res.locals.uid
    logCall(id, req.method === 'POST' ? 'capture_save' : 'capture_targets')
    res.json({
      ok: true,
      data: req.method === 'POST' ? capture(id, req.body) : captureTargets(id, String(req.query.q || '')),
    })
  })
  const run = async (uid: string, tool: string, params: unknown, right: KeyRight) => {
    logCall(uid, tool)
    const ctx = context(uid)
    const privateCall = Object.hasOwn(studioInputs, tool)
    const result = privateCall ? studioTool(uid, right, tool, params) : await queryTool(tool, params, ctx)
    const access =
      tool === 'whoami' ? { right, read_only: right !== 'write', codex: await codexReady() } : {}
    return {
      ok: true,
      data: {
        tool,
        query: privateCall ? undefined : params,
        data_as_of: new Date(ctx.dataAt).toISOString(),
        ...result,
        ...access,
      },
      meta: { access: 'local', tool },
    }
  }
  for (const [name, , path] of [...tools, ...studioTools]) {
    router[isPostTool(name) ? 'post' : 'get'](
      '/v1' + path.replace(/\{(\w+)\}/, ':$1'),
      async (req, res) => {
        const input = { ...req.query, ...req.body, ...req.params }
        if (Object.hasOwn(studioInputs, name) && !studioAllowed(res.locals.right, name))
          return void res.status(403).json({ ok: false, error: '请使用具备相应创作权限的密钥' })
        res.json(await run(res.locals.uid, name, input, res.locals.right))
      },
    )
  }
  router.post('/mcp', async (req, res) => {
    const server = new McpServer({ name: 'xworkmind-local', version: '1.0.0' })
    for (const [name, , , description] of [
      ...tools,
      ...studioTools.filter(([name]) => studioAllowed(res.locals.right, name)),
    ])
      server.registerTool(
        name,
        { description, inputSchema: studioInputs[name]?.shape ?? params.shape },
        async (args) => {
          try {
            return {
              content: [
                {
                  type: 'text',
                  text: JSON.stringify(await run(res.locals.uid, name, args, res.locals.right)),
                },
              ],
            }
          } catch (error) {
            return { isError: true, content: [{ type: 'text', text: (error as Error).message }] }
          }
        },
      )
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
    })
    res.on('close', () => void server.close())
    await server.connect(transport)
    await transport.handleRequest(req, res, req.body)
  })
  router.all('/mcp', (_, res) => res.sendStatus(405))
  return router
}
