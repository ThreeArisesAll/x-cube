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
import { DAY, dateKey } from '../shared/types.ts'
const dir = mkdtempSync(join(tmpdir(), 'xw-http-'))
let base: string,
  port: number,
  service: ChildProcess,
  cookie = ''
async function start() {
  service = spawn(process.execPath, ['server/main.ts'], {
    env: { ...process.env, WORKSHOP_DATA: dir, PORT: String(port), SMTP_URL: '', MAIL_FROM: '' },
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
  assert.equal((await call('state')).s, 401)
  assert.equal((await call('collection')).s, 401)
  assert.equal((await call('collection/history')).s, 401)
  assert.equal((await call('sync?since=0')).s, 401)
  assert.equal((await call('public')).v.me.id, '')
  assert.equal((await call('public/collection-view')).s, 400)
  assert.equal((await call('public/live-board')).v.liveBoard.total, 0)
  assert.equal((await call('public/live-accounts')).v.liveAccounts.total, 0)
  assert.equal((await call('v1/me')).s, 401)
  assert.equal((await call('session', { handle: 'friend1' }, { origin: 'https://other.example' })).s, 403)
  assert.equal((await call('session', { handle: 'tester', name: '本机测试' })).s, 200)
  assert.equal((await call('action/checkin', {}, { 'x-workspace': 'wrong' })).s, 409)
})
test('空工作区没有初始样本，采集控制、文件夹与任务归属互相隔离', async () => {
  const initial = (await call('state')).v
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
test('真实请求导入与服务重启后的草稿、状态和预览', async () => {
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
  assert.equal((await call('digest/weekly')).s, 200)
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
test('链接可访问，退出后数据不外泄，登录后工作区隔离', async () => {
  const group = (await call('action/group-new', { name: '数据小组' })).v.result
  const owner = (await call('state')).v.me
  const g = await call('invitation/' + group.id)
  assert.equal(g.v.group.name, '数据小组')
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
  await call('session', { handle: 'guest_2', group: group.id })
  const newState = (await call('state')).v
  assert.equal(newState.groups[0].members.length, 2)
  assert.equal(newState.drafts.length, 0)
  assert.equal((await call('action/checkin', {}, { 'x-workspace': owner.id })).s, 409)
  assert.equal((await call('review')).s, 400)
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
  assert.equal(
    (
      await call('action/reward', {
        date: dateKey(),
        url: 'https://x.com/tester/status/200001',
        author: 'user',
        disclosed: true,
        original: true,
      })
    ).s,
    400,
  )
})
test('本机分享只允许作者管理，访问端只读，撤销后新请求返回 404', async () => {
  await call('session', { handle: 'cardowner' })
  const owner = cookie
  const image =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='
  const r = await call('share', { image, title: '分享测试' })
  assert.equal(r.s, 200)
  const key = r.v.key
  const list = (await call('cards')).v.shares
  assert.equal(list[0].id, key)
  assert(!('image' in list[0]))
  cookie = ''
  assert.equal((await call('share/' + key)).v.image, image)
  assert.equal((await call('action/unshare', { id: key })).s, 401)
  await call('session', { handle: 'cardreader' })
  assert.equal((await call('cards')).v.shares.length, 0)
  assert.equal((await call('action/unshare', { id: key })).s, 400)
  assert.equal((await call('share/' + key)).s, 200)
  cookie = owner
  assert.equal((await call('action/unshare', { id: key })).s, 200)
  assert.equal((await call('cards')).v.shares.length, 0)
  assert.equal((await call('share/' + key)).s, 404)
})
test('逐个运行全部只读命令并与对应 REST 结果比较，参数错误在发请求前报告', async () => {
  cookie = ''
  await call('session', { handle: 'clireader' })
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
  assert(!b.members.some((v: { id: string }) => v.id === a.me.id))
  assert(!JSON.stringify((await call('profiles')).v).includes(a.me.handle))
  assert.equal((await call('action/watch', { handle: 'tester' }, { 'X-Workspace': a.me.id })).s, 409)
  cookie = first
  const back = (await call('state')).v
  assert.deepEqual(back.watched, ['tester'])
  assert.equal(back.drafts[0].text, '这个浏览器的草稿')
  const removed = await call('action/watch', { handle: 'tester', remove: true })
  assert.equal(removed.s, 200, JSON.stringify(removed.v))
})
