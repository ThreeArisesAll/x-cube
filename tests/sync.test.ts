import { after, test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { DAY, HOUR } from '../shared/types.ts'
import { applySync } from '../shared/sync.ts'
import { rankPosts } from '../shared/analytics.ts'
import { topics } from '../shared/radar.ts'
import type { Post } from '../shared/types.ts'

const dir = mkdtempSync(join(tmpdir(), 'workshop-sync-'))
process.env.WORKSHOP_DATA = dir
const { createProfile, ingest, snapshotFor, syncFor, put, revision } = await import('../server/store.ts')
after(() => rmSync(dir, { recursive: true, force: true }))
const id = createProfile('owner', 'Owner').me.id
const providers = { grok: false, email: false, video: false }
const full = () => snapshotFor(id, providers, 'local')
const update = (since: number) => syncFor(id, providers, 'local', since)
const json = (x: unknown) => JSON.parse(JSON.stringify(x))
const t = Date.now() - DAY
const sample = (i: number, at: number, views: number, handle = 'owner', fetched = t): Partial<Post> => ({
  id: String(1200000 + i),
  handle,
  name: handle,
  text: '中文数据联动 ' + i,
  topic: 'Nova Studio',
  at,
  views,
  fetched,
})

test('跨多个事务只传最新改动，更新后帖子、账号、个人基线、排名和雷达等同完整读取', () => {
  const before = full()
  ingest(
    { posts: Array.from({ length: 11 }, (_, i) => sample(i, t - 2 * DAY + i * HOUR, 600 + i)) },
    '测试',
  )
  ingest({ posts: [sample(20, t - HOUR, 3000, 'Zoe'), sample(21, t - HOUR, 500, 'Amy')] }, '测试')
  ingest(
    {
      posts: [sample(20, t - HOUR, 3200, 'Zoe', t + HOUR)],
      people: [
        {
          handle: 'Zoe',
          name: 'Zoe',
          history: [{ at: t + HOUR, followers: 106, following: 92, posts: 471 }],
        },
      ],
    },
    '测试',
  )
  const batch = update(before.revision)
  assert.equal(batch.mode, 'delta')
  assert.equal(batch.state.posts.length, 13)
  const merged = applySync(before, json(batch))
  assert.deepEqual(json(merged), json(full()))
  assert.equal(merged.posts.find((p) => p.handle === 'owner')?.baseline, 605)
  assert.equal(merged.posts.find((p) => p.handle === 'Zoe')?.history.length, 2)
  assert.deepEqual(
    rankPosts(merged.posts, merged.dataAt).map((p) => p.id),
    rankPosts(full().posts, full().dataAt).map((p) => p.id),
  )
  assert.deepEqual(json(topics(merged.posts, merged.dataAt)), json(topics(full().posts, merged.dataAt)))
})
test('无变化不重传，时间窗口平移会移除失效基线', () => {
  const before = full(),
    idle = update(before.revision)
  assert.equal(idle.state.posts.length, 0)
  assert.equal(idle.state.people.length, 0)
  assert.equal(applySync(before, idle).posts, before.posts)
  const old = t - 30 * DAY + HOUR
  ingest(
    {
      posts: Array.from({ length: 10 }, (_, i) =>
        sample(30 + i, old + i * HOUR, 1000 + i, 'earlier', t + HOUR),
      ),
    },
    '测试',
  )
  const ready = full()
  assert.equal(ready.posts.find((p) => p.handle === 'earlier')?.baseline, 1004.5)
  ingest({ posts: [sample(1, t - 2 * DAY + HOUR, 760, 'owner', t + 3 * HOUR)] }, '测试')
  const batch = update(ready.revision)
  assert.equal(batch.state.posts.length, 1)
  const later = applySync(ready, batch)
  assert.equal(later.posts.find((p) => p.handle === 'earlier')?.baseline, undefined)
  assert.deepEqual(json(later), json(full()))
  assert.throws(() => applySync(before, batch), /数据版本/)
})
test('断线错过定格会重新读取，禁止在不同工作区套用旧响应', () => {
  const before = full()
  put('meta', 'revision', revision() + 1)
  const reset = update(before.revision)
  assert.equal(reset.mode, 'full')
  assert.deepEqual(json(applySync(before, reset)), json(full()))
  const another = createProfile('someone', 'test')
  assert.throws(() => applySync(before, syncFor(another.me.id, providers, 'local', 0)), /工作区/)
  assert.equal(update(revision() + 1).mode, 'full')
})
