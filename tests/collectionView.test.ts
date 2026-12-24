import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DAY, HOUR } from '../shared/types.ts'
import { readArchive } from '../shared/archive.ts'
import { parseInput } from '../server/ingest.ts'
import { baselines } from '../shared/analytics.ts'

const dir = mkdtempSync(join(tmpdir(), 'xw-monitor-'))
process.env.WORKSHOP_DATA = dir
const { db, createProfile, ingest, save, snapshotFor } = await import('../server/store.ts')
const { collectionView } = await import('../server/collectionView.ts')
const { exportFile } = await import('../server/export.ts')
after(() => {
  db.close()
  rmSync(dir, { recursive: true, force: true })
})
const id = createProfile('ViewMine', '我的工作区')
id.watched = ['WatchMe']
id.prefs.email = 'test-private@example.org'
save(id)
const at = Date.now() - 1000
const providers = { grok: false, email: false, video: false }
const recent = (handle: string, i: number) => ({
  id: String(98760000 + i),
  handle,
  at: at - i * 1000,
  text: '采集监测 ' + i,
  views: 100 + i,
  fetched: at,
})
ingest(
  {
    posts: [
      recent('ViewMine', 1),
      recent('WatchMe', 2),
      recent('OtherName', 3),
      ...Array.from({ length: 13 }, (_, i) => ({
        ...recent('Earlier', i + 4),
        at: at - DAY - (i + 1) * HOUR,
      })),
    ],
    people: [
      {
        handle: 'OtherName',
        name: '公开昵称',
        bio: '不在导出范围的本地备注',
        history: [{ at, followers: 40, following: 210, posts: 50 }],
      },
    ],
  },
  '公开样本',
)
test('监控和观察名单只载入需要的记录，作者总数与基线跟整库一致', () => {
  const whole = snapshotFor(id.me.id, providers, 'local')
  const data = collectionView(id.me.id, providers, 'local')
  assert.equal(data.collectionView!.posts, whole.posts.length)
  assert.equal(data.collectionView!.authors, whole.people.length)
  assert.equal(data.collectionView!.baselines, baselines(whole.posts, at).size)
  assert.deepEqual(
    data.posts.map((p) => p.handle),
    ['ViewMine', 'WatchMe'],
  )
  assert.deepEqual(
    data.people.map((p) => p.handle),
    ['ViewMine', 'WatchMe'],
  )
})
test('服务端按导出时窗读取公开内容，ZIP、CSV、JSON 核对行数与敏感字段隔离', () => {
  const z = exportFile(id.me.id, '24', 'zip')
  const parts = readArchive(z.data)
  assert.equal(z.posts, 3)
  assert.equal(z.people, 3)
  assert.ok(!JSON.stringify(parts).includes(id.prefs.email!))
  assert.ok(!JSON.stringify(parts).includes('本地备注'))
  const imported = parts.map((p) => parseInput(p.content, id.me.handle, at))
  assert.equal(imported.flatMap((p) => p.posts).length, z.posts)
  assert.equal(imported.flatMap((p) => p.people || []).length, z.people)
  assert.equal(exportFile(id.me.id, 'all', 'zip').posts, 16)
  const small = exportFile(id.me.id, '168', 'json')
  assert.equal(parseInput(small.data.toString(), id.me.handle).posts.length, 16)
  const csv = exportFile(id.me.id, '24', 'csv')
  assert.equal(parseInput(csv.data.toString(), id.me.handle).posts.length, 3)
})

