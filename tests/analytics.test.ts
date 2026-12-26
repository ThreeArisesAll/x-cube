import test from 'node:test'
import assert from 'node:assert/strict'
import {
  ageFraction,
  baselines,
  change,
  dailyPosts,
  dailyWindow,
  engagement,
  enrich,
  isChinese,
  median,
  multiple,
  rankAccounts,
  rankPosts,
  velocity,
  worthComment,
  quality,
  qualityScorer,
  eligibleArticle,
  articleActions,
} from '../shared/analytics.ts'
import { dateKey, DAY, weekKey, HOUR } from '../shared/types.ts'
import type { Post, Person } from '../shared/types.ts'
import { matchedSample, matchedEffect, related, topics } from '../shared/radar.ts'
import { normalized, mergePost, parseCSV, parseInput, snowflake, parseLink } from '../server/ingest.ts'
import { rowsFromSearch } from '../server/grok.ts'
import { styleCheck } from '../shared/health.ts'
const at = Date.parse('2026-12-17T08:00Z')
const post = (i: number, change: Partial<Post> = {}): Post => ({
  id: String(100000 + i),
  type: '原创',
  form: '纯文字',
  name: 'Alice',
  handle: 'alice',
  text: '实测中文写作工具的三个方法',
  at: at - DAY - i * 60000,
  fetched: at,
  views: 100 + i,
  likes: 10,
  replies: 4,
  reposts: 1,
  quotes: 1,
  bookmarks: 8,
  url: 'https://x.com/alice/status/' + (100000 + i),
  history: [],
  source: 'test',
  ...change,
})
test('北京时间分日、周一分周、日榜次日上午八点定格', () => {
  assert.equal(dateKey(Date.parse('2026-12-16T15:59:59Z')), '2026-12-16')
  assert.equal(dateKey(Date.parse('2026-12-16T16:00:00Z')), '2026-12-17')
  assert.equal(weekKey(at), '2026-12-14')
  const range = dailyWindow('2026-12-16')
  assert.equal(range.freeze, Date.parse('2026-12-17T00:00Z'))
  assert.equal(dailyWindow('2026-12-16', true).freeze, Date.parse('2026-12-21T00:00Z'))
  const p = post(1, {
    history: [
      { at: range.to, views: 38 },
      { at: at, views: 101 },
    ],
  })
  assert.equal(dailyPosts([p], at, '2026-12-16')[0].views, 38)
})
test('基线只用成熟原创和引用，忽略回复、过期和缺值', () => {
  const nine = Array.from({ length: 9 }, (_, i) => post(i))
  const rest = [
    post(11, { at: at - DAY + 1 }),
    post(12, { at: at - 31 * DAY }),
    post(13, { views: null }),
    post(14, { type: '回复' }),
    post(15, { type: '转发' }),
  ]
  assert.equal(baselines([...nine, ...rest], at).size, 0)
  const rows = enrich([...nine, ...rest, post(24, { type: '引用', views: 300 })], at)
  assert.equal(rows[0].baseline, 200)
  assert.equal(median([300, 200, 400, 100]), 250)
  assert.deepEqual([0.8, 1, 2, 3, 6, 12, 24].map(ageFraction), [0.11, 0.36, 0.46, 0.56, 0.73, 0.91, 1])
  assert.equal(multiple(post(0, { views: 200, baseline: 200 }), at), 1)
  assert.equal(multiple(post(0, { views: null, baseline: 200 }), at), null)
})
test('飙升使用最接近一小时的有效两次快照', () => {
  const p = post(1, {
    views: 1100,
    history: [
      { at: at - 70 * 60000, views: 150 },
      { at: at - HOUR, views: 500 },
      { at, views: 1100 },
    ],
  })
  assert.equal(velocity(p, at), 600)
  assert.equal(velocity(p, at + 3 * HOUR), null)
  assert.equal(velocity(post(2, { views: 75, at: at - HOUR / 2 }), at), 150)
  assert.equal(velocity(post(3), at), null)
})
test('中文过滤、排序、时窗和讨论标签', () => {
  assert.equal(isChinese('Hello from a new AI product.'), false)
  assert.equal(isChinese('Astra 实测 http://example.com'), true)
  assert.equal(isChinese('これはテストです。'), false)
  assert.equal(isChinese('あい'), true)
  assert.equal(isChinese('あいう' + '文'.repeat(12)), false)
  assert.equal(isChinese('あいう' + '文'.repeat(13)), true)
  const a = post(0, { likes: 6, replies: 20 }),
    b = post(1, { likes: 33, replies: 150 }),
    c = post(6, { likes: 90, type: '回复' })
  assert.deepEqual(
    rankPosts([a, b, c], at, { sort: 'likes', window: '7d' }).map((p) => p.id),
    [b.id, a.id],
  )
  assert.equal(rankPosts([a, b], at, { window: '24h' }).length, 1)
  assert.ok(worthComment(b))
  assert.equal(worthComment(post(4, { views: 1e6, likes: 1e4 })), false)
  assert.equal(engagement(a), 5 * (20 + 1 + 8) + 1 + 0.708 * 6)
})
test('长文分区、候选阈值与质量评分', () => {
  const a = post(1, { form: '长文', views: 3000, bookmarks: 300 }),
    b = post(2, { form: '长文', views: 10000, region: 'overseas' }),
    c = post(3, { form: '长文', views: 1800 })
  assert.equal(eligibleArticle(a), true)
  assert.equal(eligibleArticle(b), true)
  assert.equal(eligibleArticle(c), false)
  assert.equal(rankPosts([a, b, c], at, { articles: true }).length, 1)
  assert.equal(rankPosts([a, b, c], at, { articles: true, zone: 'overseas' })[0], b)
  assert.ok(articleActions(a, [a, b, c]).includes('值得二创'))
  assert.ok(quality(a, [a, b, c], at)!.score > 0)
})
test('账号榜的评论、增长和缺失快照', () => {
  const person: Person = {
    handle: 'alice',
    name: 'Alice',
    history: [
      { at: at - DAY, followers: 100, following: 1, posts: 48 },
      { at, followers: 104, following: null, posts: 57 },
    ],
  }
  assert.equal(change(person, at, DAY), 4)
  assert.equal(change(person, at, 7 * DAY), null)
  assert.equal(rankAccounts([person], [post(1, { at: at - 1200 })], at, 'replies')[0].value, 8)
  assert.equal(rankAccounts([person], [post(1, { at: at - 1200 })], at, 'received')[0].value, 4)
})
test('同作者分析在缺少对照时返回空值，充足样本时提供区间', () => {
  const posts = Array.from({ length: 12 }, (_, i) =>
    post(i, { structure: i < 6 ? '清单' : '对比', views: i < 3 ? 999 : 25 }),
  )
  const group = Array.from({ length: 10 }, (_, i) =>
    posts.map((p) => ({ ...p, handle: 'person' + i })),
  ).flat()
  const effect = matchedEffect(matchedSample(group, at), 'structure', '清单')
  assert.equal(effect.n, 10)
  assert.equal(effect.diff, 0.5)
  assert.equal(effect.low, 0.5)
  assert.equal(matchedEffect(matchedSample(posts, at), 'form', '视频').diff, null)
  assert.equal(topics(posts, at).length, 0)
  assert.equal(topics(group, at)[0].count, 120)
  assert.ok(related(posts, '写作工具').length)
  assert.ok(styleCheck('综上所述，我们要拥抱变化。').hits >= 2)
})
test('导入支持典型 CSV 表头和 19 位 ID，空收藏不变成 0', () => {
  const id = '2129916334897303776'
  const result = parseCSV(
    'Post id,Date,Post text,Post Link,Impressions,Likes,Bookmarks\n' +
      id +
      ',2026-12-07,"一个,段落",https://x.com/test/status/' +
      id +
      ',"5,010",32,',
    'test',
    at,
  )
  const p = result.posts[0]
  assert.equal(p.id, id)
  assert.equal(p.views, 5010)
  assert.equal(p.bookmarks, null)
  assert.equal(p.text, '一个,段落')
  assert.equal(p.at, snowflake(id))
  assert.ok(parseLink(p.url!))
  assert.throws(() => parseCSV('wrong,shape\n1,2', 'alice'))
  assert.equal(
    parseInput('Date,Followers,Following,Posts\n2026-12-03,14,10,50', 'test').people![0].history[0].posts,
    50,
  )
})
test('拒绝无效来源、异常时间与伪造链接', () => {
  assert.throws(() =>
    normalized({ url: 'https://x.com/alice/status/100001', handle: 'bob', at }, 'test', at),
  )
  assert.throws(() => normalized({ id: '11111', handle: 'alice', at: at + DAY }, 'test', at))
  assert.equal(parseLink('https://x.com.evil.test/alice/status/123456'), null)
  assert.throws(() =>
    parseInput('{"signals":[{"kind":"payouts","handle":"alice","text":"没有引用","at":1}]}', 'alice'),
  )
})
test('合并快照保留历史指标，重复导入不会重复采样', () => {
  const a = normalized(post(2, { fetched: at - 3600000 }), 'a', at)
  const b = normalized(post(2, { views: 250, bookmarks: null }), 'b', at)
  const p = mergePost(a, b),
    repeat = mergePost(p, b)
  assert.equal(repeat.bookmarks, 8)
  assert.equal(repeat.history.length, 2)
  assert.equal(repeat.views, 250)
  assert.equal(mergePost(p, a).views, 250)
})
test('X Search 仅接收带有效链接与可解析时间的行', () => {
  const data = rowsFromSearch(
    '样本\\n[["https://x.com/example/status/2129916334897303776","name",null,"公开内容",99,1],["bad"]]'.replace(
      '\\n',
      '\n',
    ),
    at,
  )
  assert.equal(data.length, 1)
  assert.equal(data[0].views, 99)
  assert.equal(data[0].replies, null)
})

