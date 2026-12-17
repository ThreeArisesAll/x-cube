import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DAY, dateKey } from '../shared/types.ts'
import type { Group, Post } from '../shared/types.ts'
const dir = mkdtempSync(join(tmpdir(), 'xw-tests-'))
process.env.WORKSHOP_DATA = dir
const { ingest, user, all, snapshotFor, createProfile, byKey, signOut, newSession, session } =
  await import('../server/store.ts')
const { mutate, addDrafts } = await import('../server/actions.ts')
const { queryTool: query } = await import('../server/interface.ts')
const { digest } = await import('../server/updates.ts')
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
  other = createProfile('test_bob', 'Bob', {}, me.me.code),
  b = other.me.id
const state = (id = a) =>
  snapshotFor(id, { grok: false, email: false, video: false }, 'http://localhost:4173')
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
  assert.equal(user(a).ledger.length, 1)
})
test('受邀人首次接入后双方得分，再次接入不重复', () => {
  const posts = [make('test_bob', 1), ...Array.from({ length: 12 }, (_, i) => make('test_alice', i + 2))]
  assert.equal(ingest({ posts }, 'test').added, 13)
  assert.equal(ingest({ posts }, 'test').updates, 13)
  for (const who of [a, b])
    assert.deepEqual(
      user(who).ledger.map((x) => x.points),
      [20, 50],
    )
  assert.equal(state().referred.length, 1)
  assert.throws(() => ingest({ posts: [make('test_eve', 1)] }, 'test'))
})
test('签到重复请求与观察名单大小写归一化', () => {
  mutate(a, 'checkin', {})
  assert.throws(() => mutate(a, 'checkin', {}))
  assert.equal(user(a).checkins.length, 1)
  assert.equal(user(a).ledger[0].points, 2)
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
test('小组加入幂等、成员权限、转让与解散', () => {
  const g = mutate(a, 'group-new', { name: '试验组' }) as Group
  assert.throws(() => mutate(a, 'group-new', { name: 'ab', link: 'javascript:alert(1)' }))
  for (let i = 0; i < 2; i++) mutate(b, 'group', { id: g.id, action: 'join' })
  assert.equal(state().groups[0].members.length, 2)
  assert.throws(() => mutate(b, 'group', { id: g.id, action: 'dissolve' }))
  assert.throws(() => mutate(a, 'group', { id: g.id, action: 'leave' }))
  mutate(a, 'group', { id: g.id, action: 'update', name: '新组名' })
  mutate(a, 'group', { id: g.id, action: 'transfer', member: b })
  mutate(b, 'group', { id: g.id, action: 'remove', member: a })
  assert.equal(state().groups.length, 0)
  assert.equal(state(b).groups[0].name, '新组名')
  mutate(b, 'group', { id: g.id, action: 'dissolve' })
  assert.equal(state(b).groups.length, 0)
})
test('投稿检查、退回重投与月上限', () => {
  const input = {
    url: 'https://www.youtube.com/watch?v=test1',
    author: 'Bob',
    date: dateKey(),
    disclosed: true,
    original: true,
  }
  for (const changes of [
    { url: 'https://x.com/a/status/123456' },
    { url: 'https://www.twitter.com/' },
    { date: dateKey(Date.now() - 31 * DAY) },
    { disclosed: false },
    { original: false },
  ])
    assert.throws(() => mutate(b, 'reward', { ...input, ...changes }))
  mutate(b, 'reward', input)
  const id = user(b).rewards[0].id
  assert.throws(() => mutate(b, 'reward', input))
  assert.throws(() => mutate(b, 'review', { user: b, id, ratio: 1 }))
  mutate(a, 'review', { user: b, id, ratio: 0, feedback: '请补充证据' })
  assert.equal(user(b).rewards[0].status, '已退回')
  for (let i = 0; i < 2; i++) {
    mutate(b, 'reward', { ...input, url: i ? input.url + '2' : input.url })
    const item = user(b).rewards[0]
    mutate(a, 'review', { user: b, id: item.id, ratio: 1.5 })
    assert.equal(user(b).rewards[0].points, i ? 500 : 1500)
    assert.throws(() => mutate(a, 'review', { user: b, id: item.id, ratio: 1.5 }))
  }
  assert.equal(user(b).alerts.filter((x) => x.title === '投稿审核').length, 3)
  mutate(b, 'alert', { id: 'all' })
  assert.ok(user(b).alerts.every((x) => x.read))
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
test('摘要按现有帖子生成，邮件预览不发信', () => {
  const message = digest(state(), 'weekly')
  assert.ok(message.body.includes('@test_alice'))
  assert.ok(message.body.includes('https://x.com/test_alice/status'))
  assert.equal(message.body.includes('xw_local_'), false)
})
test('提示词库按工作区隔离，不接收脚本 URL', () => {
  const item = { name: '写作参考', category: '其他作品', author: 'A', text: '编辑正文', images: [] }
  assert.throws(() => mutate(a, 'prompt', { ...item, url: 'javascript:document.cookie' }))
  mutate(a, 'prompt', item)
  assert.equal(user(a).prompts.length, 1)
  assert.equal(user(b).prompts.length, 0)
  mutate(a, 'prompt', { id: user(a).prompts[0].id, remove: true })
  assert.equal(user(a).prompts.length, 0)
})

test('可见性记录和关闭横幅使用毫秒时间戳', () => {
  const at = Date.now()
  mutate(a, 'prefs', {
    visibility: { at, checks: { 搜索可见性: '可见' }, note: '已确认' },
    hidePromo: at + 30 * DAY,
  })
  assert.equal(user(a).prefs.visibility?.at, at)
  assert.equal(user(a).prefs.hidePromo, at + 30 * DAY)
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
