import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { DAY, HOUR } from '../shared/types.ts'
import { parseTimeline, resolveIdentity } from '../server/feed/parse.ts'
import { timelinePath, FeedError } from '../server/feed/http.ts'
import { scanAuthor } from '../server/feed/reader.ts'
import type { Target } from '../server/feed/roster.ts'
import { rankPosts } from '../shared/analytics.ts'
const dir = mkdtempSync(join(tmpdir(), 'xw-feed-'))
process.env.WORKSHOP_DATA = dir
const { all, createProfile, get, revision } = await import('../server/store.ts')
const { commitPages, seedAuthor, dueAuthors, feedPlan, releaseTargets } =
  await import('../server/feed/roster.ts')
const { backoff, acquireLease, releaseLease } = await import('../server/feed/worker.ts')
const { directoryRows } = await import('../server/feed/directory.ts')
const { coverageFor } = await import('../server/feed/coverage.ts')
after(() => rmSync(dir, { recursive: true, force: true }))
const now = Date.now() - 2 * HOUR
const who = { id: '123456789', handle: 'FakeTest' }
const target: Target = {
  userId: who.id,
  handle: who.handle,
  proof: null,
  priority: 60,
  checked: 0,
  due: 0,
  latest: 0,
  succeeded: 0,
  failures: 0,
  active: 0,
  volume: 0,
}
const author = {
  id: who.id,
  screen_name: who.handle,
  protected: false,
  followers: 10000,
  following: 6,
  statuses: 340,
  name: '本机测试',
}
function post(num: number, age = 1) {
  const at = now - age * HOUR - num
  const id = String(((BigInt(at) - 1288834974657n) << 22n) + 87n)
  return {
    type: 'status',
    id,
    url: 'https://x.com/' + who.handle + '/status/' + id,
    provider: 'twitter',
    author,
    lang: 'zh',
    text: '公开时间线测试 ' + num,
    raw_text: { facets: [{ type: 'mention', original: 'Example', id: '15' }] },
    created_at: new Date(at).toUTCString(),
    created_timestamp: Math.floor(at / 1000),
    views: 800 + num,
    likes: 0,
    bookmarks: 2,
    replies: 12,
    quotes: 0,
    reposts: 1,
    replying_to: null,
    reposted_by: null,
  }
}
test('只认可可核对的公开作者与原帖，数字 ID 保持字符串精度', () => {
  const p = post(1)
  assert.deepEqual(resolveIdentity({ code: 200, status: p }, p.id, 'faketest', now), who)
  assert.throws(() => resolveIdentity({ code: 200, status: p }, p.id, 'someone', now))
  assert.throws(() =>
    resolveIdentity(
      { code: 200, status: { ...p, author: { ...author, protected: true } } },
      p.id,
      who.handle,
    ),
  )
  assert.match(timelinePath(who.id, 'a+b'), /with_replies=1&cursor=a%2Bb/)
  assert.throws(() => timelinePath('../unknown'))
  assert.deepEqual(
    directoryRows(
      {
        rows: [
          { url: p.url, account: { handle: who.handle }, id: p.id, created_at: p.created_at },
          { url: p.url, account: { handle: 'wrong' }, id: p.id, created_at: p.created_at },
        ],
      },
      now,
    ),
    [{ handle: who.handle, id: p.id }],
  )
})
test('分开统计原帖、引用、其他作者、回复、转帖、非中文、过期、重复和无效记录', () => {
  const p = post(1)
  const page = parseTimeline(
    {
      code: 200,
      results: [
        p,
        {
          ...post(2),
          quote: {
            ...post(44),
            url: 'https://x.com/Example2/status/' + post(44).id,
            author: { ...author, id: '18', screen_name: 'Example2' },
          },
        },
        { ...post(3), replying_to: { screen_name: 'test' } },
        { ...post(4), reposted_by: { screen_name: 'test' } },
        { ...post(5), lang: 'en', text: 'This is an English post.' },
        post(6, 25),
        p,
        { ...post(7), author: { ...author, id: '20' } },
        { ...post(8), created_timestamp: 10000 },
        { ...post(9), author: { ...author, protected: true } },
        { ...post(10), url: 'https://other.test/abc' },
        { ...post(11), article: { title: '测试长文标题', preview_text: '文章摘要' }, views: null },
      ],
    },
    who,
    now,
  )
  assert.deepEqual(page.drop, { language: 1, replies: 1, reposts: 1, context: 1, outside: 1, duplicate: 1 })
  assert.equal(page.invalid, 3)
  assert.equal(page.posts.length, 3)
  assert.deepEqual(
    page.posts.map((p) => p.type),
    ['原创', '引用', '原创'],
  )
  assert.deepEqual(page.posts[1].quoted, { handle: 'Example2', id: post(44).id })
  assert.equal(page.posts[2].form, '长文')
  assert.equal(page.posts[2].views, null)
  assert.equal(page.posts[0].likes, 0)
  assert.equal(
    page.rows,
    page.posts.length + Object.values(page.drop).reduce((a, b) => a + b, 0) + page.invalid,
  )
  assert.deepEqual(page.peers.map((p) => p.id).sort(), ['15', '18'])
})
test('重复游标停止，分页重合只收一次，429 保留第一页并执行冷却', async () => {
  let calls = 0
  const scan = await scanAuthor(target, async () => {
    calls++
    return {
      code: 200,
      results: calls === 1 ? [post(1)] : [post(1), post(2, 4)],
      cursor: { bottom: 'repeated' },
    }
  })
  assert.equal(calls, 2)
  assert.equal(scan.page?.posts.length, 2)
  assert.equal(scan.page?.drop.duplicate, 1)
  const stop = await scanAuthor(target, async (u) => {
    if (u.includes('cursor')) throw new FeedError(429, 'rate', now + HOUR)
    return { code: 200, results: [post(1)], cursor: { bottom: 'more' } }
  })
  assert.equal(stop.page?.posts.length, 1)
  assert.equal(backoff([stop], now).cooldown, now + HOUR)
  const failures = Array.from({ length: 6 }, () => ({ target, calls: 1, error: 'fail' }))
  assert.ok(backoff(failures, now).cooldown! > now)
})
test('跨进程单一租约，任务释放和提交后自动形成候选池，榜单和数据库一致', () => {
  createProfile(who.handle, 'Test')
  assert.equal(feedPlan().enabled, false)
  assert.equal(acquireLease('a', now), true)
  assert.equal(acquireLease('b', now), false)
  releaseLease('b')
  assert.equal(acquireLease('b', now), false)
  releaseLease('a')
  assert.equal(acquireLease('b', now), true)
  seedAuthor(who.handle, who.id, null, 'test', 60, now)
  const jobs = dueAuthors(now, 8)
  assert.equal(jobs.length, 1)
  assert.equal(dueAuthors(now, 8).length, 0)
  releaseTargets(jobs)
  const item = dueAuthors(now, 8)[0]
  const page = parseTimeline({ code: 200, results: [post(1), post(2), post(3)] }, who, now)
  const before = revision()
  const result = commitPages([{ target: item, calls: 1, page, account: who }], now - 500, now)
  assert.equal(result.added, 3)
  assert.equal(result.discovered, 1)
  assert.equal(revision(), before + 1)
  const coverage = coverageFor(now)
  assert.equal(coverage.ranking.posts, rankPosts(all('post'), get<number>('meta', 'dataAt')!).length)
  assert.equal(coverage.ranking.posts, 3)
  assert.equal(coverage.ranking.native, 3)
  assert.equal(coverage.roster.checked, 1)
  assert.equal(coverage.roster.pending, 1)
  assert.equal(dueAuthors(now + 60000, 8, false).length, 0)
  assert.equal(dueAuthors(now + HOUR, 8, false).length, 1)
  const next = parseTimeline({ code: 200, results: [{ ...post(1), views: 1000 }] }, who, now + HOUR)
  const refreshed = commitPages([{ target: item, calls: 1, page: next }], now + HOUR - 500, now + HOUR)
  assert.equal(refreshed.added, 0)
  assert.equal(refreshed.updated, 1)
  assert.equal(coverageFor(now + HOUR).ranking.measured, 1)
  assert.equal(coverageFor(now + DAY + HOUR + 1).lastDay.calls, 0)
})

