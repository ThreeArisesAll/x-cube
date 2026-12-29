import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn, execFileSync } from 'node:child_process'
import type { ChildProcess } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createServer } from 'node:net'
import { once } from 'node:events'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import { tools, isPostTool } from '../shared/interface.ts'
import { DAY } from '../shared/types.ts'
import { blankKnowledge, refOf } from '../shared/knowledge.ts'
const password = 'workshop tests use a long phrase'
const dir = mkdtempSync(join(tmpdir(), 'xw-http-'))
let base: string,
  port: number,
  service: ChildProcess,
  cookie = ''
async function start() {
  service = spawn(process.execPath, ['server/main.ts'], {
    env: { ...process.env, WORKSHOP_DATA: dir, PORT: String(port) },
    stdio: 'pipe',
  })
  await new Promise<void>((resolve, reject) => {
    let errors = ''
    const timer = setTimeout(() => reject(Error('服务初始化超时 ' + errors)), 9000)
    service.stderr?.on('data', (s) => (errors += s))
    service.once('exit', () => {
      clearTimeout(timer)
      reject(Error('服务退出 ' + errors))
    })
    service.stdout?.on('data', (s) => {
      if (String(s).includes(base)) {
        clearTimeout(timer)
        resolve()
      }
    })
  })
}
before(async () => {
  const probe = createServer()
  probe.listen(0, '127.0.0.1')
  await once(probe, 'listening')
  port = (probe.address() as { port: number }).port
  probe.close()
  await once(probe, 'close')
  base = 'http://127.0.0.1:' + port
  await start()
})
after(async () => {
  if (service && service.exitCode === null && !service.killed) {
    service.kill()
    await once(service, 'exit')
  }
  rmSync(dir, { recursive: true, force: true })
})
async function call(path: string, payload?: unknown, headers: Record<string, string> = {}) {
  const r = await fetch(base + '/api/' + path, {
    method: payload ? 'POST' : 'GET',
    headers: { cookie, 'content-type': 'application/json', ...headers },
    body: JSON.stringify(payload),
  })
  const c = r.headers.get('set-cookie')
  if (c) cookie = c.split(';')[0]
  return { s: r.status, v: await r.json().catch(() => null) }
}
test('未登录公开视图与受限接口分隔，跨站请求被拒绝', async () => {
  assert.equal((await call('connect', {})).v.loggedIn, false)
  assert.equal((await call('writing-view')).s, 401)
  assert.equal((await call('state')).s, 401)
  assert.equal((await call('collection')).s, 401)
  assert.equal((await call('collection/history')).s, 401)
  assert.equal((await call('sync?since=0')).s, 401)
  const view = (await call('public')).v
  assert.equal(view.me.id, '')
  for (const key of ['ledger', 'checkins', 'rewards', 'referred']) assert(!(key in view))
  assert.equal((await call('public/collection-view')).s, 400)
  assert.equal((await call('public/live-board')).v.liveBoard.total, 0)
  assert.equal((await call('public/live-accounts')).v.liveAccounts.total, 0)
  assert.equal((await call('v1/me')).s, 401)
  assert.equal((await call('session', { handle: 'friend1' }, { origin: 'https://other.example' })).s, 403)
  assert.equal(
    (await call('session', { action: 'register', password, handle: 'tester', name: '本机测试' })).s,
    200,
  )
  assert.equal((await call('action/prefs', { notifications: false }, { 'x-workspace': 'wrong' })).s, 409)
})
test('工作区不再返回图库数据，也不接受旧的收集操作', async () => {
  const item = { name: '参考', category: '图片', author: '作者', text: '示例', images: [] }
  const rejected = await call('action/prompt', item)
  assert.equal(rejected.s, 400)
  assert.equal(rejected.v.error, '未知操作')
  for (const path of ['public', 'personal', 'state']) {
    const response = await call(path)
    assert.equal(response.s, 200)
    assert(!('prompts' in response.v))
  }
})
test('空工作区没有初始样本，采集控制、文件夹与任务归属互相隔离', async () => {
  const initial = (await call('state')).v
  assert.equal((await call('writing-topics')).s, 404)
  assert.equal(initial.posts.length, 0)
  const status = (await call('collection')).v
  assert.equal(status.enabled, false)
  assert.equal(status.inbox.enabled, false)
  assert.equal(status.revision, initial.revision)
  assert.equal((await call('collection/settings', { limit: 101 })).s, 400)
  assert.equal(
    (await call('collection/settings', { enabled: false, balanced: true, limit: 70 })).v.limit,
    70,
  )
  assert.equal((await call('collection/backfill', { days: 1 })).s, 400)
  assert.equal((await call('collection/baselines', { count: 5 })).s, 400)
  assert.equal((await call('collection/timeline', { handle: 'someone', days: 3 })).s, 400)
  assert.equal((await call('collection/inbox', { enabled: true, path: '/tmp' })).s, 400)
  assert.equal((await call('collection/inbox', { enabled: true })).v.inbox.enabled, true)
  assert.equal((await call('collection/inbox', { enabled: false })).v.inbox.enabled, false)
  assert.deepEqual((await call('collection/history')).v, [])
  assert.equal((await call('collection/review', { url: 'invalid', accept: true })).s, 400)
  assert.equal((await call('sync?since=0')).v.mode, 'delta')
  assert.equal((await call('sync?since=-1')).s, 400)
})
test('真实请求导入与服务重启后的草稿和状态', async () => {
  const content = JSON.stringify({
    posts: Array.from({ length: 15 }, (_, i) => ({
      id: String(200001 + i),
      handle: 'tester',
      text: '测试文章内容' + i,
      at: Date.now() - i * 7200000,
      views: i * 300,
      bookmarks: 400,
      form: i === 2 ? '长文' : '图片',
    })),
  })
  const r = await call('import', { content })
  assert.equal(r.v.added, 15)
  const x = await call('action/draft-new', { text: '草稿只在个人工作区可见' })
  assert.equal(x.v.result[0].status, '草稿')
  const guest = (await call('public')).v
  assert.equal(guest.posts.length, 0)
  assert.equal(guest.drafts.length, 0)
  assert.equal((await call('public/live-board')).v.liveBoard.total, 0)
  assert.equal((await call('public/entry/200001')).v.posts.length, 0)
  assert.equal((await call('public/creator/tester')).v.posts.length, 0)
  service.kill()
  await once(service, 'exit')
  await start()
  const current = (await call('state')).v
  assert.equal(current.posts.length, 15)
  assert.equal(current.drafts[0].text, '草稿只在个人工作区可见')
})
test('HTTP MCP、命令行及 REST 共同读数，撤销立即生效', async () => {
  const key = (await call('action/key', { name: '自动化测试' })).v.result
  const headers = { Authorization: 'Bearer ' + key }
  const client = new Client({ name: 'workshop-test', version: '1.0' })
  await client.connect(
    new StreamableHTTPClientTransport(new URL(base + '/api/mcp'), { requestInit: { headers } }),
  )
  try {
    const catalog = await client.listTools()
    assert.deepEqual(catalog.tools.map((t) => t.name).sort(), tools.map((t) => t[0]).sort())
    for (const [name, , path] of tools) {
      if (isPostTool(name)) continue
      const args = {
        limit: 2,
        ...(name === 'get_account' ? { handle: 'tester' } : {}),
        ...(name === 'get_post' ? { id: '200001' } : {}),
        ...(name === 'search_posts' ? { q: '文章' } : {}),
      }
      const raw = await client.callTool({ name, arguments: args })
      assert.ok(!raw.isError, name)
      const value = JSON.parse((raw.content as { text: string }[])[0].text)
      assert.equal(value.data.tool, name)
      assert.equal(value.ok, true)
      const rest = await call(
        'v1' + path.replace('{handle}', 'tester').replace('{id}', '200001') + '?limit=2&q=文章',
        undefined,
        headers,
      )
      assert.equal(rest.v.ok, true)
      assert.equal(rest.v.data.tool, name)
      if (value.data.items) assert.deepEqual(rest.v.data.items, value.data.items)
    }
    const cli = JSON.parse(
      execFileSync(process.execPath, ['scripts/xwm.ts', 'posts', '--limit', '2'], {
        env: { ...process.env, XWM_KEY: key, PORT: String(port) },
      }).toString(),
    )
    assert.equal(cli.data.items.length, 2)
    const opt = { scope: 'indexed', window: '24h', limit: 2 }
    const trial = JSON.parse(
      execFileSync(
        process.execPath,
        ['scripts/xwm.ts', 'posts', '--scope', 'indexed', '--window', '24h', '--limit', '2'],
        { env: { ...process.env, XWM_KEY: key, PORT: String(port) } },
      ).toString(),
    )
    const rpc = await client.callTool({ name: 'get_post_ranking', arguments: opt })
    const rest = await call('v1/posts?scope=indexed&window=24h&limit=2', undefined, headers)
    assert.deepEqual(trial.data.items, JSON.parse((rpc.content as { text: string }[])[0].text).data.items)
    assert.deepEqual(trial.data.items, rest.v.data.items)
    assert.equal(trial.data.items[0].search_hit, false)
    assert.ok(Number.isFinite(Date.parse(trial.data.items[0].observed_at)))
    const state = (await call('state')).v
    assert.ok(!JSON.stringify(state).includes(key))
    assert.equal(state.visits.length, 28)
    await call('action/revoke', { id: state.keys[0].id })
    assert.equal((await call('v1/status', undefined, headers)).s, 401)
  } finally {
    await client.close()
  }
})
test('退出后数据不外泄，登录后工作区隔离', async () => {
  const owner = (await call('state')).v.me
  assert.equal((await call('group-reports')).s, 404)
  for (const op of ['group-new', 'group']) {
    const result = await call('action/' + op, { name: '旧入口', action: 'join' })
    assert.equal(result.s, 400)
    assert.equal(result.v.error, '未知操作')
  }
  const separate = await fetch(base + '/api/connect', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: '{}',
  })
  assert.equal((await separate.json()).loggedIn, false)
  assert.equal(separate.headers.get('set-cookie'), null)
  await call('session', { action: 'logout' })
  assert.equal((await call('state')).s, 401)
  assert.equal((await call('collection')).s, 401)
  assert.equal((await call('collection/history')).s, 401)
  assert.equal((await call('sync?since=0')).s, 401)
  assert.equal((await call('connect', {})).v.loggedIn, false)
  await call('session', { action: 'register', password, handle: 'guest_2' })
  const newState = (await call('state')).v
  assert(!('groups' in newState || 'members' in newState))
  assert.equal(newState.drafts.length, 0)
  assert.equal((await call('action/prefs', { notifications: false }, { 'x-workspace': owner.id })).s, 409)
  const upload = JSON.stringify({
    signals: [
      {
        kind: 'payouts',
        at: Date.now() - DAY,
        handle: 'tester',
        url: 'https://x.com/tester/status/200001',
        text: '测试',
      },
    ],
  })
  assert.equal((await call('import', { content: upload })).s, 400)
  await call('session', { action: 'login', password, handle: owner.handle })
})
test('工作区不提供奖励操作，切换账号可以直接保存草稿', async () => {
  assert.equal((await call('review')).s, 404)
  await call('session', { action: 'register', password, handle: 'new_user' })
  const initial = (await call('personal')).v
  assert.equal(initial.me.handle, 'new_user')
  for (const op of ['checkin', 'reward', 'review']) {
    const res = await call('action/' + op, {})
    assert.equal(res.s, 400)
    assert.equal(res.v.error, '未知操作')
  }
  for (const key of ['ledger', 'checkins', 'rewards', 'inviter', 'referred']) assert(!(key in initial))
  assert.equal((await call('action/draft-new', { text: '直接保存一份手写稿' })).s, 200)
  assert.equal((await call('personal')).v.drafts.length, 1)
})
test('仅页面路由返回应用入口，找不到的静态资源和其他路径返回 404', async () => {
  for (const path of [
    '/',
    '/zh-CN',
    '/zh-TW/studio',
    '/en/account?tab=brief',
    '/textcard/editor/',
    '/textcard/templates/tpl_solid',
    '/tools/textcard',
    '/tools/de-ai?draft=123',
  ]) {
    const response = await fetch(base + path)
    assert.equal(response.status, 200, path)
    assert.match(await response.text(), /id="root"/, path)
  }
  for (const path of ['/unknown/path', '/assets/missing.js', '/downloads/missing.zip']) {
    assert.equal((await fetch(base + path)).status, 404, path)
  }
})
test('旧邀请与分享页面、样片和相关接口不再提供内容', async () => {
  for (const path of [
    '/i/OLD1234',
    '/s/old-card',
    '/tools/my-cards',
    '/tools/account-duel',
    '/samples/demo.mp4',
    '/samples/chapter.png',
  ]) {
    const response = await fetch(base + path, { headers: { accept: 'text/html' } })
    assert.equal(response.status, 404, path)
  }
  assert.equal((await call('session', { handle: 'direct_user', invite: 'OLD1234' })).s, 400)
  await call('session', { action: 'register', password, handle: 'direct_user' })
  const w = (await call('state')).v
  assert.equal(w.me.handle, 'direct_user')
  assert(!('code' in w.me || 'email' in w.providers || 'shares' in w))
  for (const path of [
    'invitation/OLD1234',
    'share/old-card',
    'cards',
    'card-peer/other',
    'digest/daily',
    'digest/weekly',
    'digest/news',
  ]) {
    assert.equal((await call(path)).s, 404, path)
  }
  assert.equal((await call('share', { title: '旧入口' })).s, 404)
  assert.equal((await call('action/unshare', { id: 'old-card' })).v.error, '未知操作')
  assert.equal((await call('action/prefs', { email: 'old@example.invalid', weekly: true })).s, 400)
  assert.equal((await call('action/prefs', { notifications: true })).s, 200)
  assert.deepEqual((await call('personal')).v.prefs, { notifications: true })
  assert.equal((await call('research/brief')).s, 200)
})
test('逐个运行全部只读命令并与对应 REST 结果比较，参数错误在发请求前报告', async () => {
  cookie = ''
  await call('session', { action: 'register', password, handle: 'clireader' })
  const key = (await call('action/key', { name: '命令行检查' })).v.result
  const env = { ...process.env, XWM_KEY: key, PORT: String(port) }
  const run = (args: string[]) =>
    JSON.parse(
      execFileSync(process.execPath, ['scripts/xwm.ts', ...args], { env, stdio: 'pipe' }).toString(),
    )
  const entries = tools.filter(([name]) => !isPostTool(name))
  for (const [name, cli, path] of entries) {
    const positional =
      cli === 'post' ? ['200001'] : cli === 'account' ? ['@tester'] : cli === 'search' ? ['文章'] : []
    const args = cli === 'champions' ? ['--board', 'growth', '--period', 'week'] : []
    const v = run([cli, ...positional, ...args, '--limit', '2'])
    const request =
      path.replace('{handle}', 'tester').replace('{id}', '200001') +
      '?limit=2' +
      (cli === 'search' ? '&q=文章' : cli === 'champions' ? '&board=growth&period=week' : '')
    const rest = (await call('v1' + request, undefined, { Authorization: 'Bearer ' + key })).v
    assert.equal(v.data.tool, name)
    assert.equal(v.ok, true)
    if (cli === 'status') {
      assert.equal(v.data.posts, rest.data.posts)
      assert.equal(v.data.calls + 1, rest.data.calls)
      assert.equal(v.data.public_feed.post_checks.grouped.requests, 0)
    } else assert.deepEqual(v.data, rest.data)
  }
  assert.equal(run(['post', '--id', '200001']).data.id, '200001')
  for (const args of [
    ['posts', '--limit'],
    ['account'],
    ['search'],
    ['posts', '--srot', 'likes'],
    ['post', '..'],
    ['breakdown'],
    ['rewrite'],
    ['humanize'],
    ['translate'],
  ])
    assert.throws(() => run(args))
  const state = (await call('state')).v
  assert.equal(state.visits.length, entries.length * 2 + 1)
  await call('action/revoke', { id: state.keys[0].id })
})
test('普通浏览器首次打开即可观察、起草和拆解，两个浏览器的草稿和观察名单各自保存', async () => {
  const open = async () => {
    const r = await fetch(base + '/api/connect', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ open: true }),
    })
    assert.equal((await r.json()).loggedIn, true)
    const label = r.headers.get('set-cookie')!
    assert.match(label, /HttpOnly/i)
    assert.match(label, /SameSite=Strict/i)
    return label.split(';')[0]
  }
  const first = await open()
  cookie = first
  const a = (await call('state')).v
  assert(a.me.browserOnly && !a.me.owner)
  assert.equal(a.drafts.length, 0)
  assert.equal(a.prefs.rankRegistration, false)
  assert.equal((await call('collection')).s, 200)
  assert(!(await call('collection')).v.queue.some((row: { kind: string }) => row.kind === 'author'))
  assert.deepEqual(a.watched, [])
  assert.equal((await call('action/watch', { handle: 'tester' })).s, 200)
  assert.equal((await call('action/draft-new', { text: '这个浏览器的草稿' })).s, 200)
  assert.equal((await call('entry/200001')).s, 200)
  assert.equal((await call('research/account')).s, 200)
  assert.equal((await call('ranking-pool')).s, 400)
  assert.equal((await call('connect', { open: true })).v.loggedIn, true)
  assert.equal((await call('state')).v.me.id, a.me.id)
  const second = await open()
  cookie = second
  const b = (await call('state')).v
  assert.notEqual(a.me.id, b.me.id)
  assert.deepEqual(b.watched, [])
  assert.equal(b.drafts.length, 0)
  assert(!('members' in b))
  assert(!JSON.stringify((await call('profiles')).v).includes(a.me.handle))
  assert.equal((await call('action/watch', { handle: 'tester' }, { 'X-Workspace': a.me.id })).s, 409)
  cookie = first
  const back = (await call('state')).v
  assert.deepEqual(back.watched, ['tester'])
  assert.equal(back.drafts[0].text, '这个浏览器的草稿')
  const removed = await call('action/watch', { handle: 'tester', remove: true })
  assert.equal(removed.s, 200, JSON.stringify(removed.v))
})

