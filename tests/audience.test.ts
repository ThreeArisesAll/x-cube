import { after, test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DAY } from '../shared/types.ts'
import type { CollectionRun } from '../shared/collection.ts'
import { buildAudience } from '../shared/audience.ts'
import { normalized } from '../server/ingest.ts'
const dir = mkdtempSync(join(tmpdir(), 'ranking-scope-'))
process.env.WORKSHOP_DATA = dir
const { db, ingest, createProfile, workspace, put } = await import('../server/store.ts')
const { savePolicy } = await import('../server/audience.ts')
const { boardPage } = await import('../server/liveBoard.ts')
const { guestView } = await import('../server/guest.ts')
const { queryTool } = await import('../server/interface.ts')
const { rankedAccounts } = await import('../server/liveAccounts.ts')
const { boardRows } = await import('../server/daily.ts')
after(() => {
  db.close()
  rmSync(dir, { recursive: true, force: true })
})
const at = Date.now() - 60000
const source = (i: number, handle: string, views: number, likes = 0, text = '本地中文样本') =>
  normalized({ id: String(850000 + i), at: at - 3000, handle, text, views, likes }, 'FxEmbed', at)
const works = [
  source(1, 'aiwriter', 900, 1, 'Claude 编程'),
  source(2, 'aiwriter', 100, 2, '大模型实测'),
  source(3, 'market', 800),
  source(4, 'visitor', 50000, 999),
  source(5, 'visitor', 1700, 1000),
  source(6, 'trend', 2300, 980),
  source(7, 'market', 870, 1050),
]
const receipt = {
  kind: 'hot',
  calls: 1,
  status: 'complete',
  finished: at,
  postIds: [works[5].id],
} as CollectionRun
const policy = { mode: 'auto' as const, ai: [], general: ['market'], excluded: [] }
test('跟踪作者全部主题、池外千赞、热门回执与扩展库分别计入，保留同一作者多条', () => {
  const g = buildAudience(policy, works, [receipt], [], at)
  assert.equal(g.role('AIWRITER'), 'ai')
  assert.equal(g.role('market'), 'all')
  assert.equal(g.role('visitor'), 'discovery')
  const scoped = g.select(works, 'all', true)
  assert.equal(scoped.length, 5)
  assert.equal(scoped.filter((p) => p.hotOnly).length, 1)
  assert.equal(works.filter((p) => p.hotOnly).length, 0)
  assert.equal(g.select(works, 'likes', true).length, 6)
  assert.equal(g.select(works, 'ai', true).length, 2)
  assert.equal(g.select(works, 'all', false).length, 4)
  assert.equal(g.select(works, 'expanded', true).length, 7)
  for (const change of [
    { finished: at + 1 },
    { finished: at - 8 * DAY },
    { status: 'failed' as const },
    { calls: 0 },
  ]) {
    assert.equal(buildAudience(policy, works, [{ ...receipt, ...change }], [], at).hot.size, 0)
  }
})
test('名单覆盖自动识别，禁用账号不进榜，网页、访客和工具只按同一指标排序', async () => {
  const u = createProfile('myself', '工作区')
  ingest({ posts: works }, 'FxEmbed')
  put('collectors', u.me.id, { recent: [receipt], feeds: {}, attempts: {}, rotation: {} })
  assert.throws(() => savePolicy({ ...policy, ai: ['MARKET'] }))
  assert.throws(() => savePolicy({ ...policy, mode: 'list', general: [] }))
  savePolicy(policy)
  const target = boardPage(at, '')
  assert.equal(target.liveBoard.searchOnly, 1)
  const { coverageFor } = await import('../server/feed/coverage.ts')
  const counts = coverageFor(at)
  assert.equal(counts.selected.posts, target.liveBoard.total)
  assert.equal(counts.ranking.posts, 7)
  assert.equal(counts.selected.hotOnly, 1)
  const status = (await queryTool(
    'get_data_status',
    {},
    workspace(u.me.id, { grok: false, email: false, video: false }, 'local'),
  )) as { public_feed: { ranking_24h: { posts: number }; expanded_24h: { posts: number } } }
  assert.equal(status.public_feed.ranking_24h.posts, 5)
  assert.equal(status.public_feed.expanded_24h.posts, 7)
  assert.deepEqual(
    target.posts.map((p) => p.views),
    [2300, 900, 870, 800, 100],
  )
  const state = workspace(u.me.id, { grok: false, email: false, video: false }, 'local')
  const tool = (await queryTool('get_post_ranking', {}, state)) as { items: { id: string }[] }
  assert.deepEqual(
    tool.items.map((p) => p.id),
    target.posts.map((p) => p.id),
  )
  assert.deepEqual(
    guestView('local', 'live-board').posts.map((p) => p.id),
    target.posts.map((p) => p.id),
  )
  assert.deepEqual(
    rankedAccounts(at).map((p) => p.person.handle),
    ['aiwriter'],
  )
  assert.equal(rankedAccounts(at, 'posts', '24h', 'all').length, 2)
  const { dateKey } = await import('../shared/types.ts')
  assert.equal(boardRows([], at, dateKey(at - 3000), false, 'all').length, 4)
  savePolicy({ mode: 'list', ai: ['market'], general: [], excluded: ['trend'] })
  assert.equal(boardPage(at, '').liveBoard.total, 2)
  assert.equal(boardPage(at, '?scope=expanded').liveBoard.total, 6)
  assert.equal(boardPage(at, '?scope=ai').liveBoard.total, 2)
})

