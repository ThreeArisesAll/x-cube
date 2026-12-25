import { Router } from 'express'
import { timingSafeEqual } from 'node:crypto'
import { z } from 'zod'
import { parseLink } from './ingest.ts'
import { syncWatchlist } from './feed/roster.ts'
import { DAY, same, slug } from '../shared/types.ts'
import {
  all,
  createProfile,
  db,
  nameWorkspace,
  newSession,
  requireThat,
  session,
  signOut,
  transaction,
  user,
  type UserData,
} from './store.ts'
import {
  credentials,
  admits,
  failedAttempt,
  finishAttempt,
  installPassword,
  makePassword,
  matchesCode,
  successfulAttempt,
  verifyPassword,
} from './passwords.ts'

const lifetime = 12 * 60 * 60 * 1000
const options = { httpOnly: true, sameSite: 'strict' as const, path: '/' }
const form = z.strictObject({
  action: z.enum(['login', 'register', 'setup', 'change', 'protect']).default('login'),
  handle: z.string().max(300).optional(),
  name: z.string().max(60).optional(),
  password: z.string().min(1).max(512),
  currentPassword: z.string().min(1).max(512).optional(),
  code: z.string().max(128).optional(),
})
const profiles = () => all<UserData>('user').filter((u) => !u.me.browserOnly)
const find = (handle: string) => profiles().find((u) => same(u.me.handle, handle))
const invalid = '用户名或工作区密码不正确。'
const invalidCode = '设置码无效或已过期，请在本机重新获取。'
const expired = '登录已失效，请重新登录。'
const limited = '尝试次数过多，请稍后重试。'

export function authRoutes(port: number) {
  const router = Router()
  const cookie = 'workshop_session_' + port
  const device = cookie + '_local'
  transaction(() => {
    for (const { me } of profiles()) {
      if (!credentials(me.id)?.verifier) db.prepare('DELETE FROM system.sessions WHERE uid=?').run(me.id)
      else
        db.prepare('DELETE FROM system.sessions WHERE uid=? AND created<=?').run(
          me.id,
          Date.now() - lifetime,
        )
    }
  })
  router.use((req, res, next) => {
    const cookies = String(req.headers.cookie || '').split(/;\s*/)
    const read = (name: string) => cookies.find((s) => s.startsWith(name + '='))?.slice(name.length + 1)
    const token = read(cookie)
    const local = read(device)
    const named = token && session(token, lifetime)
    const valid = !!named && !!credentials(named)?.verifier
    const locked = !!token && token !== 'signed-out' && !valid
    const browserId = !valid && !locked && local ? session(local) : undefined
    res.locals.token = token
    res.locals.locked = locked
    res.locals.id = valid ? named : browserId && user(browserId)?.me.browserOnly ? browserId : undefined
    next()
  })
  router.post('/connect', (req, res) => {
    if (req.body?.open === true && !res.locals.id && !res.locals.locked) {
      const u = createProfile(null, '本机工作区')
      res.cookie(device, newSession(u.me.id), { ...options, maxAge: 180 * DAY })
      res.locals.id = u.me.id
    }
    const setupRequired = !res.locals.id && profiles().some((u) => !credentials(u.me.id)?.verifier)
    res.json({ loggedIn: !!res.locals.id, locked: res.locals.locked, setupRequired })
  })
  router.post('/session', async (req, res) => {
    const { token, id } = res.locals
    if (req.body?.action === 'logout') {
      if (token) signOut(token)
      res.clearCookie(cookie, options)
      return void res.json({ ok: true })
    }
    const parsed = form.safeParse(req.body)
    if (!parsed.success) return void res.status(400).json({ error: '请填写有效的工作区登录信息。' })
    const { action, handle: input, name, password, currentPassword, code } = parsed.data
    const changing = action === 'change',
      protecting = action === 'protect'
    const self = id ? user(id) : undefined
    if (changing || protecting) {
      if (!self || !!self.me.browserOnly !== protecting)
        return void res.status(401).json({ error: expired })
      if (req.headers['x-workspace'] !== id)
        return void res.status(409).json({ error: '工作区已切换，请刷新后再操作。' })
    }
    const handle = changing ? self!.me.handle : slug(input || '')
    requireThat(handle, '请输入有效的 X 用户名')
    const normalized = handle.toLowerCase()
    if (!admits(normalized)) return void res.status(429).json({ error: limited })
    try {
      const found = find(handle)
      const owner = found?.me.id
      if (changing) requireThat(owner === id, expired)
      const record = owner ? credentials(owner) : undefined
      const existing = action === 'login' || changing
      if (existing && record && record.blockedUntil > Date.now()) {
        res.set('Retry-After', String(Math.ceil((record.blockedUntil - Date.now()) / 1000)))
        return void res.status(429).json({ error: limited })
      }
      if (existing) {
        if (!(await verifyPassword(record, changing ? currentPassword || '' : password))) {
          if (owner) failedAttempt(owner)
          return void res.status(401).json({ error: changing ? '当前密码不正确。' : invalid })
        }
        if (changing)
          requireThat(
            password.normalize('NFC') !== currentPassword!.normalize('NFC'),
            '新密码不能与当前密码相同。',
          )
      } else if (action === 'setup') {
        if (!matchesCode(record, code?.trim() || ''))
          return void res.status(401).json({ error: invalidCode })
      } else if (found) {
        return void res.status(409).json({ error: '该用户名已有工作区，请登录或使用本机设置码。' })
      }
      const created = action === 'login' ? null : await makePassword(password)
      const nextToken = transaction(() => {
        if (changing) requireThat(session(token, lifetime) === id, expired)
        if (protecting) requireThat(user(id)?.me.browserOnly, '请从当前匿名工作区设置密码')
        if (owner) {
          const latest = credentials(owner)
          if (existing)
            requireThat(
              latest?.verifier && record?.verifier && timingSafeEqual(latest.verifier, record.verifier),
              expired,
            )
          if (action === 'setup') requireThat(matchesCode(latest, code?.trim() || ''), invalidCode)
        }
        const workspace =
          owner ||
          (protecting ? nameWorkspace(id, handle) : createProfile(handle, name?.trim() || handle)).me.id
        if (created) installPassword(workspace, created)
        else successfulAttempt(workspace)
        if (token) signOut(token)
        return newSession(workspace)
      })
      const proof = input && !changing && parseLink(input)
      if (proof) syncWatchlist(proof)
      if (protecting) res.clearCookie(device, options)
      res.cookie(cookie, nextToken, options)
      res.json({ ok: true })
    } finally {
      finishAttempt(normalized)
    }
  })
  return router
}