test('实时账号榜只返回前 50 位，所有周期的汇总与本人快照、全库计算一致', async () => {
  const { rankAccounts } = await import('../shared/analytics.ts')
  const { liveAccounts } = await import('../server/liveAccounts.ts')
  const handles = Array.from({ length: 77 }, (_, i) => 'Counter' + i)
  ingest(
    {
      posts: handles.flatMap((handle, i) => [
        { ...recent(handle, 1000 + i), replies: i + 9, views: 90000 - i },
        { ...recent(handle, 2000 + i), type: '回复' as const, views: 9000 },
        { ...recent(handle, 3000 + i), hotOnly: true, views: 90000 + i },
      ]),
      people: handles.map((handle, i) => ({
        handle,
        name: handle,
        history: [30 * DAY, 7 * DAY, DAY, HOUR, 0].map((age, j) => ({
          at: at - age,
          posts: 50 * i + j * 3,
          following: null,
          followers: 310 + i * j,
        })),
      })),
    },
    '测试',
  )
  const whole = snapshotFor(id.me.id, providers, 'local')
  for (const win of ['1h', '24h', '7d', '30d']) {
    for (const board of ['posts', 'received', 'growth', 'total_views', 'replies']) {
      const full = rankAccounts(whole.people, whole.posts, at, board, win)
      const partial = liveAccounts(id.me.id, providers, 'local', 'window=' + win + '&board=' + board)
      assert.equal(partial.posts.length, 0)
      assert.equal(partial.liveAccounts!.total, full.length)
      assert.deepEqual(partial.liveAccounts!.rows, full.slice(0, 50))
      if (board === 'replies')
        assert.equal(
          partial.liveAccounts!.rows[0].sent,
          win === '1h' ? 2 : win === '24h' ? 5 : win === '7d' ? 8 : 11,
        )
    }
  }
})
test('长文页只传文章，普通帖提供作者基线，排序不因抽取变化', async () => {
  const { articleView } = await import('../server/liveAccounts.ts')
  const { rankPosts } = await import('../shared/analytics.ts')
  const p = { ...recent('Earlier', 4122), bookmarks: 800, form: '长文' as const, title: '真实样本里的文章' }
  ingest({ posts: [p] }, '测试')
  const whole = snapshotFor(id.me.id, providers, 'local')
  const partial = articleView(id.me.id, providers, 'local')
  assert.equal(partial.posts.length, 1)
  assert.ok(partial.posts[0].baseline)
  assert.deepEqual(
    rankPosts(partial.posts, at, { articles: true }),
    rankPosts(whole.posts, at, { articles: true }),
  )
})

test('雷达、简报和个人页只返回所需帖子，话题作者数、公式、样本名次与整库一致', async () => {
  const { researchView } = await import('../server/research.ts')
  const { evidenceFor } = await import('../server/evidence.ts')
  const { coverage, trendingTopics, patternStats, matchedSample, matchedEffect } =
    await import('../shared/radar.ts')
  const { trackedOriginal, rankPosts } = await import('../shared/analytics.ts')
  const { formulas } = await import('../shared/formulas.ts')
  const full = snapshotFor(id.me.id, providers, 'local'),
    at = full.dataAt
  const pool = full.posts.filter(trackedOriginal)
  const radar = researchView(id.me.id, providers, 'local', 'radar', 3)
  const actual = radar.research!.radar!
  assert.deepEqual(actual.weekly, coverage(pool, at))
  assert.deepEqual(actual.compare, coverage(pool, at, 3))
  assert.deepEqual(
    actual.topics.map((t) => [t.name, t.authors, t.count]),
    trendingTopics(pool, at, 3).map((t) => [t.name, t.authors, t.count]),
  )
  assert.deepEqual(
    radar.research!.cards.map((c) => [c.id, c.authors, c.winners]),
    formulas(full.posts, at).map((c) => [c.id, c.authors, c.winners]),
  )
  assert.deepEqual(
    actual.table.form.map((p) => p.rows.map((r) => r.id)),
    patternStats(pool, at, 'form')
      .slice(0, 8)
      .map((p) => p.rows.slice(0, 15).map((r) => r.id)),
  )
  assert.ok(radar.posts.every((p) => p.handle === id.me.handle))
  const briefing = researchView(id.me.id, providers, 'local', 'brief').research!.brief!
  assert.deepEqual(
    briefing.replies.map((p) => p.id),
    rankPosts(
      pool.filter((p) => p.handle !== id.me.handle),
      at,
      { sort: 'replies' },
    )
      .slice(0, 5)
      .map((p) => p.id),
  )
  const account = researchView(id.me.id, providers, 'local', 'account')
  assert.deepEqual(
    account.posts.map((p) => p.handle),
    ['ViewMine', 'WatchMe'],
  )
  const evidence = evidenceFor('form')
  assert.equal(evidence[0].n, matchedEffect(matchedSample(pool, at), 'form', evidence[0].name).n)
})
test('更新互动指标沿用分词结果，更换原始内容时同时重算话题与推广标记', async () => {
  const { annotate } = await import('../server/annotations.ts')
  const { normalized } = await import('../server/ingest.ts')
  const { topicOf, promotional } = await import('../shared/radar.ts')
  const initial = annotate(
    normalized({ ...recent('NodeTest', 88001), text: 'Claude Code 在项目里能做什么？' }, '测试'),
  )
  const more = annotate({ ...initial, views: 99999 }, initial)
  assert.equal(initial.analysis, more.analysis)
  assert.equal(topicOf(more), 'Claude Code')
  const edited = annotate({ ...more, text: '广告合作 新版 GPT-6.3 上线了' }, more)
  assert.notEqual(edited.analysis, more.analysis)
  assert.equal(topicOf(edited), 'GPT-6.3')
  assert.equal(promotional(edited), true)
})