test('极速飙升需至少二十条具备双快照的帖子', () => {
  const rows = Array.from({ length: 20 }, (_, i) =>
    post(i, {
      views: 200 + i,
      at: at - 2 * HOUR,
      history: [
        { at: at - HOUR, views: 100 },
        { at, views: 200 + i },
      ],
    }),
  )
  assert.equal(rankPosts(rows.slice(0, 19), at, { tab: 'surge' }).length, 0)
  assert.equal(rankPosts(rows, at, { tab: 'surge' })[0].views, 219)
})
test('自然日涨粉与滚动 24 小时分开计算，未覆盖日期保留缺失', async () => {
  const { dailyGrowth } = await import('../shared/analytics.ts')
  const result = parseCSV('Date,New follows,Unfollows\n2026-12-16,4,8', 'alice', at)
  const p = result.people![0]
  p.history = [
    { at: at - DAY, followers: 202, following: null, posts: null },
    { at, followers: 200, following: null, posts: null },
  ]
  assert.equal(dailyGrowth(p, '2026-12-16'), -4)
  assert.equal(dailyGrowth(p, '2026-12-14'), null)
  assert.equal(change(p, at, DAY), -2)
})
test('历史名次在今日更新后保持原快照，实时榜不产生已夺冠记录', async () => {
  const { appearances } = await import('../shared/analytics.ts')
  const rows = [
    post(0, { at: at - 2 * HOUR }),
    post(1, {
      views: 900,
      history: [
        { at: at - 2 * HOUR, views: 120 },
        { at, views: 900 },
      ],
    }),
    post(2, { at: at - DAY * 2 }),
    post(3, { at: at - DAY * 3 }),
    post(4, { at: at - DAY * 5 }),
  ]
  const r = appearances(rows, at, 'Alice')
  assert.equal(r.items.length, 4)
  assert.ok(r.items.every((x) => x.reconstructed))
  assert.equal(r.count, 0)
  assert.equal(r.longest, 0)
  assert.equal(r.wins, 0)
  assert.equal(r.items[0].views, 120)
  assert.ok(r.items.every((x) => x.date !== dateKey(at)))
  const { makeEdition } = await import('../shared/editions.ts')
  const archive = [1, 2, 3, 4, 5].map((i) => makeEdition([], rows, at, dateKey(at - i * DAY), false, at))
  const actual = appearances(rows, at, 'Alice', 'day', archive)
  assert.equal(actual.count, 4)
  assert.equal(actual.longest, 3)
  assert.equal(actual.wins, 4)
})
test('长文日榜在定格时按收藏排名并按当时数据判定上榜资格', () => {
  const freeze = dailyWindow('2026-12-16').freeze
  const a = post(1, {
    form: '长文',
    views: 60000,
    bookmarks: 1024,
    history: [
      { at: freeze - 1000, views: 22000, bookmarks: 301 },
      { at, views: 60000, bookmarks: 1024 },
    ],
  })
  const b = post(2, {
    form: '长文',
    handle: 'bob',
    views: 27000,
    bookmarks: 800,
    history: [{ at: freeze, views: 12000, bookmarks: 500 }],
  })
  const c = post(3, {
    form: '长文',
    handle: 'carl',
    views: 81000,
    bookmarks: 1500,
    history: [{ at: freeze, views: 70000, bookmarks: 23 }],
  })
  const articles = dailyPosts([a, b, c], at, '2026-12-16', false, true)
  assert.deepEqual(
    articles.map((x) => x.id),
    [b.id, a.id],
  )
  assert.equal(articles[0].bookmarks, 500)
  assert.equal(dailyPosts([a, b, c], at, '2026-12-16')[0].id, c.id)
})
test('长文缺少作者基线时采用 55% 和 45% 两个权重，未满一天标为预估', () => {
  const rows = Array.from({ length: 10 }, (_, i) =>
    post(i + 1, { form: '长文', bookmarks: 20 + i, views: 10000 + i * 20000 }),
  )
  const p = post(1, { form: '长文', bookmarks: 400, views: 1e8 })
  const q = quality(p, rows, at)!
  assert.equal(q.rel, null)
  assert.equal(q.score, 55)
  assert.equal(q.projected, false)
  assert.equal(quality({ ...p, at: at - HOUR }, rows, at)?.projected, true)
})
test('批量质量分只统计严格低于目标的样本，保留预估、空值和同分次序', () => {
  const article = (i: number, change: Partial<Post> = {}) =>
    post(i, {
      handle: 'writer' + i,
      at: at - DAY,
      form: '长文',
      views: 1000,
      bookmarks: 400,
      baseline: 1000,
      ...change,
    })
  const rows = [
    article(1),
    article(2),
    article(3, { views: 500, bookmarks: 300 }),
    article(4, { baseline: undefined, bookmarks: 800 }),
    article(5, { at: at - HOUR, bookmarks: 350 }),
    article(6, { views: 0 }),
    article(7, { at: at - 90 * DAY }),
    article(8, { region: 'overseas' }),
  ]
  const grade = qualityScorer(rows, at)
  assert.deepEqual(
    rows.map(grade),
    rows.map((p) => quality(p, rows, at)),
  )
  assert.deepEqual(grade(rows[0]), {
    size: 0.25,
    efficiency: 0,
    rel: 1 / 3,
    score: 18,
    projected: false,
    count: 4,
  })
  assert.equal(grade(rows[5]), null)
  assert.equal(qualityScorer([rows[0]], at)(rows[1]), null)
  for (const articles of [true, false])
    assert.deepEqual(
      rankPosts(rows, at, { window: '7d', sort: 'quality', articles }).map((p) => p.id),
      [4, 5, 2, 1, 3, 6].map((i) => rows[i - 1].id),
    )
})
test('以中文表述的海外长文摘要不混入中文推文榜', () => {
  const p = post(1, { region: 'overseas', form: '长文', bookmarks: 500 })
  assert.equal(rankPosts([p], at, { window: '7d' }).length, 0)
  assert.equal(rankPosts([p], at, { window: '7d', zone: 'overseas', articles: true }).length, 1)
})

