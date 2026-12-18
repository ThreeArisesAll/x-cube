import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { dateKey, DAY, HOUR } from '../shared/types.ts'
import { findEdition, editionPosts, editionAccounts } from '../shared/editions.ts'
import { appearances } from '../shared/analytics.ts'
const dir = mkdtempSync(join(tmpdir(), 'workshop-close-'))
process.env.WORKSHOP_DATA = dir
const { createProfile, ingest, db, snapshotFor, revision } = await import('../server/store.ts')
const { sealDue } = await import('../server/editions.ts')
const { queryTool } = await import('../server/interface.ts')
after(() => {
  db.close()
  rmSync(dir, { recursive: true, force: true })
})
const start = Date.parse('2026-10-06T00:00:00Z'),
  minute = 60000
const me = createProfile('closeTest', '定格测试')
const state = () => snapshotFor(me.me.id, { grok: false, video: false, email: false }, 'local')
const add = (day: number, id: string, fetched: number, views: number, source = '采集回执') =>
  ingest(
    {
      posts: [
        {
          handle: me.me.handle,
          id,
          at: day - 13 * HOUR,
          fetched,
          views,
          likes: Math.floor(views / 10),
          text: '日榜测试记录 ' + id,
        },
      ],
    },
    source,
  )
test('08:00 前恰好 90 分钟有观测时冻结正常快照，不提前使用 08:00 后的新数字或回补', () => {
  sealDue(start - 3 * HOUR)
  add(start, '99001', start - 90 * minute, 60)
  add(start, '99001', start + minute, 990)
  add(start, '99002', start + 2 * minute, 1000)
  sealDue(start + 3 * minute)
  const w = state(),
    day = dateKey(start - DAY),
    e = findEdition(w.editions, day)!
  assert.equal(e.state, 'sealed')
  assert.equal(e.sourceAt, start - 90 * minute)
  assert.equal(e.sealed, start)
  assert.equal(editionPosts(w, day).length, 1)
  assert.equal(editionPosts(w, day)[0].views, 60)
  assert.equal(editionPosts(w, day)[0].likes, 6)
  assert.equal(editionAccounts(w, day)[0].views, 60)
})
test('中断后使用首轮恢复时刻延后定格，后来的快照不覆盖该轮', async () => {
  const cutoff = start + DAY,
    key = dateKey(start)
  add(cutoff, '99003', cutoff - 91 * minute, 100)
  sealDue(cutoff + 4 * HOUR)
  assert.equal(findEdition(state().editions, key), undefined)
  add(cutoff, '99003', cutoff + 6 * HOUR, 200)
  add(cutoff, '99003', cutoff + 7 * HOUR, 800)
  sealDue(cutoff + 7 * HOUR + minute)
  const w = state(),
    e = findEdition(w.editions, key)!
  assert.equal(e.state, 'delayed')
  assert.equal(e.sealed, cutoff + 6 * HOUR)
  assert.equal(editionPosts(w, key)[0].views, 200)
  assert.equal(editionAccounts(w, key)[0].views, 200)
  const out = await queryTool('get_daily_board', { date: key }, w)
  assert.equal(JSON.parse(JSON.stringify(out)).period.state, 'delayed')
  const v = revision()
  sealDue(cutoff + 8 * HOUR)
  assert.equal(revision(), v)
})
test('48 小时未恢复记作缺失，跨天再启动只处理窗口内的延后榜，没有伪造冠军或成就', async () => {
  const cutoff = start + 2 * DAY,
    key = dateKey(cutoff - DAY)
  add(cutoff, '99004', cutoff - 5 * HOUR, 600)
  sealDue(cutoff + 47 * HOUR)
  assert.equal(findEdition(state().editions, key), undefined)
  add(cutoff, '99004', cutoff + 48 * HOUR + minute, 5000)
  sealDue(cutoff + 48 * HOUR + 2 * minute)
  const w = state()
  assert.equal(findEdition(w.editions, key)?.state, 'missing')
  assert.equal(editionPosts(w, key).length, 0)
  assert.equal(editionAccounts(w, key).length, 0)
  assert.ok(
    !appearances(w.posts, w.dataAt, me.me.handle, 'day', w.editions).items.some((x) => x.date === key),
  )
  const out = JSON.parse(JSON.stringify(await queryTool('get_daily_board', { date: key }, w)))
  assert.equal(out.period.state, 'missing')
  assert.equal(out.period.sealed_at, null)
  assert.equal(findEdition(w.editions, dateKey(cutoff))?.state, 'delayed')
})
