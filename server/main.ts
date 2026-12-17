import { startCollector } from './collector.ts'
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
  configure,
  statusFor,
  collectionHistory,
} from './collection.ts'
import { stateUpdates, digest } from './updates.ts'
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
  revision,
  newSession,
  session,
  signOut,
  requireThat,
  user,
  save,
  snapshotFor,
  syncFor,
  ingest,
  uid,
  put,
} from './store.ts'
import type { UserData } from './store.ts'
import { aiRequest, generate, available, grok, exactPost, visibilityEvidence } from './grok.ts'
import { breakdown, apiRouter } from './interface.ts'
import { parseInput } from './ingest.ts'
import { mutate, addDrafts } from './actions.ts'
import { same, slug } from '../shared/types.ts'
import { rankPosts, enrich } from '../shared/analytics.ts'
import type { Group, Post, Workshop, Person } from '../shared/types.ts'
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
    if (req.method === 'POST' && !req.is('application/json')) return void res.sendStatus(415)
  }
  next()
})
app.get('/api/health', (_, res) => res.json({ service: serviceName, instance, status: 'ok' }))
app.use('/api', express.json({ limit: '24mb' }))
const integrations = apiRouter(context)
app.use('/api', (req, res, next) =>
  /^\/(?:v1\/|mcp(?:\/|$))/.test(req.path) ? integrations(req, res, next) : next(),
)
const cookie = 'workshop_session_' + port
const api = express.Router()
api.use((req, res, next) => {
  const token = String(req.headers.cookie || '')
    .split(/;\s*/)
    .find((s) => s.startsWith(cookie + '='))
    ?.slice(cookie.length + 1)
  const id = token && session(token)
  res.locals = {
    token,
    id,
    login: (u: UserData) => {
      if (token) signOut(token)
      res.cookie(cookie, newSession(u.me.id), {
        httpOnly: true,
        sameSite: 'strict',
        maxAge: 180 * 86400000,
        path: '/',
      })
      res.locals.id = u.me.id
    },
  }
  next()
})
api.get('/public', (_, res) => {
  const dataAt = get<number>('meta', 'dataAt') || Date.now()
  const posts = enrich(
    all<Post>('post')
      .filter((p) => p.source === 'X Search')
      .map((p) => ({ ...p, text: p.text.slice(0, 280), article: undefined })),
    dataAt,
  )
  const handles = new Set(posts.map((p) => p.handle.toLowerCase()))
  const people = all<Person>('person')
    .filter((p) => handles.has(p.handle.toLowerCase()))
    .map(({ handle, name, avatar }) => ({ handle, name, avatar, history: [] }))
  const view: Workshop = {
    patternCopies: [],
    editions: [],
    revision: revision(),
    me: { id: '', handle: '', name: '', field: '', created: 0, code: '', bio: '', owner: false },
    posts,
    people,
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
  res.json(view)
})
api.get('/preview', (_, res) => {
  const at = get<number>('meta', 'dataAt') || Date.now(),
    rows = rankPosts(
      all<Post>('post').filter((p) => p.source === 'X Search'),
      at,
      { window: '7d' },
    )
  const posts = rows.slice(0, 3).map(({ id, name, handle, avatar, at, url, views, bookmarks, text }) => ({
    id,
    name,
    handle,
    avatar,
    at,
    url,
    views,
    bookmarks,
    text: text.slice(0, 140),
  }))
  res.json({ at, count: new Set(rows.map((p) => p.handle)).size, posts })
})
api.get('/profiles', (_req, res) => {
  res.json(all<UserData>('user').map(({ me: { name, handle, avatar } }) => ({ name, handle, avatar })))
})
api.post('/session', (req, res) => {
  const { action, handle = '', name, invite, group } = req.body
  if (action === 'logout') {
    signOut(res.locals.token || '')
    res.cookie(cookie, 'signed-out', { httpOnly: true, sameSite: 'strict', path: '/' })
    return void res.json({ ok: true })
  }
  const h = slug(String(handle))
  if (group) requireThat(typeof group === 'string' && get<Group>('group', group), '小组邀请无效或已失效')
  if (invite)
    requireThat(
      all<UserData>('user').some((u) => u.me.code === invite),
      '邀请码无效或已失效',
    )
  let u = all<UserData>('user').find((p) => same(p.me.handle, h))
  const g = typeof group === 'string' ? get<Group>('group', group) : undefined
  if (!u)
    u = createProfile(
      h,
      z
        .string()
        .max(60)
        .parse(name || h),
      {},
      g ? user(g.leader).me.code : invite,
    )
  res.locals.login(u)
  if (g) mutate(u.me.id, 'group', { action: 'join', id: g.id })
  res.json({ ok: true })
})
api.get('/invitation/:id', (req, res) => {
  const group = get<Group>('group', req.params.id)
  const author = group ? user(group.leader) : all<UserData>('user').find((u) => u.me.code === req.params.id)
  requireThat(author, '链接无效或已失效')
  res.json({
    name: author.me.name,
    handle: author.me.handle,
    group: group
      ? { id: group.id, name: group.name, slogan: group.slogan, count: group.members.length }
      : null,
  })
})
api.get('/share/:id', (req, res) => {
  const s = get('share', req.params.id)
  requireThat(s, '卡片不存在或已取消分享')
  res.json(s)
})
api.post('/connect', (_req, res) => {
  if (!res.locals.token) {
    const owner = all<UserData>('user').find((p) => p.me.owner)
    if (owner) res.locals.login(owner)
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
api.get('/digest/:kind', (req, res) =>
  res.json(digest(context(res.locals.id), z.enum(['daily', 'weekly', 'news']).parse(req.params.kind))),
)
api.get('/state', (_req, res) => res.json(context(res.locals.id)))
api.get('/sync', (req, res) => {
  const since = z.coerce.number().int().nonnegative().parse(req.query.since)
  res.json(syncFor(res.locals.id, providers, origin, since))
})
api.post('/action/:op', (req, res) => {
  const { id } = res.locals
  if (req.params.op === 'draft-new') {
    res.json({ result: addDrafts(id, [req.body.text], '手写草稿', req.body.source), ok: true })
    return
  }
  const result = mutate(id, req.params.op, req.body)
  if (req.params.op === 'watch') {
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
api.get('/review', (_, res) => {
  requireThat(user(res.locals.id).me.owner, '仅限管理员')
  res.json({
    submissions: all<UserData>('user').flatMap((u) =>
      u.rewards
        .filter((r) => r.status === '待审核')
        .map((r) => ({ ...r, user: u.me.id, handle: u.me.handle })),
    ),
    reports: all('report'),
  })
})
api.post('/import', (req, res) => {
  const u = user(res.locals.id)
  const data = parseInput(z.string().max(22000000).parse(req.body.content), u.me.handle)
  requireThat(u.me.owner || !data.signals?.length, '风控来源由本机管理员导入')
  res.json(ingest(data, data.posts.length && data.posts[0].source === 'CSV' ? 'CSV' : '数据导入'))
})
api.post('/update-post', async (req, res) => {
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
api.get('/usage', async (_, res) => res.json(await grok('check')))
api.post('/generate', async (req, res) => {
  const id = res.locals.id,
    body = aiRequest.parse(req.body),
    w = context(id)
  if (body.op === 'breakdown') {
    const p = w.posts.find((p) => p.id === body.ref)
    requireThat(p, '找不到素材')
    res.json({ result: await breakdown(p) })
    return
  }
  const result = await generate(body, w)
  const drafts = body.op === 'write' ? addDrafts(id, result as string[], '起草', body.ref) : undefined
  res.json({ result, drafts })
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
const server = app.listen(port, '127.0.0.1', () => {
  markRunning(dataDir, port)
  stateUpdates(context)
  startInboxes()
  collector = startCollector()
  console.log('X 创意工坊 · 本机工作区 ' + origin + '/zh-CN')
})
function stop() {
  collector?.close()
  closeInboxes()
  server.close()
}
process.once('SIGTERM', stop)
process.once('SIGINT', stop)