test('单帖页用全文索引找共同词数最高的作品，保留原生引用和日榜名次，改文本时同步移除旧词', async () => {
  const { insightView } = await import('../server/insight.ts')
  const { wordIndex, get } = await import('../server/store.ts')
  const { related } = await import('../shared/radar.ts')
  const { dailyPosts } = await import('../shared/analytics.ts')
  const { dateKey } = await import('../shared/types.ts')
  const base = { ...recent('OriginalA', 18001), text: '机器手臂 机器人 终端 视角 GPT 6.3', views: 10000000 }
  const quote = {
    ...recent('AuthorB', 18002),
    text: '这是没有原链接的一条原生引用',
    type: '引用' as const,
    quoted: { id: base.id, handle: base.handle },
  }
  const same = { ...recent('AuthorC', 18003), text: '机器人 终端 视角 6.3' }
  const unrelated = { ...recent('AuthorD', 18004), text: '旧消息' }
  ingest({ posts: [base, quote, same, unrelated] }, '测试')
  const full = snapshotFor(id.me.id, providers, 'local')
  const page = insightView(id.me.id, providers, 'local', base.id)
  const keys = (xs: { id: string }[]) => xs.map((p) => p.id)
  assert.deepEqual(keys(page.insight!.quotes), [quote.id])
  assert.deepEqual(
    keys(page.insight!.related),
    keys(
      related(
        full.posts.filter((p) => p.id !== base.id),
        base.text,
      ).slice(0, 4),
    ),
  )
  assert.equal(
    page.selectedRank!.rank,
    dailyPosts(full.posts, at, dateKey(base.at)).findIndex((p) => p.id === base.id) + 1,
  )
  assert.equal(page.posts.length, 1)
  const p = get<import('../shared/types.ts').Post>('post', base.id)!
  ingest({ posts: [{ ...same, text: '不相干的条目', fetched: at + 2 }] }, '测试')
  assert.ok(!keys(wordIndex.related(p)).includes(same.id))
  assert.throws(() =>
    ingest(
      {
        posts: [
          { ...unrelated, text: '终端 机器人', fetched: at + 2 },
          { ...quote, handle: 'AnotherName' },
        ],
      },
      '测试',
    ),
  )
  assert.ok(!keys(wordIndex.related(p)).includes(unrelated.id))
})