test('创作资料随 Cookie 隔离，发布登记和素材可重启恢复，访客和其他账号均无法读取', async () => {
  cookie = ''
  await call('connect', { open: true })
  const first = cookie
  const ws = (await call('writing-view')).v
  const x = { 'X-Workspace': ws.me.id }
  assert.equal(
    (await call('action/creator', { version: 0, publicHandle: 'Demo', rules: '仅限本浏览器的创作规则' }, x))
      .s,
    200,
  )
  const image = (
    await call(
      'action/image',
      {
        name: 'private.png',
        data: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
      },
      x,
    )
  ).v.result
  const imagePath = 'studio-image/' + image.id
  const idea = (await call('action/idea', { title: '仅限本浏览器的素材', images: [image.id] }, x)).v.result
  const draft = (
    await call(
      'action/draft-new',
      { text: '记录一次公开测试的第一版，随后回填。', brief: { goal: 'replies', ideaId: idea.id } },
      x,
    )
  ).v.result[0]
  assert.deepEqual(draft.parts[0].images, [image.id])
  const check = 'draft-check/' + draft.id
  const send = 'publish/' + draft.id
  assert.equal((await call(send, { action: 'queue' })).s, 400)
  assert.equal(
    (await call(send, { action: 'queue', expected: draft.updated, approval: 'dummy', confirm: true }, x)).s,
    400,
  )
  const published = '记录一次公开测试的第一版，随后回填。'
  const post = { id: '5333666', handle: 'demo', at: Date.now() - 1000, views: 100, text: published }
  assert.equal((await call('import', { content: JSON.stringify([post]) }, x)).s, 200)
  assert.deepEqual((await call('writing-view')).v.posts, [])
  const list = (await call(check, { kind: 'match' }, x)).v.matches
  assert.equal(list.length, 1)
  assert.equal(list[0].coverage, 100)
  assert.equal((await call('quote-preview', { quote: list[0].url }, x)).v.text, published)
  assert.equal((await call('quote-preview', { quote: 'https://x.com/someone/status/5333666' }, x)).v, null)
  assert.equal(
    (await call('action/draft', { id: draft.id, url: 'https://x.com/i/status/5333666' }, x)).s,
    200,
  )
  assert.equal(
    (
      await call(
        'action/conversation',
        { id: '200001', state: '待跟进', note: '仅限本浏览器的跟进笔记' },
        x,
      )
    ).s,
    200,
  )
  const out = (await call('writing-view')).v
  assert.equal(out.drafts[0].publication.observed.text, post.text)
  assert.equal(out.drafts[0].brief.goal, 'replies')
  assert.equal(out.posts.length, 1)
  assert.equal(out.canPublish, false)
  assert.equal((await call(imagePath)).s, 200)
  const guest = (await call('public')).v
  assert(!JSON.stringify(guest).includes('仅限本浏览器'))
  cookie = ''
  assert.equal((await call(imagePath)).s, 401)
  await call('connect', { open: true })
  assert.equal((await call(imagePath)).s, 400)
  assert.equal((await call(check, { kind: 'match' })).s, 400)
  assert.equal((await call('action/image-delete', { id: image.id }, x)).s, 409)
  const peer = (await call('writing-view')).v
  assert(!JSON.stringify(peer).includes('仅限本浏览器'))
  assert.equal(peer.drafts.length, 0)
  service.kill()
  await once(service, 'exit')
  await start()
  cookie = first
  const restored = (await call('writing-view')).v
  assert.deepEqual(restored.drafts, out.drafts)
  assert.deepEqual(restored.conversations, out.conversations)
  assert.equal((await call(imagePath)).s, 200)
})