test('点赞更新不会把沿用的浏览数写成一次新测量，外部热帖单独计算', async () => {
  const { pace, measuredSurge } = await import('../shared/analytics.ts')
  const prev = post(20, {
    fetched: at - 20 * 60000,
    views: 600,
    history: [
      { at: at - 80 * 60000, views: 100 },
      { at: at - 20 * 60000, views: 600 },
    ],
  })
  const latest = mergePost(prev, post(20, { likes: 80, views: null }))
  assert.equal(latest.views, 600)
  assert.equal(velocity(latest, at), 500)
  assert.equal(pace(latest, at)?.latest, prev.fetched)
  assert.equal(velocity(latest, at + 105 * 60000), null)
  const hot = { ...latest, hotOnly: true }
  assert.equal(measuredSurge(hot, at), false)
  assert.equal(measuredSurge(latest, at), true)
  assert.equal(mergePost(hot, prev).hotOnly, undefined)
  assert.equal(mergePost(prev, hot).hotOnly, undefined)
  assert.equal(mergePost(hot, hot).hotOnly, true)
})

test('只有粉丝变化的中间快照不覆盖关注和累计发帖，账号变化按实际间隔计数', async () => {
  const { observationChanges, changePair } = await import('../shared/analytics.ts')
  const p: Person = {
    name: 'A',
    handle: 'alice',
    history: [
      { at: at - 2 * HOUR, followers: 1200, following: 500, posts: 5000 },
      { at: at - HOUR, followers: 1206, following: null, posts: null },
      { at, followers: 1206, following: 499, posts: 5002 },
    ],
  }
  const rows = observationChanges(
    p,
    [post(1, { at: at - 80000 }), post(2, { at: at - HOUR, type: '回复' })],
    at - HOUR,
    at,
  )
  assert.equal(rows.length, 2)
  assert.equal(rows[0].following, null)
  assert.equal(rows[0].replies, 1)
  assert.equal(rows[1].followers!.change, 0)
  assert.equal(rows[1].following?.change, -1)
  assert.equal(rows[1].posts?.since, at - 2 * HOUR)
  assert.equal(rows[1].posts?.change, 2)
  assert.equal(rows[1].published, 1)
  assert.equal(rows[1].replies, 0)
  const pair = changePair(p, at + 45 * 60000, HOUR)!
  assert.deepEqual(pair, { from: at - HOUR, to: at, before: 1206, after: 1206, value: 0 })
  assert.equal(changePair(p, at + 45 * 60000, HOUR, 'followers', true), null)
  assert.equal(changePair(p, at + 3 * HOUR, HOUR), null)
})
test('飙升区分估算和实测，前 5% 另有最低增速，观测过期后不再推算', async () => {
  const { pace, surgeLeaders } = await import('../shared/analytics.ts')
  const rows = Array.from({ length: 40 }, (_, i) =>
    post(i, { at: at - HOUR / 2, views: i === 0 ? 1000 : 75 }),
  )
  assert.equal(pace(rows[0], at)?.estimated, true)
  assert.equal(pace(rows[0], at + 40 * 60000), null)
  assert.deepEqual([...surgeLeaders(rows, at)], [rows[0].id])
  assert.deepEqual(rankPosts(rows, at, { tab: 'surge' }), [])
})
test('雷达跨期覆盖、作者去重与分区隔离，不把单日缺样算成起量', async () => {
  const { coverage } = await import('../shared/radar.ts')
  const rows = Array.from({ length: 3 }, (_, i) =>
    post(i, { at: at - HOUR, handle: 'n' + i, topic: 'Nova' }),
  )
  const prior = post(20, { handle: 'p1', at: at - DAY - HOUR, topic: 'Gemini' })
  const outside = post(21, { handle: 'p2', at: at - DAY - HOUR, topic: 'Gemini', hotOnly: true })
  const mixed = [...rows, prior, outside]
  assert.equal(coverage(mixed, at, 1).comparable, false)
  assert.equal(topics(mixed, at, 1)[0].rising, false)
  mixed.push({ ...outside, hotOnly: false })
  assert.equal(coverage(mixed, at, 1).comparable, true)
  assert.equal(topics(mixed, at, 1)[0].rising, true)
})