test('高频作者分段续读，前后窗口相接后停止翻页，保留新一轮快照', async () => {
  const seen: string[] = []
  const read = async (url: string) => {
    seen.push(url)
    return {
      code: 200,
      results: [post(100 + seen.length, seen.length * 3)],
      cursor: { bottom: 'next' + seen.length },
    }
  }
  const a = await scanAuthor(target, read)
  assert.equal(a.depth?.cursor, 'next4')
  assert.equal(a.depth?.pages, 4)
  assert.equal(a.depth?.incomplete, true)
  const b = await scanAuthor(
    {
      ...target,
      cursor: a.depth!.cursor,
      oldest: a.depth!.oldest,
      newest: a.depth!.newest,
      pages: 4,
      scanned: Date.now(),
    },
    read,
  )
  assert.match(seen[4], /cursor=next4/)
  assert.equal(b.depth?.pages, 7)
  const c = await scanAuthor(
    {
      ...target,
      cursor: b.depth!.cursor,
      oldest: b.depth!.oldest,
      newest: b.depth!.newest,
      pages: 7,
      scanned: Date.now(),
    },
    read,
  )
  assert.equal(c.depth?.incomplete, false)
  assert.equal(c.depth?.cursor, undefined)
  assert.equal(c.page?.posts.length, 0)
})
test('热门搜索只接受在公开原帖中验证过的千赞中文作品，未核实数字不会进入排行', async () => {
  const { verifyReferences } = await import('../server/feed/references.ts')
  const rows = [post(11), post(12), post(13)]
  const items = rows.map((p) => [p.url, new Date(p.created_timestamp * 1000).toISOString(), '摘要', '原创'])
  const result = await verifyReferences(
    items,
    { kind: 'hot', from: now - DAY, to: now, handles: [] },
    async (path) => {
      const p = rows.find((p) => path.endsWith(p.id))!
      return {
        code: 200,
        status: { ...p, likes: p === rows[1] ? 999 : 1000, replying_to: p === rows[2] ? {} : null },
      }
    },
  )
  assert.equal(result.posts.length, 1)
  assert.equal(result.posts[0].hotOnly, true)
  assert.equal(result.posts[0].source, 'FxEmbed')
  assert.equal(result.posts[0].id, rows[0].id)
  assert.equal(result.rejected, 2)
})

test('完整榜单计数与前 100 名相互独立，筛选、窗口与后续增量和全量计算相同', async () => {
  const { liveBoard } = await import('../server/liveBoard.ts')
  const { ingest, snapshotFor } = await import('../server/store.ts')
  const owner = all<import('../server/store.ts').UserData>('user')[0]
  const fresh = Date.now() - 5000
  const make = (i: number, views: number) => ({
    id: String(500000 + i),
    handle: 'testonly' + (i % 12),
    text: '中文测试 ' + (i % 2 ? '产品' : '实测'),
    at: fresh - 240000 * i,
    views,
    fetched: fresh,
    likes: i * 5,
    bookmarks: 4,
  })
  ingest({ posts: Array.from({ length: 280 }, (_, i) => make(i, i * 40)) }, '测试')
  const state = () =>
    snapshotFor(owner.me.id, { grok: false, email: false, video: false }, 'http://localhost')
  for (const qs of [
    '?window=24h',
    '?window=1h',
    '?window=6h&sort=likes',
    '?q=产品',
    '?window=7d&sort=bookmarks',
  ]) {
    const full = state()
    const rows = rankPosts(full.posts, full.dataAt, Object.fromEntries(new URLSearchParams(qs)))
    const page = liveBoard(owner.me.id, full.providers, full.origin, qs)
    assert.equal(page.liveBoard!.total, rows.length)
    assert.deepEqual(
      page.posts.map((p) => p.id),
      rows.slice(0, 100).map((p) => p.id),
    )
  }
  ingest({ posts: [make(99, 1000000)] }, '测试')
  const w = state(),
    page = liveBoard(owner.me.id, w.providers, w.origin, '')
  assert.equal(page.posts[0].id, '500099')
  assert.equal(page.posts.length, 100)
  assert.ok(page.liveBoard!.total > 100)
})

test('较旧对话夹在第一页时，第二页即使时间不前移也要继续，完全重复的编号才停止', async () => {
  const pages = [
    [post(1, 1), { ...post(2, 6), replying_to: { screen_name: 'a' } }],
    [{ ...post(3, 2), replying_to: { screen_name: 'b' } }],
    [post(4, 8)],
    [post(4, 8)],
  ]
  let n = 0
  const record = await scanAuthor(target, async () => ({
    code: 200,
    results: pages[n++],
    cursor: { bottom: 'cursor' + n },
  }))
  assert.equal(record.calls, 4)
  assert.equal(record.depth?.repeated, true)
  assert.equal(record.depth?.cursor, undefined)
  assert.equal(record.page?.posts.length, 2)
  assert.equal(record.page?.drop.replies, 2)
  assert.equal(record.page?.drop.duplicate, 1)
})

test('单帖队列让时间线先更新，之后只回访缺口，成功时增加一次快照', async () => {
  const { trackObserved, dueChecks, checkStats, runChecks } = await import('../server/feed/revisit.ts')
  const { ingest } = await import('../server/store.ts')
  const p = post(701, 1)
  const first = parseTimeline({ code: 200, results: [p] }, who, now)
  ingest({ posts: first.posts }, 'FxEmbed')
  trackObserved([p.id], now)
  assert.equal(
    dueChecks(now + HOUR, 100).some((r) => r.id === p.id),
    false,
  )
  const jobs = dueChecks(now + HOUR + 10 * 60000, 100).filter((j) => j.id === p.id)
  assert.equal(jobs.length, 1)
  const signal = new AbortController().signal
  let calls = 0
  const query = async () => {
    calls++
    return { code: 200, status: { ...p, views: 2222 } }
  }
  await runChecks(jobs, signal, query)
  const old = get<import('../shared/types.ts').Post>('post', p.id)!
  assert.equal(old.views, 2222)
  assert.equal(old.history.length, 2)
  await runChecks(jobs, signal, query)
  assert.equal(calls, 1)
  assert.equal(checkStats(Date.now()).measured, 1)
  assert.equal(get<import('../shared/types.ts').Post>('post', p.id)?.history.length, 2)
})

test('观察账号无帖子时独立获取身份，移出名单后不保留优先级，公共作者仍按公共计划运行', async () => {
  const { syncWatchlist, trackedTimes } = await import('../server/feed/roster.ts')
  const { user, save, db } = await import('../server/store.ts')
  const u = user(all<import('../server/store.ts').UserData>('user')[0].me.id)
  u.watched = ['OnlyWatch', 'PublicName']
  save(u)
  seedAuthor('PublicName', '10101', null, '其他公开来源', 12, now)
  syncWatchlist()
  const watched = trackedTimes(u.watched)
  assert.equal(watched.length, 2)
  const task = db.prepare('select * from feed_authors where handle=?').get('OnlyWatch') as unknown as Target
  const source = post(610)
  const proof = {
    ...source,
    url: 'https://x.com/OnlyWatch/status/' + source.id,
    author: { ...author, screen_name: 'OnlyWatch', id: '676567' },
  }
  const r = await scanAuthor(
    task,
    async (path) => {
      if (path === '/2/status/' + proof.id) return { code: 200, status: proof }
      assert.match(path, /^\/2\/profile\/id:676567\/statuses/)
      return { code: 200, results: [proof] }
    },
    undefined,
    async (handle) => (handle === 'onlywatch' ? proof.id : undefined),
  )
  assert.equal(r.account?.id, '676567')
  assert.equal(r.calls, 2)
  u.watched = []
  save(u)
  syncWatchlist()
  assert.deepEqual(trackedTimes(['OnlyWatch', 'PublicName']), [])
  assert.equal(db.prepare("select * from feed_authors where handle='OnlyWatch'").get(), undefined)
  assert.ok(db.prepare("select * from feed_authors where handle='PublicName'").get())
})

test('会话中其他作者的高互动原帖只作排期线索，不直接进入已核实名单', () => {
  const original = post(881)
  const other = {
    ...original,
    url: 'https://x.com/publicother/status/' + original.id,
    author: { ...author, screen_name: 'publicother', id: '87654' },
    likes: 1020,
  }
  const page = parseTimeline({ code: 200, results: [post(882), other] }, who, now)
  assert.equal(page.drop.context, 1)
  assert.equal(page.posts.length, 1)
  assert.equal(page.peers.find((x) => x.id === '87654')?.strength, 95)
})

test('翻页带出的成熟作品独立回补，按发布时间进入基线，不增加24小时新增，重复读取不重复记账', async () => {
  const { baselines } = await import('../shared/analytics.ts')
  const rows = Array.from({ length: 10 }, (_, i) => post(20001 + i, 36 + i))
  const page = await scanAuthor(target, async () => ({
    code: 200,
    results: [
      ...rows,
      post(19999),
      post(22001, 31 * 24),
      { ...post(22002, 30), replying_to: { id: '9' } },
      { ...post(22003, 40), views: null },
      { ...post(22004, 48), author: { ...author, protected: true } },
    ],
  }))
  assert.equal(page.page!.earlier.length, 10)
  assert.equal(page.page!.posts.length, 1)
  const at = Date.now()
  const a = commitPages([page], at - 100, at)
  assert.equal(a.backfilled, 10)
  assert.equal(a.added, 1)
  assert.equal(a.updated, 0)
  assert.equal(feedPlan().historyAdded, 10)
  assert.equal(baselines(all('post'), at).get(who.handle.toLowerCase()), 20805.5)
  const b = commitPages([page], at, at + 500)
  assert.equal(b.backfilled, 0)
  assert.equal(feedPlan().historyAdded, 10)
  assert.equal(b.added, 0)
  assert.equal(coverageFor().recent[1].added, 1)
})

