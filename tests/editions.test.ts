import test, { after } from 'node:test'
import { strict as assert } from 'node:assert'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { mkdtempSync, rmSync } from 'node:fs'
import { editionPosts, editionAccounts, findEdition } from '../shared/editions.ts'
import { appearances } from '../shared/analytics.ts'
import { HOUR, DAY } from '../shared/types.ts'
import type { Post } from '../shared/types.ts'
const dir = mkdtempSync(join(tmpdir(), 'xw-editions-'))
process.env.WORKSHOP_DATA = dir
const { createProfile, ingest, snapshotFor, revision } = await import('../server/store.ts')
const { sealDue } = await import('../server/editions.ts')
const { queryTool } = await import('../server/interface.ts')
after(() => rmSync(dir, { recursive: true, force: true }))
const monday = Date.parse('2026-12-14T00:00:00Z')
const asOf = monday - 2 * 60000
const day = '2026-12-13'
const me = createProfile('mirage', '石榴')
const state = () => snapshotFor(me.me.id, { grok: false, email: false, video: false }, 'http://localhost')
function row(id: number, handle: string, views: number, more: Partial<Post> = {}): Partial<Post> {
  return {
    id: String(id),
    at: monday - 12 * HOUR,
    fetched: asOf,
    handle,
    text: '工具教程',
    form: '图片',
    views,
    ...more,
  }
}
test('首次运行不伪造往期定格，在北京时间周一 08:00 同时锁定日榜和周榜', () => {
  sealDue(asOf)
  ingest(
    {
      posts: [
        row(10000, 'mirage', 2000),
        row(20000, 'gray', 3000),
        row(30000, 'ocean', 9000, { hotOnly: true }),
        row(40000, 'blue', 200, { form: '长文', bookmarks: 500 }),
      ],
      people: [
        {
          name: '石榴',
          handle: 'mirage',
          history: [
            { at: asOf - 7 * DAY, followers: 200, following: null, posts: null },
            { at: asOf - DAY, followers: 240, following: null, posts: null },
            { at: asOf, followers: 250, following: null, posts: null },
          ],
        },
      ],
    },
    '验收',
  )
  const before = state()
  assert.equal(before.editions.length, 0)
  assert.deepEqual(
    editionPosts(before, day).map((p) => p.id),
    ['20000', '10000', '40000'],
  )
  assert.equal(appearances(before.posts, asOf, 'mirage').count, 0)
  const initial = revision()
  sealDue(monday)
  const after = state()
  assert.equal(after.editions.length, 2)
  assert.ok(findEdition(after.editions, day, true))
  assert.equal(findEdition(after.editions, day)!.sourceAt, asOf)
  assert.equal(revision(), initial + 1)
  assert.equal(editionAccounts(after, day, true)[0].growth, 50)
  assert.equal(editionAccounts(after, day, false, true)[0].growth, 10)
  assert.equal(editionPosts(after, day, false, true)[0].handle, 'blue')
  assert.equal(editionPosts(after, day, false, false, 'tutorial').length, 3)
  assert.ok(after.alerts.some((x) => x.title.includes('帖子周榜') && x.title.includes('第 2 名')))
  const count = after.alerts.length
  sealDue(monday + 60000)
  assert.equal(revision(), initial + 1)
  assert.equal(state().alerts.length, count)
})
test('定格后补采及历史导入不改变分数、排名、获奖和外部工具输出', async () => {
  const fetched = monday + HOUR
  ingest(
    {
      posts: [
        row(10000, 'mirage', 99999, { fetched }),
        row(50000, 'late', 85900, { fetched }),
        row(20000, 'gray', 20, { fetched }),
      ],
    },
    '回补',
  )
  const w = state()
  const rows = editionPosts(w, day)
  assert.equal(rows[0].views, 3000)
  assert.equal(rows[1].views, 2000)
  assert.equal(rows.length, 3)
  assert.equal(rows[1].history.length, 1)
  assert.equal(editionAccounts(w, day)[0].person.handle, 'gray')
  assert.equal(editionPosts(w, day, true)[0].id, '20000')
  const stats = appearances(w.posts, fetched, 'mirage', 'day', w.editions)
  assert.equal(stats.items[0].rank, 2)
  assert.equal(stats.items[0].reconstructed, false)
  const ranking = await queryTool('get_daily_board', { date: day }, w)
  assert.ok(JSON.stringify(ranking).includes('3000'))
  assert.ok(!JSON.stringify(ranking).includes('99999'))
})
test('冠军工具按已定格分榜返回本人，只有全站帖子日榜累计前二十，其他榜按前十期数计', async () => {
  const result = async (extra: object) =>
    JSON.parse(JSON.stringify(await queryTool('get_daily_champions', { date: day, ...extra }, state())))
  const base = await result({})
  assert.equal(base.champions.length, 1)
  assert.equal(base.champions[0].champion.metrics.views, 3000)
  assert.equal(base.appearances.mirage, 1)
  assert.equal(base.top_ten_editions.gray, 1)
  for (const [options, board, handle] of [
    [{ board: 'accounts' }, 'impact', 'gray'],
    [{ board: 'growth' }, 'growth', 'mirage'],
    [{ board: 'accounts', period: 'week' }, 'growth', 'mirage'],
    [{ board: 'articles' }, 'articles', 'blue'],
    [{ channel: 'tutorial' }, 'tutorial', 'gray'],
    [{ period: 'week' }, 'all', 'gray'],
  ] as const) {
    const rows = await result(options)
    assert.equal(rows.board, board)
    assert.deepEqual(rows.appearances, {})
    assert.equal(rows.top_ten_editions[handle], 1)
    const c = rows.champions[0].champion
    assert.equal(c.author?.handle ?? c.handle, handle)
    if (board === 'growth') assert.equal(c.growth, 'period' in options ? 50 : 10)
  }
  assert.deepEqual((await result({ date: '2026-12-03' })).champions, [])
})
test('没有当期快照和过长的停机间隔不会制造定格标记', () => {
  const before = revision()
  sealDue(monday + DAY)
  sealDue(monday + DAY + 4 * HOUR)
  assert.equal(state().editions.length, 2)
  assert.equal(before, revision())
})