test('长文先去重再按指标排序，跨作者仅凭摘要相似不能认定重复', async () => {
  const { distinctArticles } = await import('../shared/articles.ts')
  const a = post(42, {
    title: '使用智能助手完成产品开发和发布的二十个细节',
    form: '长文',
    bookmarks: 310,
    views: 61000,
  })
  const b = post(43, {
    title: '使用智能助手完成产品开发和发布的二十个细节！',
    form: '长文',
    bookmarks: 380,
    views: 30000,
  })
  const c = post(44, { form: '长文', handle: 'another', bookmarks: 501, views: 23000 })
  const all = [a, b, c]
  const select = (p: Post) => (p === b ? 90 : 80)
  assert.deepEqual(
    distinctArticles(all, all, select).map((p) => p.id),
    [b.id, c.id],
  )
  assert.deepEqual(
    distinctArticles([...all].reverse(), all, select).map((p) => p.id),
    [c.id, b.id],
  )
  const written = all.map((x) => ({
    ...x,
    article: '这是一篇完整的文章，包含足够多的段落和实际例子。'.repeat(20),
  }))
  assert.deepEqual(
    distinctArticles(written, written, () => 85).map((p) => p.id),
    [c.id],
  )
  const rows = (sort: string) =>
    rankPosts(all, at, { articles: true, sort })
      .map((r) => r.id)
      .sort()
  assert.deepEqual(rows('likes'), rows('views'))
  assert.equal(rows('likes').length, 2)
})
test('人工核对过的长文标题不受摘要复采影响', () => {
  const original = post(35, { title: 'X 原页标题', form: '长文', articleCheckedAt: at - HOUR })
  const refresh = post(35, { title: '简短摘要', form: '纯文字', fetched: at + HOUR })
  const result = mergePost(original, refresh)
  assert.equal(result.form, '长文')
  assert.equal(result.title, 'X 原页标题')
})

