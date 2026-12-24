import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { HOUR } from '../shared/types.ts'
import type { Draft } from '../shared/types.ts'
const dir = mkdtempSync(join(tmpdir(), 'xw-publish-'))
process.env.WORKSHOP_DATA = dir
const { createProfile, user, db } = await import('../server/store.ts')
const { mutate, addDrafts } = await import('../server/actions.ts')
const {
  claimPublication,
  dispatch,
  publicationCommand,
  publisherAccount,
  canPublish,
  recoverPublications,
} = await import('../server/publishing.ts')
after(() => {
  db.close()
  rmSync(dir, { recursive: true, force: true })
})
const id = createProfile('localtester', 'Test').me.id
const account = { token: 'do-not-return', handle: 'LocalTester', approval: 'test-code-123' }
const cmd = (d: Draft, extra: object = {}) =>
  publicationCommand(
    id,
    d.id,
    { action: 'queue', expected: d.updated, confirm: true, approval: account.approval, ...extra },
    account,
  )
const get = (d: Draft) => user(id).drafts.find((row) => row.id === d.id)!
const create = (s: string) => addDrafts(id, [s], '测试')[0]
const claim = () => claimPublication(account, Date.now())!
const ok = (body: object) => Response.json({ data: body })
const me = () => ok({ username: 'localtester', id: '555555' })
test('未配置不发布，浏览器匿名、账号不符、未确认、确认码错误或过期草稿都不排期', () => {
  assert.equal(publisherAccount({}), undefined)
  assert(!canPublish(createProfile(null, ''), account))
  assert(!canPublish(createProfile('other', ''), account))
  assert(canPublish(user(id), account))
  const d = create('核对账号')
  assert.throws(() => cmd(d, { confirm: false }))
  assert.throws(() => cmd(d, { approval: 'wrong' }))
  assert.throws(() => cmd(d, { expected: 1 }))
  assert.throws(() => cmd(d, { due: Date.now() - 1 }))
  assert.throws(() => cmd(create('字'.repeat(141))), /超过/)
  cmd(d, { due: Date.now() + 100000 })
  assert(!!get(d).delivery)
  assert.throws(() => cmd(get(d)))
  assert.throws(() => mutate(id, 'draft', { id: d.id, text: '修改' }), /取消/)
  assert.throws(() => mutate(id, 'draft', { id: d.id, delete: true }))
  assert(!claim())
  cmd(get(d), { action: 'cancel' })
  assert(!get(d).delivery)
  assert(!JSON.stringify(user(id)).includes(account.approval))
  assert(!JSON.stringify(user(id)).includes(account.token))
})
test('认领互斥，核验用户后按图文和引用顺序发串，逐条记回执并回填首条', async () => {
  const d = create('首条')
  const img = mutate(id, 'image', {
    data: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
    name: 'one.png',
  }) as { id: string }
  mutate(id, 'draft', {
    id: d.id,
    quote: 'https://x.com/news/status/400000',
    parts: [
      { text: '首条', images: [img.id] },
      { text: '下一条', images: [] },
    ],
  })
  cmd(get(d))
  const work = claim()
  assert(work)
  assert(!claim())
  const calls: { url: string; body?: unknown }[] = []
  await dispatch(work, account, async (url, options) => {
    assert.equal((options?.headers as Record<string, string>).Authorization, 'Bearer ' + account.token)
    calls.push({ url: String(url), body: options?.body ? JSON.parse(String(options.body)) : undefined })
    return calls.length === 1 ? me() : ok({ id: String(300000 + calls.length) })
  })
  assert.deepEqual(
    calls.map((c) => c.url),
    ['users/me', 'media/upload', 'tweets', 'tweets'].map((path) => 'https://api.x.com/2/' + path),
  )
  assert.deepEqual(calls[2].body, {
    text: '首条',
    quote_tweet_id: '400000',
    media: { media_ids: ['300002'] },
  })
  assert.deepEqual(calls[3].body, { text: '下一条', reply: { in_reply_to_tweet_id: '300003' } })
  assert.equal(get(d).url, 'https://x.com/localtester/status/300003')
  assert.equal(get(d).delivery?.state, 'sent')
  assert.deepEqual(get(d).delivery?.ids, ['300003', '300004'])
  assert.throws(() => cmd(get(d)))
  assert.throws(() => mutate(id, 'draft', { id: d.id, url: 'https://x.com/localtester/status/300005' }))
})
test('身份不匹配不发送，超过 15 分钟的排期不会补发', async () => {
  const d = create('验证身份')
  cmd(d)
  let n = 0
  await dispatch(claim(), account, async () => {
    n++
    return ok({ username: 'other' })
  })
  assert.equal(n, 1)
  assert.equal(get(d).delivery?.state, 'rejected')
  cmd(get(d))
  assert(!claimPublication(account, Date.now() + HOUR))
  assert.match(get(d).delivery!.message, /错过/)
})
test('超时、5xx 以及回执缺失都不自动重发，人工核对后才解锁', async () => {
  for (const send of [
    async () => {
      throw Error('timeout')
    },
    async () => new Response('', { status: 503 }),
    async () => ok({}),
  ]) {
    const d = create('结果未确认')
    cmd(d)
    await dispatch(claim(), account, async (url) => (String(url).endsWith('/me') ? me() : send()))
    assert.equal(get(d).delivery?.state, 'uncertain')
    assert(!claim())
    assert.throws(() => cmd(get(d)))
    cmd(get(d), { action: 'resolve', notPosted: true })
    assert.equal(get(d).delivery?.state, 'rejected')
  }
})
test('明确限流只重排尚未发出的任务，发出一部分的串推保留首条，停止重试', async () => {
  const d = create('第一段')
  mutate(id, 'draft', {
    id: d.id,
    parts: [
      { text: '第一段', images: [] },
      { text: '第二段', images: [] },
    ],
  })
  cmd(get(d))
  const limited = () => new Response('', { status: 429, headers: { 'retry-after': '70' } })
  await dispatch(claim(), account, async (url) => (String(url).endsWith('/me') ? me() : limited()))
  assert(!claim())
  assert.equal(get(d).delivery?.state, 'queued')
  const next = claimPublication(account, get(d).delivery!.due + 100)!
  let i = 0
  await dispatch(next, account, async () =>
    ++i === 1 ? me() : i === 2 ? ok({ id: '7456745689' }) : limited(),
  )
  assert.equal(get(d).delivery?.state, 'partial')
  assert.deepEqual(get(d).delivery?.ids, ['7456745689'])
  assert(!claimPublication(account, Date.now() + HOUR))
  assert.throws(() => cmd(get(d), { action: 'resolve', notPosted: true }))
  cmd(get(d), { action: 'resolve', url: 'https://x.com/localtester/status/7456745689' })
  assert.equal(get(d).status, '已发布')
})
test('进程中断后保留不确定状态，即使重启也不重放', () => {
  const d = create('进程中断')
  cmd(d)
  assert(claim())
  recoverPublications(Date.now() + 6 * 60000)
  assert.equal(get(d).delivery?.state, 'uncertain')
  assert(!claim())
})