test('查询工具明确区分实时、定格和重建，支持话题窗口及增长门槛', async () => {
  const w = state()
  const run = async (name: string, params: object) =>
    JSON.parse(JSON.stringify(await queryTool(name, params, w)))
  assert.equal((await run('get_daily_board', { date: day })).period.state, 'sealed')
  assert.equal((await run('get_daily_board', { date: '2026-12-14' })).period.state, 'live')
  assert.equal((await run('get_daily_board', { date: '2026-12-03' })).period.state, 'reconstructed')
  const growth = await run('get_account_ranking', { board: 'growth', window: '24h' })
  assert.ok(growth.accumulating)
  assert.equal(growth.items.length, 0)
  const radar = await run('get_radar_patterns', { window: '72h', axis: 'form' })
  assert.equal(radar.topic_window_days, 3)
  assert.equal(radar.axis, 'form')
  assert.ok(radar.patterns.some((x: { name: string }) => x.name === '图片'))
  const ranked = await run('get_post_ranking', { window: '7d' })
  assert.ok(
    ranked.items.every(
      (r: object) => Object.hasOwn(r, 'surge_method') && Object.hasOwn(r, 'last_observed_at'),
    ),
  )
})

test('按期加载的日榜和周榜与全库顺序、累计读数、账号排名及近期冠军一致', async () => {
  const { dailyView } = await import('../server/daily.ts')
  const { recentWinners, boardNames } = await import('../shared/editions.ts')
  const w = state()
  const short = (rows: Post[]) => rows.map((p) => [p.id, p.views, p.bookmarks, p.fetched])
  for (const date of [day, '2026-12-14', '2026-12-03']) {
    for (const weekly of [false, true]) {
      const query = 'date=' + date + (weekly ? '&period=week' : '')
      for (const channel of weekly ? ['all', 'articles'] : Object.keys(boardNames).concat('articles')) {
        const articles = channel === 'articles',
          section = articles ? 'all' : channel
        const result = dailyView(
          me.me.id,
          w.providers,
          w.origin,
          articles ? 'articles' : 'posts',
          query + '&channel=' + section,
        )
        assert.deepEqual(short(result.daily!.rows), short(editionPosts(w, date, weekly, articles, section)))
        assert.deepEqual(
          result.daily!.champions.map((a) => [a.p.id, a.first, a.locked]),
          recentWinners(w, date, weekly, articles, section).map((a) => [a.p.id, a.first, a.locked]),
        )
        if (!articles) assert.equal(result.posts.length, 0)
      }
      for (const growth of [true, false]) {
        const result = dailyView(
          me.me.id,
          w.providers,
          w.origin,
          'accounts',
          query + '&board=' + (growth ? 'growth' : 'influence'),
        )
        const key = (r: ReturnType<typeof editionAccounts>) =>
          r.map((p) => [p.person.handle, p.value, p.pair])
        assert.deepEqual(key(result.daily!.accounts), key(editionAccounts(w, date, weekly, growth)))
      }
    }
  }
})

