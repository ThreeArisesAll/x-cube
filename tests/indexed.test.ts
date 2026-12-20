import { after, test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DAY, HOUR } from '../shared/types.ts'
import { buildAudience, hotReading } from '../shared/audience.ts'
import { normalized } from '../server/ingest.ts'
import { indexAt, indexedCandidates } from '../server/feed/indexed.ts'
const dir = mkdtempSync(join(tmpdir(), 'indexed-board-'))
process.env.WORKSHOP_DATA = dir
const { db, ingest, get, put } = await import('../server/store.ts')
const { setFeed, feedPlan } = await import('../server/feed/roster.ts')
const { refreshIndex, leaderboardSample } = await import('../server/feed/coverage.ts')
const { savePolicy } = await import('../server/audience.ts')
const { boardPage } = await import('../server/liveBoard.ts')
const { alignedChecks, canAlign, trackObserved } = await import('../server/feed/revisit.ts')
const { reviewCandidates } = await import('../server/feed/directory.ts')
after(() => {
  db.close()
  rmSync(dir, { recursive: true, force: true })
})
const at = Math.floor(Date.now() / (2 * HOUR)) * 2 * HOUR - 2 * HOUR + 15 * 60000
const text = ['北京', '上海', '深圳', '杭州', '成都', '南京', '厦门', '武汉']
const make = (i: number) =>
  normalized(
    {
      id: String(17230000 + i),
      at: at - HOUR,
      fetched: at,
      handle: 'Guest' + i,
      views: 100000 + i,
      likes: 1050,
      text: text.slice(0, i).join(' '),
    },
    'FxEmbed',
    at,
  )