test('后来的检索摘录保留原帖的类型、内容和真实发布时间，数据包恢复不补造浏览快照', async () => {
  const { normalized, mergePost } = await import('../server/ingest.ts')
  const p = parseTimeline({ code: 200, results: [post(902)] }, who, now).posts[0]
  const search = normalized(
    {
      ...p,
      fetched: now + HOUR,
      views: null,
      likes: 50,
      history: [],
      text: '检索返回的一段更长的标题和改写的中文摘要，不可以覆盖原始正文',
      type: '回复',
      region: 'overseas',
      form: '视频',
    },
    'X Search',
    now + HOUR,
  )
  for (const merged of [mergePost(p, search), mergePost(search, p)]) {
    assert.equal(merged.type, p.type)
    assert.equal(merged.text, p.text)
    assert.equal(merged.form, p.form)
    assert.equal(merged.source, p.source)
    assert.equal(merged.region, p.region)
    assert.equal(merged.likes, 50)
    assert.equal(merged.views, p.views)
    assert.equal(normalized(merged, '数据导入', now + HOUR).history.length, 1)
  }
})

test('自动队列只读取作者指标索引，结果与全量回算一致，启用时间线后按来源分工复采', async () => {
  const { authorPool, searchRevisits } = await import('../server/pool.ts')
  const { baselines } = await import('../shared/analytics.ts')
  const { ingest, postsSince } = await import('../server/store.ts')
  const at = Date.now() - 500
  const make = (i: number) => ({
    id: String(3300000 + i),
    handle: i % 2 ? 'IndexName' : 'indexname',
    views: i ? i * 500 : null,
    text: '字段索引测试',
    bookmarks: i * 3,
    at: at - (i + 1) * DAY,
  })
  ingest(
    {
      posts: [
        ...Array.from({ length: 12 }, (_, i) => make(i)),
        { ...make(13), hotOnly: true },
        { ...make(14), region: 'overseas' },
        { ...make(15), type: '回复' },
        { ...make(31), at: at - 31 * DAY },
      ],
    },
    'X Search',
  )
  const { ranked, baselines: med } = authorPool(at)
  assert.deepEqual(med, baselines(postsSince(at - 30 * DAY), at))
  const authors = ranked.filter((x) => x.handle.toLowerCase() === 'indexname')
  assert.equal(authors.length, 1)
  assert.equal(authors[0].count, 11)
  const external = searchRevisits(at - 7 * DAY, true)
  const full = searchRevisits(at - 7 * DAY, false)
  assert.ok(external.length < full.length)
  assert.deepEqual(
    new Set(external.map((p) => p.id)),
    new Set(full.filter((p) => p.source !== 'FxEmbed').map((p) => p.id)),
  )
})

test('覆盖记录使用实际榜单截止时间，间隔不足或没有新数据时不会写出重复观测', async () => {
  const { recordCoverage } = await import('../server/feed/coverage.ts')
  const { ingest } = await import('../server/store.ts')
  const t = Date.now()
  recordCoverage(t)
  const head = coverageFor(t).samples[0]
  assert.equal(head.posts, coverageFor(t).ranking.posts)
  recordCoverage(t + 16 * 60000)
  assert.equal(coverageFor(t + 16 * 60000).samples.length, 1)
  ingest(
    {
      posts: [
        { id: '92817282133', handle: 'AuditTest', at: t - 9000, fetched: t, text: '新观测记录', views: 20 },
      ],
    },
    '测试',
  )
  recordCoverage(t + 14 * 60000)
  assert.equal(coverageFor(t + 14 * 60000).samples.length, 1)
  recordCoverage(t + 16 * 60000)
  const next = coverageFor(t + 16 * 60000).samples
  assert.equal(next.length, 2)
  assert.equal(next[0].posts, head.posts + 1)
  assert.equal(next[1].at, head.at)
  assert.equal(coverageFor(t + DAY + 1).samples.length, 1)
})

test('翻到榜单尾部仍是全局名次，保持相同排序和筛选，越界输入安全收敛', async () => {
  const { liveBoard } = await import('../server/liveBoard.ts')
  const { snapshotFor } = await import('../server/store.ts')
  const id = all<import('../server/store.ts').UserData>('user')[0].me.id
  const state = snapshotFor(id, { grok: false, email: false, video: false }, 'http://localhost')
  for (const [query, sort] of [
    ['', 'views'],
    ['?q=中文&sort=bookmarks&', 'bookmarks'],
  ]) {
    const rows = rankPosts(state.posts, state.dataAt, { sort, q: query ? '中文' : '' })
    const load = (n: string) => liveBoard(id, state.providers, state.origin, query + 'start=' + n)
    const part = load('133')
    assert.equal(part.liveBoard!.offset, 132)
    assert.deepEqual(
      part.posts.map((p) => p.id),
      rows.slice(132, 232).map((p) => p.id),
    )
    assert.equal(part.liveBoard!.total, rows.length)
    assert.equal(load('0').liveBoard!.offset, 0)
    assert.deepEqual(
      load('500000').posts.map((p) => p.id),
      [rows.at(-1)!.id],
    )
    assert.equal(load('-15').liveBoard!.offset, 0)
    assert.equal(load('2.12').liveBoard!.offset, 0)
  }
})
test('复采晚于计划超过两分钟时先追赶进度，新加入的观察账号仍然优先', async () => {
  const { db } = await import('../server/store.ts')
  const at = Date.now()
  for (let i = 0; i < 8; i++) seedAuthor('Lag' + i, String(i + 300), null, '公开测试', 25, at)
  db.prepare("UPDATE feed_authors SET due=?,checked=? WHERE handle LIKE 'Lag%'").run(
    at - 3 * 60000,
    at - HOUR,
  )
  seedAuthor('MoreAuthors', '111', null, '公开测试', 99, at)
  seedAuthor('ManualWatch', '112', null, '观察测试', 1000, at)
  const picks = dueAuthors(at, 6)
  assert.ok(picks.some((x) => x.handle === 'ManualWatch'))
  assert.ok(picks.every((x) => x.priority === 1000 || x.due > 0))
})

test('观察账号的外文、回复和粉丝快照保留在个人视图，不能抬高中文榜单数字', async () => {
  const { activate, syncWatchlist, requestTimeline } = await import('../server/feed/roster.ts')
  const { db, user, save } = await import('../server/store.ts')
  const u = user(all<import('../server/store.ts').UserData>('user')[0].me.id)
  const us = 'TrialWatch'
  u.watched = [us]
  save(u)
  assert.throws(() => requestTimeline(u.me.id, us), /开启/)
  activate(true)
  assert.throws(() => requestTimeline(u.me.id, 'OtherUser'), /观察名单/)
  syncWatchlist()
  const metrics = () => coverageFor().ranking
  const before = metrics()
  const rows = [post(8123), post(8222)].map((p, i) => ({
    ...p,
    author: { ...author, id: '613713', screen_name: us },
    url: 'https://x.com/' + us + '/status/' + p.id,
    text: i ? 'This is a personal timeline entry' : '这是一条回复',
    lang: i ? 'en' : 'zh',
    replying_to: i ? null : { screen_name: 'someone' },
  }))
  syncWatchlist({ handle: us, id: rows[1].id })
  const job = db.prepare('select * from feed_authors where handle=?').get(us) as unknown as Target
  assert.equal(job.proof, rows[1].id)
  const page = await scanAuthor(job, async (path) =>
    path.startsWith('/2/status/') ? { code: 200, status: rows[1] } : { code: 200, results: rows },
  )
  assert.equal(page.page?.accountPosts.length, 2)
  assert.equal(page.page?.posts.length, 0)
  const receipt = commitPages([page], Date.now() - 200)
  assert.equal(receipt.added, 0)
  assert.equal(receipt.updated, 0)
  assert.equal(get<import('../shared/types.ts').Post>('post', rows[0].id)?.type, '回复')
  assert.equal(get<import('../shared/types.ts').Post>('post', rows[1].id)?.region, 'overseas')
  assert.equal(
    get<import('../shared/types.ts').Person>('person', us.toLowerCase())?.history.at(-1)?.followers,
    author.followers,
  )
  assert.equal(metrics().posts, before.posts)
  assert.throws(() => requestTimeline(u.me.id, us), /刚刚/)
  requestTimeline(u.me.id, us, Date.now() + 65000)
  assert.equal(db.prepare('select due from feed_authors where handle=?').get(us)?.due, 0)
})

