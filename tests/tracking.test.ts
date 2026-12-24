import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DAY, HOUR, type Post, type Draft } from '../shared/types.ts'
import { coverage, matchDrafts, measurementGap, nextCheck, publicationIds } from '../shared/tracking.ts'
import { daily, performanceReview } from '../shared/feedback.ts'
import { type Trial, trialReport } from '../shared/trials.ts'
const dir = mkdtempSync(join(tmpdir(), 'x-tracking-'))
process.env.WORKSHOP_DATA = dir
const { db, user, ingest, postsFor, createProfile } = await import('../server/store.ts')
const { mutate, addDrafts } = await import('../server/actions.ts')
const { normalized } = await import('../server/ingest.ts')
const { trackingPulse, trackingLog } = await import('../server/feed/publications.ts')
after(() => {
  db.close()
  rmSync(dir, { recursive: true, force: true })
})
const now = Date.now() - 100
const me = createProfile('tracks', 'My account').me.id
const other = createProfile('newer', 'Other account').me.id
const data = Array.from({ length: 9 }, (_, i) => {
  const at = now - (3 + i) * DAY
  return normalized(
    {
      id: String(1234500 + i),
      handle: 'tracks',
      at,
      text: '实测第 ' + i + ' 次：相同设置的记录。',
      views: 4000,
      history: i === 8 ? [] : [{ at: at + DAY, views: 1000, bookmarks: i % 2 ? 5 : 10, replies: 0 }],
    },
    'CSV',
    now,
  )
})
ingest({ posts: data }, '数据导入')
test('覆盖只统计已到期窗口，过晚首次观测、停机与限流不填零', () => {
  const stats = coverage(data, now)
  assert.deepEqual([stats[2].measured, stats[2].usable, stats[3].due], [8, 8, 5])
  const p = data[8]
  assert.equal(measurementGap(p, daily, now), '首次读数过晚')
  trackingPulse({ enabled: true }, p.at)
  trackingPulse({ enabled: true }, p.at + DAY + HOUR)
  const base = { enabled: true, gaps: trackingLog()!.gaps, errors: {}, issues: {} }
  assert.match(measurementGap(p, daily, now, base), /中断/)
  assert.equal(
    measurementGap(p, daily, now, {
      ...base,
      issues: { [p.id]: [{ from: p.at + DAY, to: now, reason: '限流' }] },
    }),
    '限流',
  )
  assert.equal(measurementGap(data[0], daily, now, base), '')
})
test('不变读数退避，关键窗口优先，过期作品停止轮询', () => {
  const at = now - 10 * HOUR
  const p = {
    ...data[0],
    at,
    fetched: now - 4 * HOUR,
    history: [1, 2, 3, 4].map((h) => ({ at: at + h * HOUR, views: 9 })),
  }
  assert.equal(nextCheck(p, at, now), undefined)
  assert.equal(nextCheck({ ...p, history: p.history.slice(0, 1) }, at, now)?.priority, 2)
  assert.equal(nextCheck(p, at, at + 24 * HOUR)?.priority, 0)
  assert.equal(nextCheck(p, at, at + 8 * DAY), undefined)
})
test('个人指标导入仅限本人，零与空分开，出错整批回滚，不改公开窗口', () => {
  const csv =
    'Post ID,Profile visits,URL clicks,New Follows,Impressions,咨询,成交\n1234500,28,0,2,"4,000",5,1'
  assert.throws(() => mutate(other, 'results-import', { csv }), /本人/)
  assert.throws(() => mutate(me, 'results-import', { csv: csv + '\n1234500,0,0,0,0,0,0' }), /重复/)
  assert.equal(user(me).results, undefined)
  assert.equal(mutate(me, 'results-import', { csv }), 1)
  mutate(me, 'results-import', { csv: '帖子ID,新增关注,咨询\n1234500,3,' })
  const v = user(me).results!['1234500']
  assert.deepEqual(
    [v.visits, v.clicks, v.follows, v.impressions, v.leads, v.orders],
    [28, 0, 3, 4000, 5, 1],
  )
  assert.throws(() => mutate(me, 'results-import', { csv: '帖子ID,咨询\n1234500,-5' }), /无效/)
  assert.equal(
    postsFor(['tracks']).some((p) => 'visits' in p),
    false,
  )
  assert.equal(performanceReview({ ...user(me), posts: data }, 'leads', now).measured, 1)
})
test('匹配首段与选版，串推链接同人、去重，直接登记不可跨区冒领', () => {
  const [d] = addDrafts(me, [data[0].text], '测试', undefined, { goal: 'bookmarks', topic: '目标' })
  const post = { ...data[0], at: Date.now() }
  assert.equal(matchDrafts(post, [d])[0].d.brief?.topic, '目标')
  const row = mutate(me, 'draft', { id: d.id, url: post.url, sections: [data[1].url] }) as Draft
  assert.deepEqual(publicationIds(row), [post.id, data[1].id])
  assert.throws(() => mutate(me, 'draft', { id: d.id, sections: [post.url] }), /不同段/)
  assert.throws(() => mutate(me, 'discovered', { id: data[1].id }), /关联/)
  assert.throws(() => mutate(other, 'discovered', { id: data[2].id }), /本人/)
  assert.equal((mutate(me, 'discovered', { id: data[2].id }) as Draft).status, '已发布')
})
test('实验组和对照组互斥，样本不足不能采纳，快照不随后续修改变化，重开撤下策略', () => {
  let x = mutate(me, 'trial', {
    title: '高收藏',
    A: '实测',
    B: '背景',
    metric: 'bookmarks',
    minimum: 3,
    target: 4,
  }) as Trial
  const edit = (body: object) => {
    x = mutate(me, 'trial', { id: x.id, expected: x.updated, ...body }) as Trial
  }
  const view = () => trialReport({ ...user(me), posts: postsFor(['tracks']) }, x, Date.now())
  assert.throws(() => mutate(other, 'trial', { id: x.id, expected: x.updated, action: 'reopen' }))
  assert.throws(() =>
    addDrafts(other, ['文字'], '手写', undefined, { trial: x.id, arm: 'A', goal: 'bookmarks' }),
  )
  assert.throws(() => edit({ action: 'decide', adopted: true, lesson: '尝试' }))
  for (const [i, p] of data.entries()) edit({ action: 'sample', post: p.id, arm: i % 2 ? 'B' : 'A' })
  assert.deepEqual(view().A, { n: 4, total: 5, median: 10 })
  edit({ action: 'sample', post: data[8].id, arm: 'B' })
  assert.equal(view().A.total, 4)
  assert.equal(view().delta, 5)
  assert.equal(view().verdict, '支持假设')
  edit({ action: 'decide', adopted: true, lesson: '先展示结果' })
  assert.equal(x.decision?.evidence.length, 9)
  assert.throws(() => edit({ action: 'sample', post: data[1].id, arm: 'A' }))
  edit({ action: 'reopen' })
  assert.equal(x.decision, undefined)
  const [d] = addDrafts(me, ['实验作品'], '实验', undefined, { trial: x.id, arm: 'A', goal: 'bookmarks' })
  const post: Post = { ...data[0], id: '654321', url: 'https://x.com/tracks/status/654321' }
  ingest({ posts: [post] }, '数据导入')
  mutate(me, 'draft', { id: d.id, url: post.url })
  assert.equal(view().A.total, 5)
  assert.throws(() => edit({ action: 'delete' }), /关联/)
})