test('雷达详情在全时段汇总，按排序翻页，保留窗口外首发和无推广作者，写作台取足 30 天参考', async () => {
  const { topicView, writingView } = await import('../server/writing.ts')
  const { topics, examplesByAuthor, promotional } = await import('../shared/radar.ts')
  const name = '#编排'
  const batch = Array.from({ length: 125 }, (_, i) => ({
    ...recent('case' + (i % 14), 50000 + i),
    text: name + ' 真实投稿示例 ' + i,
    at: at - (i === 0 ? 40 * DAY : i < 8 ? 17 * DAY : i < 11 ? 4 * DAY : i * 65000),
    bookmarks: i % 17,
    replies: i % 8,
    views: 1000 - i,
    sponsored: i % 9 === 0,
  }))
  ingest({ posts: batch }, '测试')
  const whole = snapshotFor(id.me.id, providers, 'local')
  for (const [window, days] of [
    ['24h', 1],
    ['72h', 3],
    ['7d', 7],
    ['30d', 30],
  ] as const) {
    const expected = topics(whole.posts, whole.dataAt, days).find((t) => t.name === name)!
    assert.equal(expected.first, batch[0].at)
    for (const sort of ['views', 'time', 'bookmarks', 'replies'] as const) {
      const rows = [...expected.rows].sort((a, b) =>
        sort === 'time' ? b.at - a.at : (b[sort] ?? 0) - (a[sort] ?? 0),
      )
      const ids: string[] = []
      for (let start = 1; start <= rows.length; start += 50) {
        const params = new URLSearchParams({ name, window, sort, start: String(start) })
        const result = topicView(id.me.id, providers, 'local', params.toString())
        const t = result.topic!
        assert.equal(t.offset, start - 1)
        assert.equal(t.views, expected.views)
        assert.equal(t.count, expected.count)
        assert.equal(
          t.bookmarks,
          expected.rows.reduce((n, p) => n + (p.bookmarks || 0), 0),
        )
        assert.equal(t.first, expected.first)
        assert.deepEqual(
          t.handles,
          examplesByAuthor(
            expected.rows.filter((p) => !promotional(p)),
            expected.authors,
          ).map((p) => p.handle),
        )
        assert.deepEqual(
          t.examples,
          rows.slice(0, 14).map((p) => p.text.slice(0, 120) + ' ' + p.url),
        )
        assert.ok(result.posts.length <= 50)
        ids.push(...result.posts.map((p) => p.id))
      }
      assert.deepEqual(
        ids,
        rows.map((p) => p.id),
      )
    }
  }
  assert.equal(topicView(id.me.id, providers, 'local', 'name=不存在').topic, undefined)
  const s = writingView(id.me.id, providers, 'local', 'topic=' + encodeURIComponent(name))
  assert.deepEqual(
    s.research!.writing!.related.map((x) => x.id),
    batch.slice(1, 4).map((p) => p.id),
  )
  assert.ok(s.posts.every((p) => p.handle === id.me.handle))
})

test('写作台首次打开不附加热门话题，展开时按近两天原口径选出其他作者的两个话题', async () => {
  const { writingTopics, writingView } = await import('../server/writing.ts')
  const { topics } = await import('../shared/radar.ts')
  const editor = writingView(id.me.id, providers, 'local', '')
  assert.deepEqual(editor.research?.writing, { related: [] })
  const all = snapshotFor(id.me.id, providers, 'local')
  const candidates = all.posts.filter(
    (p) => p.at >= all.dataAt - 2 * DAY && p.handle.toLowerCase() !== all.me.handle.toLowerCase(),
  )
  const expected = topics(candidates, all.dataAt, 1)
    .slice(0, 2)
    .map(({ id, name, authors }) => ({ id, name, authors }))
  assert.ok(expected.length > 0)
  assert.deepEqual(writingTopics(id.me.id), expected)
})

test('写作台按链接取参考和指定模板，草稿箱只加载已登记记录，生成材料不会夹带无关账号', async () => {
  const { writingView, writingMaterials } = await import('../server/writing.ts')
  const { formulas } = await import('../shared/formulas.ts')
  const { user } = await import('../server/store.ts')
  const { addDrafts } = await import('../server/actions.ts')
  const uid = id.me.id
  const base = snapshotFor(uid, providers, 'local')
  const { id: ref, url } = base.posts.find((p) => p.handle === 'OtherName')!
  const f = formulas(base.posts, base.dataAt).find((p) => p.id === 'list')!
  const editor = writingView(uid, providers, 'local', 'ref=' + ref + '&formula=' + f.id)
  assert.equal(editor.research!.cards[0].template, f.template)
  assert.ok(editor.posts.some((p) => p.id === ref))
  assert.ok(editor.posts.every((p) => p.handle === base.me.handle || p.id === ref))
  assert.deepEqual(
    writingMaterials(base.me.handle, [ref, ref, undefined], at, false).map((p) => p.id),
    [ref],
  )
  assert.ok(writingMaterials(base.me.handle, [], at, true).every((p) => p.handle === base.me.handle))
  addDrafts(uid, ['测试草稿'], '手写草稿')
  const me = user(uid)
  me.drafts[0].status = '已发布'
  me.drafts[0].url = url
  save(me)
  const drafts = writingView(uid, providers, 'local')
  assert.deepEqual(
    drafts.posts.map((p) => p.id),
    [ref],
  )
  assert.equal(drafts.research, undefined)
})

