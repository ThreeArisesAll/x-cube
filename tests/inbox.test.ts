import { after, test } from 'node:test'
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { mkdtempSync, rmSync, writeFileSync, symlinkSync, renameSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { DAY } from '../shared/types.ts'
import type { Post } from '../shared/types.ts'

const dir = mkdtempSync(join(tmpdir(), 'workshop-inbox-'))
process.env.WORKSHOP_DATA = dir
const { createProfile, all, revision, get } = await import('../server/store.ts')
const { inboxFor, setInbox, startInboxes } = await import('../server/inbox.ts')
const id = createProfile('inbox_test', '接收测试').me.id
const folder = inboxFor(id).location
after(() => {
  setInbox(id, false)
  rmSync(dir, { recursive: true, force: true })
})

test(
  '专用目录接收真实文件，忽略软链接和重复文件，损坏时整批回滚，重启不重复写入',
  { timeout: 25000 },
  async (t) => {
    assert.equal(inboxFor(id).enabled, false)
    setInbox(id, true)
    const file = join(folder, 'daily.csv')
    const text = 'id,text,date,views,likes\n900001,导入测试,2026-10-01,450,22\n'
    writeFileSync(file, text)
    const wait = (fn: () => unknown) => t.waitFor(fn, { timeout: 6500, interval: 70 })
    await wait(() => assert.equal(revision(), 1))
    assert.equal(all('post').length, 1)
    assert.equal(get<Post>('post', '900001')?.handle, 'inbox_test')
    writeFileSync(join(folder, 'same.csv'), text)
    writeFileSync(
      join(folder, 'bad.json'),
      JSON.stringify({
        posts: [
          { id: '900003', handle: 'inbox_test', at: Date.now() - DAY, views: 520 },
          { id: 'invalid' },
        ],
      }),
    )
    const hidden = join(dir, 'test.csv')
    writeFileSync(hidden, text.replace('900001', '900002'))
    symlinkSync(hidden, join(folder, 'external.csv'))
    writeFileSync(join(folder, 'temp.part'), text.replace('900001', '900004'))
    await wait(() => assert.equal(inboxFor(id).recent.length, 2))
    assert.equal(inboxFor(id).recent[0].success, false)
    assert.equal(revision(), 1)
    assert.equal(all('post').length, 1)
    startInboxes()
    renameSync(join(folder, 'temp.part'), join(folder, 'more.csv'))
    await wait(() => assert.equal(revision(), 2))
    assert.equal(inboxFor(id).recent.filter((i) => i.success).length, 2)
    assert.equal(all('post').length, 2)
    assert.equal(get('post', '900002'), undefined)
    assert.equal(get('post', '900003'), undefined)
    assert.ok(get('post', '900004'))
    writeFileSync(file, text.replace('450', '720'))
    await wait(() => assert.equal(get<Post>('post', '900001')?.views, 720))
    assert.equal(revision(), 3)
    assert.equal(get<Post>('post', '900001')?.history.length, 2)
    setInbox(id, false)
    assert.equal(inboxFor(id).enabled, false)
  },
)
