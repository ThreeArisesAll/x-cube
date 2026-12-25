import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

test('后台按时生成发布和互动提醒，保留提醒范围且不重复', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'xw-reminders-'))
  process.env.WORKSHOP_DATA = dir
  const { db, createProfile, user, save } = await import('../server/store.ts')
  const { addDrafts } = await import('../server/actions.ts')
  const { stateUpdates } = await import('../server/updates.ts')
  t.after(() => {
    db.close()
    rmSync(dir, { recursive: true, force: true })
  })
  const now = Date.now()
  t.mock.timers.enable({ apis: ['Date', 'setInterval'], now })
  const id = createProfile('reminders', '工作区').me.id
  addDrafts(id, ['待发布的稿件'], '手写草稿')
  const profile = user(id)
  profile.drafts[0].scheduled = now + 60000
  profile.conversations = [
    { id: '80001', handle: 'other', state: '待跟进', note: '回访', next: now, updated: now - 1 },
  ]
  save(profile)
  stateUpdates()
  assert.deepEqual(
    user(id).alerts.map((a) => a.title),
    ['互动跟进'],
  )
  t.mock.timers.tick(120000)
  const updated = user(id)
  assert.deepEqual(
    updated.alerts.map((a) => [a.title, !!a.inAppOnly]),
    [
      ['发布提醒', false],
      ['互动跟进', true],
    ],
  )
  assert.equal(updated.drafts[0].scheduled, undefined)
  assert.equal(updated.conversations![0].next, undefined)
})