test('证书采用封榜时的真实名次，第 10 名可用，第 11 名和缺榜不可用，卡片可切换非观察账号', async () => {
  const { cardView, peerPosts } = await import('../server/personal.ts')
  const { put } = await import('../server/store.ts')
  const { dateKey } = await import('../shared/types.ts')
  const day = dateKey(recent('ViewMine', 1).at)
  const own = recent('ViewMine', 1).id
  const seal = (n: number, state = 'sealed', weekly = false) => {
    const ids = Array.from({ length: 15 }, (_, i) => (i === n - 1 ? own : String(i + 500100)))
    put('edition', 'day-' + day, { key: day, weekly, state, posts: { all: ids } })
    return cardView(id.me.id, providers, 'local')
  }
  assert.equal(seal(11).award, undefined)
  assert.equal(seal(2, 'missing').award, undefined)
  assert.equal(seal(1, 'sealed', true).award, undefined)
  const data = seal(10)
  assert.deepEqual(data.award, { day, rank: 10 })
  assert.equal(data.editions.length, 0)
  assert.ok(data.posts.every((p) => ['ViewMine', 'WatchMe'].includes(p.handle)))
  assert.ok(data.people.some((p) => p.handle === 'OtherName' && !p.bio && !p.history.length))
  assert.deepEqual(
    peerPosts('othername', data.dataAt).map((p) => p.id),
    [recent('OtherName', 3).id],
  )
  assert.deepEqual(seal(3, 'delayed').award, { day, rank: 3 })
})
test('个人视图仅含本人的资料，不附加其他工作区的帖子或成员名单', async () => {
  const { personalView } = await import('../server/personal.ts')
  const peer = createProfile('OtherName', '另一份测试资料').me.id
  for (const uid of [id.me.id, peer]) {
    const view = personalView(uid, providers, 'local')
    assert.deepEqual(view.posts, [])
    assert.deepEqual(
      view.people.map((person) => person.handle),
      [view.me.handle],
    )
    assert(!('members' in view || 'groups' in view))
  }
})

test('最热写法、早上选题、同类写法和周报的候选及统计与整库一致', async () => {
  const { samplesFor } = await import('../server/samples.ts')
  const { selection } = await import('../shared/research.ts')
  const { topics, related } = await import('../shared/radar.ts')
  const { byAuthor, inRange, original, rankPosts, sum } = await import('../shared/analytics.ts')
  const uid = id.me.id
  const full = snapshotFor(uid, providers, 'local')
  const at = full.dataAt
  const text = '文章 编排 采集监测'
  const sameTopic = (days: number) =>
    related(
      full.posts.filter((p) => original(p) && inRange(p, at, days)),
      text,
    )
  for (const kind of ['week', 'examples', 'morning'] as const) {
    const result = samplesFor(uid, selection.parse({ kind, query: text }))
    const rows =
      kind === 'week'
        ? byAuthor(full.posts, full.me.handle)
            .filter((p) => original(p) && inRange(p, at, 7))
            .sort((a, b) => (b.views ?? 0) - (a.views ?? 0))
        : kind === 'examples'
          ? sameTopic(30)
          : rankPosts(full.posts, at, { window: '24h', sort: 'bookmarks' })
    assert.equal(result.total, rows.length)
    assert.equal(result.authors, new Set(rows.map((p) => p.handle.toLowerCase())).size)
    assert.equal(
      result.views,
      sum(rows, (p) => p.views),
    )
    assert.equal(
      result.bookmarks,
      sum(rows, (p) => p.bookmarks),
    )
    assert.deepEqual(
      result.items.map((p) => p.id),
      rows.slice(0, 6).map((p) => p.id),
    )
    assert.deepEqual(
      result.trends,
      topics(rows, at, kind === 'morning' ? 1 : 30)
        .slice(0, 5)
        .map(({ id, name, count }) => ({ id, name, count })),
    )
  }
  for (const days of [1, 7, 30] as const) {
    for (const metric of ['views', 'likes', 'bookmarks', 'replies', 'reposts'] as const) {
      const result = samplesFor(uid, { kind: 'playbook', query: text, metric, days })
      const rows = sameTopic(days).sort((a, b) => (b[metric] || 0) - (a[metric] || 0))
      assert.equal(result.total, rows.length)
      assert.deepEqual(
        result.items.map((p) => p.id),
        rows.slice(0, 20).map((p) => p.id),
      )
    }
  }
  assert.equal(samplesFor(uid, { kind: 'examples', query: ' ' }).total, 0)
  assert.throws(() => selection.parse({ kind: 'playbook', query: text, metric: 'likes', days: 120 }))
})