test('定时保存实际先后次序与读数，在下一轮更新、名单切换后仍然可核对，不导出私人作品', async () => {
  const { recordCoverage, coverageFor } = await import('../server/feed/coverage.ts')
  const { get } = await import('../server/store.ts')
  const now = Date.now()
  savePolicy(policy)
  ingest({ posts: [source(8823, 'market', 999999)] }, '数据导入')
  recordCoverage(now)
  const head = coverageFor(now).samples[0]
  const read = () =>
    get<import('../shared/coverage.ts').LeaderSnapshot>('ranking-head', String(head.observed))!
  const saved = read()
  assert.equal(head.selected, saved.total)
  assert.equal(saved.method, 'public-index')
  assert.deepEqual(saved.comparisons.likes.ids.slice(0, 2), [works[5].id, works[4].id])
  assert.equal(saved.comparisons.expanded.total, 7)
  assert.equal(saved.comparisons.latest.total, saved.total)
  assert.equal(saved.top[0].id, works[5].id)
  assert.equal(saved.top[0].entry, 'search')
  assert.equal(saved.top[1].entry, 'tracked')
  assert.equal(saved.top[2].entry, 'tracked')
  assert.ok(saved.top.every((p) => p.source === 'FxEmbed' && !('text' in p)))
  savePolicy({ ...policy, excluded: ['trend'] })
  ingest({ posts: [{ ...works[5], views: 99999, fetched: now }] }, 'FxEmbed')
  recordCoverage(now + 16 * 60000)
  assert.deepEqual(read(), saved)
  assert.equal(coverageFor(now + 16 * 60000).samples.length, 2)
  assert.ok(!boardPage(now, '').posts.some((p) => p.handle === 'trend'))
})