test('创作 MCP 权限按密钥分离、客户端实连、12 项工具、重复写入与立即撤销', async () => {
  const { studioTools, writesStudio } = await import('../shared/interface.ts')
  await call('session', { action: 'register', password, handle: 'authorlab', name: '实验' })
  const now = Date.now() - DAY * 2
  const post = {
    handle: 'authorlab',
    id: '923651',
    text: '把课程项目变成一件作品',
    at: now,
    history: [{ at: now + DAY, views: 105, bookmarks: 4 }],
  }
  assert.equal((await call('import', { content: JSON.stringify([post]) })).s, 200)
  const create = async (right: string) => ({
    Authorization: 'Bearer ' + (await call('action/key', { name: 'tools-' + right, right })).v.result,
  })
  const std = await create('standard'),
    read = await create('read'),
    write = await create('write')
  assert.equal((await call('v1/studio/ideas', undefined, std)).s, 403)
  assert.equal((await call('v1/studio/draft', { text: '未授权' }, read)).s, 403)
  assert.equal((await call('v1/studio/ideas', undefined, read)).s, 200)
  assert.equal((await call('v1/me', undefined, write)).v.data.read_only, false)
  const rpc = async (headers: Record<string, string>) => {
    const client = new Client({ name: 'studio', version: '1' })
    await client.connect(
      new StreamableHTTPClientTransport(new URL(base + '/api/mcp'), { requestInit: { headers } }),
    )
    return client
  }
  const limited = await rpc(read)
  try {
    const names = (await limited.listTools()).tools.map((t) => t.name)
    for (const [name] of studioTools) assert.equal(names.includes(name), !writesStudio(name))
  } finally {
    await limited.close()
  }
  const client = await rpc(write)
  try {
    const names = (await client.listTools()).tools.map((t) => t.name)
    for (const [name] of studioTools) assert(names.includes(name))
    assert(!names.some((n) => n.includes('publish')))
    async function run(name: string, args: Record<string, unknown> = {}) {
      const r = await client.callTool({ name, arguments: args })
      const text = (r.content as { text: string }[])[0].text
      assert(!r.isError, text)
      return JSON.parse(text).data
    }
    const args = {
      text: '来自读者的开源问题',
      url: 'https://example.com/article',
      requestId: 'material.001',
      kind: '选题',
    }
    const { id } = await run('save_material', args)
    assert.equal((await run('save_material', args)).id, id)
    assert(
      (await client.callTool({ name: 'save_material', arguments: { ...args, text: '另一份' } })).isError,
    )
    assert.equal((await run('list_ideas')).total, 1)
    const { ids } = await run('create_draft', {
      text: '原文',
      variants: ['改版二', '改版三'],
      ideaId: id,
      requestId: 'group.1',
    })
    assert.equal(ids.length, 3)
    assert.equal((await run('list_drafts')).total, 3)
    assert.equal((await run('compare_drafts', { id: ids[0] })).items.length, 3)
    assert((await run('check_originality', { id: ids[0] })).check)
    assert.equal((await run('get_creator_profile')).author, 'authorlab')
    assert.equal((await run('get_content_calendar')).total, 3)
    assert.equal((await run('get_post_review', { id: post.id })).milestones[2].sample.views, 105)
    assert(Array.isArray((await run('get_reader_demands')).items))
    await run('create_experiment', { title: '验证', A: '写法一', B: '写法二', metric: 'views' })
    assert.equal((await run('get_experiments')).total, 1)
    const cli = JSON.parse(
      execFileSync(process.execPath, ['scripts/xwm.ts', 'ideas', '--limit', '1'], {
        env: { ...process.env, XWM_KEY: read.Authorization.split(' ')[1], PORT: String(port) },
      }).toString(),
    )
    assert.equal(cli.data.items[0].id, id)
    const state = (await call('state')).v
    const k = state.keys.find((k: { right: string }) => k.right === 'write')
    assert(k)
    await call('action/revoke', { id: k.id })
    assert.equal((await call('v1/studio/drafts', undefined, write)).s, 401)
  } finally {
    await client.close()
  }
})

