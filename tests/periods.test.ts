import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DAY, type Person, type Post } from '../shared/types.ts'
import { periods } from '../src/pages/periods.ts'

test('两个观察周期按同一截止时刻切分，边界作品只进入一个周期，缺测区别于零', () => {
  const at = Date.UTC(2026, 11, 19, 12)
  const post = (days: number, views: number | null) =>
    ({ at: at - days * DAY, views, replies: 0, bookmarks: null }) as Post
  const data = periods(
    [post(-1, 13), post(0, 0), post(1, 11), post(2, null), post(7, 83), post(14, 123)],
    undefined,
    at,
    7,
  )
  assert.equal(data.current.views, 11)
  assert.equal(data.current.bookmarks, null)
  assert.equal(data.current.replies, 0)
  assert.equal(data.current.followers, null)
  assert.equal(data.previous.views, 83)
  assert.equal(data.samples.at(-1)?.now.views, 0)
  assert.equal(data.samples.at(-1)?.before.views, 83)
  assert.equal(data.samples.at(-3)?.now.views, null)
})
test('粉丝数量用相邻账号快照算净增，不用作品互动推算', () => {
  const person: Person = {
    name: '作品',
    handle: 'test',
    history: Array.from({ length: 61 }, (_, i) => ({
      at: (i + 1) * DAY,
      followers: 3000 - i * 3,
      following: 3,
      posts: i,
    })),
  }
  for (const span of [7, 14, 30]) {
    const data = periods([], person, 61 * DAY, span)
    assert.equal(data.current.followers, -3 * span)
    assert.equal(data.previous.followers, -3 * span)
    assert.equal(data.samples.at(-1)?.now.followers, -3)
    assert.equal(data.current.views, null)
  }
})