test('按游标补各语种成熟原创和引用，满 10 条后停止翻页，实时榜单不增加', async () => {
  const { earlierJobs, readEarlier, historyStatus } = await import('../server/feed/history.ts')
  const { db } = await import('../server/store.ts')
  const h = 'Earliest',
    identity = { id: '990077', handle: h }
  const item = (num: number, hours: number) => {
    const p = post(num, hours)
    return {
      ...p,
      url: 'https://x.com/' + h + '/status/' + p.id,
      author: { ...author, id: identity.id, screen_name: h },
    }
  }
  const page = await scanAuthor({ ...target, handle: h, userId: identity.id }, async () => ({
    code: 200,
    results: [item(9501, 1), item(9502, 26)],
    cursor: { bottom: 'older' },
  }))
  const at = Date.now()
  seedAuthor(h, identity.id, null, '历史测试', 50, at)
  commitPages([page], at - 300, at)
  const initial = coverageFor().ranking.posts
  const getJobs = (time: number) => earlierJobs(time).filter((t) => t.handle === h)
  const jobs = getJobs(at + 100)
  assert.equal(jobs.length, 1)
  const controller = new AbortController()
  const old = Array.from({ length: 9 }, (_, i) => item(9600 + i, 31 + i))
  await readEarlier(jobs, controller.signal, async (path) => {
    assert.match(path, /cursor=older/)
    return {
      code: 200,
      results: [
        ...old,
        old[0],
        item(9701, 1),
        { ...item(9702, 32), replying_to: { screen_name: 'a' } },
        item(9703, 31 * 24),
        { ...item(9704, 48), text: 'This is written entirely in English', lang: 'en' },
      ],
      cursor: { bottom: 'distant' },
    }
  })
  assert.equal(getJobs(at + 2 * HOUR).length, 0)
  assert.equal(db.prepare('SELECT added FROM feed_history WHERE handle=?').get(h)?.added, 10)
  assert.equal(coverageFor().ranking.posts, initial)
  assert.equal(historyStatus().added, 10)
  const { postsFor } = await import('../server/store.ts')
  const archived = postsFor([h])
  assert.deepEqual(
    archived.map((p) => p.id).sort(),
    [item(9501, 1), item(9502, 26), ...old, item(9704, 48)].map((p) => p.id).sort(),
  )
  assert.deepEqual(
    archived.filter((p) => p.region === 'overseas').map((p) => p.id),
    [item(9704, 48).id],
  )
})

test('历史补录遇到请求限制保留原游标并等到冷却结束，取消中的结果不写入', async () => {
  const { earlierJobs, readEarlier } = await import('../server/feed/history.ts')
  const { db } = await import('../server/store.ts')
  const h = 'HistoryPaused',
    id = '990088',
    p = post(9802, 28)
  const page = await scanAuthor({ ...target, handle: h, userId: id }, async () => ({
    code: 200,
    results: [
      { ...p, url: 'https://x.com/' + h + '/status/' + p.id, author: { ...author, id, screen_name: h } },
    ],
    cursor: { bottom: 'historyPause' },
  }))
  const at = Date.now()
  seedAuthor(h, id, null, '历史测试', 60, at)
  commitPages([page], at - 500, at)
  const jobs = earlierJobs(at + 100).filter((j) => j.handle === h)
  assert.equal(jobs.length, 1)
  const signal = new AbortController()
  const until = at + HOUR
  assert.equal(
    await readEarlier(jobs, signal.signal, async () => {
      throw new FeedError(429, '限流', until)
    }),
    until,
  )
  assert.equal(earlierJobs(at + HOUR - 10).filter((j) => j.handle === h).length, 0)
  const ready = earlierJobs(at + HOUR + 1).filter((j) => j.handle === h)
  assert.equal(ready[0].cursor, 'historyPause')
  await readEarlier(ready, signal.signal, async () => {
    signal.abort()
    return { code: 204, results: [] }
  })
  assert.equal(db.prepare('select pages from feed_history where handle=?').get(h)?.pages, 0)
})

test('轻量新帖和单帖任务同时到达时，历史队列能取得空余容量，繁忙时暂停', async () => {
  const { roomForHistory } = await import('../server/feed/worker.ts')
  assert.ok(roomForHistory(4, 10))
  assert.ok(roomForHistory(0, 0))
  assert.equal(roomForHistory(18, 0), false)
  assert.ok(roomForHistory(0, 20))
  assert.ok(roomForHistory(6, 20))
  assert.equal(roomForHistory(6, 20, true), false)
  assert.equal(roomForHistory(14, 14), false)
})
test('同一时刻重复恢复保留原始采集来源，导入文件自带新的真实读数时保留新值', async () => {
  const { normalized, mergePost } = await import('../server/ingest.ts')
  const p = parseTimeline({ code: 200, results: [post(8754)] }, who, now).posts[0]
  const same = normalized({ ...p }, '数据导入', now)
  const merged = mergePost(p, same)
  assert.equal(merged.source, 'FxEmbed')
  assert.deepEqual(merged.history, p.history)
  const extra = normalized({ ...p, views: 12345, fetched: now + HOUR }, '数据导入', now + HOUR)
  assert.equal(extra.history.length, 2)
  assert.equal(extra.history[1].views, 12345)
})

test('回复量大的作者使用独立的续读队列，转帖页可以继续，观察账号仍取本人回复', async () => {
  const { db } = await import('../server/store.ts')
  const h = 'ActiveOnly',
    id = '71019191',
    at = Date.now()
  const row = (n: number, hours: number) => {
    const r = post(n, hours)
    return {
      ...r,
      author: { ...author, screen_name: h, id },
      url: 'https://x.com/' + h + '/status/' + r.id,
    }
  }
  seedAuthor(h, id, null, '多回复测试', 80, at)
  db.prepare('UPDATE feed_authors SET due=?,active=1,checked=?,succeeded=?,volume=4 WHERE handle=?').run(
    at - 2 * HOUR,
    at - HOUR,
    at - HOUR,
    h,
  )
  db.prepare('INSERT INTO feed_windows VALUES(?,?,?,?,NULL,10,1,0)').run(
    h,
    at - 8 * HOUR,
    at - 2 * HOUR,
    at - HOUR,
  )
  const { gapJobs, gapStats } = await import('../server/feed/gaps.ts')
  const primary = dueAuthors(at, 150).find((x) => x.handle === h)!
  assert.equal(
    gapJobs(at, [primary]).find((x) => x.handle === h),
    undefined,
  )
  const main = await scanAuthor(primary, async (path) => {
    assert.match(path, /with_replies/)
    return { code: 200, results: [row(14110, 1)], cursor: { bottom: 'returning' } }
  })
  assert.equal(main.calls, 1)
  assert.equal(main.depth!.cursor, undefined)
  assert.equal(main.depth!.incomplete, true)
  commitPages([main], at - 1000, at)
  const t = gapJobs(at, []).find((x) => x.handle === h)!
  assert.ok(t.gapFill)
  assert.equal(t.oldest, undefined)
  const paths: string[] = []
  const result = await scanAuthor(t, async (p) => {
    paths.push(p)
    const repost = { ...row(12001, 176), reposted_by: { screen_name: h, id } }
    const seen = paths.length
    return {
      code: 200,
      results: seen === 1 ? [repost] : seen === 2 ? [row(12002, 9)] : [row(12003, 18), row(12004, 29)],
      cursor: { bottom: 'continuation' + seen },
    }
  })
  assert.equal(paths.length, 3)
  assert.ok(paths.every((s) => s.includes('with_replies=1')))
  assert.equal(result.depth?.incomplete, false)
  assert.equal(result.page!.drop.reposts, 1)
  assert.equal(result.page!.posts.length, 2)
  commitPages([result], at - 500, at)
  assert.equal(gapStats().complete, 1)
  assert.equal(
    gapJobs(at + 2 * HOUR, []).find((x) => x.handle === h),
    undefined,
  )
  const next = dueAuthors(at + HOUR + 1000, 150).find((x) => x.handle === h)!
  assert.ok(!next.gapFill)
  const watched = await scanAuthor({ ...next, priority: 1000 }, async (path) => {
    assert.match(path, /with_replies=1/)
    return { code: 200, results: [{ ...row(12110, 1), replying_to: { screen_name: 'someone' } }] }
  })
  assert.equal(watched.page?.accountPosts.length, 1)
})

test('补页服务出错时保留新帖检查间隔，失败游标按独立时间重试', async () => {
  const { gapJobs, gapStats } = await import('../server/feed/gaps.ts')
  const { db } = await import('../server/store.ts')
  const h = 'SlowPublic',
    uid = '103739072',
    at = Date.now()
  seedAuthor(h, uid, null, '测试', 82, at)
  db.prepare('UPDATE feed_authors SET due=?,active=1,checked=?,succeeded=?,volume=7 WHERE handle=?').run(
    at + HOUR,
    at,
    at,
    h,
  )
  db.prepare('INSERT INTO feed_windows VALUES(?,?,?,?,NULL,10,1,0)').run(
    h,
    at - 4 * HOUR,
    at - 2 * HOUR,
    at,
  )
  const before = db.prepare('SELECT * FROM feed_authors WHERE handle=?').get(h)!
  const task = gapJobs(at, []).find((r) => r.handle === h)!
  const missed = await scanAuthor(task, async () => {
    throw new FeedError(500, '服务器暂时不可用')
  })
  commitPages([missed], at, at + 3000)
  assert.equal(gapStats().failed, 1)
  assert.deepEqual(db.prepare('SELECT * FROM feed_authors WHERE handle=?').get(h), before)
  assert.equal(
    gapJobs(at + 60000, []).find((r) => r.handle === h),
    undefined,
  )
  assert.ok(gapJobs(at + 16 * 60000, []).some((r) => r.handle === h))
})