test('四榜按跑赢条数排序，涨跌比较两期的实际可比比例', async () => {
  const { patternStats, personalDistribution } = await import('../shared/radar.ts')
  const rows = [
    ...Array.from({ length: 8 }, (_, i) =>
      post(i, { at: at - 3 * DAY, structure: '清单', views: i < 1 ? 900 : 150, baseline: 300 }),
    ),
    ...Array.from({ length: 3 }, (_, i) =>
      post(i + 10, { at: at - 3 * DAY, structure: '对比', views: i < 2 ? 800 : 150, baseline: 300 }),
    ),
    ...Array.from({ length: 4 }, (_, i) =>
      post(i + 20, { at: at - 10 * DAY, structure: '对比', views: i < 1 ? 900 : 150, baseline: 300 }),
    ),
    post(30, { structure: '对比', views: 700, baseline: undefined }),
  ]
  const ranked = patternStats(rows, at, 'structure')
  assert.equal(ranked[0].name, '对比')
  assert.equal(ranked[0].count, 4)
  assert.equal(ranked[0].measured, 3)
  assert.equal(ranked[0].winners, 2)
  assert.equal(ranked[0].rateChange, 41.7)
  assert.equal(ranked[1].rateChange, null)
  const owner = personalDistribution(
    Array.from({ length: 20 }, (_, i) => post(i, { views: 50 * i })),
    at,
    'form',
  )
  assert.equal(owner.total, 20)
  assert.equal(owner.average, 0.25)
  assert.equal(owner.rows[0].relative, 0)
})
test('热门话题至少五位非推广作者，示例按作者去重，单人重复发帖不够', async () => {
  const { trendingTopics, examplesByAuthor } = await import('../shared/radar.ts')
  const rows = Array.from({ length: 7 }, (_, i) =>
    post(i, {
      topic: 'Nova 详情',
      handle: i === 1 ? 'a0' : 'a' + i,
      views: 600 - i,
      at: at - HOUR,
      sponsored: i > 4,
    }),
  )
  assert.equal(trendingTopics(rows, at).length, 0)
  rows[5].sponsored = false
  const t = trendingTopics(rows, at)[0]
  assert.equal(t.authors, 5)
  assert.equal(t.count, 7)
  assert.deepEqual(
    examplesByAuthor(t.rows).map((p) => p.handle),
    ['a0', 'a2', 'a3'],
  )
})

