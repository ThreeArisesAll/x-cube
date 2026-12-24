import { refreshRegistered } from './feed/publications.ts'
import { currentPolicy, savePolicy } from './audience.ts'
import { reviewArticle } from './articleRating.ts'
import { liveBoard } from './liveBoard.ts'
import { dailyView } from './daily.ts'
import { authorView, insightView } from './insight.ts'
import { liveAccounts, articleView } from './liveAccounts.ts'
import { researchView } from './research.ts'
import { evidenceFor } from './evidence.ts'
import { draftChecks, writingMaterials, writingTopics, writingView, topicView } from './writing.ts'
import { personalView, cardView, peerPosts } from './personal.ts'
import { samplesFor } from './samples.ts'
import { selection } from '../shared/research.ts'
import { collectionView } from './collectionView.ts'
import { exportFile } from './export.ts'
import { startCollector } from './collector.ts'
import { startPublicFeed } from './feed/worker.ts'
import { guardPublicReads } from './feed/http.ts'
import { coverageFor } from './feed/coverage.ts'
import { badgeStats } from './feed/badges.ts'
import { activate, syncWatchlist, feedPlan, requestTimeline, requireCollection } from './feed/roster.ts'
import { guestView } from './guest.ts'
import { serviceName, instance, markRunning } from './lifecycle.ts'
import { startInboxes, setInbox, closeInboxes } from './inbox.ts'
import express from 'express'
import compression from 'compression'
import {
  backfill,
  fillAuthors,
  fillTimeline,
  reviewReport,
  queueSearch,
  queueCollection,
  recordUsage,
  setCollectionEnabled,
  configure,
  statusFor,
  collectionHistory,
} from './collection.ts'
import { stateUpdates, digest, digestView } from './updates.ts'
import { collectReplies } from './feed/replies.ts'
import { videoRoutes } from './videos.ts'
import { resolve } from 'node:path'
import { existsSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { z } from 'zod'
import {
  all,
  createProfile,
  dataDir,
  get,
  newSession,
  session,
  signOut,
  requireThat,
  user,
  save,
  snapshotFor,
  workspace,
  syncFor,
  ingest,
  uid,
  put,
} from './store.ts'
import type { UserData } from './store.ts'
import { aiRequest, generate, available, grok, exactPost, visibilityEvidence } from './grok.ts'
import { breakdown, apiRouter } from './interface.ts'
import { parseInput, parseLink } from './ingest.ts'
import { authorOf } from '../shared/creator.ts'
import { publicationCommand, startPublisher } from './publishing.ts'
import { readImage } from './ideas.ts'
import { briefSchema } from './drafts.ts'
import { mutate, addDrafts } from './actions.ts'
import { same, slug } from '../shared/types.ts'
import type { Post } from '../shared/types.ts'
process.umask(0o077)
const dev = process.argv.includes('--dev'),
  port = Number(process.env.PORT || 4173)
const origin = 'http://127.0.0.1:' + port
const app = express()
const providers = {
  grok: available,
  video: spawnSync('ffmpeg', ['-version'], { stdio: 'ignore' }).status === 0,
  email: !!(process.env.SMTP_URL && process.env.MAIL_FROM),
}
const context = (id: string) => snapshotFor(id, providers, origin)
app.disable('x-powered-by')
app.use(compression({ level: 3, threshold: 4096 }))
app.use((req, res, next) => {
  if (!['127.0.0.1', 'localhost', '[::1]'].includes(req.hostname)) return void res.sendStatus(403)
  res.set({
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'X-Frame-Options': 'DENY',
  })
  if (req.path.startsWith('/api/')) {
    res.set('Cache-Control', 'no-store')
    const from = req.headers.origin
    const extension = from && /^(?:chrome|moz)-extension:\/\//.test(from) && req.path.startsWith('/api/v1/')
    if (from && from !== 'http://' + req.headers.host && !extension) return void res.sendStatus(403)
    if (extension) {
      res.set({
        'Access-Control-Allow-Origin': from!,
        'Access-Control-Allow-Headers': 'authorization,content-type',
        'Access-Control-Allow-Methods': 'GET, POST',
      })
      if (req.method === 'OPTIONS') return void res.sendStatus(204)
    }
    if (
      req.method === 'POST' &&
      !req.is('application/json') &&
      !(req.path === '/api/videos/import' && req.is('video/mp4') && req.headers['x-workspace'])
    )
      return void res.sendStatus(415)
  }
  next()
})
app.get('/api/health', (_, res) => res.json({ service: serviceName, instance, status: 'ok' }))
app.use('/api', express.json({ limit: '24mb' }))
const integrations = apiRouter((id) => workspace(id, providers, origin))
app.use('/api', (req, res, next) =>
  /^\/(?:v1\/|mcp(?:\/|$))/.test(req.path) ? integrations(req, res, next) : next(),
)
const cookie = 'workshop_session_' + port
const browserCookie = cookie + '_local'
const sessionOptions = { httpOnly: true, sameSite: 'strict' as const, maxAge: 180 * 86400000, path: '/' }
const api = express.Router()
api.use((req, res, next) => {
  const cookies = String(req.headers.cookie || '').split(/;\s*/)
  const read = (name: string) => cookies.find((s) => s.startsWith(name + '='))?.slice(name.length + 1)
  const token = read(cookie)
  const device = read(browserCookie)
  const named = token && session(token)
  const browserId = !named && device ? session(device) : undefined
  const id = named || (browserId && user(browserId)?.me.browserOnly ? browserId : undefined)
  res.locals = {
    token,
    id,
    login: (u: UserData) => {
      if (token) signOut(token)
      res.cookie(cookie, newSession(u.me.id), sessionOptions)
      res.locals.id = u.me.id
    },
  }
  next()
})
api.get(['/public', '/public/:screen', '/public/:screen/:key'], (req, res) => {
  const { screen, key } = z
    .object({
      screen: z
        .enum(['live-board', 'live-accounts', 'article-view', 'creator', 'entry', 'daily-board'])
        .optional(),
      key: z.string().max(24).optional(),
    })
    .parse(req.params)
  const filter = z
    .string()
    .max(1600)
    .parse(req.query.filter || '')
  res.json(guestView(origin, screen, key, filter))
})
api.get('/profiles', (_req, res) => {
  res.json(
    all<UserData>('user')
      .filter((u) => !u.me.browserOnly)
      .map(({ me: { name, handle, avatar } }) => ({ name, handle, avatar })),
  )
})
api.post('/session', (req, res) => {
  const { action, handle = '', name, invite } = req.body
  if (action === 'logout') {
    signOut(res.locals.token || '')
    res.cookie(cookie, 'signed-out', { httpOnly: true, sameSite: 'strict', path: '/' })
    return void res.json({ ok: true })
  }
  const h = slug(String(handle))
  if (invite)
    requireThat(
      all<UserData>('user').some((u) => u.me.code === invite),
      '邀请码无效或已失效',
    )
  let u = all<UserData>('user').find((p) => !p.me.browserOnly && same(p.me.handle, h))
  if (!u)
    u = createProfile(
      h,
      z
        .string()
        .max(60)
        .parse(name || h),
    )
  res.locals.login(u)
  const proof = parseLink(String(handle))
  if (proof) syncWatchlist(proof)
  res.json({ ok: true })
})
api.get('/invitation/:id', (req, res) => {
  const author = all<UserData>('user').find((u) => u.me.code === req.params.id)
  requireThat(author, '链接无效或已失效')
  res.json({ name: author.me.name, handle: author.me.handle })
})
api.get('/share/:id', (req, res) => {
  const s = get('share', req.params.id)
  if (!s) return void res.status(404).json({ error: '卡片不存在或已取消分享' })
  res.json(s)
})
api.post('/connect', (req, res) => {
  if (req.body?.open === true && !res.locals.id) {
    const u = createProfile(null, '本机工作区')
    res.cookie(browserCookie, newSession(u.me.id), sessionOptions)
    res.locals.id = u.me.id
  }
  res.json({ loggedIn: !!res.locals.id })
})
api.use((req, res, next) => {
  if (!res.locals.id || !user(res.locals.id)) {
    res.status(401).json({ error: '请打开本地工作区' })
    return
  }
  const current = req.headers['x-workspace']
  if (current && current !== res.locals.id) {
    res.status(409).json({ error: '工作区已切换，请刷新后再操作。' })
    return
  }
  next()
})
api.use('/videos', videoRoutes())
let collector: ReturnType<typeof startCollector>
let publicFeed: ReturnType<typeof startPublicFeed>
api.get('/ranking-pool', (_, res) => {
  requireThat(user(res.locals.id).me.owner, '仅限本机管理员')
  res.json(currentPolicy())
})
api.post('/ranking-pool', (req, res) => {
  requireThat(user(res.locals.id).me.owner, '仅限本机管理员')
  const next = savePolicy(req.body)
  publicFeed.changed()
  res.json(next)
})
api.get('/coverage/ranks/:time', (req, res) => {
  const key = z
    .string()
    .regex(/^\d{13}$/)
    .parse(req.params.time)
  const saved = get('ranking-head', key)
  requireThat(saved, '找不到该期实时榜单记录')
  res.json(saved)
})
api.post('/article-rating/:id', async (req, res) => {
  const id = z
    .string()
    .regex(/^\d{16,20}$/)
    .parse(req.params.id)
  res.json(await reviewArticle(id))
})
api.get('/coverage', (_, res) => res.json(coverageFor()))
api.post('/collection/master', (req, res) => {
  const { enabled } = z.object({ enabled: z.boolean() }).strict().parse(req.body)
  setCollectionEnabled(res.locals.id, enabled)
  publicFeed.changed()
  res.json(statusFor(res.locals.id))
})
api.post('/collection/priority', (req, res) => {
  const { handle } = z
    .object({ handle: z.string().regex(/^\w{1,15}$/) })
    .strict()
    .parse(req.body)
  requestTimeline(res.locals.id, handle)
  publicFeed.changed()
  res.status(202).json(statusFor(res.locals.id))
})
api.post('/coverage', (req, res) => {
  requireThat(user(res.locals.id).me.owner, '只有本机管理员可以调整公开作者池')
  const { enabled } = z.object({ enabled: z.boolean() }).strict().parse(req.body)
  if (enabled) requireCollection()
  activate(enabled)
  publicFeed.changed()
  res.json(coverageFor())
})
api.post('/collection/inbox', (req, res) => {
  const { enabled } = z.object({ enabled: z.boolean() }).strict().parse(req.body)
  setInbox(res.locals.id, enabled)
  res.json(statusFor(res.locals.id))
})
api.get('/collection/history', (_, res) => res.json(collectionHistory(res.locals.id)))
api.get('/collection', (_, res) => res.json(statusFor(res.locals.id)))
api.post('/collection/settings', (req, res) => {
  const changes = z
    .object({
      enabled: z.boolean().optional(),
      balanced: z.boolean().optional(),
      query: z.string().trim().min(1).max(180).optional(),
      limit: z.number().int().min(1).max(100).optional(),
    })
    .strict()
    .parse(req.body)
  if (changes.enabled) requireThat(available, '当前电脑未连接只读 X 搜索助手。')
  configure(res.locals.id, changes)
  void collector.tick()
  res.json(statusFor(res.locals.id))
})
api.post('/collection/backfill', (req, res) => {
  const { days } = z
    .object({ days: z.union([z.number().int().min(0).max(30), z.literal('missing')]) })
    .strict()
    .parse(req.body)
  backfill(res.locals.id, days)
  void collector.tick()
  res.status(202).json(statusFor(res.locals.id))
})
api.post('/collection/baselines', (req, res) => {
  const { count } = z
    .object({ count: z.number().int().min(0).max(30) })
    .strict()
    .parse(req.body)
  fillAuthors(res.locals.id, count)
  void collector.tick()
  res.status(202).json(statusFor(res.locals.id))
})
api.post('/collection/timeline', (req, res) => {
  const { handle, days } = z
    .object({
      handle: z.string().max(16),
      days: z.union([z.number().int().min(0).max(30), z.literal('missing')]),
    })
    .strict()
    .parse(req.body)
  fillTimeline(res.locals.id, handle, days)
  void collector.tick()
  res.status(202).json(statusFor(res.locals.id))
})
api.post('/collection/run', (req, res) => {
  requireThat(available, '当前电脑未连接只读 X 搜索助手。')
  const { key } = z
    .object({ key: z.string().max(260).optional() })
    .strict()
    .parse(req.body)
  queueCollection(res.locals.id, key)
  void collector.tick()
  res.status(202).json(statusFor(res.locals.id))
})
api.get('/digest/:kind', (req, res) => {
  const kind = z.enum(['daily', 'weekly', 'news']).parse(req.params.kind)
  res.json(digest(digestView(res.locals.id, providers, origin, kind), kind))
})
api.get('/live-board', (req, res) => {
  const search = z
    .string()
    .max(1600)
    .parse(req.query.filter || '')
  res.json(liveBoard(res.locals.id, providers, origin, search))
})
api.get('/live-accounts', (req, res) => {
  const search = z
    .string()
    .max(1600)
    .parse(req.query.filter || '')
  res.json(liveAccounts(res.locals.id, providers, origin, search))
})
api.get('/article-view', (_, res) => res.json(articleView(res.locals.id, providers, origin)))
api.get('/personal', (_, res) => res.json(personalView(res.locals.id, providers, origin)))
api.get('/cards', (_, res) => res.json(cardView(res.locals.id, providers, origin)))
api.get('/signals', (_, res) => {
  const w = personalView(res.locals.id, providers, origin)
  res.json({ ...w, badges: badgeStats(w.dataAt) })
})
api.post('/samples', (req, res) => res.json(samplesFor(res.locals.id, selection.parse(req.body))))
api.get('/card-peer/:name', (req, res) => {
  const handle = z
    .string()
    .regex(/^\w{1,15}$/)
    .parse(req.params.name)
  res.json(peerPosts(handle, get<number>('meta', 'dataAt') || Date.now()))
})
api.get('/studio-image/:id', (req, res) => {
  const { image, bytes } = readImage(user(res.locals.id), req.params.id)
  res.type(image.type).set('Cross-Origin-Resource-Policy', 'same-origin').send(bytes)
})
api.post('/quote-preview', (req, res) => {
  const link = parseLink(z.string().max(500).parse(req.body.quote))
  const post = link && get<Post>('post', link.id)
  res.json(
    post && !post.unavailableAt && (same(post.handle, link!.handle) || same(link!.handle, 'i'))
      ? { handle: post.handle, text: post.text.slice(0, 500) }
      : null,
  )
})
api.post('/reader-replies/:key', async (req, res) => {
  requireCollection()
  requireThat(req.headers['x-workspace'] === res.locals.id, '请先核对当前工作区')
  res.json(await collectReplies(res.locals.id, req.params.key, req.body.more === true))
})
api.post('/publication-read/:key', async (req, res) => {
  requireCollection()
  await refreshRegistered(res.locals.id, req.params.key)
  res.json({ ok: true })
})
api.post('/draft-check/:key', (req, res) => {
  const { kind, alternatives } = z
    .object({
      kind: z.enum(['match', 'original']),
      alternatives: z.array(z.string().max(10000)).max(3).optional(),
    })
    .parse(req.body)
  res.json(draftChecks(res.locals.id, req.params.key, kind, alternatives))
})
api.get('/writing-topics', (_, res) => res.json(writingTopics(res.locals.id)))
api.get('/writing-view', (req, res) =>
  res.json(
    writingView(res.locals.id, providers, origin, z.string().max(1600).optional().parse(req.query.filter)),
  ),
)
api.get('/topic-view', (req, res) =>
  res.json(topicView(res.locals.id, providers, origin, z.string().max(1600).parse(req.query.filter))),
)
api.get('/daily-board/:kind', (req, res) => {
  const kind = z.enum(['posts', 'articles', 'accounts']).parse(req.params.kind)
  res.json(
    dailyView(
      res.locals.id,
      providers,
      origin,
      kind,
      z
        .string()
        .max(1600)
        .parse(req.query.filter || ''),
    ),
  )
})
api.get('/creator/:name', (req, res) => {
  const handle = z
    .string()
    .regex(/^\w{1,15}$/)
    .parse(req.params.name)
  res.json(authorView(res.locals.id, providers, origin, handle))
})
api.get('/my-posts', (req, res) => {
  const post = z
    .string()
    .regex(/^\d{5,23}$/)
    .optional()
    .parse(req.query.post)
  res.json(authorView(res.locals.id, providers, origin, undefined, post))
})
api.get('/entry/:post', (req, res) => {
  const post = z
    .string()
    .regex(/^\d{5,23}$/)
    .parse(req.params.post)
  res.json(insightView(res.locals.id, providers, origin, post))
})
api.get('/research/:screen', (req, res) => {
  const screen = z.enum(['brief', 'radar', 'account']).parse(req.params.screen)
  const days = z.enum(['1', '3', '7']).parse(req.query.days ?? '7')
  const sort = z.enum(['authors', 'posts', 'growth', 'latest']).parse(req.query.sort ?? 'authors')
  const page = z.coerce
    .number()
    .int()
    .positive()
    .parse(req.query.page ?? 1)
  res.json(researchView(res.locals.id, providers, origin, screen, Number(days), sort, page))
})
api.get('/evidence', (req, res) =>
  res.json(evidenceFor(z.enum(['structure', 'opening', 'form', 'closing', 'type']).parse(req.query.axis))),
)
api.get('/state', (_req, res) => res.json(context(res.locals.id)))
api.get('/collection-view', (_, res) => res.json(collectionView(res.locals.id, providers, origin)))
api.get('/export', (req, res) => {
  const { hours, format } = z
    .object({ hours: z.enum(['24', '168', '720', 'all']), format: z.enum(['zip', 'json', 'csv']) })
    .parse(req.query)
  const file = exportFile(res.locals.id, hours, format)
  res.set({
    'Content-Disposition': 'attachment; filename="' + file.filename + '"',
    'Content-Type': file.contentType,
    'X-Posts': String(file.posts),
    'X-Profiles': String(file.people),
  })
  res.send(file.data)
})
api.get('/sync', (req, res) => {
  const since = z.coerce.number().int().nonnegative().parse(req.query.since)
  res.json(syncFor(res.locals.id, providers, origin, since))
})
api.post('/publish/:key', (req, res) => {
  requireThat(req.headers['x-workspace'] === res.locals.id, '请先刷新并核对当前工作区')
  res.json({ delivery: publicationCommand(res.locals.id, req.params.key, req.body) })
})
api.post('/action/:op', (req, res) => {
  const { id } = res.locals
  if (req.params.op === 'draft-new') {
    res.json({
      result: addDrafts(id, [req.body.text], '手写草稿', req.body.source, req.body.brief),
      ok: true,
    })
    return
  }
  const result = mutate(id, req.params.op, req.body)
  if (req.params.op === 'creator' || (req.params.op === 'prefs' && 'trackWorks' in req.body)) {
    syncWatchlist()
    if (feedPlan().enabled) publicFeed.changed()
  }
  if (req.params.op === 'watch') {
    syncWatchlist(req.body.remove ? null : parseLink(String(req.body.handle)))
    if (feedPlan().enabled) publicFeed.changed()
    if (req.body.remove) {
      const task = statusFor(id).timeline
      if (task?.remaining.length && same(task.handle, slug(req.body.handle)))
        fillTimeline(id, task.handle, 0)
      configure(id, {})
    }
    void collector.tick()
  }
  res.json({ ok: true, result })
})
api.post('/share', (req, res) => {
  const image = z
    .string()
    .max(12000000)
    .regex(/^data:image\/png;base64,[a-zA-Z0-9+/=]+$/)
    .parse(req.body.image)
  const title = z.string().max(100).parse(req.body.title)
  const me = user(res.locals.id).me
  const key = uid()
  put('share', key, { image, title, name: me.name, handle: me.handle, at: Date.now(), code: me.code })
  res.json({ key })
})
api.post('/import', (req, res) => {
  const u = user(res.locals.id)
  const data = parseInput(z.string().max(22000000).parse(req.body.content), u.me.handle)
  requireThat(u.me.owner || !data.signals?.length, '风控来源由本机管理员导入')
  res.json(ingest(data, data.posts.length && data.posts[0].source === 'CSV' ? 'CSV' : '数据导入'))
})
api.post('/update-post', async (req, res) => {
  requireCollection()
  const url = z.string().max(500).parse(req.body.url)
  const post = await exactPost(url)
  const last = get<Post>('post', post.id!)
  const data = last
    ? {
        ...last,
        ...post,
        text: last.text || post.text,
        title: last.title || post.title,
        topic: last.topic || post.topic,
        avatar: last.avatar,
        form: last.form,
        type: last.type,
        region: last.region,
        mentions: last.mentions || post.mentions,
        history: last.history,
      }
    : post
  res.json(ingest({ posts: [data] }, 'X Search'))
})
api.post('/visibility', async (_, res) => {
  requireCollection()
  const id = res.locals.id
  const evidence = await visibilityEvidence(user(id).me.handle)
  const u = user(id)
  const visible = (v: boolean) => (v ? '可见' : '无法判断')
  const checks = {
    搜索可见性: visible(evidence.some((e) => e.type !== '回复')),
    回复可见性: visible(evidence.some((e) => e.type === '回复')),
  }
  u.prefs.visibility = {
    at: Date.now(),
    checks,
    note: '只读检索发现 ' + evidence.length + ' 条可核对的公开搜索结果。未测项目需另行核对。',
    evidence,
  }
  save(u)
  res.json(u.prefs.visibility)
})
api.post('/collection/review', (req, res) => {
  const { url, accept } = z
    .object({ url: z.string().max(140), accept: z.boolean() })
    .strict()
    .parse(req.body)
  reviewReport(res.locals.id, url, accept)
  res.json(statusFor(res.locals.id))
})
api.post('/collection/search', (req, res) => {
  requireThat(available, '当前电脑未连接只读 X 搜索助手。')
  const selection = z
    .object({
      query: z.string().trim().max(180).optional(),
      account: z.string().trim().max(120).optional(),
      watch: z.boolean().optional(),
      days: z.number().int().min(1).max(90),
    })
    .strict()
    .parse(req.body)
  const queued = queueSearch(res.locals.id, selection)
  void collector.tick()
  res.status(202).json({ ...statusFor(res.locals.id), queued })
})
api.get('/usage', async (_, res) => {
  const receipt = await grok('check')
  recordUsage(res.locals.id, receipt)
  res.json(receipt)
})
api.post('/generate', async (req, res) => {
  const id = res.locals.id,
    body = aiRequest.parse(req.body),
    { me, creator, prefs } = user(id)
  body.provider ??= prefs.writer || 'grok'
  const brief = briefSchema.optional().parse(req.body.brief)
  if (body.op === 'breakdown') {
    const p = body.ref && get<Post>('post', body.ref)
    requireThat(p, '找不到素材')
    res.json({ result: await breakdown(p, body.provider), provider: body.provider })
    return
  }
  const posts = writingMaterials(
    authorOf({ me, creator }),
    [body.ref, ...(body.examples || [])],
    get<number>('meta', 'dataAt') || Date.now(),
    body.op === 'write' || body.op === 'voice',
  )
  const result = await generate(body, { me, posts, creator })
  const drafts =
    body.op === 'write' && req.body.alternative !== true
      ? addDrafts(id, result as string[], '起草', body.ref, brief)
      : undefined
  res.json({ result, drafts, provider: body.provider })
})
app.use('/api', api)
app.use('/api', (_req, res) => res.status(404).json({ error: '未找到请求路径' }))
app.use(((err, _req, res, next) => {
  if (res.headersSent) return next(err)
  const msg =
    err instanceof z.ZodError
      ? '请检查输入。' +
        err.issues
          .slice(0, 2)
          .map((i) => i.path.join('.') + ' ' + i.message)
          .join('，')
      : err instanceof SyntaxError
        ? '请检查 JSON 文件格式'
        : String(err.message || '请求失败')
  res.status(400).json({ error: msg.slice(0, 350) })
}) as express.ErrorRequestHandler)
if (dev) {
  const { createServer } = await import('vite')
  const vite = await createServer({ server: { middlewareMode: true }, appType: 'spa' })
  app.use(vite.middlewares)
} else {
  const dir = resolve('dist')
  if (!existsSync(dir + '/index.html')) throw Error('请先执行 npm run build')
  app.use(express.static(dir))
  app.get('/{*path}', (req, res) => {
    if (req.path.startsWith('/assets/') || req.path.startsWith('/downloads/')) {
      res.status(404).end()
      return
    }
    res.set('Cache-Control', 'no-cache').sendFile(dir + '/index.html')
  })
}
let stopPublisher: (() => void) | undefined
const server = app.listen(port, '127.0.0.1', () => {
  markRunning(dataDir, port)
  stateUpdates((id, kind) => digestView(id, providers, origin, kind))
  startInboxes()
  guardPublicReads(requireCollection)
  collector = startCollector()
  publicFeed = startPublicFeed()
  stopPublisher = startPublisher()
  console.log('X 创意工坊 · 本机工作区 ' + origin + '/zh-CN')
})
function stop() {
  stopPublisher?.()
  collector?.close()
  publicFeed?.close()
  closeInboxes()
  server.close()
}
process.once('SIGTERM', stop)
process.once('SIGINT', stop)