test('原生引用核对嵌入帖的作者、编号和时序，正文只有相似数字不能充当引用证据', async () => {
  const { quotesPost } = await import('../shared/analytics.ts')
  const original = post(12832, 4)
  const make = (n: number, quote: unknown) => ({ ...post(n, 1), quote })
  const items = parseTimeline(
    {
      code: 200,
      results: [
        original,
        make(12001, original),
        make(12002, { ...original, url: 'https://x.com/Other/status/' + original.id }),
        make(12003, { ...original, author: { ...author, protected: true } }),
        make(12004, post(12005, 0)),
      ],
    },
    who,
    now,
  ).posts
  assert.equal(items.length, 5)
  assert.ok(quotesPost(items[1], items[0]))
  assert.ok(!items[1].text.includes(original.id))
  for (const p of items.slice(2)) assert.equal(p.quoted, undefined)
  assert.equal(quotesPost({ ...items[2], text: original.url + '7' }, items[0]), false)
  assert.equal(quotesPost({ ...items[2], text: original.id }, items[0]), false)
  assert.equal(quotesPost({ ...items[2], text: original.url + '?s=20' }, items[0]), true)
  assert.equal(quotesPost({ ...items[1], type: '回复' }, items[0]), false)
})

test('任务等候期间跨过 6 小时分界时重新排期，仍然年轻的作品保留本轮回访席位', async () => {
  const { claimChecks, dueChecks, trackObserved } = await import('../server/feed/revisit.ts')
  const { ingest, db } = await import('../server/store.ts')
  const p = post(987623, 5.25),
    q = post(987624, 2),
    at = now + 70 * 60000
  const rows = parseTimeline({ code: 200, results: [p, q] }, who, now).posts
  ingest({ posts: rows }, 'FxEmbed')
  trackObserved([p.id, q.id], now)
  assert.ok(dueChecks(at, 10000).some((v) => v.id === p.id))
  const ready = claimChecks(at, 10000)
  assert.ok(!ready.some((v) => v.id === p.id))
  assert.ok(ready.some((v) => v.id === q.id))
  assert.equal(
    db.prepare('SELECT due FROM post_checks WHERE id=?').get(p.id)!.due,
    now + 4 * HOUR + 9 * 60000,
  )
})

test('整批作者至少等了一分钟时扩大当前批次，恢复后自动回到正常大小', async () => {
  const { authorBatchSize } = await import('../server/feed/roster.ts')
  const { db } = await import('../server/store.ts')
  const at = Date.now() - 90 * DAY
  const set = db.prepare('UPDATE feed_authors SET due=? WHERE handle=?')
  for (let i = 0; i < 18; i++) {
    const handle = 'Backlog' + i
    seedAuthor(handle, String(90000 + i), null, '排期测试', 30, at - 1000)
    set.run(at, handle)
  }
  assert.equal(authorBatchSize(at + 59000), 18)
  assert.equal(authorBatchSize(at + 60000), 36)
  assert.equal(dueAuthors(at + 60000, authorBatchSize(at + 60000), false).length, 18)
  assert.equal(authorBatchSize(at + 61000), 18)
})

test('实时任务优先，余量多时每轮最多续读六位作者，深度游标跨两小时仍能继续', async () => {
  const { gapCapacity, gapStats } = await import('../server/feed/gaps.ts')
  assert.equal(gapCapacity(0), 6)
  assert.equal(gapCapacity(12), 6)
  assert.equal(gapCapacity(20), 4)
  assert.equal(gapCapacity(28), 2)
  const t = Date.now()
  assert.ok(gapStats(t + 2 * HOUR).pending >= 1)
  assert.ok(gapStats(t + 2 * HOUR).lag > 0)
  const task = { ...target, scanned: t - 3 * HOUR, gapFill: true, cursor: 'saved', pages: 14 }
  const scan = await scanAuthor(task, async (path) => {
    assert.match(path, /cursor=saved/)
    return { code: 200, results: [post(452881, 23)] }
  })
  assert.equal(scan.depth?.pages, 15)
  assert.equal(scan.depth?.incomplete, false)
})

test('补页按实际到期时间取任务，最早等待的无游标账号不会被后来的续读长期挤掉', async () => {
  const { gapJobs } = await import('../server/feed/gaps.ts')
  const { db } = await import('../server/store.ts')
  const at = Date.now()
  for (let i = 0; i < 9; i++) {
    const handle = 'GapOrder' + i,
      userId = String(5511911 + i)
    seedAuthor(handle, userId, null, '历史顺序', 20, at - DAY)
    db.prepare('UPDATE feed_authors SET active=1,checked=?,succeeded=?,due=? WHERE handle=?').run(
      at,
      at,
      at + HOUR,
      handle,
    )
    db.prepare('INSERT INTO feed_windows VALUES(?,?,?,?,NULL,10,1,0)').run(
      handle,
      at - 5 * HOUR,
      at - HOUR,
      i ? at - 2 * 60000 : at - 10 * HOUR,
    )
    if (i)
      db.prepare(
        'INSERT INTO feed_tails(handle,userId,checked,due,cursor,pages,failures,complete,oldest) VALUES(?,?,?,?,?,4,0,0,?)',
      ).run(handle, userId, at - 3 * 60000, at - 2 * 60000, 'continue' + i, at - HOUR)
  }
  assert.equal(gapJobs(at, [])[0].handle, 'GapOrder0')
  assert.ok(gapJobs(at, []).every((job) => job.gapFill))
})

test('原帖特有的不可用回执撤销该条回访，不伪造新观测也不要求其他来源冷却', async () => {
  const { trackObserved, dueChecks, runChecks } = await import('../server/feed/revisit.ts')
  const { ingest, db } = await import('../server/store.ts')
  const p = post(712012, 1)
  const row = parseTimeline({ code: 200, results: [p] }, who, now).posts[0]
  ingest({ posts: [row] }, 'FxEmbed')
  trackObserved([p.id], now)
  const jobs = dueChecks(now + 70 * 60000, 10000).filter((j) => j.id === p.id)
  assert.equal(jobs.length, 1)
  const pause = await runChecks(jobs, new AbortController().signal, async () => {
    throw new FeedError(401, '原帖私密或不可用（HTTP 401）')
  })
  assert.equal(pause, 0)
  assert.equal(db.prepare('select 1 from post_checks where id=?').get(p.id), undefined)
  assert.equal(get<import('../shared/types.ts').Post>('post', p.id)?.history.length, 1)
})

test('上轮已覆盖全天的活跃作者仍批量复查近期作品，读齐当批的编号就停止', async () => {
  const t = Date.now()
  const recent = {
    ...target,
    active: 1,
    succeeded: t - HOUR,
    oldest: t - 26 * HOUR,
    newest: t - 30 * 60000,
    volume: 8,
    dueIds: [post(111132, 3.5).id],
  }
  let n = 0
  const pages = [post(111131, 0.5), post(111132, 3.5), post(111133, 8)]
  const read = async () => {
    const item = pages[n++]
    return { code: 200, results: [item], cursor: { bottom: 'window-' + n } }
  }
  const result = await scanAuthor(recent, read)
  assert.equal(n, 2)
  assert.equal(result.page!.posts.length, 2)
  assert.equal(result.depth!.incomplete, false)
  assert.equal(result.depth!.cursor, undefined)
  n = 0
  const unchanged = await scanAuthor({ ...recent, dueIds: [] }, read)
  assert.equal(unchanged.calls, 1)
})

test('第一页穿插一天前的旧回复不能提前结束近六小时缺口的批量核对', async () => {
  const t = Date.now()
  const expected = post(197881, 1)
  const urls: string[] = []
  const actor = {
    ...target,
    active: 1,
    succeeded: t - HOUR,
    oldest: t - 27 * HOUR,
    newest: t - HOUR,
    volume: 14,
    dueIds: [expected.id],
  }
  const r = await scanAuthor(actor, async (path) => {
    urls.push(path)
    return {
      code: 200,
      results:
        urls.length === 1
          ? [post(197882, 0.5), { ...post(197883, 38), replying_to: { screen_name: 'somebody' } }]
          : [expected],
      cursor: { bottom: 'p' + urls.length },
    }
  })
  assert.equal(r.calls, 2)
  assert.equal(r.page!.drop.replies, 1)
  assert.ok(r.page!.posts.some((p) => p.id === expected.id))
  assert.ok(urls.every((s) => s.includes('/profile/') && !s.includes(expected.id)))
  assert.equal(r.depth!.incomplete, false)
  const { ranking } = coverageFor()
  assert.ok(ranking.observed90m <= ranking.recentNative && ranking.recentNative <= ranking.native)
})

