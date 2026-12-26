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

test('翻页复用同一榜单，切换访客、筛选、时间和采集版本时重新计算', async () => {
  const { guestView } = await import('../server/guest.ts')
  const { savePolicy } = await import('../server/audience.ts')
  const at = Date.now() - 500
  const row = (i: number) => ({
    id: String(8752000 + i),
    at: at - HOUR + i,
    fetched: at,
    handle: 'PageAuthor',
    text: '榜单翻页验证',
    views: 1000 + i,
  })
  const publicRows = Array.from({ length: 103 }, (_, i) => row(i))
  ingest({ posts: publicRows }, 'FxEmbed')
  ingest({ posts: [row(200)] }, '数据导入')
  const filter = '?window=1h&q=翻页验证'
  const first = boardPage(at, filter)
  const second = boardPage(at, filter + '&start=101')
  assert.equal(first.liveBoard.total, 104)
  assert.equal(first.posts[0].id, row(200).id)
  assert.equal(second.liveBoard.high, first.liveBoard.high)
  assert.deepEqual(
    second.posts.map((p) => p.id),
    [3, 2, 1, 0].map((i) => row(i).id),
  )
  const guest = guestView('local', 'live-board', undefined, filter)
  assert.equal(guest.liveBoard!.total, 103)
  assert.equal(guest.posts[0].id, row(102).id)
  assert.equal(boardPage(at, filter).posts[0].id, row(200).id)
  assert.equal(boardPage(at + 1, filter).liveBoard.total, 103)
  assert.equal(boardPage(at, filter + '&channel=video').liveBoard.total, 0)
  assert.equal(boardPage(at, filter).liveBoard.total, 104)
  ingest({ posts: [{ ...row(0), views: 12000, fetched: at + 1 }] }, 'FxEmbed')
  assert.equal(boardPage(at, filter).posts[0].id, row(0).id)
  savePolicy({ mode: 'expanded', ai: [], general: [], excluded: ['pageauthor'] })
  assert.equal(boardPage(at, filter).liveBoard.total, 0)
})