test('只读一个作者的作品时，排名仍保留其他作者占据的席位，单帖和周榜使用全局名次', async () => {
  const { authorView } = await import('../server/insight.ts')
  const w = state()
  const person = authorView(me.me.id, w.providers, w.origin, 'mirage')
  assert.ok(person.posts.every((p) => p.handle === 'mirage'))
  assert.deepEqual(person.authorBoards!.day, appearances(w.posts, w.dataAt, 'mirage', 'day', w.editions))
  assert.deepEqual(person.authorBoards!.week, appearances(w.posts, w.dataAt, 'mirage', 'week', w.editions))
  assert.equal(person.authorBoards!.day.items[0].rank, 2)
  const mine = authorView(me.me.id, w.providers, w.origin, undefined, '10000')
  assert.equal(mine.selectedRank?.rank, 2)
  assert.equal(authorView(me.me.id, w.providers, w.origin, undefined, '20000').selectedRank, undefined)
})

test('各榜战绩按每张榜的定格期单独计次，同一期多条取最好，前十以外与缺失期不计', async () => {
  const { boardHonors } = await import('../shared/editions.ts')
  const { authorView } = await import('../server/insight.ts')
  const { researchView } = await import('../server/research.ts')
  const { digest } = await import('../server/updates.ts')
  const w = state()
  const day1 = findEdition(w.editions, day)!
  const mine = w.posts.find((p) => p.id === '10000')!
  const second = { ...mine, id: '10001' }
  const earlier = { ...mine, id: '10002', at: mine.at - DAY }
  const another = { ...mine, id: '10003', at: mine.at - DAY }
  const one = {
    ...day1,
    key: '2026-12-12',
    cutoff: day1.cutoff - DAY,
    posts: { all: ['one', 'two', earlier.id, another.id], image: [earlier.id] },
    growth: [],
    impact: [],
  }
  const two = {
    ...day1,
    posts: {
      all: ['one', mine.id, second.id],
      image: [second.id, mine.id],
      tutorial: [...Array.from({ length: 10 }, (_, i) => String(i)), mine.id],
    },
  }
  const missing = { ...two, key: '2026-12-14', cutoff: day1.cutoff + DAY, state: 'missing' as const }
  const week = { ...day1, weekly: true, key: '2026-12-07', posts: { all: [mine.id] }, impact: [] }
  const results = boardHonors([missing, two, week, one], [mine, second, earlier, another], 'MIRAGE')
  const overall = results.find((r) => r.name === '帖子日榜')!
  assert.deepEqual(
    overall.history.map((h) => [h.date, h.rank, h.ordinal]),
    [
      [day, 2, 2],
      ['2026-12-12', 3, 1],
    ],
  )
  assert.equal(overall.best, 2)
  assert.deepEqual([overall.gold, overall.silver, overall.bronze], [0, 1, 1])
  const photos = results.find((r) => r.name === '图片分类日榜')!
  assert.equal(photos.gold, 2)
  assert.equal(photos.history[0].path, '/rankings/daily/' + photos.history[0].date + '?board=image')
  assert.equal(results.find((r) => r.name === '帖子周榜')?.gold, 1)
  assert.ok(!results.find((r) => r.name === '教程分类日榜'))
  const own = researchView(w.me.id, w.providers, 'local', 'account')
  const profile = authorView(w.me.id, w.providers, 'local', w.me.handle)
  const api = JSON.parse(JSON.stringify(await queryTool('get_account', { handle: w.me.handle }, w)))
  assert.deepEqual(own.honors, profile.honors)
  assert.deepEqual(api.board_finishes, own.honors)
  assert.ok(own.honors!.some((row) => row.name === '涨粉日榜'))
  assert.ok(own.honors!.some((row) => row.name === '影响力日榜'))
  const notices = w.alerts.filter((a) => a.id.startsWith('day-') || a.id.startsWith('week-'))
  assert.ok(notices.length)
  assert.ok(notices.every((a) => a.inAppOnly && a.text.includes('第 1 次')))
  const local = { ...w, alerts: notices.map((a) => ({ ...a, at: Date.now(), read: false })) }
  assert.equal(digest(local, 'news').hasNews, false)
})