test('长文互不相似时不做质量分全表扫描，边界满七天的同标题保留', async () => {
  const { distinctArticles } = await import('../shared/articles.ts')
  const same = { form: '长文' as const, title: '如何处理成千上万条数据' }
  const rows = [
    post(1, { ...same, at: at - DAY }),
    post(2, { ...same, at: at - 8 * DAY }),
    post(3, { ...same, title: '周末街头拍摄的十个技巧' }),
  ]
  const selected = distinctArticles(rows, rows, () => {
    throw Error('没有相似项应跳过评分')
  })
  assert.deepEqual(selected, rows)
})

test('长文重复字对按出现次数匹配，与原 Dice 结果一致，严格执行 200 字和 0.90 边界', async () => {
  const { diceCoefficient } = await import('dice-coefficient')
  const { distinctArticles } = await import('../shared/articles.ts')
  const matched = (a: string, b: string) => {
    const x = post(200, { form: '长文', article: a })
    const y = post(201, { form: '长文', article: b, handle: 'another' })
    return distinctArticles([x], [x, y], () => 0).length === 0
  }
  assert.equal(matched('甲'.repeat(199), '甲'.repeat(199)), false)
  assert.equal(matched('甲'.repeat(201), '甲'.repeat(181) + '乙'.repeat(20)), true)
  assert.equal(matched('甲'.repeat(201), '甲'.repeat(180) + '乙'.repeat(21)), false)
  assert.equal(matched('中文Ａ！'.repeat(98), '中文a'.repeat(98)), true)
  const sequence = 'go中文長文作品正文数据比较書測'.repeat(23)
  for (let n = 0; n <= sequence.length; n += 9) {
    const other = sequence.slice(n) + '例'.repeat((n * 3) % 90)
    const expected =
      other.length >= 200 && diceCoefficient(sequence.toLowerCase(), other.toLowerCase()) >= 0.9
    assert.equal(matched(sequence, other), expected)
    assert.equal(matched(other, sequence), expected)
  }
  const original = post(300, { form: '长文', article: sequence })
  const similar = post(301, { form: '长文', article: sequence.slice(3) + '新改动', handle: 'different' })
  const different = post(302, { form: '长文', article: '独立文字'.repeat(100), handle: 'third' })
  for (const order of [
    [original, similar, different],
    [different, similar, original],
  ]) {
    assert.deepEqual(
      distinctArticles(order, order, () => 0)
        .map((p) => p.id)
        .sort(),
      [similar.id, different.id].sort(),
    )
  }
})