test('目录只核实独立公开候选，观察时间、排除名单与过期决定资格，不改动千赞对照', async () => {
  const { directoryAt, rememberDirectory } = await import('../server/directoryEvidence.ts')
  const { directoryCandidates } = await import('../server/feed/directory.ts')
  assert.ok(directoryCandidates(at, new Set()).includes('visitor'))
  assert.ok(!directoryCandidates(at, new Set(['visitor'])).includes('visitor'))
  assert.ok(!directoryCandidates(at, new Set()).includes('market'))
  rememberDirectory(
    db,
    [
      { handle: 'VISITOR', track: 'ai' },
      { handle: 'visitor', track: null },
      { handle: 'bad!', track: null },
    ],
    at,
  )
  const map = directoryAt(db, at)
  assert.equal(map.size, 1)
  assert.equal(map.get('visitor')?.track, 'ai')
  assert.equal(directoryAt(db, at - 1).size, 0)
  assert.equal(directoryAt(db, at + 7 * DAY + 1).size, 0)
  assert.ok(!directoryCandidates(at, new Set()).includes('visitor'))
  const group = buildAudience(policy, works, [], [], at, map)
  assert.equal(group.role('visitor'), 'all')
  assert.equal(group.reason(works[3]), 'directory')
  assert.equal(group.select(works, 'all', false).length, 6)
  assert.equal(group.select(works, 'likes', true).length, 5)
  assert.equal(
    buildAudience({ ...policy, mode: 'list' }, works, [], [], at, map).role('visitor'),
    'discovery',
  )
  assert.equal(
    buildAudience({ ...policy, excluded: ['visitor'] }, works, [], [], at, map).role('visitor'),
    'excluded',
  )
  assert.equal(buildAudience(policy, works, [], [], at - 1, map).role('visitor'), 'discovery')
})
test('热搜用首个核验读数及其六小时复采，双来源用跟踪读数，未来观测和无回执标记不进入榜单', () => {
  const hour = 3600000
  const first = at - 9 * hour
  const history = [-1, 0, 1, 5, 6, 7, 9].map((t, i) => ({
    at: first + t * hour,
    views: 1000 + i * 200,
    likes: 1050 - i,
    source: 'FxEmbed',
  }))
  const post = { ...works[5], at: first - 2 * hour, history, views: 2200, likes: 1044, fetched: at }
  const seen = {
    ...receipt,
    started: first - hour,
    finished: first + 1,
    searchReadings: { [post.id]: first },
  }
  const early = buildAudience(policy, [post], [seen], [], first + 5 * hour)
  const before = early.select([post], 'all', true)[0]
  assert.deepEqual(
    [before.fetched, before.views, before.likes, before.history.length],
    [first, 1200, 1049, 2],
  )
  const g = buildAudience(policy, [post], [seen], [], at, new Map(), () => post)
  const row = g.select([{ ...post, history: history.slice(-1) }], 'all', true)[0]
  assert.equal(row.views, 1800)
  assert.equal(row.history.at(-1)?.at, first + 6 * hour)
  assert.equal(row.hotOnly, true)
  assert.equal(g.select([post], 'likes', true)[0].views, 2200)
  assert.equal(g.select([post], 'all', false).length, 0)
  const both = buildAudience(policy, [post], [seen], ['trend'], at)
  assert.equal(both.select([post], 'all', true)[0], post)
  assert.equal(both.reason(post), 'tracked')
  const raw = { ...post, hotOnly: true }
  assert.equal(buildAudience(policy, [], [], [], at).select([raw], 'all', true).length, 0)
  assert.equal(buildAudience(policy, [], [], ['trend'], at).select([raw], 'all', true).length, 0)
  assert.equal(
    buildAudience(policy, [], [{ ...seen, searchReadings: { [post.id]: at + 1 } }], [], at).hot.size,
    0,
  )
  assert.equal(post.history.length, 7)
})
test('同一跟踪作者可切换观测来源，检索命中不必然表示本次读数来自该检索', () => {
  const p = works[6]
  const proof = { ...receipt, postIds: [p.id], started: at - 2000, searchReadings: { [p.id]: at } }
  const group = buildAudience(policy, works, [proof], [], at + 1000)
  assert(group.hot.has(p.id))
  assert.equal(group.reason(p), 'tracked')
  assert(group.searchReading(p))
  const later = {
    ...p,
    views: 1111,
    fetched: at + 1000,
    history: [...p.history, { at: at + 1000, views: 1111, source: 'FxEmbed' }],
  }
  const selected = group.select([later], 'indexed', true)
  assert.equal(selected[0].views, 1111)
  assert.equal(group.reason(selected[0], 'indexed'), 'tracked')
  assert(!group.searchReading(selected[0]))
  assert(!buildAudience(policy, works, [{ ...proof, searchReadings: undefined }], [], at).searchReading(p))
})