test('普通时间线读齐后清除旧续读游标，后来再有缺口从本次的游标与时间开始', async () => {
  const { saveTail } = await import('../server/feed/gaps.ts')
  const { db } = await import('../server/store.ts')
  const actor = { id: '631242', handle: 'GapReopen' }
  const state = () =>
    db.prepare('SELECT complete,due,cursor FROM feed_tails WHERE handle=?').get(actor.handle)
  const start = Date.now() - 2 * HOUR
  function scan(pageCursor: string, incomplete: boolean) {
    const page = parseTimeline({ code: 200, results: [], cursor: { bottom: pageCursor } }, actor, start)
    const depth = { oldest: start - HOUR, newest: start, pages: 10, incomplete, repeated: false }
    return {
      target: { ...target, userId: actor.id, handle: actor.handle },
      page,
      depth,
      calls: 1,
      account: actor,
    }
  }
  saveTail(scan('phase1', true), start)
  saveTail(scan('must-not-rewind', true), start + 1000)
  assert.equal(state()?.cursor, 'phase1')
  saveTail(scan('ended', false), start + HOUR)
  assert.equal(state()?.cursor, null)
  assert.equal(state()?.complete, 1)
  saveTail(scan('phase2', true), start + 2 * HOUR)
  assert.equal(state()?.due, start + 2 * HOUR)
  assert.equal(state()?.cursor, 'phase2')
})

test('已经在中文时间线核验的纯媒体作品可以回访数字，但不能被新回复、身份不符或缺失浏览量覆盖', async () => {
  const { measurePost } = await import('../server/feed/parse.ts')
  const media = { ...post(980011), text: '', lang: 'und', media: { photos: [{}] } }
  const confirmed = parseTimeline({ code: 200, results: [post(980012), media] }, who, now).posts.find(
    (p) => p.id === media.id,
  )!
  assert.equal(confirmed.form, '图片')
  const current = measurePost({ code: 200, status: { ...media, views: 909 } }, confirmed, now + HOUR)
  assert.equal(current.views, 909)
  assert.equal(current.form, '图片')
  assert.equal(current.history.length, 1)
  assert.equal(current.history[0].at, now + HOUR)
  for (const [change, reason] of [
    [{ views: null }, /有效浏览量/],
    [{ author: { ...author, screen_name: 'other' } }, /编号或作者/],
    [{ created_timestamp: 100 }, /发帖时间/],
    [{ replying_to: {} }, /回复或转帖/],
    [{ author: { ...author, protected: true } }, /不可公开/],
  ] as const) {
    assert.throws(
      () => measurePost({ code: 200, status: { ...media, ...change } }, confirmed, now + HOUR),
      reason,
    )
  }
})
test('批内多种单帖失败各记一次，不覆盖前一种原因，不记录原文或请求地址', async () => {
  const { runChecks, checkStats } = await import('../server/feed/revisit.ts')
  const { ingest } = await import('../server/store.ts')
  const rows = [post(231731), post(231732)]
  ingest({ posts: parseTimeline({ code: 200, results: rows }, who, now).posts }, 'FxEmbed')
  const stats = () => new Map(checkStats(Date.now()).issues.map((x) => [x.reason, x.n]))
  const before = stats()
  await runChecks(
    rows.map((p) => ({ id: p.id, failures: 0 })),
    new AbortController().signal,
    async (path) => {
      if (path.endsWith(rows[0].id)) throw new FeedError(404, '公开数据服务 HTTP 404')
      return { code: 200, status: { ...rows[1], views: null } }
    },
  )
  const after = stats()
  for (const key of ['公开数据服务 HTTP 404', '没有有效浏览量'])
    assert.equal(after.get(key)! - (before.get(key) || 0), 1)
})

test('只有有效的原帖关系可以更正分类，实时榜和复采队列移除回复，历史数字保留，弱证据不能改回', async () => {
  const { measurePost } = await import('../server/feed/parse.ts')
  const { ingest, db } = await import('../server/store.ts')
  const { trackObserved, runChecks, checkStats } = await import('../server/feed/revisit.ts')
  const original = post(820031),
    parent = post(820045, 4)
  const p = parseTimeline({ code: 200, results: [original] }, who, now).posts[0]
  const reply = {
    code: 200,
    status: {
      ...original,
      views: 10000,
      replying_to: { screen_name: who.handle, status: parent.id, url: parent.url },
    },
  }
  for (const change of [{ url: original.url }, { screen_name: 'Mismatch' }, { status: original.id }]) {
    assert.throws(
      () =>
        measurePost(
          {
            code: 200,
            status: { ...reply.status, replying_to: { ...reply.status.replying_to, ...change } },
          },
          p,
        ),
      /缺少可核对的父帖/,
    )
  }
  const first = measurePost(reply, p)
  assert.equal(first.type, '回复')
  assert.equal(first.relation?.parent, parent.id)
  ingest({ posts: [p] }, 'FxEmbed')
  trackObserved([p.id], now)
  const count = coverageFor().ranking.posts
  await runChecks([{ id: p.id, failures: 0 }], new AbortController().signal, async () => reply)
  const corrected = get<import('../shared/types.ts').Post>('post', p.id)!
  assert.equal(corrected.history.length, 2)
  assert.equal(corrected.type, '回复')
  assert.equal(corrected.relation?.parent, parent.id)
  assert.equal(db.prepare('SELECT 1 FROM post_checks WHERE id=?').get(p.id), undefined)
  assert.equal(coverageFor().ranking.posts, count - 1)
  assert.ok(checkStats(Date.now()).reclassified >= 1)
  ingest({ posts: [{ ...p, fetched: Date.now() }] }, 'FxEmbed')
  assert.equal(get<import('../shared/types.ts').Post>('post', p.id)!.type, '回复')
})

test('普通双语作者各语种原创和引用进入账号榜，中文榜只计中文，单一外文候选不会混入', async () => {
  const { db, postsFor } = await import('../server/store.ts')
  const { rankAccounts } = await import('../shared/analytics.ts')
  const handle = 'MultiAuthor',
    userId = '8075312'
  const make = (num: number, text: string, hours = 1) => {
    const r = post(num, hours)
    return {
      ...r,
      author: { ...author, id: userId, screen_name: handle },
      url: 'https://x.com/' + handle + '/status/' + r.id,
      text,
      lang: /[一-龥]/.test(text) ? 'zh' : 'en',
    }
  }
  const english = make(7700001, 'We released a new build last week.')
  const history = make(7700002, 'Here is an earlier update for the archive.', 40)
  const chinese = make(7700003, '中文测试作品')
  const reply = {
    ...make(7700004, 'A reply has no place on the ranking.'),
    replying_to: { screen_name: 'someone' },
  }
  const candidate = { ...target, handle, userId, priority: 80 }
  const uninterested = await scanAuthor(candidate, async () => ({
    code: 200,
    results: [english, history, reply],
  }))
  assert.equal(uninterested.page!.accountPosts.length, 0)
  assert.equal(uninterested.page!.earlier.length, 0)
  assert.equal(uninterested.page!.people.length, 0)
  const start = Date.now()
  seedAuthor(handle, userId, null, '公开时间线测试', 80, start)
  const before = coverageFor().ranking
  const first = await scanAuthor(candidate, async () => ({
    code: 200,
    results: [english, history, reply, chinese],
  }))
  assert.equal(first.page!.accountPosts[0].id, english.id)
  assert.deepEqual(
    first.page!.earlier.map((p) => p.id),
    [history.id],
  )
  assert.equal(first.page!.posts.length, 1)
  const receipt = commitPages([first], start)
  assert.equal(receipt.added, 1)
  assert.equal(receipt.backfilled, 1)
  const p = postsFor([handle])
  assert.equal(p.length, 3)
  assert.ok(!p.find((x) => x.id === reply.id))
  const after = coverageFor().ranking
  assert.equal(after.posts, before.posts + 1)
  assert.equal(after.accountPosts, before.accountPosts + 2)
  assert.equal(after.foreign, before.foreign + 1)
  assert.deepEqual(
    rankPosts(p, after.at).map((x) => x.id),
    [chinese.id],
  )
  const person = get<import('../shared/types.ts').Person>('person', handle.toLowerCase())!
  const account = rankAccounts([person], p, after.at)[0]
  assert.equal(account.value, 2)
  assert.equal(account.views, english.views + chinese.views)
  assert.ok(db.prepare('select 1 from post_checks where id=?').get(english.id))
  const quote = { ...make(7700005, 'Another product update for today.'), quote: english }
  const active = await scanAuthor({ ...candidate, active: 1 }, async () => ({
    code: 200,
    results: [quote],
  }))
  assert.equal(active.page!.people.length, 1)
  assert.equal(active.page!.accountPosts[0].type, '引用')
  commitPages([active], Date.now() - 100)
  assert.equal(coverageFor().ranking.foreign, after.foreign + 1)
  assert.equal(coverageFor().ranking.posts, after.posts)
})