const posts = Array.from({ length: 8 }, (_, i) => make(i + 1))
const policy = { mode: 'auto' as const, ai: [], general: [], excluded: [] }
test('本地索引按可核实的单次快照分词，排除未来、过期、私有、回复和未过千赞的候选', () => {
  const extra = [
    { ...make(11), fetched: at + 100 },
    { ...make(12), at: at - DAY - 1 },
    { ...make(13), type: '回复' as const },
    { ...make(14), source: '数据导入' },
    { ...make(15), likes: 999 },
    { ...make(16), unavailableAt: at },
    { ...make(17), history: [{ at: at - 3 * HOUR, views: 9000, likes: 1200, source: 'FxEmbed' }] },
  ]
  const data = indexedCandidates([...posts, ...extra, posts[1]], at)
  assert.equal(data.candidates, 8)
  assert.equal(data.threshold, 6)
  assert.deepEqual(
    data.hits.map((r) => r.id),
    posts.slice(-3).map((p) => p.id),
  )
  const index = new Map(data.hits.map((r) => [r.id, r]))
  const group = buildAudience(policy, posts, [], [], at, undefined, undefined, index)
  assert.equal(group.select(posts, 'all', true).length, 0)
  assert.equal(group.select(posts, 'indexed', true).length, 3)
  assert.equal(group.select(posts, 'indexed', false).length, 0)
  assert.equal(group.select(posts, 'indexed', true, 'clock').length, 0)
  assert.equal(group.select(posts, 'indexed', true, 'text').length, 3)
  assert.equal(group.hot.size, 0)
  assert.equal(
    buildAudience(
      { ...policy, excluded: ['guest8'] },
      posts,
      [],
      [],
      at,
      undefined,
      undefined,
      index,
    ).select(posts, 'indexed', true).length,
    2,
  )
})
test('按两小时独立定格，不回写历史，不把本地命中报告成 X 搜索', () => {
  ingest({ posts }, 'FxEmbed')
  savePolicy(policy)
  setFeed({ enabled: true })
  const run = refreshIndex(at)
  assert.equal(run?.hits.length, 3)
  assert.equal(refreshIndex(at + HOUR), undefined)
  assert.equal(indexAt(db, at - 1).size, 0)
  assert.equal(indexAt(db, at).size, 3)
  assert.equal(indexAt(db, at + 7 * DAY + 1).size, 0)
  assert.equal(boardPage(at, '?scope=all').liveBoard.total, 0)
  assert.equal(boardPage(at, '').liveBoard.total, 3)
  const view = boardPage(at, '?scope=indexed')
  assert.equal(view.liveBoard.indexedOnly, 3)
  assert.equal(view.liveBoard.searchOnly, 0)
  assert.equal(view.liveBoard.basis[posts.at(-1)!.id].kind, 'index')
  const head = leaderboardSample(at, at + 1)
  assert.deepEqual(
    head.comparisons.indexed.ids,
    head.top.map((p) => p.id),
  )
  assert.equal(head.comparisons.clock.total, 0)
  assert.equal(head.comparisons.text.total, 3)
  assert.equal(head.total, 3)
  assert.equal(head.strictTop!.length, 0)
  assert.equal(head.comparisons.strict.total, 0)
})
test('真实搜索再次命中时采用实际读数，跨六小时复采以同一起点计时，迟到不会累积', () => {
  const history = [0, 7, 12, 13].map((h) => ({
    at: at + h * HOUR,
    views: 1000 + h,
    source: 'FxEmbed',
    likes: 1003,
  }))
  const p = { ...posts[0], history, views: 1013, fetched: history.at(-1)!.at }
  assert.equal(hotReading(p, at, at + 12 * HOUR, true)?.views, 1012)
  assert.equal(hotReading(p, at, at + 12 * HOUR, false)?.views, 1007)
  assert.equal(hotReading(p, at, at + 11 * HOUR, true, at + 12 * HOUR)?.views, 1007)
  const early = { ...p, history: [history[0], { ...history[1], at: at + 2 * HOUR }, history[3]] }
  assert.equal(hotReading(early, at, at + 2 * HOUR, true, at + 2 * HOUR)?.views, 1007)
})
test('目录单一证据的实验只改变作者资格，真实跟踪、独立搜索与指定名单优先', () => {
  const h = 'ClipUser'
  const rows = Array.from({ length: 10 }, (_, i) => ({
    ...make(100 + i),
    handle: h,
    form: '视频' as const,
  }))
  const evidence = new Map([[h.toLowerCase(), { at, track: null }]])
  const group = buildAudience(policy, rows, [], [], at, evidence)
  assert(group.member(h))
  assert(!group.member(h, 'indexed'))
  assert.equal(group.select(rows, 'indexed', true, 'text').length, 10)
  assert.equal(group.select(rows, 'indexed', true, 'roster').length, 0)
  assert(
    buildAudience(policy, [...rows, { ...rows[0], type: '引用' }], [], [], at, evidence).member(
      h,
      'indexed',
    ),
  )
  assert(buildAudience(policy, rows, [], [h], at, evidence).member(h, 'indexed'))
})
test('整点候选复查保留至少四十分钟间隔，不跳过失败退避，不与同批时间线重复', () => {
  const t = at - 15 * 60000 + HOUR + 3 * 60000
  const p = posts.at(-1)!
  assert(canAlign(p, t, t))
  assert(!canAlign({ ...p, hotOnly: true }, t, t))
  assert(!canAlign(p, t - 9 * 60000, t))
  trackObserved(
    posts.map((r) => r.id),
    at,
  )
  const delayed = posts[6].id
  db.prepare('UPDATE post_checks SET failures=1,due=? WHERE id=?').run(t + HOUR, delayed)
  const pick = alignedChecks(t, 20, new Set([p.id]))
  assert.equal(pick.length, 4)
  assert(pick.every((v) => v.id !== p.id && v.id !== delayed))
  const restored = pick[0].id
  const ticket = db.prepare('SELECT due,failures FROM post_checks WHERE id=?')
  const prior = ticket.get(restored)
  put('post-absence', restored, { code: 404, at: at - 60000 })
  assert(!alignedChecks(t, 20, new Set([p.id])).some((job) => job.id === restored))
  assert.deepEqual(ticket.get(restored), prior)
  put('post-absence', restored, { code: 404, at: t - 2 * DAY })
  assert(alignedChecks(t, 20, new Set([p.id])).some((job) => job.id === restored))
  assert.equal(alignedChecks(t - 100, 20).length, 0)
  assert.equal(alignedChecks(t + 10 * 60000, 20).length, 0)
  assert.equal(alignedChecks(t, 3).length, 0)
})
test('目录补查按本地公开候选自动选人，记录正面证据和未命中，保障每小时去重', async (t) => {
  const old = feedPlan()
  setFeed({ enabled: false })
  assert.equal(await reviewCandidates(new AbortController().signal), undefined)
  setFeed({ ...old, enabled: true })
  const seen = new Set<string>()
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    const handle = String(url).split('/').pop()!
    seen.add(handle)
    return handle === 'guest8'
      ? Response.json({ account: { handle, track: 'ai' } })
      : new Response('', { status: 404 })
  })
  const prior = Object.fromEntries(posts.slice(0, 6).map((p) => [p.handle.toLowerCase(), Date.now()]))
  put('meta', 'directory-checked', prior)
  const observed = await reviewCandidates(new AbortController().signal)
  assert.equal(seen.size, 2)
  assert.equal(observed?.members, 1)
  assert.equal(observed?.checked, 2)
  assert.equal(await reviewCandidates(new AbortController().signal), undefined)
  assert.equal(Object.keys(get('meta', 'directory-checked')!).length, 8)
})

