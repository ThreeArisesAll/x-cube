import { after, test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DAY, HOUR } from '../shared/types.ts'
import type { Target } from '../server/feed/roster.ts'
const folder = mkdtempSync(join(tmpdir(), 'workshop-backfill-'))
process.env.WORKSHOP_DATA = folder
const { ingest, db } = await import('../server/store.ts')
const { seedAuthor } = await import('../server/feed/roster.ts')
const { backfillBatch } = await import('../server/feed/worker.ts')
const { settleHistory, historyStatus } = await import('../server/feed/history.ts')
const at = Date.now() - 2000,
  minute = 60_000
after(() => {
  db.close()
  rmSync(folder, { recursive: true, force: true })
})
function queued(i: number, wait: number, queue: 'tail' | 'older') {
  const handle = 'Page' + i,
    userId = String(9810000 + i)
  seedAuthor(handle, userId, null, '测试', 60, at)
  db.prepare('update feed_authors set active=1,checked=?,succeeded=?,due=? where handle=?').run(
    at,
    at,
    at + HOUR,
    handle,
  )
  if (queue === 'tail')
    db.prepare('insert into feed_windows values(?,?,?,?,null,10,1,0)').run(
      handle,
      at - 2 * HOUR,
      at,
      at - wait,
    )
  else
    db.prepare("insert into feed_history(handle,userId,cursor,oldest,due) values(?,?,'next',?,?)").run(
      handle,
      userId,
      at - 2 * DAY,
      at - wait,
    )
  return db.prepare('select * from feed_authors where handle=?').get(handle) as unknown as Target
}

test('持续有实时任务时保留少量到期补页，排除同批作者、近期任务和冷却中的任务', () => {
  const primary = queued(0, 100 * minute, 'tail')
  queued(1, 50 * minute, 'tail')
  queued(2, 10 * minute, 'tail')
  queued(3, 70 * minute, 'older')
  queued(4, 65 * minute, 'older')
  queued(5, 60 * minute, 'older')
  queued(6, 20 * minute, 'older')
  const busy = backfillBatch(at, [primary], 60, true, true, 0, 0)
  assert.deepEqual(
    busy.gaps.map((t) => t.handle),
    ['Page1'],
  )
  assert.deepEqual(
    busy.historical.map((t) => t.handle),
    ['Page3', 'Page4'],
  )
  assert.equal(busy.details, 54)
  const untouched = { gaps: [], historical: [], details: 60 }
  assert.deepEqual(backfillBatch(at, [primary], 60, true, false, 0, 0), untouched)
  assert.deepEqual(backfillBatch(at, [primary], 60, true, true, at + 1, at + 1), untouched)
  const spare = backfillBatch(at, [primary], 1, false, true, 0, 0)
  assert.deepEqual(
    spare.gaps.map((t) => t.handle),
    ['Page1', 'Page2'],
  )
  assert.deepEqual(
    spare.historical.map((t) => t.handle),
    ['Page3', 'Page4', 'Page5'],
  )
  assert.equal(spare.details, 1)
  db.prepare("update feed_history set due=? where handle in ('Page3','Page4')").run(at + HOUR)
  const reserved = backfillBatch(at, [primary], 60, true, true, 0, 0)
  assert.deepEqual(
    reserved.historical.map((t) => t.handle),
    ['Page5'],
  )
  assert.equal(reserved.details, 55)
})
test('正常入库自然积累满十条作品后，无需历史请求即可结束任务，未满条件的游标保持不变', () => {
  queued(7, -HOUR, 'older')
  queued(8, -HOUR, 'older')
  const make = (i: number, handle: string, x: number) => ({
    id: String(i),
    handle,
    text: '成熟样本',
    views: 150,
    at: at - x * HOUR,
    fetched: at,
  })
  const posts = Array.from({ length: 10 }, (_, i) => make(770000 + i, 'page7', 24 + i))
  const partial = Array.from({ length: 9 }, (_, i) => make(880000 + i, 'Page8', 25 + i))
  ingest(
    {
      posts: [
        ...posts,
        ...partial,
        make(880010, 'Page8', 23),
        make(880011, 'Page8', 31 * 24),
        { ...make(880012, 'Page8', 40), type: '回复' },
        { ...make(880013, 'Page8', 41), views: null },
      ],
    },
    '测试',
  )
  const before = historyStatus()
  assert.equal(settleHistory(at), 1)
  assert.equal(historyStatus().waiting, before.waiting - 1)
  const row = db.prepare('select due,cursor from feed_history where handle=?')
  assert.equal(row.get('Page7')?.due, 0)
  assert.equal(row.get('Page7')?.cursor, null)
  assert.equal(row.get('Page8')?.due, at + HOUR)
  assert.equal(row.get('Page8')?.cursor, 'next')
  assert.equal(settleHistory(at), 0)
  assert.equal(settleHistory(at + HOUR), 1)
  assert.equal(historyStatus().pages, before.pages)
})
