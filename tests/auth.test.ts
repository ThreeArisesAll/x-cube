import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { execFileSync, spawn, type ChildProcess } from 'node:child_process'
import { once } from 'node:events'
import { createServer } from 'node:net'
import { randomBytes } from 'node:crypto'
const dir = mkdtempSync(join(tmpdir(), 'xw-auth-'))
process.env.WORKSHOP_DATA = dir
const { db, createProfile, newSession, save } = await import('../server/store.ts')
const legacy = createProfile('before', '旧账号')
legacy.creator = { ...(await import('../shared/creator.ts')).emptyCreator, rules: '原有创作要求' }
save(legacy)
const previous = newSession(legacy.me.id)
const password = randomBytes(24).toString('hex')
const changed = '一次只处理一件事情，直到真正完成。'
let server: ChildProcess, base: string, port: string
async function start() {
  server = spawn(process.execPath, ['server/main.ts'], {
    env: { ...process.env, PORT: port },
    stdio: 'pipe',
  })
  const [result] = await once(server.stdout!, 'data')
  assert(String(result).includes(base))
}
async function stop() {
  if (server?.exitCode === null) {
    server.kill()
    await once(server, 'exit')
  }
}
before(async () => {
  const socket = createServer().listen(0, '127.0.0.1')
  await once(socket, 'listening')
  port = String((socket.address() as { port: number }).port)
  base = 'http://127.0.0.1:' + port
  socket.close()
  await once(socket, 'close')
  await start()
})
after(async () => {
  await stop()
  db.close()
  rmSync(dir, { recursive: true, force: true })
})
async function api(path: string, body?: object, cookie = '', id = '') {
  const response = await fetch(base + '/api/' + path, {
    method: body ? 'POST' : 'GET',
    headers: { cookie, 'content-type': 'application/json', ...(id ? { 'X-Workspace': id } : {}) },
    body: JSON.stringify(body),
  })
  const set = response.headers.getSetCookie()
  return {
    s: response.status,
    body: await response.json(),
    cookie:
      set.map((c) => c.split(';')[0]).find((c) => c.startsWith('workshop_session_' + port + '=')) ||
      set[0]?.split(';')[0] ||
      '',
    set,
    wait: response.headers.get('retry-after'),
  }
}
const session = (body: object, cookie = '', id = '') => api('session', body, cookie, id)
const personal = (cookie: string) => api('personal', undefined, cookie)
const issue = (handle: string) =>
  execFileSync(process.execPath, ['scripts/password.ts', handle], { env: process.env, encoding: 'utf8' })
    .trim()
    .split('\n')[1]
