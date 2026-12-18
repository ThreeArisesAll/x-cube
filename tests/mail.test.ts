import { after, test } from 'node:test'
import { strict as assert } from 'node:assert'
import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { setImmediate as nextTurn } from 'node:timers/promises'
import nodemailer from 'nodemailer'
import type Mail from 'nodemailer/lib/mailer/index.js'
import { DAY, HOUR } from '../shared/types.ts'

const dir = mkdtempSync(join(tmpdir(), 'workshop-mail-'))
process.env.WORKSHOP_DATA = dir
const { db, createProfile, save, user, alert, ingest, snapshotFor } = await import('../server/store.ts')
const { stateUpdates, digest, digestView } = await import('../server/updates.ts')
after(() => {
  db.close()
  rmSync(dir, { recursive: true, force: true })
})

test('日报、周报和通知通过内存邮件传输验收，按北京时间去重，停订与失败回执互不影响', async (t) => {
  const monday = Date.parse('2026-12-14T00:00:00.000Z')
  t.mock.timers.enable({ apis: ['Date', 'setInterval'], now: monday - 60_000 })
  const a = createProfile('mailtest', '邮件测试')
  const b = createProfile('mailfail', '故障测试')
  const c = createProfile('unsubscribed', '未订阅')
  a.prefs = { email: 'member@example.invalid', daily: true, weekly: true, news: true }
  b.prefs = { email: 'failure@example.invalid', daily: true }
  c.prefs = { email: 'disabled@example.invalid', daily: false }
  alert(a, {
    id: 'check',
    title: '仅本机预览',
    text: '验证提醒正文',
    href: '/account',
    at: monday - 2 * HOUR,
  })
  save(a)
  save(b)
  save(c)
  ingest(
    {
      posts: [
        {
          id: '6660111',
          handle: a.me.handle,
          at: monday - 12 * HOUR,
          views: 9900,
          bookmarks: 42,
          text: '本地回归测试案例',
        },
      ],
    },
    '测试',
  )
  const wire = nodemailer.createTransport({ streamTransport: true, buffer: true, newline: 'windows' })
  const captured: { info: Mail.Options; wire: Buffer }[] = []
  let failures = 0
  const local = {
    sendMail: async (info: Mail.Options) => {
      if (info.to === 'failure@example.invalid') {
        failures++
        throw Error('模拟出站不可用')
      }
      const result = await wire.sendMail(info)
      assert.ok(Buffer.isBuffer(result.message))
      captured.push({ info, wire: result.message })
    },
  }
  process.env.SMTP_URL = 'smtp://example.invalid'
  process.env.MAIL_FROM = 'noreply@example.invalid'
  // No connection is made. Only Nodemailer's in-memory MIME encoder is exercised.
  t.mock.method(nodemailer, 'createTransport', () => local)
  const providers = { email: true, grok: false, video: false },
    origin = 'http://localhost'
  for (const kind of ['daily', 'weekly', 'news'] as const) {
    const view = digestView(a.me.id, providers, origin, kind)
    if (kind === 'news') assert.equal(view.posts.length, 0)
    assert.deepEqual(digest(view, kind), digest(snapshotFor(a.me.id, providers, origin), kind))
  }
  stateUpdates((id, kind) => digestView(id, providers, origin, kind))
  assert.equal(captured.length, 0)
  t.mock.timers.tick(60000)
  for (let i = 0; i < 100 && captured.length < 3; i++) await nextTurn()
  assert.equal(captured.length, 3)
  assert.equal(failures, 1)
  assert.ok(user(b.me.id).alerts.some((x) => x.title === '邮件未发出'))
  assert.deepEqual(
    captured.map((x) => String(x.info.subject).split(' · ')[1]),
    ['昨日摘要', '创作周报', '工作区通知'],
  )
  assert.match(String(captured[0].info.text), /9[,.]?900 浏览/)
  assert.match(String(captured[1].info.text), /本地回归测试案例/)
  assert.match(String(captured[2].info.text), /验证提醒正文/)
  for (const message of captured) {
    assert.equal(message.info.to, a.prefs.email)
    assert.match(message.wire.toString(), /To: member@example\.invalid/i)
    assert.match(message.wire.toString(), /MIME-Version: 1.0/i)
    assert.equal(message.info.disableFileAccess, true)
    assert.equal(message.info.disableUrlAccess, true)
  }
  t.mock.timers.tick(120000)
  await nextTurn()
  assert.equal(captured.length, 3)
  assert.equal(failures, 1)
  const owner = user(a.me.id)
  owner.prefs = { email: a.prefs.email, weekly: true }
  save(owner)
  const other = user(b.me.id)
  other.prefs.daily = false
  save(other)
  t.mock.timers.setTime(monday + DAY)
  t.mock.timers.tick(60000)
  await nextTurn()
  assert.equal(captured.length, 3)
})
