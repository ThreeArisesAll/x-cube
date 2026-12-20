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
  const visibleAuthor = read('creator', handle)
  assert.equal(visibleAuthor.posts.length, 133)
  assert(!visibleAuthor.people[0].history.some((p) => p.source === '数据导入'))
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
test('封榜后新增、改判回复、私有高分和访客查看时间均不改写公开战绩', async () => {
  const { put, all, get } = await import('../server/store.ts')
  const { makeEdition } = await import('../shared/editions.ts')
  const { DAY } = await import('../shared/types.ts')
  const at = now - 4 * DAY
  const day = dateKey(at)
  const first = { ...own[3], id: '12345671', at, views: 1122, fetched: at + 60000, handle: 'OtherWriter' }
  const second = { ...first, id: '12345672', handle: 'WriterB', views: 200 }
  const privateRow = { ...first, id: '7777888', handle: 'secretUser', text: '本机私有文章', views: 4000 }
  const { normalized } = await import('../server/ingest.ts')
  ingest({ posts: [first, second] }, 'FxEmbed')
  const freeze = at + 2 * DAY
  const e = makeEdition(
    [
      ...all<import('../shared/types.ts').Person>('person'),
      { handle: 'secretUser', name: 'private', history: [] },
    ],
    [
      normalized(privateRow, '数据导入', now),
      normalized(first, 'FxEmbed', now),
      normalized(second, 'FxEmbed', now),
    ],
    freeze,
    day,
    false,
    freeze,
  )
  put('edition', 'day-' + day, e)
  const changed = {
    ...first,
    views: 7000,
    fetched: now,
    type: '回复' as const,
    relation: { at: now, type: '回复' as const, handle: 'test' },
  }
  ingest(
    {
      posts: [
        changed,
        { ...second, views: 13000, fetched: now },
        { ...first, id: '12345673', views: 33000, fetched: now },
      ],
    },
    'FxEmbed',
  )
  const ranking = read('daily-board', 'posts', 'date=' + day).daily!
  assert.equal(ranking.locked?.sourceAt, freeze)
  assert.deepEqual(
    ranking.rows.map((p) => p.views),
    [1122, 200],
  )
  assert.equal(ranking.rows[0].history.length, 1)
  assert.equal(ranking.champions[0].p.id, first.id)
  const accounts = read('daily-board', 'accounts', 'date=' + day).daily!.accounts
  assert.deepEqual(
    accounts.map((p) => p.value),
    [1122, 200],
  )
  const details = read('creator', first.handle)
  assert.equal(details.honors?.find((r) => r.name === '帖子日榜')?.best, 1)
  assert.equal(details.honors?.find((r) => r.name === '影响力日榜')?.best, 1)
  assert.equal(details.honors?.find((r) => r.name === '图片分类日榜')?.best, 1)
  assert.equal(details.authorBoards?.day.count, 1)
  assert.equal(read('creator', 'secretUser').honors?.length, 0)
  assert.equal(read('entry', first.id).selectedRank?.rank, 1)
  assert.equal(get<import('../shared/types.ts').Post>('post', first.id)?.type, '回复')
  put('edition', 'day-' + day, { ...e, state: 'missing', posts: {}, values: {}, growth: [], impact: [] })
  assert.deepEqual(read('daily-board', 'posts', 'date=' + day).daily?.rows, [])
})
test('撤回本机登记后仅撤销该来源，访客封榜保留名次并隐去身份，重新参与恢复', async () => {
  const { put, get } = await import('../server/store.ts')
  const { savePolicy } = await import('../server/audience.ts')
  const { makeEdition } = await import('../shared/editions.ts')
  const { mutate } = await import('../server/actions.ts')
  const { DAY } = await import('../shared/types.ts')
  const { normalized } = await import('../server/ingest.ts')
  const at = now - 2 * DAY
  const day = dateKey(at)
  const creator = 'OneProfile'
  const publicPost = {
    ...own[4],
    text: '一条中文样本',
    id: '93333444',
    handle: creator,
    at: now - 5000,
    fetched: now,
    views: 1540,
  }
  const historic = { ...publicPost, id: '93333388', at, fetched: at + 1000 }
  ingest({ posts: [publicPost, historic] }, 'FxEmbed')
  const policy = { mode: 'list', general: ['outside'], ai: [], excluded: [] }
  savePolicy(policy)
  assert.equal(read('live-board').posts.length, 0)
  const u = createProfile(creator, '演示')
  const e = makeEdition(
    [{ handle: creator, name: creator, history: [] }],
    [normalized(historic, 'FxEmbed', now)],
    now,
    day,
    false,
    now,
  )
  put('edition', 'day-' + day, e)
  assert.equal(read('live-board').posts[0].id, publicPost.id)
  const date = 'date=' + day
  assert.equal(read('daily-board', 'posts', date).daily?.rows[0].id, historic.id)
  mutate(u.me.id, 'prefs', { rankRegistration: false })
  assert.equal(read('live-board').posts.length, 0)
  for (const board of ['posts', 'accounts']) {
    const d = read('daily-board', board, date).daily!
    assert.equal(d.rows.length + d.accounts.length, 1)
    assert.match(JSON.stringify(d), /该账号未公开/)
    assert.doesNotMatch(JSON.stringify(d), /OneProfile|93333388|一条中文样本/i)
  }
  assert.deepEqual(get('edition', 'day-' + day), JSON.parse(JSON.stringify(e)))
  mutate(u.me.id, 'prefs', { rankRegistration: true })
  assert.equal(read('daily-board', 'posts', date).daily?.rows[0].id, historic.id)
  mutate(u.me.id, 'prefs', { rankRegistration: false })
  savePolicy({ ...policy, general: [creator] })
  assert.equal(read('live-board').posts[0].id, publicPost.id)
  assert.equal(read('daily-board', 'posts', date).daily?.rows[0].id, historic.id)
})