test('短期授权与续期文件只能二选一，过期时先原子保存新凭据，再核验身份和发送', async () => {
  const { writeFileSync, readFileSync, statSync } = await import('node:fs')
  const file = join(dir, 'renewable.json')
  const env = {
    WORKSHOP_X_HANDLE: account.handle,
    WORKSHOP_X_OAUTH_FILE: file,
    WORKSHOP_X_APPROVAL: account.approval,
  }
  assert.equal(publisherAccount({ ...env, WORKSHOP_X_TOKEN: 'one-off' }), undefined)
  const refresh = publisherAccount(env)!
  const grant = {
    client_id: 'public-client',
    access_token: 'expired',
    expires_at: 1,
    refresh_token: 'old-grant',
  }
  writeFileSync(file, JSON.stringify(grant), { mode: 0o600 })
  const calls: string[] = []
  const mock: typeof fetch = async (url, options) => {
    calls.push(String(url))
    if (String(url).endsWith('/token')) {
      assert.equal(new URLSearchParams(String(options?.body)).get('refresh_token'), 'old-grant')
      assert.equal(new URLSearchParams(String(options?.body)).get('client_id'), 'public-client')
      return Response.json({ access_token: 'mock-issued', refresh_token: 'new-grant', expires_in: 7200 })
    }
    assert.equal((options?.headers as Record<string, string>).Authorization, 'Bearer mock-issued')
    assert.equal(JSON.parse(readFileSync(file, 'utf8')).refresh_token, 'new-grant')
    return String(url).endsWith('/me') ? me() : ok({ id: String(1000000 + calls.length) })
  }
  for (const title of ['第一次发送', '再次发送']) {
    const d = create(title)
    cmd(d)
    await dispatch(claim(), refresh, mock)
    assert.equal(get(d).delivery?.state, 'sent')
  }
  assert.equal(calls.length, 5)
  assert.equal(statSync(file).mode & 0o777, 0o600)
  assert(!JSON.stringify(user(id)).includes('new-grant'))
  assert(!JSON.stringify(user(id)).includes('mock-issued'))
})
test('非私有凭据或续期失败均不会调用发帖接口，也不输出密钥', async () => {
  const { writeFileSync, chmodSync, readFileSync } = await import('node:fs')
  const file = join(dir, 'stale.json')
  const renew = { handle: account.handle, file, approval: account.approval }
  const data = JSON.stringify({
    client_id: 'app',
    refresh_token: 'do-not-store',
    client_secret: 'confidential-test',
  })
  writeFileSync(file, data)
  chmodSync(file, 0o644)
  let n = 0
  const mock: typeof fetch = async () => {
    n++
    return new Response('', { status: 401 })
  }
  const d = create('测试续期失败')
  cmd(d)
  await dispatch(claim(), renew, mock)
  assert.equal(n, 0)
  assert.equal(get(d).delivery?.state, 'rejected')
  chmodSync(file, 0o600)
  cmd(get(d))
  await dispatch(claim(), renew, mock)
  assert.equal(n, 1)
  assert.equal(get(d).delivery?.state, 'rejected')
  assert.equal(readFileSync(file, 'utf8'), data)
  assert(!JSON.stringify(user(id)).includes('do-not-store'))
})