test('执行全部创作 CLI，保存草稿和实验后不会创建任何发布任务', async () => {
  await call('session', { action: 'register', password, handle: 'cli_ideas' })
  const token = (await call('action/key', { name: '命令行', right: 'write' })).v.result
  const exec = (...args: string[]) =>
    JSON.parse(
      execFileSync(process.execPath, ['scripts/xwm.ts', ...args], {
        env: { ...process.env, XWM_KEY: token, PORT: String(port) },
      }).toString(),
    ).data
  const post = {
    handle: 'cli_ideas',
    id: '123789',
    at: Date.now() - 2 * DAY,
    views: 204,
    text: '单独账号的测试内容',
  }
  await call('import', { content: JSON.stringify([post]) })
  const idea = exec(
    'material',
    '来自网页的摘录',
    '--title',
    '参考例子',
    '--url',
    'https://example.org/test',
    '--requestId',
    'cli.01',
  )
  assert.equal(exec('ideas').items[0].id, idea.id)
  const d = exec(
    'draft',
    '--json',
    JSON.stringify({ text: '第一版', variants: ['第二版'], ideaId: idea.id, references: [post.id] }),
  )
  assert.equal(exec('drafts').total, 2)
  assert.equal(exec('compare', d.ids[0]).items.length, 2)
  assert.equal(exec('originality', d.ids[0]).check.checked, 1)
  assert.equal(exec('profile').author, 'cli_ideas')
  assert.equal(exec('calendar').total, 2)
  assert.equal(exec('review', post.id).id, post.id)
  assert.equal(exec('demands').total, 0)
  const trial = exec(
    'experiment',
    '--title',
    '比较两种开头',
    '--A',
    '数字',
    '--B',
    '背景',
    '--metric',
    'views',
    '--minimum',
    '3',
  )
  assert.equal(exec('experiments').items[0].id, trial.id)
  assert((await call('state')).v.drafts.every((d: { delivery: unknown }) => !d.delivery))
})
test('视频导入拒绝无效轨道和跨工作区访问，删除需先解除关联', async (t) => {
  const { spawnSync } = await import('node:child_process')
  if (spawnSync('ffprobe', ['-version']).status !== 0) return t.skip('本机未安装 ffprobe')
  await call('session', { action: 'register', password, handle: 'video_test' })
  const w = (await call('state')).v
  const upload = (bytes: Buffer, workspace = w.me.id) =>
    fetch(base + '/api/videos/import', {
      method: 'POST',
      body: new Uint8Array(bytes),
      headers: { cookie, 'Content-Type': 'video/mp4', 'X-Workspace': workspace },
    })
  const bad = Buffer.alloc(512)
  bad.write('ftyp', 4)
  assert.equal((await upload(bad, 'other')).status, 409)
  assert.equal((await upload(bad)).status, 400)
  if (spawnSync('ffmpeg', ['-version']).status !== 0) return t.skip('本机未安装 FFmpeg')
  const video = execFileSync('ffmpeg', [
    '-v',
    'error',
    '-f',
    'lavfi',
    '-i',
    'color=size=32x32:rate=1',
    '-frames:v',
    '1',
    '-c:v',
    'mpeg4',
    '-movflags',
    'frag_keyframe+empty_moov',
    '-f',
    'mp4',
    'pipe:1',
  ])
  const result = await upload(video)
  const v = await result.json()
  assert(result.ok, v.error)
  assert(v.imported && v.bytes)
  const d = (await call('action/draft-new', { text: '已上传短片' })).v.result[0]
  await call('action/draft', { id: d.id, parts: [{ text: d.text, images: [], video: v.id }] })
  assert.equal((await call('videos/remove', { id: v.id })).s, 400)
  await call('session', { action: 'register', password, handle: 'video_alt' })
  assert.equal((await call('videos/' + v.id + '/video.mp4')).s, 400)
  assert.equal((await call('videos/remove', { id: v.id })).s, 400)
  await call('session', { action: 'login', password, handle: 'video_test' })
  await call('action/draft', { id: d.id, parts: [{ text: d.text, images: [] }] })
  assert.equal((await call('videos/remove', { id: v.id })).s, 200)
})

