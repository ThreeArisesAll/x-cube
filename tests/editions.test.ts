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