test('旧会话不能认领或打开已有工作区，本机设置码只生效一次，保留档案和原 ID', async () => {
  const old = 'workshop_session_' + port + '=' + previous
  assert.equal((await personal(old)).s, 401)
  const check = await api('connect', { open: true }, old)
  assert(check.body.locked && check.body.setupRequired && !check.body.loggedIn)
  assert.equal(check.set.length, 0)
  assert.equal((await api('profiles')).s, 401)
  assert.equal((await session({ handle: 'before' })).s, 400)
  assert.equal((await session({ action: 'register', handle: '@Before', password })).s, 409)
  assert.equal((await session({ action: 'login', handle: 'before', password })).s, 401)
  const setup = (code: string) => session({ action: 'setup', handle: 'before', password, code })
  const expired = issue('before')
  db.prepare('UPDATE system.passwords SET expires=0 WHERE uid=?').run(legacy.me.id)
  assert.equal((await setup(expired)).s, 401)
  const stale = issue('before')
  const code = issue('before')
  assert.match(code, /^[A-Za-z0-9_-]{24}$/)
  assert.equal((await setup(stale)).s, 401)
  assert.equal((await setup('wrong')).s, 401)
  const active = await setup(code)
  assert.equal(active.s, 200)
  assert.equal((await setup(code)).s, 401)
  assert.equal((await personal(old)).s, 401)
  const restored = (await personal(active.cookie)).body
  assert.equal(restored.me.id, legacy.me.id)
  assert.equal(restored.creator.rules, '原有创作要求')
  assert(!JSON.stringify(restored).includes(password))
  assert(!JSON.stringify(restored).includes(code))
  assert.match(active.set[0], /HttpOnly/)
  assert.match(active.set[0], /SameSite=Strict/)
  assert.doesNotMatch(active.set[0], /Max-Age|Expires/)
  const row = db.prepare('SELECT * FROM system.passwords WHERE uid=?').get(legacy.me.id)!
  assert.equal(row.codeHash, null)
  assert.equal((row.salt as Uint8Array).length, 16)
  assert.equal((row.verifier as Uint8Array).length, 32)
  assert(!JSON.stringify(row).includes(password))
})
test('注册必须有密码，同名不能覆盖，错误密码不切换账号，改密和重置会撤销全部原会话', async () => {
  const handle = 'second'
  const create = (password: string) => session({ action: 'register', handle, password })
  for (const bad of ['', 'a'.repeat(14), ' '.repeat(20), '界'.repeat(129)])
    assert.equal((await create(bad)).s, 400)
  const a = await create(password)
  assert.equal(a.s, 200)
  const id = (await personal(a.cookie)).body.me.id
  const salts = db
    .prepare('SELECT DISTINCT salt FROM system.passwords WHERE uid IN (?,?)')
    .all(legacy.me.id, id)
  assert.equal(salts.length, 2)
  assert.equal((await create(changed)).s, 409)
  const b = await session({ handle: '@SECOND', password })
  assert.equal(b.s, 200)
  assert.notEqual(a.cookie, b.cookie)
  assert.equal((await session({ handle: 'before', password: changed }, b.cookie)).s, 401)
  assert.equal((await personal(b.cookie)).body.me.id, id)
  const change = { action: 'change', currentPassword: password, password: changed }
  assert.equal((await session(change)).s, 401)
  assert.equal((await session(change, b.cookie, legacy.me.id)).s, 409)
  assert.equal((await session({ ...change, currentPassword: 'bad' }, b.cookie, id)).s, 401)
  const revokedCode = issue(handle)
  const c = await session(change, b.cookie, id)
  assert.equal(c.s, 200)
  assert.equal((await personal(a.cookie)).s, 401)
  assert.equal((await personal(b.cookie)).s, 401)
  assert.equal((await personal(c.cookie)).body.me.id, id)
  assert.equal((await session({ handle, password })).s, 401)
  assert.equal((await session({ action: 'setup', handle, code: revokedCode, password })).s, 401)
  const logged = await session({ handle, password: changed })
  assert.equal(logged.s, 200)
  const code = issue(handle)
  const reset = await session({ action: 'setup', handle, password, code })
  assert.equal(reset.s, 200)
  assert.equal((await personal(logged.cookie)).s, 401)
  assert.equal((await personal(c.cookie)).s, 401)
  assert.equal((await session({ handle, password: changed })).s, 401)
  await session({ action: 'logout' }, reset.cookie)
  assert.equal((await personal(reset.cookie)).s, 401)
})
test('匿名资料可原地保护，原匿名 Cookie 不能再进入，退出具名账号仍能找回另一份匿名工作区', async () => {
  const anon = await api('connect', { open: true })
  const first = (await personal(anon.cookie)).body.me
  const body = { action: 'protect', handle: 'saved', password }
  assert.equal((await api('action/draft-new', { text: '保存我的草稿' }, anon.cookie, first.id)).s, 200)
  assert.equal((await session({ ...body, handle: 'second' }, anon.cookie, first.id)).s, 409)
  const named = await session(body, anon.cookie, first.id)
  assert.equal(named.s, 200)
  assert.equal((await personal(anon.cookie)).s, 401)
  const w = (await personal(named.cookie)).body
  assert.equal(w.me.id, first.id)
  assert(!w.me.browserOnly)
  assert.equal(w.drafts[0].text, '保存我的草稿')
  const other = await api('connect', { open: true })
  const id = (await personal(other.cookie)).body.me.id
  assert.notEqual(id, first.id)
  const switched = await session({ handle: 'saved', password }, other.cookie)
  assert.equal((await personal(switched.cookie + '; ' + other.cookie)).body.me.id, first.id)
  await session({ action: 'logout' }, switched.cookie + '; ' + other.cookie)
  assert.equal((await personal(other.cookie)).body.me.id, id)
  assert.equal((await personal(switched.cookie)).s, 401)
})
test('重复失败进入冷却，重启后仍受限制，到期后可登录且过期会话不可用', async () => {
  const handle = 'saved'
  for (let n = 0; n < 5; n++) assert.equal((await session({ handle, password: 'wrong' })).s, 401)
  const blocked = await session({ handle, password })
  assert.equal(blocked.s, 429)
  assert(Number(blocked.wait) > 0)
  await stop()
  await start()
  assert.equal((await session({ handle, password })).s, 429)
  db.exec('UPDATE system.passwords SET blockedUntil=0')
  const a = await session({ handle, password })
  assert.equal(a.s, 200)
  const id = (await personal(a.cookie)).body.me.id
  assert.equal(db.prepare('SELECT failures FROM system.passwords WHERE uid=?').get(id)?.failures, 0)
  db.prepare('UPDATE system.sessions SET created=? WHERE uid=?').run(Date.now() - 13 * 3600000, id)
  assert.equal((await personal(a.cookie)).s, 401)
  assert.equal((await api('connect', { open: true }, a.cookie)).body.locked, true)
})