test('创作编辑内容按工作区保存，旧版本和冲突可找回，跨区请求不能读取或覆盖', async () => {
  cookie = ''
  assert.equal((await call('editors')).s, 401)
  assert.equal((await call('session', { action: 'register', password, handle: 'space_editor' })).s, 200)
  const personal = (await call('personal')).v
  const id = personal.me.id
  const headers = { 'x-workspace': id }
  const key = 'studio.' + id + '.'.repeat(8)
  const original = { key, raw: JSON.stringify('未提交的正文'), version: 'browser' }
  assert.equal((await call('editors', original)).s, 400)
  const write = async (body: object) => {
    const r = await call('editors', body, headers)
    assert.equal(r.s, 200)
    return r.v
  }
  const read = async (path: string) => (await call(path, undefined, headers)).v
  assert.equal((await write(original)).entry.version, 1)
  assert.equal((await write(original)).entry.version, 1)
  assert.equal((await read('editors/copies')).length, 1)
  const changed = JSON.stringify('已修改的正文')
  assert.equal((await write({ key, raw: changed, version: 1 })).entry.version, 2)
  const incoming = JSON.stringify('另一份未提交的正文')
  const conflict = await write({ key, raw: incoming, version: 1 })
  assert.equal(conflict.entry.raw, changed)
  assert.equal(conflict.copy.raw, incoming)
  assert.equal(conflict.copy.reason, 'conflict')
  assert.equal((await write(original)).entry.raw, changed)
  assert.equal((await write({ key, raw: incoming, version: 2, restore: true })).entry.version, 3)
  assert((await read('editors/copies')).some((row: { raw: string }) => row.raw === changed))
  const invalid = await write({ key: 'textcard.' + id, raw: 'not valid JSON', version: 'browser' })
  assert.equal(invalid.copy.reason, 'invalid')
  assert.equal(invalid.entry, undefined)
  assert.equal((await call('editors', { ...original, key: 'theme' }, headers)).s, 400)
  assert.equal((await call('editors', { ...original, key: 'studio.' + id + '123' }, headers)).s, 400)
  assert.equal(
    (
      await call(
        'editors',
        { ...original, key: 'studio.' + id, version: 0 },
        { ...headers, origin: 'https://untrusted.example' },
      )
    ).s,
    403,
  )
  assert(!JSON.stringify((await call('public')).v).includes('未提交的正文'))
  assert(!JSON.stringify((await call('personal')).v).includes('未提交的正文'))
  await call('session', { action: 'register', password, handle: 'other_editor' })
  const other = { 'x-workspace': (await call('personal')).v.me.id }
  assert.equal((await call('editors', undefined, headers)).s, 409)
  assert.equal((await call('editors', original, other)).s, 400)
  assert.deepEqual((await call('editors', undefined, other)).v, [])
  assert.deepEqual((await call('editors/copies', undefined, other)).v, [])
  assert.equal((await call('session', { action: 'login', password, handle: 'space_editor' })).s, 200)
  service.kill()
  await once(service, 'exit')
  await start()
  assert.deepEqual(await read('editors'), [{ key, raw: incoming, version: 3 }])
  assert.equal((await read('editors/copies')).length, 4)
})