test('新用户名已在同一数字账号上取得数据后，停止自动轮巡旧名，同名字母或数据暂缺不足以改动名单', async () => {
  const { seedAuthor, retiredHandles } = await import('../server/feed/roster.ts')
  seedAuthor('Retired', '1234501', null, '验证', 60, at)
  seedAuthor('Changed', '1234501', null, '验证', 60, at)
  seedAuthor('Other', '1234502', null, '验证', 60, at)
  db.prepare('UPDATE feed_authors SET succeeded=?').run(at - 3600000)
  assert(!retiredHandles().has('retired'))
  db.prepare("UPDATE feed_authors SET succeeded=?,active=1 WHERE handle='Changed'").run(at)
  assert.deepEqual([...retiredHandles()], ['retired'])
  db.prepare("UPDATE feed_authors SET active=1 WHERE handle='Retired'").run()
  assert(!retiredHandles().has('retired'))
})
test('单条诊断显示当时的名次和依据，明确区分未入百名、无记录和本地索引入选', async () => {
  const { postHistory } = await import('../server/postHistory.ts')
  const stored = leaderboardSample(at, at + 5)
  put('ranking-head', String(at + 5), stored)
  const r = postHistory(posts.at(-1)!, at + 6)
  assert.equal(r.current.why, '作者或单帖证据不足')
  assert.equal(r.experimental?.why, '本地检索候选')
  assert.equal(r.history[0].trial, 1)
  assert.equal(r.history[0].views, undefined)
  assert.equal(r.history[0].trialViews, posts.at(-1)!.views)
  assert.equal(r.history[0].trialObserved, at)
  assert.equal(r.history[0].rank, null)
  assert.equal(r.history[0].broad, 1)
  assert.equal(r.lastSearch, undefined)
  assert.equal(r.local?.terms, 8)
  assert.equal(postHistory(posts.at(-1)!, at + 1).history.length, 0)
  assert.equal(postHistory({ ...posts.at(-1)!, source: '数据导入' }, at + 6).history.length, 0)
})
test('持续拥堵时保留首次读取与最早发现的名额，观察名单优先，失败或已领取的作者不会插队', async () => {
  const { seedAuthor, dueAuthors } = await import('../server/feed/roster.ts')
  db.exec('BEGIN')
  try {
    const time = Date.now()
    db.exec('DELETE FROM feed_authors')
    for (let i = 0; i < 60; i++)
      seedAuthor('Returning' + i, String(30000 + i), null, '测试', 80, time - DAY)
    db.prepare('UPDATE feed_authors SET due=?,checked=?').run(time - 10 * 60000, time - HOUR)
    for (let i = 0; i < 20; i++)
      seedAuthor('Fresh' + i, String(40000 + i), null, '测试', 40 + i, time - HOUR + i)
    seedAuthor('Earliest', '50001', null, '测试', 5, time - 2 * DAY)
    seedAuthor('Paused', '50002', null, '测试', 95, time - 2 * DAY)
    db.prepare("UPDATE feed_authors SET due=?,failures=2 WHERE handle='Paused'").run(time + HOUR)
    seedAuthor('Observer', '50003', null, '测试', 1000, time)
    const a = dueAuthors(time, 36, 4)
    assert.equal(a.length, 36)
    assert.equal(a[0].handle, 'Observer')
    assert.equal(a.filter((t) => t.checked === 0 && t.priority < 1000).length, 4)
    assert(a.some((t) => t.handle === 'Earliest'))
    assert(a.some((t) => t.handle === 'Fresh19'))
    assert(!a.some((t) => t.handle === 'Paused'))
    const b = dueAuthors(time, 18, 0)
    assert(b.every((t) => t.checked > 0 && !a.some((p) => p.handle === t.handle)))
  } finally {
    db.exec('ROLLBACK')
  }
})
