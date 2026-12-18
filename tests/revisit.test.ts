import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { tmpdir } from 'node:os'
import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { HOUR } from '../shared/types.ts'

const folder = mkdtempSync(join(tmpdir(), 'workshop-revisit-'))
process.env.WORKSHOP_DATA = folder
const { db, ingest } = await import('../server/store.ts')
const { claimChecks, planChecks, trackObserved } = await import('../server/feed/revisit.ts')
after(() => {
  db.close()
  rmSync(folder, { recursive: true, force: true })
})

test('暂停期间在本地调整旧排期，保留失败截止时间，追赶时按小时回访和旧任务都能推进', () => {
  const now = Date.now() - 1000
  const make = (id: string, age: number, delay: number) => ({
    id,
    at: now - age * HOUR,
    fetched: Math.round(now - delay * HOUR),
    text: '复采记录',
    handle: 'MetricsTest',
    views: 1000,
  })
  const slow = Array.from({ length: 6 }, (_, n) => make('19000' + n, 18, 8))
  const young = make('29001', 2, 1.3)
  const rising = { ...make('29002', 13, 2), history: [{ at: now - 3 * HOUR, views: 100 }] }
  const shift = make('39001', 7, 2),
    retry = make('39002', 7, 2)
  const all = [...slow, young, rising, shift, retry]
  ingest({ posts: all }, 'FxEmbed')
  for (const p of all) trackObserved([p.id], p.fetched)
  db.prepare('UPDATE post_checks SET failures=1,due=? WHERE id=?').run(now + 3 * HOUR, retry.id)
  const status = (id: string) =>
    db.prepare('SELECT due,failures,priority FROM post_checks WHERE id=?').get(id)!
  assert.ok(Number(status(shift.id).due) < now)
  const before = status(retry.id)
  planChecks(now)
  assert.deepEqual(status(retry.id), before)
  assert.ok(Number(status(shift.id).due) > now)
  assert.equal(Number(status(shift.id).priority) < 100, true)
  const jobs = claimChecks(now, 4)
  assert.equal(new Set(jobs.map((p) => p.id)).size, 4)
  assert.deepEqual(new Set(jobs.slice(0, 2).map((j) => j.id)), new Set([young.id, rising.id]))
  assert.ok(jobs.slice(2).every((j) => j.id.startsWith('19')))
  assert.equal(db.prepare('SELECT count(*) n FROM check_runs').get()!.n, 0)
})