test('知识仅可在所属工作区保存、确认和引用，重启后可查旧版，禁止过期引用进入写作服务', async () => {
  cookie = ''
  assert.equal((await call('knowledge')).s, 401)
  await call('connect', { open: true })
  const first = cookie
  const headers = { 'x-workspace': (await call('personal')).v.me.id }
  assert.equal((await call('knowledge')).s, 400)
  const input = {
    fields: { ...blankKnowledge('insight'), title: '内部判断', body: '只留在这个工作区的测试判断' },
    expected: 0,
    status: 'active',
  }
  assert.equal((await call('knowledge', input, { ...headers, origin: 'https://untrusted.example' })).s, 403)
  const insert = await call('knowledge', input, headers)
  assert.equal(insert.s, 200)
  const ref = refOf(insert.v)
  const draft = { text: '起草内容', brief: { goal: 'bookmarks' }, citations: [ref] }
  const request = { ...draft, op: 'write', privateNote: '未勾选的原笔记', images: [] }
  assert.equal((await call('writing-preview', request)).s, 400)
  assert.equal((await call('writing-preview', { ...request, op: 'breakdown' }, headers)).s, 400)
  const preview = await call('writing-preview', request, headers)
  assert.equal(preview.s, 200)
  assert.ok(preview.v.inputs.knowledge.includes(input.fields.body))
  assert.ok(!JSON.stringify(preview.v).includes(request.privateNote))
  assert.ok(
    !JSON.stringify((await call('writing-preview', { ...request, citations: [] }, headers)).v).includes(
      input.fields.body,
    ),
  )
  assert.equal((await call('personal')).v.drafts.length, 0)
  assert.match(
    (
      await call(
        'generate',
        { ...request, text: '已修改', previewVersion: preview.v.previewVersion },
        headers,
      )
    ).v.error,
    /重新预览/,
  )
  const generated = await call('action/draft-new', draft, headers)
  assert.equal(generated.s, 200)
  assert.deepEqual(generated.v.result[0].citations, [ref])
  const path = 'knowledge/' + ref.id
  assert.deepEqual((await call(path + '/related', undefined, headers)).v, [])
  const update = {
    ...input,
    id: ref.id,
    expected: ref.version,
    fields: { ...input.fields, body: '已修订的判断' },
    reason: '依据改变',
  }
  assert.equal((await call('knowledge', update, headers)).s, 200)
  assert.equal((await call('knowledge', update, headers)).s, 400)
  assert.equal((await call('action/draft-new', draft, headers)).s, 400)
  assert.match((await call('generate', { ...draft, op: 'write' }, headers)).v.error, /未确认/)
  for (const url of [
    'public',
    'personal',
    'state',
    'writing-view',
    'writing-view?filter=tab%3Dknowledge',
  ]) {
    const r = await call(url)
    assert.equal(r.s, 200)
    for (const text of [input.fields.body, update.fields.body]) assert(!JSON.stringify(r.v).includes(text))
  }
  cookie = ''
  await call('connect', { open: true })
  const other = { 'x-workspace': (await call('personal')).v.me.id }
  assert.equal((await call('knowledge', undefined, headers)).s, 409)
  assert.deepEqual((await call(path, undefined, other)).v, [])
  assert.deepEqual((await call('knowledge', undefined, other)).v, [])
  assert.equal((await call('knowledge', update, other)).s, 400)
  assert.equal((await call('action/draft-new', draft, other)).s, 400)
  cookie = first
  service.kill()
  await once(service, 'exit')
  await start()
  assert.equal((await call('knowledge', undefined, headers)).v[0].body, update.fields.body)
  assert.deepEqual(
    (await call(path, undefined, headers)).v.map((entry: { body: string }) => entry.body),
    [update.fields.body, input.fields.body],
  )
  assert.deepEqual((await call('writing-view')).v.drafts[0].citations, [ref])
})