test('72 篇突发原创与重复登记共用队列，模拟七天 288 个到期窗口，首轮临时故障不漏关键窗口', async (t) => {
  const { checkPublications } = await import('../server/feed/publications.ts')
  const origin = Date.now() - 10
  t.mock.timers.enable({ apis: ['Date'], now: origin })
  const handle = 'tracks'
  const raw = Array.from({ length: 72 }, (_, i) => {
    const id = String((BigInt(origin - 1288834974657) << 22n) + BigInt(i))
    return {
      id,
      type: 'status',
      provider: 'twitter',
      url: 'https://x.com/' + handle + '/status/' + id,
      created_at: new Date(origin).toUTCString(),
      created_timestamp: Math.floor(origin / 1000),
      text: '本人作品 ' + i,
      author: {
        id: '9000',
        screen_name: handle,
        protected: false,
        followers: 1,
        statuses: 88,
        following: 3,
      },
      lang: 'zh',
      likes: 3,
      views: 100,
      bookmarks: 2,
      replies: 1,
      quotes: 0,
      reposts: 0,
      replying_to: null,
      reposted_by: null,
    }
  })
  ingest({ posts: raw.map((p) => ({ id: p.id, at: origin, handle, text: p.text, views: 1 })) }, 'FxEmbed')
  mutate(me, 'discovered', { id: raw[0].id })
  const pulled = new Map<string, number>()
  let reads = 0
  for (const h of [1, 6, 24, 168]) {
    for (let min = 0; min <= 15; min++) {
      t.mock.timers.setTime(origin + h * HOUR + min * 60000)
      const seen = new Set()
      await checkPublications(new AbortController().signal, async (path) => {
        reads++
        const key = path.split('/').at(-1)!
        const row = raw.find((p) => p.id === key)
        assert(row && !seen.has(key))
        seen.add(key)
        const attempts = pulled.get(key) || 0
        pulled.set(key, attempts + 1)
        if (h === 1 && min === 0) throw Error('模拟短暂故障')
        return { code: 200, status: row }
      })
      assert(seen.size <= 6)
    }
  }
  const final = postsFor([handle]).filter((p) => p.at === origin)
  assert.equal(final.length, 72)
  const measured = coverage(final, Date.now())
  assert.deepEqual(
    measured.map((s) => s.usable),
    [72, 72, 72, 72],
  )
  assert.equal(reads, 294)
  t.mock.timers.reset()
})
