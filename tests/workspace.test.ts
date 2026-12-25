import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DAY } from '../shared/types.ts'
import type { Post } from '../shared/types.ts'
const dir = mkdtempSync(join(tmpdir(), 'xw-tests-'))
process.env.WORKSHOP_DATA = dir
const { ingest, user, all, snapshotFor, createProfile, byKey, signOut, newSession, session, put } =
  await import('../server/store.ts')
const { mutate, addDrafts } = await import('../server/actions.ts')
const { queryTool: query } = await import('../server/interface.ts')
after(() => rmSync(dir, { recursive: true, force: true }))
const now = Date.now()
const make = (handle: string, i: number): Partial<Post> => ({
  id: String(900000 + i),
  text: '中文工具验证测试 ' + i,
  handle,
  at: now - DAY * 2 - i * 1000,
  views: 100 + i,
  bookmarks: i,
})
const me = createProfile('test_alice', 'Alice'),
  a = me.me.id,
  other = createProfile('test_bob', 'Bob'),
  b = other.me.id
const state = (id = a) => snapshotFor(id, { grok: false, video: false }, 'http://localhost:4173')
test('工作区会话能创建并注销', () => {
  const token = newSession(a)
  assert.equal(session(token), a)
  signOut(token)
  assert.equal(session(token), undefined)
})
test('失败批次整笔回滚', () => {
  assert.throws(() =>
    ingest({ posts: [make('test_alice', 1), { ...make('test_alice', 2), id: 'invalid' }] }, 'test'),
  )
  assert.equal(all('post').length, 0)
  assert.equal(state().posts.length, 0)
})
test('重复导入更新作品，工作区和快照不创建点数记录', () => {
  const posts = [make('test_bob', 1), ...Array.from({ length: 12 }, (_, i) => make('test_alice', i + 2))]
  assert.equal(ingest({ posts }, 'test').added, 13)
  assert.equal(ingest({ posts }, 'test').updates, 13)
  for (const who of [a, b]) {
    const snapshot = state(who)
    assert.equal(snapshot.posts.length, 13)
    for (const key of ['ledger', 'rewards', 'checkins', 'inviter', 'referred']) {
      assert.equal(key in user(who), false)
      assert.equal(key in snapshot, false)
    }
  }
  assert.throws(() => ingest({ posts: [make('test_eve', 1)] }, 'test'))
})
test('已有资料只返回并保存现用字段，不影响创作记录和采集设置', () => {
  const original = user(b)
  const prefs = { ...original.prefs, autoRefresh: false, writer: 'codex' }
  put('user', b, {
    ...original,
    me: { ...original.me, code: 'OLD1234' },
    prefs: { ...prefs, email: 'old@example.invalid', weekly: true, daily: true, news: true },
    alerts: [{ id: 'mail-weekly-2026-12-15', title: '旧通知' }, ...original.alerts],
    shares: [{ id: 'legacy' }],
    ledger: [{ points: 50 }],
    checkins: ['2026-12-01'],
    rewards: [],
    prompts: [{ id: 'sample', text: '旧记录' }],
    inviter: a,
  })
  const view = state(b)
  assert.deepEqual(view.me, original.me)
  assert.deepEqual(view.prefs, prefs)
  assert.deepEqual(view.alerts, original.alerts)
  for (const field of ['ledger', 'checkins', 'rewards', 'inviter', 'prompts', 'shares'])
    assert(!(field in view))
  mutate(b, 'prefs', { notifications: true })
  assert.deepEqual(user(b), { ...original, prefs: { ...prefs, notifications: true } })
})
test('观察名单按工作区隔离且忽略大小写', () => {
  mutate(a, 'watch', { handle: '@Test_Bob' })
  mutate(a, 'watch', { handle: 'https://x.com/test_bob' })
  assert.deepEqual(user(a).watched, ['Test_Bob'])
  assert.deepEqual(user(b).watched, [])
  assert.throws(() => mutate(a, 'watch', { handle: 'test_alice' }))
  mutate(a, 'watch', { handle: 'test_bob', remove: true })
  assert.equal(user(a).watched.length, 0)
})
test('手写草稿、编辑历史、排期、登记、归档隔离', () => {
  const [draft] = addDrafts(a, ['第一版'], '手写草稿')
  mutate(a, 'draft', { id: draft.id, text: '第二版', scheduled: Date.now() + 10000 })
  assert.deepEqual(user(a).drafts[0].versions, ['第一版'])
  assert.equal(user(b).drafts.length, 0)
  assert.throws(() => mutate(b, 'draft', { id: draft.id, text: '错误更新' }))
  assert.throws(() =>
    mutate(a, 'draft', { id: draft.id, status: '已发布', url: 'https://x.com/test_bob/status/900001' }),
  )
  mutate(a, 'draft', {
    id: draft.id,
    status: '已发布',
    url: 'https://x.com/test_alice/status/900002?ref=1',
    scheduled: null,
  })
  assert.equal(user(a).drafts[0].url, 'https://x.com/test_alice/status/900002')
  assert.equal(user(a).drafts[0].scheduled, undefined)
  mutate(a, 'draft', { id: draft.id, status: '归档' })
  assert.equal(user(a).drafts[0].status, '归档')
  mutate(a, 'draft', { id: draft.id, delete: true })
  assert.equal(user(a).drafts.length, 0)
})
test('移除协作操作后仍能区分同批与不同批草稿', () => {
  const id = createProfile('draft_batches', '版本测试').me.id
  const [first, second] = addDrafts(id, ['初稿一', '初稿二'], '起草')
  const [third] = addDrafts(id, ['另起一稿'], '起草')
  assert.ok(first.group)
  assert.equal(first.group, second.group)
  assert.notEqual(first.group, third.group)
  assert.equal(state(id).drafts.length, 3)
})
test('本机密钥只展示一次，可撤销，数据接口无私有稿件', async () => {
  const key = mutate(a, 'key', { name: 'qa' }) as string
  assert.ok(key.startsWith('xw_local_'))
  assert.equal(byKey(key), a)
  const stateA = state()
  assert.equal(JSON.stringify(stateA).includes(key), false)
  assert.equal(stateA.keys.length, 1)
  const result = await query('get_post_ranking', { window: '7d', limit: 3 }, stateA)
  assert.equal((result as { items: object[] }).items.length, 3)
  const account = await query('get_account', { handle: 'test_alice' }, stateA)
  assert.equal('drafts' in account, false)
  await assert.rejects(query('get_signals', {}, stateA))
  mutate(b, 'revoke', { id: stateA.keys[0].id })
  assert.equal(byKey(key), a)
  mutate(a, 'revoke', { id: stateA.keys[0].id })
  assert.equal(byKey(key), undefined)
})
test('可见性记录使用毫秒时间戳', () => {
  const at = Date.now()
  mutate(a, 'prefs', {
    visibility: { at, checks: { 搜索可见性: '可见' }, note: '已确认' },
  })
  assert.equal(user(a).prefs.visibility?.at, at)
})