test('本周话题在雷达概览、详情和 MCP 中均保留早于两周的第一位作者，排除热门搜索和外文作品', async () => {
  const { researchView } = await import('../server/research.ts')
  const { topicView } = await import('../server/writing.ts')
  const { queryTool } = await import('../server/interface.ts')
  const { workspace } = await import('../server/store.ts')
  const name = '#合成案例'
  const sample = (i: number, days: number) => ({
    ...recent('earliest' + i, 800000 + i),
    text: name + ' 证据',
    at: at - days * DAY,
  })
  ingest(
    {
      posts: [
        ...Array.from({ length: 8 }, (_, i) => sample(i, 0.5)),
        sample(10, 20),
        { ...sample(11, 25), hotOnly: true },
        { ...sample(12, 28), region: 'overseas' as const },
      ],
    },
    '测试',
  )
  const uid = id.me.id
  const w = workspace(uid, providers, 'local')
  const api = (await queryTool('get_radar_patterns', { window: '7d', limit: 100 }, w)) as {
    topics: { name: string; first: number; starter: string; count: number }[]
  }
  const panel = researchView(uid, providers, 'local', 'radar', 7)
  const detail = topicView(uid, providers, 'local', new URLSearchParams({ name, window: '7d' }).toString())
  for (const topic of [
    api.topics.find((t) => t.name === name),
    panel.research?.radar?.topics.find((t) => t.name === name),
    detail.topic,
  ]) {
    assert.equal(topic?.first, at - 20 * DAY)
    assert.equal(topic?.starter, 'earliest10')
    assert.equal(topic?.count, 8)
  }
})
test('API 只读所需记录，关键词中的通配符为字面含义，前缀截断和作者基线保持一致', async () => {
  const { queryTool } = await import('../server/interface.ts')
  const { workspace } = await import('../server/store.ts')
  const uid = id.me.id
  ingest(
    {
      posts: Array.from({ length: 13 }, (_, i) => ({
        ...recent('StrictMatch', 820000 + i),
        at: at - 2 * DAY - i * 1000,
        views: 500 + 10 * i,
        text: 'A_100% 正文 ' + i,
      })),
    },
    '测试',
  )
  const w = workspace(uid, providers, 'local')
  const search = async (q: string) =>
    JSON.parse(JSON.stringify(await queryTool('search_posts', { q, limit: 4 }, w)))
  const result = await search('a_100%')
  assert.equal(result.total, 13)
  assert.equal(result.truncated, true)
  assert.equal(result.items.length, 4)
  assert.equal(result.items[0].metrics.views, 500)
  assert.equal((await search('A_1%')).total, 0)
  assert.ok(result.items[0].mult > 0)
  const detail = JSON.parse(JSON.stringify(await queryTool('get_post', { id: result.items[0].id }, w)))
  assert.equal(detail.mult, result.items[0].mult)
  assert.ok(!JSON.stringify(detail).includes(id.prefs.email!))
})