test('观察名单缺少证明时不调用不可用的用户名时间线，粘贴原帖后核对作者，再加入会复用本机公开记录', async () => {
  const { syncWatchlist, trackedTimes } = await import('../server/feed/roster.ts')
  const { db, user, save } = await import('../server/store.ts')
  const { mutate } = await import('../server/actions.ts')
  const { parseLink } = await import('../server/ingest.ts')
  const uid = all<import('../server/store.ts').UserData>('user')[0].me.id
  const h = 'ProofNeeded',
    p = post(1943111)
  const status = {
    ...p,
    url: 'https://x.com/' + h + '/status/' + p.id,
    author: { ...author, screen_name: h, id: '6773332' },
  }
  const task = () => db.prepare('select * from feed_authors where handle=?').get(h) as unknown as Target
  const before = user(uid)
  mutate(uid, 'watch', { handle: '@' + h })
  syncWatchlist()
  let calls = 0
  const missing = await scanAuthor(
    task(),
    async () => {
      calls++
      throw Error()
    },
    undefined,
    async () => undefined,
  )
  assert.equal(calls, 0)
  assert.match(missing.error!, /原帖/)
  commitPages([missing], Date.now())
  assert.ok(task().due > Date.now())
  mutate(uid, 'watch', { handle: status.url })
  syncWatchlist(parseLink(status.url))
  assert.equal(task().due, 0)
  assert.equal(task().proof, p.id)
  assert.equal(user(uid).watched.filter((x) => x === h).length, 1)
  const mismatch = await scanAuthor(task(), async () => ({ code: 200, status: p }))
  assert.match(mismatch.error!, /不符/)
  assert.equal(mismatch.account, undefined)
  const ok = await scanAuthor(task(), async (path) => {
    if (path === '/2/status/' + p.id) return { code: 200, status }
    assert.ok(path.startsWith('/2/profile/id:6773332/'))
    return { code: 200, results: [status] }
  })
  commitPages([ok], Date.now())
  assert.equal(task().userId, '6773332')
  assert.equal(task().due - task().succeeded, 900000)
  mutate(uid, 'watch', { handle: h, remove: true })
  syncWatchlist()
  assert.equal(trackedTimes([h]).length, 0)
  mutate(uid, 'watch', { handle: h })
  syncWatchlist()
  assert.equal(task().proof, p.id)
  save(before)
  syncWatchlist()
})
test('开放目录选择最新可核对原帖，未知账号等待补充检索，新线索可以解除等待但旧线索不会覆盖', async (t) => {
  const { publicProof } = await import('../server/feed/directory.ts')
  const { db } = await import('../server/store.ts')
  const h = 'NewestProof'
  const doc = (n: number, age: number) => {
    const p = post(n, age)
    return {
      id: p.id,
      account: { handle: h },
      url: 'https://x.com/' + h + '/status/' + p.id,
      created_at: p.created_at,
    }
  }
  const newest = doc(992001, 3),
    old = doc(992002, 11)
  let requests = 0
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    requests++
    assert.equal(url, 'https://lanbuzhu.org/api/open/v1/account/' + h)
    assert.equal(init.credentials, 'omit')
    assert.equal(init.redirect, 'error')
    return Response.json({ top: [newest, old] })
  })
  assert.equal(await publicProof(h), newest.id)
  assert.equal(await publicProof('../bad'), undefined)
  assert.equal(requests, 1)
  seedAuthor(h, null, old.id, '目录', 60, now)
  db.prepare('update feed_authors set failures=1,due=? where handle=?').run(now + DAY, h)
  seedAuthor(h, null, newest.id, '公开原帖', 60, now)
  seedAuthor(h, null, old.id, '目录', 60, now)
  const row = db.prepare('select proof,due from feed_authors where handle=?').get(h)!
  assert.equal(row.proof, newest.id)
  assert.equal(row.due, 0)
})

test('明确的单帖失效仅移出纯热门来源和外文长文，保留最后公开读数，普通 404 不更改作品状态', async () => {
  const { ingest, db } = await import('../server/store.ts')
  const { runChecks, trackObserved } = await import('../server/feed/revisit.ts')
  const { StatusNotFound } = await import('../server/feed/http.ts')
  const { eligibleArticle } = await import('../shared/analytics.ts')
  const start = Date.now() - 8 * HOUR
  const rows = [0, 1, 2, 3].map((n) => ({
    ...parseTimeline({ code: 200, results: [post(981000 + n, 10)] }, who, now).posts[0],
    fetched: start,
    history: [],
    hotOnly: n !== 2,
  }))
  ingest({ posts: rows }, 'FxEmbed')
  trackObserved(
    rows.map((r) => r.id),
    start,
  )
  const current = () => rows.map((p) => get<import('../shared/types.ts').Post>('post', p.id)!)
  const at = get<number>('meta', 'dataAt')
  const before = coverageFor().ranking.posts
  const frozen = current().map((p) => p.history)
  await runChecks(
    rows.map((r) => ({ id: r.id, failures: 0 })),
    new AbortController().signal,
    async (path) => {
      if (path.endsWith(rows[0].id)) throw new StatusNotFound()
      if (path.endsWith(rows[1].id)) throw new FeedError(404, '网关 404')
      throw new FeedError(401, '原帖不可用')
    },
  )
  const after = current()
  assert.deepEqual(
    after.map((p) => !!p.unavailableAt),
    [true, false, true, true],
  )
  assert.deepEqual(
    after.map((p) => p.history),
    frozen,
  )
  assert.equal(get<number>('meta', 'dataAt'), at)
  assert.equal(coverageFor().ranking.posts, before - 2)
  assert.deepEqual(
    rankPosts(after, Date.now())
      .map((p) => p.id)
      .sort(),
    [rows[1].id, rows[2].id].sort(),
  )
  assert.ok(!eligibleArticle({ ...after[2], region: 'overseas', form: '长文', likes: 999 }))
  trackObserved([rows[0].id], Date.now())
  assert.equal(db.prepare('select 1 from post_checks where id=?').get(rows[0].id), undefined)
  ingest({ posts: [{ ...rows[0], fetched: after[0].unavailableAt! + 1, views: 88888 }] }, 'FxEmbed')
  assert.equal(current()[0].unavailableAt, undefined)
  assert.equal(coverageFor().ranking.posts, before - 1)
})
test('较慢的失效响应不能覆盖期间收到的更新读数', async () => {
  const { ingest } = await import('../server/store.ts')
  const { runChecks } = await import('../server/feed/revisit.ts')
  const p = post(9614521)
  const data = parseTimeline({ code: 200, results: [p] }, who, now).posts[0]
  ingest({ posts: [data] }, 'FxEmbed')
  await runChecks([{ id: p.id, failures: 0 }], new AbortController().signal, async () => {
    ingest({ posts: [{ ...data, fetched: Date.now(), views: 7654321 }] }, 'FxEmbed')
    throw new FeedError(401, '之前的请求无法核对')
  })
  const seen = get<import('../shared/types.ts').Post>('post', p.id)!
  assert.equal(seen.unavailableAt, undefined)
  assert.equal(seen.views, 7654321)
})

test('同批次时间线先读取密集到期的日内作品，不重复单帖请求，旧作品更新不记为回补或新增', async () => {
  const { db, ingest } = await import('../server/store.ts')
  const { claimChecks, trackObserved } = await import('../server/feed/revisit.ts')
  const who = { id: '123441577', handle: 'TimedUpdates' }
  const stamp = Date.now()
  const published = [8, 9, 10, 11, 29, 37].map((age, i) => {
    const p = post(672100 + i, age)
    return {
      ...p,
      url: 'https://x.com/' + who.handle + '/status/' + p.id,
      author: { ...author, id: who.id, screen_name: who.handle },
    }
  })
  const page = parseTimeline({ code: 200, results: published }, who, stamp, stamp - DAY, { history: true })
  const before = [...page.posts, ...page.earlier].map((p, i) => ({
    ...p,
    history: [],
    views: 400 + i,
    fetched: stamp - (i < 4 ? 4.5 : i === 4 ? 25 : 2) * HOUR,
  }))
  ingest({ posts: before }, 'FxEmbed')
  trackObserved(
    before.map((p) => p.id),
    stamp,
  )
  seedAuthor(who.handle, who.id, null, '测试', 80, stamp)
  db.prepare(
    'update feed_authors set checked=?,succeeded=?,due=?,volume=4,active=1,latest=? where handle=?',
  ).run(stamp - HOUR, stamp - HOUR, stamp - 3 * HOUR, before[0].at, who.handle)
  const candidates = dueAuthors(stamp, 500, false)
  const t = candidates.find((p) => p.handle === who.handle)!
  releaseTargets(candidates)
  assert.deepEqual(
    t.dueIds?.sort(),
    before
      .slice(0, 4)
      .map((p) => p.id)
      .sort(),
  )
  const ids = new Set(t.dueIds)
  assert.ok(!claimChecks(stamp, 1000, ids).some((p) => ids.has(p.id)))
  let pages = 0
  const scan = await scanAuthor(t, async () => {
    pages++
    return {
      code: 200,
      results: pages === 1 ? published.slice(0, 1) : published.slice(1),
      cursor: { bottom: 'page-' + pages },
    }
  })
  assert.equal(pages, 2)
  const b = commitPages([scan], stamp)
  assert.equal(b.backfilled, 0)
  assert.equal(b.historyUpdates, 1)
  assert.equal(b.updated, 4)
  assert.equal(b.added, 0)
  const histories = before.map((p) => get<import('../shared/types.ts').Post>('post', p.id)!.history.length)
  assert.deepEqual(histories, [2, 2, 2, 2, 2, 1])
  assert.ok(!claimChecks(stamp + 1, 1000).some((p) => ids.has(p.id)))
})

