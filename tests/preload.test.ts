import { after, test } from 'node:test'
import assert from 'node:assert/strict'
import { tmpdir } from 'node:os'
import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { setImmediate } from 'node:timers/promises'
import { HOUR, DAY } from '../shared/types.ts'
import { rankPosts } from '../shared/analytics.ts'

const root = mkdtempSync(join(tmpdir(), 'workshop-preload-'))
process.env.WORKSHOP_DATA = root
const { db, ingest, postsSince } = await import('../server/store.ts')
const { preloadDay, boardPage, rollingPosts } = await import('../server/liveBoard.ts')
after(() => {
  db.close()
  rmSync(root, { recursive: true, force: true })
})

test('首次载入让出事件循环，中途写入及请求可读完整榜单，中止后不会漏掉前一天的边界', async () => {
  const at = Date.now() - 2000
  const rows = Array.from({ length: 26 }, (_, i) => ({
    id: String(719900 + i),
    handle: 'readtest',
    views: i * 100,
    text: '公开用例 ' + i,
    at: at - i * HOUR,
    fetched: at,
  }))
  ingest({ posts: rows }, '测试')
  const controller = new AbortController()
  let done = false
  const warming = preloadDay(controller.signal).then(() => {
    done = true
  })
  await setImmediate()
  assert.equal(done, false)
  ingest(
    {
      posts: [
        { ...rows[1], views: 8000, fetched: at + 1 },
        { ...rows[20], views: 9000, fetched: at + 1 },
      ],
    },
    '测试',
  )
  const page = boardPage(at + 1, '?window=24h')
  assert.deepEqual(
    page.posts.map((p) => p.id),
    rankPosts(postsSince(at + 1 - DAY), at + 1).map((p) => p.id),
  )
  assert.equal(page.posts[0].views, 9000)
  assert.equal(page.posts[1].views, 8000)
  controller.abort()
  await warming
  assert.equal(rollingPosts(at - DAY).length, 25)
  assert.equal(rollingPosts(at - 2 * DAY).length, 26)
})