test('外文长文先取曝光最高五百篇再执行互动门槛，中文贡献榜使用截断前的全部候选', () => {
  const rows = Array.from({ length: 501 }, (_, i) =>
    post(i + 1000, {
      handle: 'writer' + i,
      region: 'overseas',
      text: 'Test ' + i,
      form: '长文',
      bookmarks: i === 500 ? 1000 : 0,
      views: 9000 - i,
      likes: 10,
      replies: 0,
      reposts: 0,
      quotes: 0,
      at: at - HOUR,
    }),
  )
  assert.equal(rankPosts(rows, at, { articles: true, zone: 'overseas', sort: 'bookmarks' }).length, 0)
  const zh = rows
    .slice(0, 67)
    .map((p) => ({ ...p, region: 'zh' as const, text: '独立公开文字' + p.id, bookmarks: 400 }))
  assert.equal(rankPosts(zh, at, { articles: true }).length, 50)
  assert.equal(rankPosts(zh, at, { articles: true, allContributors: true }).length, 67)
})
test('长文评论建议按同区讨论率和绝对门槛，境外样本和过期作品不影响分位', () => {
  const a = post(6701, {
    form: '长文',
    region: 'zh',
    views: 1000,
    replies: 15,
    quotes: 0,
    likes: 999,
    bookmarks: 400,
  })
  const b = { ...a, id: '999111', replies: 100 }
  const others = Array.from({ length: 15 }, (_, i) => ({
    ...a,
    id: String(333000 + i),
    replies: 0,
    region: 'overseas' as const,
  }))
  const pool = [a, b, ...others, ...others.map((r) => ({ ...r, region: 'zh' as const, at: at - 91 * DAY }))]
  assert.ok(!articleActions(a, pool, at).includes('值得评论'))
  assert.ok(articleActions(b, pool, at).includes('值得评论'))
  assert.deepEqual(
    rankPosts(pool, at, { articles: true, action: '值得评论' }).map((p) => p.id),
    [b.id],
  )
})