test('时间线和单帖共用滑动窗口，9 次混合请求不能在首秒全部发出', async (t) => {
  const { readPublic } = await import('../server/feed/http.ts')
  const stamps: number[] = []
  t.mock.method(globalThis, 'fetch', async () => {
    stamps.push(performance.now())
    return Response.json({ code: 200 })
  })
  await Promise.all(
    Array.from({ length: 9 }, (_, i) =>
      readPublic(i % 2 ? '/2/status/9999999999999999011' : '/2/profile/id:100/statuses?with_replies=1'),
    ),
  )
  assert.equal(stamps.length, 9)
  assert.ok(stamps.at(-1)! - stamps[0] >= 980)
})

test('个人认证只用同一数字账号的独立有效读取，一次变化不能触发，二次确认消失和恢复', async () => {
  const { observeBadge, badgeStats } = await import('../server/feed/badges.ts')
  const { personalView } = await import('../server/personal.ts')
  const { guestView } = await import('../server/guest.ts')
  const base = Date.now() - 95 * 60000
  const identity = { id: '7719001122', handle: 'VisibleCheck' }
  const fixture = (minute: number, values: Array<boolean | undefined>) => {
    const results = values.map((value, n) => {
      const raw = post(1367203 + n)
      return {
        ...raw,
        url: 'https://x.com/' + identity.handle + '/status/' + raw.id,
        author: {
          ...author,
          id: identity.id,
          screen_name: identity.handle,
          verification: value == null ? undefined : { verified: value, type: value ? 'individual' : null },
        },
      }
    })
    return {
      target: { ...target, userId: identity.id, handle: identity.handle },
      account: identity,
      calls: 1,
      page: parseTimeline({ code: 200, results }, identity, base + minute * 60000),
    }
  }
  const events = () =>
    all<import('../shared/types.ts').Signal>('signal').filter((e) => e.handle === identity.handle)
  seedAuthor(identity.handle, identity.id, null, '测试', 1000, base)
  commitPages([fixture(0, [true, true])], base - 100, base)
  const initial = badgeStats(base)
  assert.equal(initial.individuals, 1)
  assert.equal(initial.repeated, 0)
  observeBadge(fixture(1, [false, false]))
  assert.equal(badgeStats(base + 60000).pending, 1)
  observeBadge(fixture(2, [true, false]))
  assert.equal(badgeStats(base + 2 * 60000).pending, 0)
  observeBadge(fixture(3, [undefined]))
  observeBadge({ ...fixture(16, [false]), error: '读取未完成' })
  assert.equal(events().length, 0)
  observeBadge(fixture(20, [false]))
  observeBadge(fixture(34, [false]))
  assert.equal(events().length, 0)
  commitPages([fixture(35, [false])], base + 35 * 60000 - 50, base + 35 * 60000)
  assert.equal(events().length, 1)
  assert.deepEqual(events()[0].badge, {
    visibleAt: base,
    missingAt: base + 20 * 60000,
    confirmedAt: base + 35 * 60000,
  })
  assert.equal(badgeStats(base + 35 * 60000).repeated, 1)
  observeBadge(fixture(40, [false]))
  observeBadge(fixture(41, [true]))
  observeBadge(fixture(20, [true]))
  assert.ok(!events()[0].recovered)
  observeBadge(fixture(56, [true]))
  assert.equal(events().length, 1)
  assert.equal(events()[0].badge?.recoveredAt, base + 56 * 60000)
  assert.ok(events()[0].recovered)
  const id = all<import('../server/store.ts').UserData>('user')[0].me.id
  assert.equal(
    personalView(id, { grok: false, email: false, video: false }, 'local').signals.filter(
      (p) => p.handle === identity.handle,
    ).length,
    1,
  )
  assert.equal(guestView('local').signals.length, 0)
  assert.equal(badgeStats(base + 2 * DAY).checked, 0)
})
test('认证不从机构、冲突、失败、历史翻页和同名换号推断，长时间中断后重建基准', async () => {
  const { observeBadge } = await import('../server/feed/badges.ts')
  const now = Date.now()
  const h = 'BadgeElse'
  const observe = (mins: number, mode: 'individual' | 'none' | 'other', uid = '66771', history = false) => {
    const v = post(321873)
    const account = { handle: h, id: uid }
    const payload = {
      ...v,
      url: 'https://x.com/' + h + '/status/' + v.id,
      author: {
        ...author,
        id: uid,
        screen_name: h,
        verification: {
          verified: mode !== 'none',
          type: mode === 'none' ? null : mode === 'other' ? 'organization' : 'individual',
        },
      },
    }
    const page = parseTimeline({ code: 200, results: [payload] }, account, now + mins * 60000)
    assert.equal(page.badge, mode)
    observeBadge({
      calls: 1,
      account,
      page,
      target: { ...target, userId: uid, handle: h, gapFill: history },
    })
  }
  observe(0, 'individual')
  observe(15, 'none', '66771', true)
  observe(30, 'none')
  observe(46, 'other')
  observe(62, 'none')
  observe(78, 'none')
  observe(100, 'individual')
  observe(116, 'individual')
  observe(135, 'none', '66772')
  observe(150, 'none', '66772')
  observe(170, 'individual')
  observe(590, 'none')
  observe(620, 'none')
  assert.equal(all<import('../shared/types.ts').Signal>('signal').filter((e) => e.handle === h).length, 0)
})

test('账号指标的证据只能来自名单内作者，使用原帖的账号数字，不接受模型数字或混入回复正文', async () => {
  const { verifyReferences, referenceQuery } = await import('../server/feed/references.ts')
  const task = { kind: 'profile' as const, handles: [who.handle, 'Else'], from: now - DAY, to: now }
  const p = {
    ...post(372301),
    replying_to: { screen_name: 'someone' },
    author: { ...author, following: 0 },
  }
  const at = new Date(p.created_at).toISOString()
  const lookups: string[] = []
  const result = await verifyReferences(
    [
      ['profile', who.handle, '测试', 99999999, 12, 57],
      [p.url.replace(who.handle, 'Outside'), at, '原创'],
      [p.url, at, '回复'],
      [p.url, at, '回复'],
      [p.url.replace(who.handle, 'Else'), new Date(now).toISOString(), '原创'],
    ],
    task,
    async (path) => {
      lookups.push(path)
      return { code: 200, status: p }
    },
  )
  assert.match(referenceQuery(task), /from:FakeTest/)
  assert.deepEqual(lookups, ['/2/status/' + p.id])
  assert.equal(result.posts.length, 0)
  assert.equal(result.people.length, 1)
  assert.equal(result.people[0].history[0].followers, author.followers)
  assert.equal(result.people[0].history[0].following, 0)
  assert.equal(result.people[0].history[0].posts, author.statuses)
  assert.deepEqual(result.evidence, [p.url])
  assert.equal(result.rejected, 4)
  assert.equal(result.identities[0].proof, p.id)
  const wrong = await verifyReferences(
    [[p.url.replace(who.handle, 'Else'), at, '原创']],
    task,
    async () => ({ code: 200, status: p }),
  )
  assert.equal(wrong.people.length, 0)
  assert.equal(wrong.rejected, 1)
})
test('作者轮巡逐条核验时间和本人，只留原创或引用，同一作者最多三条，不打千赞搜索标记', async () => {
  const { verifyReferences } = await import('../server/feed/references.ts')
  const task = { kind: 'discovery' as const, handles: [who.handle], from: now - DAY, to: now }
  const samples = [0, 1, 2, 3, 4].map((n) => post(124070 + n))
  const lines = samples.map((s) => [s.url, new Date(s.created_at).toISOString(), '原创'])
  const requested: string[] = []
  const result = await verifyReferences(lines, task, async (path) => {
    requested.push(path)
    const p = samples.find((r) => path.endsWith(r.id))!
    return { code: 200, status: p === samples[1] ? { ...p, replying_to: { screen_name: 'Earlier' } } : p }
  })
  assert.equal(requested.length, 3)
  assert.equal(result.posts.length, 2)
  assert.equal(result.rejected, 3)
  assert.ok(
    result.posts.every((p) => p.source === 'FxEmbed' && !p.hotOnly && p.type === '原创' && p.likes === 0),
  )
  assert.deepEqual(result.posts.map((x) => x.id).sort(), [samples[0].id, samples[2].id].sort())
})