test('未定格榜先排除非候选，再取足前百名和边界同分，保持访客和历史读数范围', async () => {
  const { boardRows, periodPosts, periodCandidates, boardAccounts } = await import('../server/daily.ts')
  const { dailyAccounts, dailyPosts } = await import('../shared/analytics.ts')
  const { publicSource } = await import('../server/guest.ts')
  const { all } = await import('../server/store.ts')
  const at = monday + 2 * DAY + HOUR
  const key = '2026-12-16'
  const samples = Array.from({ length: 360 }, (_, i) =>
    row(237000 + i, 'pulse' + (i % 17), i < 230 ? 42000 : 6000, {
      at: at - i * 3000,
      fetched: at,
      hotOnly: i % 19 === 0,
      type: i % 13 === 0 ? '回复' : i % 3 === 0 ? '引用' : '原创',
      text:
        i % 11 === 0
          ? 'This entire post is written in English.'
          : i % 7 === 0
            ? '中文教程'
            : '免费实测案例',
      region: i % 17 === 0 ? 'overseas' : 'zh',
      form: i % 2 === 0 ? '图片' : '视频',
      views: i === 359 ? null : i < 230 ? 42000 : 6000,
    }),
  )
  ingest({ posts: samples }, 'FxEmbed')
  ingest({ posts: [row(9005100, 'localOnly', 900000, { at: at - 10, fetched: at })] }, '数据导入')
  const byId = (p: Post) => p.id
  const full = periodPosts(key, false)
  for (const board of ['all', 'image', 'tutorial', 'deal']) {
    const expected = dailyPosts(full, at, key, false, false, board)
    assert.deepEqual(boardRows([], at, key, false, board).map(byId), expected.map(byId))
    const publicRows = periodCandidates(key, false, at, board, (p) => (publicSource(p) ? p : undefined))
    const actual = dailyPosts(publicRows, at, key, false, false, board)
    assert.deepEqual(
      actual.map(byId),
      dailyPosts(full.filter(publicSource), at, key, false, false, board).map(byId),
    )
    assert.ok(actual.every((p) => p.id !== '9005100'))
    if (board === 'all') assert.equal(actual.length, 100)
  }
  const compare = (a: ReturnType<typeof dailyAccounts>) =>
    a.map((p) => [p.person.handle, p.value, p.posts, p.views, p.pair])
  const people = all<import('../shared/types.ts').Person>('person')
  for (const weekly of [false, true]) {
    const whole = periodPosts(key, weekly)
    for (const growth of [false, true]) {
      assert.deepEqual(
        compare(boardAccounts([], at, key, weekly, growth)),
        compare(dailyAccounts(people, whole, at, key, weekly, growth)),
      )
    }
  }
  const late = at + 2 * DAY
  ingest(
    { posts: [row(237331, 'pulse' + (331 % 17), 1000000, { at: at - 331 * 3000, fetched: late })] },
    'FxEmbed',
  )
  assert.deepEqual(boardRows([], late, key, false, 'all').map(byId), dailyPosts(full, at, key).map(byId))
})

test('往期分享和战绩链接包含榜种、定格日和分类，周榜日期落在周一', async () => {
  const { dailyRoute, dailyLink } = await import('../shared/dailyLink.ts')
  for (const kind of ['posts', 'accounts', 'articles'] as const) {
    for (const week of [true, false]) {
      const day = '2026-12-18'
      const link = dailyLink(kind, day, week, kind === 'accounts' ? 'growth' : 'dark')
      const url = new URL('/zh-CN' + link, 'http://localhost')
      const result = dailyRoute(url.pathname, url.search)!
      assert.equal(result.kind, kind)
      assert.equal(result.params.get('date'), week ? '2026-12-14' : day)
      assert.equal(result.params.get('period'), week ? 'week' : null)
      assert.equal(result.params.get('channel'), !week && kind === 'posts' ? 'dark' : null)
      assert.equal(result.params.get('board'), !week && kind === 'accounts' ? 'growth' : null)
    }
  }
  assert.equal(
    dailyLink('posts', '2026-12-18', false, 'article'),
    '/rankings/daily/2026-12-18?board=longform',
  )
  assert.equal(dailyRoute('rankings/daily', '?board=longform')!.filter, '?channel=article')
  assert.equal(dailyRoute('rankings/daily', '?board=toString')!.filter, '')
  assert.equal(dailyRoute('rankings/daily/2026-02-31', '')!.filter, '')
  assert.equal(dailyRoute('rankings/accounts', ''), undefined)
})