test('雷达验证赛道内、全部和小号区间，证据门槛和统计标签不混用', async () => {
  const { evidenceTier, restrictAuthors } = await import('../shared/radarEvidence.ts')
  const strong = { n: 30, diff: 0.12, low: 0.06, high: 0.18 }
  const other = { n: 18, diff: -0.08, low: -0.11, high: -0.02 }
  const tier = (n: number) => evidenceTier('form', '视频', strong, { ...strong, n }, strong)
  assert.deepEqual(tier(30), { tier: '多用', smallConfirmed: true })
  assert.equal(tier(29).tier, '先看看')
  assert.equal(evidenceTier('form', '视频', other, strong, strong).tier, '先看看')
  assert.equal(evidenceTier('form', '视频', strong, strong, { ...strong, n: 9 }).smallConfirmed, false)
  assert.equal(
    evidenceTier('form', '图片', { ...strong, low: 0 }, { ...strong, low: 0 }, strong).tier,
    '证据不足',
  )
  assert.equal(evidenceTier('opening', '直接提问', strong, strong, strong).tier, '仅统计')
  assert.equal(evidenceTier('structure', '步骤教程', strong, strong, strong).tier, '仅统计')
  assert.equal(evidenceTier('type', '原创', strong, strong, strong).tier, '仅统计')
  const sample = matchedSample(
    Array.from({ length: 20 }, (_, i) => post(i)),
    at,
  )
  const focused = restrictAuthors(sample, (p) => p.views! >= 110)
  assert.equal(focused[0].threshold, sample[0].threshold)
  assert.equal(focused[0].wins, sample[0].wins)
  assert.equal(focused[0].list.length, 10)
})
test('雷达代表帖用作者基线、独立作者、促销和集中推广核查，清单需要编号', async () => {
  const { cardExamples, concentrated, topicExamples } = await import('../shared/radarEvidence.ts')
  const data = Array.from({ length: 8 }, (_, i) =>
    post(i, {
      handle: 'guest' + i,
      text: 'AI 1. 实测新工具',
      views: 8000 + i,
      topic: 'Tinywork',
      baseline: 1000,
      structure: '清单',
    }),
  )
  const blocked = concentrated(data, at)
  assert(blocked.has('Tinywork'))
  assert.equal(concentrated(data.slice(1), at).size, 0)
  assert.equal(
    concentrated(
      data.map((p) => ({ ...p, topic: 'Claude' })),
      at,
    ).size,
    0,
  )
  assert.deepEqual(cardExamples(data, at, 'structure', '清单', blocked, new Set()), [])
  const used = new Set<string>()
  const refs = cardExamples(
    [...data, { ...data[0], id: '222222', views: 9999, text: '没有编号' }],
    at,
    'structure',
    '清单',
    new Set(),
    used,
  )
  assert.equal(refs.length, 3)
  assert(!refs.some((r) => r.id === '222222'))
  const others = cardExamples(data, at, 'form', '纯文字', new Set(), used)
  assert.equal(used.size, 6)
  assert(others.every((p) => !refs.some((r) => p.id === r.id)))
  assert.deepEqual(
    topicExamples(
      [
        { ...data[1], views: 20000, baseline: 10000 },
        data[0],
        { ...data[2], sponsored: true },
        { ...data[3], views: 999 },
        { ...data[4], baseline: undefined },
        { ...data[5], text: 'AI 免费领取' },
        { ...data[0], views: 3000 },
      ],
      at,
    ).map((p) => p.id),
    [data[0].id, data[1].id],
  )
})