test('定时选题要求本工作区登录，配置能持久化且异步回执和个人设置不会跨工作区', async () => {
  cookie = ''
  assert.equal((await call('auto-ideas')).s, 401)
  await call('connect', { open: true })
  const first = cookie
  const headers = { 'x-workspace': (await call('personal')).v.me.id }
  const api = 'auto-ideas'
  const read = async () => (await call(api, undefined, headers)).v
  assert.equal((await call(api)).s, 400)
  const initial = await read()
  assert.equal(initial.plan.enabled, false)
  assert.equal(initial.missingProfile, true)
  const settings = {
    version: 0,
    plan: { ...initial.plan, enabled: true, time: '00:01', channels: ['insight'] },
  }
  assert.equal((await call(api, settings, headers)).s, 400)
  assert.equal(
    (await call('action/creator', { version: 0, positioning: '设备测评', audience: '维修人员' }, headers))
      .s,
    200,
  )
  for (const change of [
    { limit: 0 },
    { minimum: 101 },
    { channels: [] },
    { channels: ['reader', 'reader'] },
    { time: '29:55' },
  ]) {
    assert.equal((await call(api, { ...settings, plan: { ...settings.plan, ...change } }, headers)).s, 400)
  }
  assert.equal((await call(api, settings, { ...headers, origin: 'https://untrusted.example' })).s, 403)
  assert.equal((await call(api, settings, headers)).s, 200)
  assert.equal((await call(api, settings, headers)).s, 400)
  assert.equal((await call(api + '/run', { version: 1 }, headers)).s, 202)
  const state = await read()
  assert.equal(state.runs[0].status, 'empty')
  assert.equal(state.runs[0].counts.insight, 0)
  assert(!JSON.stringify((await call('public')).v).includes(state.runs[0].id))
  cookie = ''
  await call('connect', { open: true })
  const second = { 'x-workspace': (await call('personal')).v.me.id }
  assert.equal((await call(api, undefined, headers)).s, 409)
  assert.equal((await call(api + '/run', { version: 1 }, headers)).s, 409)
  assert.equal((await call(api, undefined, second)).v.plan.enabled, false)
  cookie = first
  service.kill()
  await once(service, 'exit')
  await start()
  const after = await read()
  assert.deepEqual(after.plan, settings.plan)
  assert.deepEqual(after.runs, state.runs)
})