test('同作者证据的五个维度共享有序数据，覆盖样本条件、重采样区间和版本变化', async () => {
  const { evidenceFor } = await import('../server/evidence.ts')
  const { patternStats, matchedEffect, matchedSample } = await import('../shared/radar.ts')
  const { trackedOriginal, enrich } = await import('../shared/analytics.ts')
  const inputs = Array.from({ length: 16 }, (_, i) =>
    Array.from({ length: 20 }, (_, j) => ({
      ...recent('Bench' + i, 2500000 + i * 100 + j),
      at: at - (1 + (j % 12)) * DAY - i * HOUR,
      views: j % 4 === 0 ? 3500 + i : 240 + j,
      form: j % 2 === 0 ? ('图片' as const) : ('视频' as const),
      type: j % 3 === 0 ? ('引用' as const) : ('原创' as const),
      structure: j % 3 === 0 ? '清单' : '观点加论据',
      sponsored: j === 3,
    })),
  ).flat()
  ingest({ posts: inputs }, '测试')
  const w = snapshotFor(id.me.id, providers, 'local')
  const scope = enrich(w.posts.filter(trackedOriginal), w.dataAt)
  const matched = matchedSample(scope, w.dataAt)
  for (const axis of ['structure', 'opening', 'closing', 'form', 'type'] as const) {
    const expected = patternStats(scope, w.dataAt, axis).map(({ rows, ...s }) => ({
      ...s,
      ...matchedEffect(matched, axis, s.name),
    }))
    const compact = evidenceFor(axis)
    assert.deepEqual(
      compact.map(({ focused, small, tier, smallConfirmed, examples, ...row }) => row),
      expected,
    )
    assert.equal(compact, evidenceFor(axis))
  }
  const values = evidenceFor('form')
  assert.ok(values.some((row) => row.n >= 10 && row.low != null && row.high != null))
  ingest(
    {
      posts: [
        { ...recent('BenchN', 2589998), at: at - 8 * DAY, form: '图片', text: '只进入上周样本' },
        { ...recent('BenchN', 2589999), at: at - HOUR, form: '图片', text: '只进入本周样本' },
      ],
    },
    '测试',
  )
  const after = evidenceFor('form')
  const count = (items: typeof after) => items.find((a) => a.name === '图片')!.count
  assert.equal(count(after), count(values) + 1)
  assert.equal(
    after.find((r) => r.name === '图片')!.previous,
    values.find((r) => r.name === '图片')!.previous + 1,
  )
  assert.notEqual(values, after)
})

test('雷达话题先整库计数和排序再分页，末页不重叠，最早作者跨过两周也保留', async () => {
  const { researchView } = await import('../server/research.ts')
  const { trendingTopics } = await import('../shared/radar.ts')
  const { topicExamples } = await import('../shared/radarEvidence.ts')
  const { trackedOriginal } = await import('../shared/analytics.ts')
  const batch = Array.from({ length: 15 }, (_, i) => {
    const text = '#分组排序' + i + ' 观察样本'
    const row = (n: number, time: number) => ({
      ...recent('member' + n, 1100000 + i * 100 + n),
      at: time,
      text,
    })
    return [
      ...Array.from({ length: 5 + (i % 7) }, (_, n) => row(n, at - (i + 1) * HOUR - n)),
      ...Array.from({ length: i % 4 }, (_, n) => row(20 + n, at - 8 * DAY - n)),
      ...Array.from({ length: i % 5 }, (_, n) => ({ ...row(30 + n, at - HOUR - n), handle: 'member0' })),
      row(60, at - (30 - i) * DAY),
    ]
  }).flat()
  ingest({ posts: batch }, '测试')
  const full = snapshotFor(id.me.id, providers, 'local')
  const all = trendingTopics(full.posts.filter(trackedOriginal), full.dataAt, 7)
  assert.ok(all.length >= 15)
  for (const sort of ['authors', 'latest', 'posts', 'growth']) {
    const ref = [...all].sort((a, b) =>
      sort === 'latest'
        ? b.first - a.first
        : sort === 'growth'
          ? b.growth - a.growth
          : sort === 'posts'
            ? b.count - a.count
            : b.authors - a.authors,
    )
    const read = (page: number) =>
      researchView(id.me.id, providers, 'local', 'radar', 7, sort, page).research!.radar!
    const pages = Math.ceil(ref.length / 6)
    const actual = Array.from({ length: pages }, (_, i) => {
      const r = read(i + 1)
      assert.equal(r.page, i + 1)
      assert.equal(r.pages, pages)
      assert.equal(r.topicCount, ref.length)
      assert.equal(
        r.topicPosts,
        ref.reduce((n, t) => n + t.count, 0),
      )
      assert.ok(r.topics.length > 0 && r.topics.length <= 6)
      return r.topics
    }).flat()
    assert.deepEqual(
      actual.map((t) => [t.name, t.first, t.starter, t.count, t.rows.map((p) => p.id)]),
      ref.map((t) => [
        t.name,
        t.first,
        t.starter,
        t.count,
        topicExamples(t.rows, full.dataAt).map((p) => p.id),
      ]),
    )
    assert.equal(read(999999).page, pages)
  }
})
