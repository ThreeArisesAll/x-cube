import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { dateKey } from '../shared/types.ts'
const dir = mkdtempSync(join(tmpdir(), 'workshop-guest-'))
process.env.WORKSHOP_DATA = dir
const { db, createProfile, ingest, save } = await import('../server/store.ts')
const { guestView } = await import('../server/guest.ts')
const { addDrafts } = await import('../server/actions.ts')
after(() => {
  db.close()
  rmSync(dir, { recursive: true, force: true })
})
const now = Date.now() - 10000
const admin = createProfile('LocalAuthor', '本机私有资料')
admin.prefs.email = 'private@example.invalid'
save(admin)
addDrafts(admin.me.id, ['本机私有草稿'], '测试')
const handle = 'PublicWriter'
const own = Array.from({ length: 133 }, (_, i) => ({
  id: String(7000000 + i),
  handle,
  name: '公开作者',
  text: '公开讨论测试 ' + i + ' 有趣的中文创作'.repeat(50) + '不可显示的末尾',
  at: now - i * 1000,
  fetched: now,
  views: 90000 - i,
  bookmarks: 800,
  form: i === 0 ? ('长文' as const) : ('图片' as const),
  ...(i === 0 ? { article: '仅保存在本机的全文' } : {}),
}))
ingest({ posts: own }, 'FxEmbed')
ingest({ posts: [{ ...own[0], handle: 'PublicPeer', id: '8877000', views: 2000 }] }, 'X Search')
ingest(
  {
    posts: [
      {
        id: '7777888',
        at: now - 5000,
        fetched: now,
        views: 99000000,
        text: '本机私有文章',
        handle,
        form: '长文',
        bookmarks: 100000,
      },
    ],
    people: [
      {
        handle,
        name: '本机私有资料',
        bio: '本机私有备注',
        history: [{ at: now - 10000, following: 3, followers: 100, posts: 9, source: '数据导入' }],
      },
    ],
  },
  '数据导入',
)
function read(screen?: string, key?: string, search = '') {
  const w = guestView('local', screen, key, search)
  assert.equal(w.me.id, '')
  assert.equal(w.drafts.length, 0)
  assert.equal(w.watched.length, 0)
  assert.equal(w.keys.length, 0)
  assert.doesNotMatch(
    JSON.stringify(w),
    /本机私有|private@example|不可显示的末尾|仅保存在本机的全文|7777888/,
  )
  return w
}
test('访客首页不载入作品，公开榜支持深页，账号榜、长文、详情和作者页不暴露本机导入', () => {
  assert.equal(read().posts.length, 0)
  const first = read('live-board')
  assert.equal(first.liveBoard?.total, 134)
  assert.equal(first.posts.length, 100)
  assert.equal(first.posts[0].id, own[0].id)
  assert.equal(first.posts[0].text.length, 280)
  const last = read('live-board', undefined, 'start=101')
  assert.equal(last.posts.length, 34)
  assert.equal(last.posts[0].id, own[100].id)
  const accounts = read('live-accounts')
  assert.equal(accounts.liveAccounts?.rows[0].value, 133)
  assert.equal(accounts.liveAccounts?.total, 2)
  assert.equal(read('article-view').posts.length, 2)
  assert.equal(read('creator', handle).posts.length, 133)
  assert.equal(read('entry', own[0].id).selectedRank?.rank, 1)
  assert.equal(read('entry', '7777888').posts.length, 0)
})
test('访客每日榜只复算公开作品，私有名次和完整记录不出现在响应中', () => {
  const filter = 'date=' + dateKey(now)
  for (const board of ['posts', 'articles', 'accounts']) {
    const page = read('daily-board', board, filter)
    assert.equal(page.daily?.kind, board)
    if (board === 'accounts') assert.ok(page.daily!.accounts.length > 0)
    else assert.equal(page.daily?.rows[0].id, own[0].id)
  }
})
