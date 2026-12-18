import { test } from 'node:test'
import assert from 'node:assert/strict'
import { zipSync, strToU8 } from 'fflate'
import { archiveData, readArchive } from '../shared/archive.ts'
import { normalized, parseInput } from '../server/ingest.ts'
import { DAY } from '../shared/types.ts'

test('超过两万条的 ZIP 可直接按批恢复，保留帖子编号、作者、空值与多次观测', () => {
  const now = Date.now()
  const first = normalized(
    {
      id: '901001',
      handle: 'localexample',
      text: '中文复核',
      at: now - 2 * DAY,
      views: 108,
      bookmarks: null,
      history: [{ at: now - DAY, views: 4 }],
    },
    '测试',
    now,
  )
  const posts = Array.from({ length: 20103 }, (_, i) => ({
    ...first,
    id: String(901001 + i),
    url: 'https://x.com/localexample/status/' + (901001 + i),
    baseline: 240,
  }))
  const archive = archiveData(posts, [{ name: '测试', handle: 'localexample', history: [] }])
  const chunks = readArchive(archive)
  assert.ok(chunks.length >= 7)
  const rows = chunks.flatMap((c) => parseInput(c.content, 'localexample').posts)
  assert.equal(rows.length, posts.length)
  assert.equal(new Set(rows.map((r) => r.id)).size, posts.length)
  assert.equal(rows[0].bookmarks, null)
  assert.equal(rows[0].baseline, undefined)
  assert.deepEqual(rows[0].history, first.history)
})
test('快照不解压未知路径或私有栏目', () => {
  assert.throws(() => readArchive(zipSync({ 'outside.txt': strToU8('example') })))
  assert.throws(() =>
    readArchive(zipSync({ 'workshop/posts-000001.json': strToU8('{"posts":[{}],"drafts":[]}') })),
  )
})