test('补录历史作品不触发新帖快报，长文再推按发出七天计时', () => {
  const item = { ...make('test_alice', 103), views: 80000, at: now - 18 * DAY }
  const story = { ...make('test_alice', 104), form: '长文' as const, views: 6000, at: now - 8 * DAY }
  ingest({ posts: [item, story] }, 'test')
  assert.equal(
    user(a).alerts.some((row) => row.id === 'hot-' + item.id),
    false,
  )
  assert.equal(user(a).alerts.find((row) => row.id === 'article-' + story.id)?.at, now - DAY)
})

test('同一批 14 条观察帖子合并为一次提醒，复采及旧帖回补不重发', () => {
  const id = createProfile('observer', '观察测试').me.id
  mutate(id, 'watch', { handle: 'watched' })
  const samples = Array.from({ length: 14 }, (_, i) => ({
    ...make('watched', 6000 + i),
    at: now - 300000 - i * 60000,
  }))
  ingest({ posts: samples }, '测试')
  const alerts = user(id).alerts.filter((a) => a.id.startsWith('watch-'))
  assert.equal(alerts.length, 1)
  assert.equal(alerts[0].postIds?.length, 14)
  assert.ok(alerts[0].href.includes('batch=' + alerts[0].id))
  mutate(id, 'alert', { id: alerts[0].id })
  ingest(
    {
      posts: [
        ...samples,
        make('watched', 6201),
        { ...make('watched', 6202), at: now - 200000, type: '回复' },
      ],
    },
    '测试',
  )
  assert.equal(user(id).alerts.filter((a) => a.id.startsWith('watch-')).length, 1)
  assert.ok(user(id).alerts.find((a) => a.id === alerts[0].id)?.read)
})
