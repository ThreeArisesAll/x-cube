import { after, test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { DAY } from '../shared/types.ts'

const dir = mkdtempSync(join(tmpdir(), 'workshop-master-'))
process.env.WORKSHOP_DATA = dir
const { createProfile, db, user } = await import('../server/store.ts')
const { collectNext, hold, claim } = await import('../server/collector.ts')
const {
  setCollectionEnabled,
  statusFor,
  configure,
  queueSearch,
  queueCollection,
  backfill,
  fillAuthors,
  fillTimeline,
} = await import('../server/collection.ts')
const { activate, setFeed, feedPlan, requestTimeline } = await import('../server/feed/roster.ts')
const { bookFor } = await import('../server/schedule.ts')
after(() => {
  db.close()
  rmSync(dir, { recursive: true, force: true })
})
const owner = createProfile('Owner', '管理员').me.id
const other = createProfile(null, '访客').me.id
const setMaster = (enabled: boolean) => setCollectionEnabled(owner, enabled)
const allowance = () => ({ used_percent: 7, reset: new Date(Date.now() + DAY).toISOString() })

test('总开关兼容已有设置，限管理员，停掉所有工作区及一次性任务，保护和回补进度保留', async () => {
  assert.equal(statusFor(owner).masterEnabled, true)
  assert.equal(statusFor(owner).enabled, false)
  assert.equal(statusFor(owner).publicFeed, false)
  activate(true)
  configure(owner, { enabled: true, query: 'AI 开发', balanced: true, limit: 60 })
  configure(other, { enabled: true })
  backfill(owner, 3)
  fillTimeline(owner, 'Owner', 5)
  fillAuthors(owner, 1)
  const before = statusFor(owner)
  for (const id of [owner, other]) {
    queueSearch(id, { query: '一次性', days: 3 })
    queueCollection(id, 'hot:')
    assert.equal(statusFor(id).queue.filter((f) => f.queued).length, 2)
  }
  hold(owner, '保护暂停', Date.now())
  assert.throws(() => setCollectionEnabled(other, false), /管理员/)
  assert.equal(feedPlan().enabled, true)
  setMaster(false)
  setMaster(false)
  let attempts = 0
  for (const id of [owner, other]) {
    const state = statusFor(id)
    assert.equal(state.masterEnabled, false)
    assert.equal(state.enabled, true)
    assert.equal(state.publicConfigured, true)
    assert.equal(state.publicFeed, false)
    assert.ok(!state.queue.some((f) => f.queued || f.once))
    assert.throws(() => queueSearch(id, { query: '测试', days: 1 }), /总开关/)
    assert.throws(() => queueCollection(id), /总开关/)
    assert.throws(() => configure(id, { enabled: true }), /总开关/)
    await collectNext(id, {
      check: async () => {
        attempts++
        return allowance()
      },
      collect: async () => {
        attempts++
        throw Error('不应检索')
      },
    })
    assert.equal(claim(id, Date.now() + DAY), undefined)
  }
  assert.equal(attempts, 0)
  assert.throws(() => requestTimeline(owner, 'Owner'), /先开启/)
  assert.throws(() => backfill(owner, 1), /总开关/)
  assert.throws(() => fillTimeline(owner, 'Owner', 1), /总开关/)
  assert.throws(() => fillAuthors(owner, 1), /总开关/)
  setFeed({ heartbeat: 12345 })
  assert.equal(feedPlan().enabled, false)
  configure(other, { enabled: false })
  setMaster(true)
  setMaster(true)
  const after = statusFor(owner)
  assert.equal(after.publicFeed, true)
  assert.equal(after.publicHeartbeat, 12345)
  assert.equal(after.paused, '保护暂停')
  assert.equal(after.limit, 60)
  assert.equal(after.balanced, true)
  assert.equal(user(owner).prefs.query, 'AI 开发')
  assert.deepEqual(after.archive, before.archive)
  assert.deepEqual(after.timeline, before.timeline)
  assert.deepEqual(after.baselines, before.baselines)
  assert.equal(claim(owner), undefined)
  assert.equal(statusFor(other).enabled, false)
  assert.equal(claim(other), undefined)
  configure(owner, { enabled: false })
  assert.equal(statusFor(owner).paused, '保护暂停')
  assert.equal(statusFor(owner).enabled, false)
  assert.equal(feedPlan().enabled, true)
})

test('在订阅校验期间快速关开不能重新发出已取消的检索，也不会跳过回补日期', async () => {
  const id = createProfile('Archive', '回补').me.id
  configure(id, { enabled: true })
  backfill(id, 3)
  const state = statusFor(id)
  const archive = state.queue.find((f) => f.kind === 'archive')!
  queueCollection(id, archive.key)
  let checks = 0,
    searches = 0
  const provider = {
    check: async () => {
      checks++
      setMaster(false)
      setMaster(true)
      return allowance()
    },
    collect: async () => {
      searches++
      throw Error('已取消')
    },
  }
  await collectNext(id, provider)
  const ended = statusFor(id)
  assert.equal(checks, 1)
  assert.equal(searches, 0)
  assert.equal(ended.recent[0].kind, 'archive')
  assert.equal(ended.recent[0].status, 'interrupted')
  assert.equal(ended.recent[0].calls, 0)
  assert.equal(ended.running, undefined)
  assert.equal(bookFor(id).cancelledRun, undefined)
  assert.deepEqual(ended.archive, state.archive)
  configure(id, { enabled: false })
})

test('单独关闭自动检索时取消待执行和校验中的任务，保留公开池，手动检索须重新发起', async () => {
  const id = createProfile('Manual', '手动').me.id
  configure(id, { enabled: true })
  queueSearch(id, { query: '排队的话题', days: 3 })
  queueCollection(id, 'hot:')
  let searches = 0
  await collectNext(id, {
    check: async () => {
      configure(id, { enabled: false })
      return allowance()
    },
    collect: async () => {
      searches++
      throw Error('不应触发')
    },
  })
  assert.equal(searches, 0)
  assert.equal(statusFor(id).enabled, false)
  assert.equal(statusFor(id).publicFeed, true)
  assert.equal(claim(id, Date.now() + DAY), undefined)
  assert.equal(queueSearch(id, { query: '新的手动检索', days: 1 }), 1)
  setMaster(false)
  setMaster(true)
  assert.equal(claim(id), undefined)
  activate(false)
  setMaster(false)
  setMaster(true)
  assert.equal(feedPlan().enabled, false)
})

test('关闭后排队等待限速的公开链接不再发出请求', async (t) => {
  const { readPublic, guardPublicReads } = await import('../server/feed/http.ts')
  const { requireCollection } = await import('../server/feed/roster.ts')
  const calls = t.mock.method(globalThis, 'fetch', async () => Response.json({ code: 200 }))
  guardPublicReads(requireCollection)
  try {
    const reads = Array.from({ length: 9 }, (_, n) => readPublic('/2/status/' + n))
    setMaster(false)
    const results = await Promise.allSettled(reads)
    const last = results.at(-1)!
    assert.equal(last.status, 'rejected')
    assert.match(last.reason.message, /总开关/)
    assert.equal(calls.mock.callCount(), 8)
    setMaster(true)
    await readPublic('/2/status/10')
    assert.equal(calls.mock.callCount(), 9)
  } finally {
    guardPublicReads()
    setMaster(true)
  }
})
