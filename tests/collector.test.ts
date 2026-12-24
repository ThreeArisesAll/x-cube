import { after, test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { DAY, HOUR, dateKey, dayAt } from '../shared/types.ts'
import { rankPosts } from '../shared/analytics.ts'
import { formulas } from '../shared/formulas.ts'
import { topics } from '../shared/radar.ts'
import { normalized } from '../server/ingest.ts'
import { parseBatch, revisitSelection, nextObservation } from '../server/sources.ts'
import type { Acquisition, Batch } from '../server/sources.ts'

const dir = mkdtempSync(join(tmpdir(), 'workshop-collector-'))
process.env.WORKSHOP_DATA = dir
const { all, get, put, createProfile, save, user, snapshotFor, revision } =
  await import('../server/store.ts')
const { claim, collectNext } = await import('../server/collector.ts')
const { configure, backfill, queueCollection, statusFor } = await import('../server/collection.ts')
after(() => rmSync(dir, { recursive: true, force: true }))
const now = Date.now() - DAY
const minute = 60000
function url(at: number, handle = 'alpha') {
  const suffix = Array.from(handle).reduce((value, c) => (value * 31 + c.charCodeAt(0)) % 4194304, 0)
  const id = ((BigInt(at) - 1288834974657n) << 22n) + BigInt(suffix)
  return 'https://x.com/' + handle + '/status/' + id
}
function sample(at: number, handle = 'alpha', views = 42) {
  return [
    url(at, handle),
    handle,
    100,
    '一条真实链接结构的测试帖子',
    views,
    5,
    3,
    2,
    1,
    12,
    '图片',
    'Nova Studio 插画',
    new Date(at).toISOString(),
    null,
    'zh',
    '原创',
    [],
    '作品展示',
    '展示作品',
    '没有收尾',
  ]
}
const job: Acquisition = {
  kind: 'recent',
  target: '',
  query: '',
  from: now - HOUR,
  to: now,
  handles: [],
  targets: [],
}
const good = async () => ({ used_percent: 2, reset: new Date(now + 7 * DAY).toISOString() })
const incoming = (at: number, owner: string, n = 2): Batch => ({
  posts: Array.from({ length: n }, (_, i) =>
    normalized(
      {
        url: url(at - 5 * minute - i, owner + i),
        views: i + 10,
        text: '实测公开稿件 ' + i,
        structure: '步骤教程',
        opening: '直接提问',
        topic: 'Nova 软件实测',
      },
      'X Search',
      at,
    ),
  ),
  people: [],
  calls: 2,
  used: 2,
  reset: now + 7 * DAY,
  rejected: 0,
  detail: '检索完成',
})
const state = (id: string) =>
  snapshotFor(id, { grok: true, video: false, email: false }, 'http://localhost')
function make() {
  const u = createProfile('p' + all('user').length, '测试账号')
  return u.me.id
}
test('分条校验原帖，错误时间、外部链接、重复 ID、伪造作者和截断末行不入库', () => {
  const p = sample(now - 10 * minute),
    badTime = sample(now - 2 * minute)
  badTime[12] = new Date(now - DAY).toISOString()
  const mixed =
    [
      p,
      badTime,
      p,
      sample(now - 2 * HOUR),
      ['https://evil.test/status/222'],
      sample(now - 5 * minute, 'other'),
    ]
      .map((v) => JSON.stringify(v))
      .join('\n') + '\n["incomplete'
  const res = parseBatch(mixed, { ...job, handles: ['alpha'], kind: 'author' }, now)
  assert.equal(res.posts.length, 1)
  assert.equal(res.rejected, 6)
  assert.match(res.detail, /发布时间/)
  assert.match(res.detail, /名单以外作者/)
  const unknown = sample(now - 5000)
  unknown[4] = null
  assert.equal(parseBatch(JSON.stringify(unknown), job, now).posts[0].views, null)
  assert.throws(() => parseBatch('没有有效输出', job, now))
})
test('账号指标仅采信同名账号附带的公开原帖，有效零值不被当作缺失', () => {
  const rows = [
    ['profile', 'alpha', 'Name', 110, 0, null],
    ['profile', 'zeta', 'Zeta', 130, 4, 6],
    ['evidence', 'alpha', url(now - 5000), '', ''],
    ['evidence', 'zeta', url(now - 5000), '', ''],
  ]
  const res = parseBatch(JSON.stringify(rows), { ...job, kind: 'profile', handles: ['alpha', 'zeta'] }, now)
  assert.equal(res.people?.length, 1)
  assert.equal(res.people![0].history[0].following, 0)
  assert.equal(res.people![0].history[0].posts, null)
  assert.deepEqual(res.evidence, [url(now - 5000)])
})
test('长文分区和热门门槛在入库前执行', () => {
  const p = sample(now - 5000)
  p[10] = '长文'
  assert.equal(parseBatch(JSON.stringify(p), { ...job, kind: 'articles' }, now).posts.length, 1)
  assert.equal(parseBatch(JSON.stringify(p), { ...job, kind: 'overseas' }, now).posts.length, 0)
  assert.equal(parseBatch(JSON.stringify(p), { ...job, kind: 'hot' }, now).posts.length, 0)
  p[5] = 1100
  assert.equal(parseBatch(JSON.stringify(p), { ...job, kind: 'hot' }, now).posts.length, 1)
})
test('龄期、复采窗口、关注优先级和复采冷却', () => {
  const make = (age: number, handle: string) =>
    normalized(
      { handle, url: url(now - age, handle), views: 100, text: '本地测试' },
      'X Search',
      now - HOUR,
    )
  const recent = make(2 * HOUR, 'first'),
    watch = make(9 * HOUR, 'second'),
    old = make(2 * DAY, 'third')
  assert.equal(nextObservation(recent, now), now)
  assert.equal(nextObservation(watch, now), now + 3 * HOUR)
  assert.equal(nextObservation(old, now), now + 23 * HOUR)
  assert.equal(revisitSelection([recent, watch, old], ['second'], now, {}, 1)[0].handle, 'second')
  assert.deepEqual(
    revisitSelection([recent, watch, old], ['second'], now, { [watch.id]: now - 5 * minute }).map(
      (p) => p.id,
    ),
    [recent.id],
  )
  const result = parseBatch(
    JSON.stringify([
      [watch.url, 800, 100, null, 22, 10, 44, null, '摘录'],
      [recent.url, 550, 0, 0, 0, 0, 0, 0, '摘录'],
    ]),
    { ...job, kind: 'refresh', from: now - DAY, targets: [watch] },
    now,
  )
  assert.equal(result.posts.length, 1)
  assert.equal(result.posts[0].views, 800)
  assert.equal(result.posts[0].text, '本地测试')
})
test('关闭网页也能采集，任务写入后榜单、雷达、模板和快照同时变化', async () => {
  const id = make(),
    version = revision()
  configure(id, { enabled: true })
  const r = await collectNext(
    id,
    {
      check: good,
      collect: async () => {
        const data = incoming(now, 'stage')
        const recent = data.posts.map((p) => ({ ...p, history: [], views: 1700 }))
        data.posts = [
          ...recent,
          ...recent.flatMap((p) =>
            Array.from({ length: 10 }, (_, i) =>
              normalized(
                { url: url(now - (9 + i) * DAY, p.handle), views: 400, text: '成熟对照' },
                'X Search',
                now,
              ),
            ),
          ),
        ]
        return data
      },
    },
    () => now,
  )
  assert.equal(r?.status, 'complete')
  assert.equal(r?.reason, 'auto')
  assert.equal(revision(), version + 1)
  const w = state(id)
  assert.equal(rankPosts(w.posts, w.dataAt, { window: '1h' }).length, 2)
  assert.equal(topics(w.posts, w.dataAt, 1)[0].authors, 2)
  assert.ok(formulas(w.posts, w.dataAt).some((x) => x.live && x.authors === 2))
  assert.equal(statusFor(id, now).queue[0].due, now + 15 * minute)
  assert.equal(statusFor(id, now).totals.added, 22)
  configure(id, { enabled: false })
  assert.equal(
    await collectNext(id, { check: good, collect: async () => incoming(now, 'stage') }, () => now + DAY),
    undefined,
  )
})
test('并发请求与重复点击只会取得一份跨进程租约，同请求不会重复扣量', async () => {
  const id = make(),
    second = make()
  configure(id, { enabled: true })
  configure(second, { enabled: true })
  let called = 0
  const provider = {
    check: good,
    collect: async () => {
      called++
      return incoming(now, 'dedup')
    },
  }
  const first = collectNext(id, provider, () => now)
  const concurrent = collectNext(id, provider, () => now)
  const other = claim(second, now)
  assert.equal(other, undefined)
  await Promise.all([first, concurrent])
  assert.equal(called, 1)
  assert.equal(statusFor(id, now).recent.length, 1)
  configure(id, { enabled: false })
  configure(second, { enabled: false })
})
test('没有成功检索回执、解析错误、失败写入都不推进数据时间或版本', async () => {
  // An empty workspace displays Date.now() until the first persisted observation.
  if (get<number>('meta', 'dataAt') == null) put('meta', 'dataAt', now)
  for (const mode of ['receipt', 'timeout', 'invalid']) {
    const id = make()
    configure(id, { enabled: true })
    const before = state(id)
    const r = await collectNext(
      id,
      {
        check: good,
        collect: async () => {
          const b = incoming(now, 'failed')
          if (mode === 'receipt') b.calls = 0
          if (mode === 'timeout') throw Error('网络超时')
          if (mode === 'invalid') b.posts[1] = { id: 'bad' }
          return b
        },
      },
      () => now,
    )
    assert.equal(r?.status, 'failed')
    const after = state(id)
    assert.equal(after.dataAt, before.dataAt)
    assert.equal(after.posts.length, before.posts.length)
    assert.equal(after.revision, before.revision)
    assert.equal(statusFor(id, now).queue[0].success, undefined)
    configure(id, { enabled: false })
  }
})
test('失败后继续独立来源，账号和观察名单均有独立时钟，不截断到三人', async () => {
  const id = make(),
    u = user(id)
  u.watched = ['one', 'two', 'three', 'four', 'five']
  save(u)
  configure(id, { enabled: true })
  const called: string[] = []
  const provider = {
    check: good,
    collect: async (job: Acquisition) => {
      if (job.kind === 'recent') throw Error('抓取窗口失败')
      called.push(job.target)
      const batch = incoming(now, 'autorun')
      batch.posts = [
        normalized(
          { url: url(now - minute, job.target), views: 50, text: '观察名单测试' },
          'X Search',
          now,
        ),
      ]
      return batch
    },
  }
  for (let i = 0; i < 7; i++) await collectNext(id, provider, () => now + i * minute)
  assert.deepEqual(called, [u.me.handle, ...u.watched])
  const stats = statusFor(id, now + 7 * minute)
  assert.equal(stats.totals.errors, 1)
  assert.equal(stats.enabled, true)
  assert.equal(stats.queue.filter((q) => q.kind === 'author').length, 6)
  configure(id, { enabled: false })
})
test('额度保护和校验失败时停止，未调用数据检索，恢复需重新核验', async () => {
  const id = make()
  configure(id, { enabled: true, limit: 81 })
  let calls = 0
  const collect = async () => {
    calls++
    return incoming(now, 'none')
  }
  await collectNext(
    id,
    { check: async () => ({ ...(await good()), used_percent: 81 }), collect },
    () => now,
  )
  assert.match(statusFor(id, now).paused!, /保护线/)
  assert.equal(await collectNext(id, { check: good, collect }, () => now + HOUR), undefined)
  assert.equal(calls, 0)
  configure(id, { enabled: true })
  await collectNext(
    id,
    {
      check: async () => {
        throw Error('无法检查计费')
      },
      collect,
    },
    () => now + 2 * HOUR,
  )
  assert.match(statusFor(id, now).paused!, /校验未通过/)
  assert.equal(calls, 0)
  configure(id, { enabled: false })
})
test('中断任务保留回执，不在重启时重复提交同一请求', async () => {
  const id = make()
  configure(id, { enabled: true })
  const first = claim(id, now)
  assert.ok(first)
  assert.equal(claim(id, now + minute), undefined)
  await collectNext(
    id,
    { check: good, collect: async () => incoming(now, 'alive') },
    () => now + 7 * minute,
  )
  const logs = statusFor(id, now + 7 * minute).recent
  assert.equal(logs[1].status, 'interrupted')
  assert.notEqual(logs[0].kind, logs[1].kind)
  configure(id, { enabled: false })
})
test('历史回补按北京时间逐日推进，失败日期留档，实时任务不受影响', async () => {
  const id = make()
  configure(id, { enabled: true })
  const b = statusFor(id, now)
  const feeds = Object.fromEntries(b.queue.map((f) => [f.key, { ...f, due: now + HOUR }]))
  put('collectors', id, { feeds, recent: [], attempts: {}, rotation: {} })
  backfill(id, 3, now)
  const visited: string[] = []
  const collect = async (job: Acquisition) => {
    visited.push(job.target)
    assert.equal(job.from, dayAt(job.target))
    assert.equal(job.to, job.from + DAY - 1)
    if (visited.length === 2) throw Error('此日没有有效结果')
    return incoming(job.to, 'history')
  }
  for (let i = 0; i < 3; i++) await collectNext(id, { check: good, collect }, () => now + i * minute)
  const report = statusFor(id, now + 5 * minute)
  assert.deepEqual(
    visited,
    [1, 2, 3].map((d) => dateKey(now - d * DAY)),
  )
  assert.equal(report.archive?.success, 2)
  assert.deepEqual(report.archive?.missing, [visited[1]])
  assert.equal(report.archive?.days.length, 0)
  backfill(id, 'missing', now + 7 * minute)
  await collectNext(id, { check: good, collect }, () => now + 8 * minute)
  assert.equal(visited[3], visited[1])
  const repaired = statusFor(id, now + 9 * minute).archive!
  assert.equal(repaired.success, 3)
  assert.equal(repaired.total, 3)
  assert.deepEqual(repaired.missing, [])
  assert.throws(() => backfill(id, 'missing', now + 10 * minute))
  configure(id, { enabled: false })
})
test('手动任务可单独入队并保留数据来源，暂停后不会额外轮询', async () => {
  const id = make()
  const feed = statusFor(id, now).queue.find((f) => f.kind === 'author')!
  queueCollection(id, feed.key)
  queueCollection(id, feed.key)
  const r = await collectNext(id, { check: good, collect: async () => incoming(now, 'manual') }, () => now)
  assert.equal(r?.reason, 'manual')
  assert.equal(r?.kind, 'author')
  assert.equal(
    await collectNext(id, { check: good, collect: async () => incoming(now, 'm') }, () => now + HOUR),
    undefined,
  )
  assert.throws(() => queueCollection(id, 'unknown'))
  assert.equal(get('meta', 'collectionLease') != null, true)
})
test('多个作者重复使用同一产品名会形成动态话题，并与上个周期去重比较', () => {
  const data = [
    ['alice', 1, 'Nova 软件实测'],
    ['alice', 2, 'Nova 体验'],
    ['bob', 2, 'Nova 教程'],
    ['eve', 25, 'Nova 上线'],
  ]
  const posts = data.map(([h, n, topic], i) =>
    normalized(
      { url: url(now - Number(n) * HOUR - i, String(h)), views: 100, text: '新产品', topic: String(topic) },
      'X Search',
      now,
    ),
  )
  const row = topics(posts, now, 1)[0]
  assert.equal(row.name, 'Nova')
  assert.equal(row.count, 3)
  assert.equal(row.authors, 2)
  assert.equal(row.delta, 2)
  assert.equal(row.growth, 1)
})

test('单次检索与观察名单共用服务端队列，去重，保留检索天数，结束后不留下周期任务', async () => {
  const { queueSearch } = await import('../server/collection.ts')
  const id = make(),
    u = user(id)
  u.watched = ['amber', 'lake', 'rose', 'peter', 'sol']
  save(u)
  assert.equal(queueSearch(id, { watch: true, days: 30 }, now), 5)
  assert.equal(queueSearch(id, { watch: true, days: 30 }, now), 0)
  assert.equal(queueSearch(id, { account: '@sky', days: 1 }, now), 1)
  assert.equal(queueSearch(id, { query: '深度学习', days: 7 }, now), 1)
  assert.equal(statusFor(id, now).queue.filter((x) => x.queued).length, 7)
  const seen: Acquisition[] = []
  const provider = {
    check: good,
    collect: async (job: Acquisition) => {
      seen.push(job)
      return incoming(now, 'look')
    },
  }
  for (let n = 0; n < 8; n++) await collectNext(id, provider, () => now + n * minute)
  assert.equal(seen.length, 7)
  assert.deepEqual(
    seen
      .filter((j) => j.handles.length)
      .map((j) => j.target)
      .sort(),
    [...u.watched, 'sky'].sort(),
  )
  assert.ok(seen.filter((j) => u.watched.includes(j.target)).every((j) => j.to - j.from === 30 * DAY))
  const topic = seen.find((j) => j.kind === 'lookup')!
  assert.equal(topic.query, '深度学习')
  assert.equal(topic.to - topic.from, 7 * DAY)
  const after = statusFor(id, now + 9 * minute)
  assert.equal(after.recent.length, 7)
  assert.equal(
    after.queue.some((j) => j.queued || j.days || j.once),
    false,
  )
  assert.equal(after.enabled, false)
  assert.throws(() => queueSearch(id, { account: 'wrong/ unexpected', days: 7 }, now))
  assert.throws(() => queueSearch(id, { account: 'sky', query: 'mixed', days: 7 }, now))
})
test('仅有账号快照时也推进观察时间，缺失数字不抹去同刻实测值', async () => {
  const { ingest } = await import('../server/store.ts')
  const { lastSnap, change } = await import('../shared/analytics.ts')
  const id = make(),
    { handle } = user(id).me,
    at = Date.now() - 5000
  const measure = (time: number, followers: number | null, following: number | null) =>
    ingest(
      {
        posts: [],
        people: [{ name: handle, handle, history: [{ at: time, followers, following, posts: null }] }],
      },
      '公开资料',
    )
  measure(at - HOUR, 4000, 56)
  measure(at, 4020, null)
  measure(at, null, 55)
  measure(at + 500, 4020, null)
  const w = state(id),
    p = w.people.find((p) => p.handle === handle)!
  assert.equal(w.dataAt, at + 500)
  assert.equal(lastSnap(p, 'following')?.at, at)
  assert.equal(lastSnap(p, 'following')?.following, 55)
  assert.equal(change(p, w.dataAt, HOUR), 20)
  assert.equal(change(p, w.dataAt, HOUR, 'following'), -1)
  assert.equal(change(p, w.dataAt, HOUR, 'posts'), null)
})

test('按优先级回补作者，记录真正达标的账号，互动复采优先', async () => {
  const { fillAuthors } = await import('../server/collection.ts')
  const id = make(),
    u = user(id)
  u.watched = ['baseline1', 'baseline2']
  save(u)
  configure(id, { enabled: true })
  const feeds = Object.fromEntries(statusFor(id, now).queue.map((f) => [f.key, { ...f, due: now + HOUR }]))
  const key = 'author:' + u.me.handle
  feeds[key].due = now
  put('collectors', id, { feeds, recent: [], attempts: {}, rotation: {} })
  fillAuthors(id, 3, now)
  const requested: string[] = []
  const provider = {
    check: good,
    collect: async (job: Acquisition) => {
      requested.push(job.kind + '-' + job.handles[0])
      const a = job.handles[0],
        count = job.kind === 'history' && a !== 'baseline1' ? 11 : 2
      const batch = incoming(now, 'base')
      batch.posts = Array.from({ length: count }, (_, i) =>
        normalized({ url: url(now - (i + 2) * DAY, a), views: 10, text: '历史对照' }, 'X Search', now),
      )
      return batch
    },
  }
  for (let i = 0; i < 4; i++) await collectNext(id, provider, () => now + minute * i)
  assert.deepEqual(requested, [
    'author-' + u.me.handle,
    'history-' + u.me.handle,
    'history-baseline1',
    'history-baseline2',
  ])
  const result = statusFor(id, now + 5 * minute).baselines!
  assert.deepEqual(result.missing, ['baseline1'])
  assert.deepEqual(result.qualified, [u.me.handle, 'baseline2'])
  assert.ok(result.finished)
  assert.equal(result.remaining.length, 0)
  fillAuthors(id, 3, now + 6 * minute)
  assert.equal(
    statusFor(id, now + 6 * minute).baselines!.remaining.some((h) =>
      [u.me.handle, ...u.watched].includes(h),
    ),
    false,
  )
  fillAuthors(id, 0, now + 7 * minute)
  assert.equal(statusFor(id, now + 7 * minute).baselines!.remaining.length, 0)
  configure(id, { enabled: false })
})

test('X 原始带时区时间精确校验，缺少时区、时区写反均拒收', () => {
  const p = sample(now - 10 * minute)
  p[12] = new Date(now - 10 * minute).toUTCString()
  assert.equal(parseBatch(JSON.stringify(p), job, now).posts.length, 1)
  p[12] = new Date(now - 10 * minute).toISOString().replace('Z', '')
  assert.match(parseBatch(JSON.stringify(p), job, now).detail, /缺少时区/)
  p[12] = new Date(now - 10 * minute + 8 * HOUR).toISOString()
  assert.match(parseBatch(JSON.stringify(p), job, now).detail, /偏移 8 小时/)
})

test('风控与收益的搜索结果进入私人核查队列，拒绝冒名和重复，只有本机管理员能收录', async () => {
  const { reviewReport } = await import('../server/collection.ts')
  const id = all<import('../server/store.ts').UserData>('user').find((u) => u.me.owner)!.me.id
  const guest = make(),
    at = now - 15 * minute
  const evidence = [
    url(at, 'alice'),
    'alice',
    'payouts',
    '本次我已收到创作奖励',
    new Date(at).toISOString(),
    false,
  ]
  const second = [
    url(at, 'zebra'),
    'zebra',
    'lost_blue',
    '我的蓝标已经恢复',
    new Date(at).toISOString(),
    true,
  ]
  const reports = { ...job, kind: 'reports' as const }
  const parsed = parseBatch(
    JSON.stringify([
      evidence,
      evidence,
      second,
      [url(at, 'bad'), 'other', 'payouts', '无法核实', new Date(at).toISOString(), false],
    ]),
    reports,
    now,
  )
  assert.equal(parsed.rejected, 2)
  assert.equal(parsed.candidates!.length, 2)
  assert.equal(parsed.posts.length, 0)
  assert.equal(
    statusFor(guest).queue.some((f) => f.kind === 'reports'),
    false,
  )
  queueCollection(id, 'reports:')
  const provider = {
    check: good,
    collect: async () => ({ ...parsed, used: 3, reset: now + DAY, calls: 2 }),
  }
  const result = await collectNext(id, provider, () => now)
  assert.equal(result!.candidates, 2)
  assert.equal(state(id).signals.length, 0)
  assert.equal(statusFor(id, now).pending?.length, 2)
  assert.throws(() => reviewReport(guest, String(evidence[0]), true))
  reviewReport(id, String(evidence[0]), true)
  reviewReport(id, String(second[0]), false)
  assert.equal(state(id).signals.length, 1)
  assert.equal(statusFor(id, now).pending?.length, 0)
  queueCollection(id, 'reports:')
  await collectNext(id, provider, () => now + HOUR)
  assert.equal(statusFor(id, now + HOUR).pending?.length, 0)
})

test('账号回补覆盖连续自然日，跨午夜无空隙，记录缺失后只核查空白段', async () => {
  const { fillTimeline } = await import('../server/collection.ts')
  const id = make(),
    u = user(id)
  u.watched = ['owner_check']
  save(u)
  configure(id, { enabled: true })
  const feeds = Object.fromEntries(statusFor(id, now).queue.map((f) => [f.key, { ...f, due: now + HOUR }]))
  put('collectors', id, { feeds, recent: [], attempts: {}, rotation: {} })
  assert.throws(() => fillTimeline(id, 'off_list', 7, now))
  fillTimeline(id, 'owner_check', 7, now)
  const jobs: Acquisition[] = []
  const collect = async (job: Acquisition) => {
    jobs.push(job)
    assert.equal(job.kind, 'timeline')
    assert.deepEqual(job.handles, ['owner_check'])
    const batch = incoming(now, 'day')
    batch.posts =
      jobs.length === 2
        ? []
        : [normalized({ url: url(job.to, 'owner_check'), views: 3, text: '隔离测试' }, 'X Search', now)]
    return batch
  }
  for (let i = 0; i < 4; i++) await collectNext(id, { check: good, collect }, () => now + i * minute)
  assert.equal(jobs.length, 4)
  assert.equal(jobs[0].to, dayAt(dateKey(now)) - 1)
  assert.equal(jobs.at(-1)!.from, dayAt(dateKey(now)) - 7 * DAY)
  for (let i = 1; i < 4; i++) assert.equal(jobs[i].to, jobs[i - 1].from - 1)
  const task = statusFor(id, now + 4 * minute).timeline!
  assert.equal(task.success, 3)
  assert.equal(task.added, 3)
  assert.equal(task.missing.length, 1)
  fillTimeline(id, 'owner_check', 'missing', now + 5 * minute)
  await collectNext(id, { check: good, collect }, () => now + 5 * minute)
  assert.equal(jobs[4].from, jobs[1].from)
  const final = statusFor(id, now + 6 * minute).timeline!
  assert.equal(final.success, 4)
  assert.equal(final.missing.length, 0)
  fillTimeline(id, 'owner_check', 30, now + 6 * minute)
  assert.equal(statusFor(id, now + 6 * minute).timeline?.total, 15)
  fillTimeline(id, 'owner_check', 0, now + 7 * minute)
  assert.equal(statusFor(id, now + 7 * minute).timeline?.remaining.length, 0)
  configure(id, { enabled: false })
})
test('均衡间隔只依据同一周期已记录的用量，优先保留新帖、账号和复采', async () => {
  const { pacedIntervals } = await import('../server/cadence.ts')
  const id = make(),
    feeds = statusFor(id).queue
  const runs = Array.from({ length: 21 }, (_, i) => ({
    started: now - 6 * minute * i,
    quota: 20 - Math.floor(i / 4),
  })) as import('../shared/collection.ts').CollectionRun[]
  assert.equal(pacedIntervals(feeds, runs.slice(0, 6), 90, 20, now + 5 * DAY, now), undefined)
  assert.equal(pacedIntervals(feeds, runs, 90, 20, now + HOUR, now), undefined)
  const pace = pacedIntervals(feeds, runs, 90, 20, now + 5 * DAY, now)!
  assert.ok(pace.recent > 15)
  assert.equal(pace.recent, pace.refresh)
  assert.ok(pace.author <= pace.profile)
  assert.ok(Object.values(pace).every((n) => Number.isFinite(n) && n > 0))
  const renewed = [{ ...runs[0], quota: 0 }, ...runs]
  assert.equal(pacedIntervals(feeds, renewed, 90, 0, now + 7 * DAY, now), undefined)
})

test('雷达文案和原帖数据隔离，禁用导入内容、冒名组和重复模板，不改变排名或统计', async () => {
  const { patternSources, parsePatterns } = await import('../server/patterns.ts')
  const id = all<import('../server/store.ts').UserData>('user').find((u) => u.me.owner)!.me.id
  const w = state(id)
  const real = patternSources(w.posts, now)
  assert.ok(real.length > 0)
  assert.equal(
    patternSources(
      w.posts.map((p) => ({ ...p, source: '本地文件' })),
      now,
    ).length,
    0,
  )
  const goodRow = [
    0,
    '对照实测',
    '用实际的结果开始',
    ['提出问题', '对照验证', '给出结论'],
    '我用〔方法〕验证了〔问题〕，结果如下。',
  ]
  const parsed = parsePatterns(
    JSON.stringify([goodRow, goodRow, [10000, ...goodRow.slice(1)], [0, '伪造比例100%']]),
    real,
    now,
  )
  assert.equal(parsed.length, 1)
  assert.equal(parsed[0].id, real[0].id)
  assert.deepEqual(
    parsed[0].postIds,
    real[0].examples.map((p) => p.id),
  )
  const pre = rankPosts(w.posts, w.dataAt, { window: '7d' }).map((p) => p.id)
  const runBefore = revision()
  queueCollection(id, 'patterns:')
  const result = await collectNext(
    id,
    {
      check: good,
      collect: async () => {
        throw Error('不应检索新帖')
      },
      draft: async () => ({ drafts: parsed, used: 10, reset: now + DAY }),
    },
    () => now,
  )
  assert.equal(result?.patterns, 1)
  assert.equal(result?.calls, 0)
  assert.equal(revision(), runBefore + 1)
  const updated = state(id)
  assert.equal(updated.dataAt, w.dataAt)
  assert.deepEqual(
    rankPosts(updated.posts, updated.dataAt, { window: '7d' }).map((p) => p.id),
    pre,
  )
  assert.equal(updated.patternCopies[0].name, '对照实测')
  const due = statusFor(id, now).queue.find((f) => f.kind === 'patterns')!.due
  assert.ok(due > now && due <= now + DAY)
  assert.equal(due - dayAt(dateKey(due)), 7.5 * HOUR)
  assert.throws(() => parsePatterns('[["invalid"]]', real, now))
})

test('连续两轮逐次校验保护线，其他用途提高了全账号用量时暂停', async () => {
  const id = make()
  configure(id, { enabled: true, limit: 55 })
  let checks = 0,
    queries = 0
  const provider = {
    check: async () => ({ ...(await good()), used_percent: ++checks === 1 ? 45 : 55 }),
    collect: async () => {
      queries++
      return incoming(now, 'guard')
    },
  }
  await collectNext(id, provider, () => now)
  await collectNext(id, provider, () => now + 15000)
  assert.equal(checks, 2)
  assert.equal(queries, 1)
  assert.ok(statusFor(id, now + 15000).paused?.includes('保护线'))
  configure(id, { enabled: false })
})

test('按时间迭代公开记录提炼写法，证据和排序与 30 天整体计算相同，私有导入不改变基线', async () => {
  const { patternSources } = await import('../server/patterns.ts')
  const { enrich } = await import('../shared/analytics.ts')
  const batch = Array.from({ length: 6 }, (_, n) =>
    Array.from({ length: 33 }, (_, i) => {
      const handle = 'pattern' + n
      const published = now - i * DAY - 3 * HOUR
      return normalized(
        {
          url: url(published, handle),
          handle,
          at: published,
          fetched: now,
          views: i % 5 === 0 ? 6000 + n : i > 13 && i < 23 ? 70 : 280 + i,
          text: '这是一条对照用例。'.repeat(18) + i,
          form: n < 4 ? '图片' : '视频',
          structure: '步骤教程',
          opening: '具体成果开头',
          closing: '提问',
          sponsored: i === 0,
          bookmarks: n * 20 + i,
        },
        i === 10 ? '本地导入' : n % 2 ? 'FxEmbed' : 'X Search',
        now,
      )
    }),
  ).flat()
  const reference = formulas(
    enrich(
      batch.filter((p) => p.source !== '本地导入'),
      now,
    ),
    now,
  )
    .filter((f) => f.live && f.examples.length >= 2)
    .map((f) => ({
      id: f.id,
      shape: f.name,
      examples: f.examples.map((p) => ({ id: p.id, text: p.text.slice(0, 110) })),
    }))
  assert.equal(reference.length, 2)
  function* read() {
    yield* batch.toReversed()
  }
  assert.deepEqual(patternSources(read(), now), reference)
})

test('模板请求只使用受限写法标签和跨样本计数，不发送账号、正文、地址或原帖编号', async () => {
  const { patternPrompt } = await import('../server/patterns.ts')
  const source = {
    id: 'hidden-key',
    shape: '直接提问 · 清单 · 图片',
    examples: [
      {
        id: '1230000000998998811',
        text: '@testing 这是待保留在本机的原文？\n1. 示例 2\nhttps://example.org/demo?id=123',
      },
      { id: '1200000000000984000', text: '之前怎么做，现在怎么做？' },
    ],
  }
  const prompt = patternPrompt([source])
  assert.doesNotMatch(
    prompt,
    /hidden-key|@testing|待保留在本机|https?:|example\.org|1230000000998998811|1200000000000984000/,
  )
  assert.ok(prompt.endsWith(JSON.stringify([[0, ['直接提问', '清单', '图片'], [2, 2, 1, 1, 1, 1]]])))
  assert.throws(() => patternPrompt([{ ...source, shape: '直接提问 · @x · 图片' }]), /未识别/)
})

test('每天 07:30 自动提炼，单次失败保留证据，次日只执行一次且不检索新帖', async () => {
  const { parsePatterns, patternPrompt } = await import('../server/patterns.ts')
  const id = all<import('../server/store.ts').UserData>('user').find((u) => u.me.owner)?.me.id ?? make()
  const start = dayAt(dateKey(now)) + 7.5 * HOUR
  for (const handle of ['morning_a', 'morning_b']) {
    for (let i = 0; i <= 10; i++) {
      const post = normalized(
        {
          url: url(start - (i ? i * DAY + HOUR : minute), handle),
          text: '独立样本原文',
          opening: '直接提问',
          structure: '清单',
          form: '图片',
          views: i ? 300 : 5000,
        },
        'FxEmbed',
        start,
      )
      put('post', post.id, post)
    }
  }
  configure(id, { enabled: true })
  const feeds = Object.fromEntries(
    statusFor(id, start).queue.map((f) => [
      f.key,
      { kind: f.kind, target: f.target, key: f.key, due: f.kind === 'patterns' ? start : start + 4 * DAY },
    ]),
  )
  put('collectors', id, { feeds, recent: [], attempts: {}, rotation: {} })
  let calls = 0
  const tick = (time: number) =>
    collectNext(
      id,
      {
        check: good,
        collect: async () => assert.fail('写法提炼不应发起新检索'),
        draft: async (groups) => {
          calls++
          assert.doesNotMatch(patternPrompt(groups), /独立样本原文|morning_/)
          if (calls === 2) throw Error('本次提炼未完成')
          const rows = groups.map((_, i) => [
            i,
            '按条件列出要点',
            '说明条件',
            ['先提问', '列要点', '做比较'],
            '如何解决〔具体问题〕？试试以下〔方法〕。',
          ])
          return {
            drafts: parsePatterns(JSON.stringify(rows), groups, time),
            used: 2,
            reset: now + 7 * DAY,
          }
        },
      },
      () => time,
    )
  assert.equal(await tick(start - 1), undefined)
  assert.equal((await tick(start))?.reason, 'auto')
  const first = state(id).patternCopies
  assert.ok(first.some((p) => p.at === start && p.postIds.length >= 2))
  assert.equal((await tick(start + DAY))?.status, 'failed')
  assert.deepEqual(state(id).patternCopies, first)
  assert.equal(await tick(start + 2 * DAY - 1), undefined)
  const next = await tick(start + 2 * DAY)
  assert.equal(next?.status, 'complete')
  assert.equal(next?.reason, 'auto')
  assert.equal(state(id).patternCopies[0].at, start + 2 * DAY)
  assert.equal(await tick(start + 2 * DAY + minute), undefined)
  assert.equal(calls, 3)
  configure(id, { enabled: false })
})
test('有检索回执但没有有效行时保留实际调用数和失败状态，不写内容、不重放', async () => {
  const { readSearchReceipt } = await import('../server/sources.ts')
  const id = make()
  const feed = statusFor(id, now).queue.find((f) => f.kind === 'hot')!
  queueCollection(id, feed.key)
  const before = revision()
  const receipt = {
    ...(await good()),
    plan: 'SuperGrok',
    usage_scope: 'included_only',
    prepaid_balance_cents: 0,
    auto_topup: false,
    auto_topup_rule: 'absent',
    on_demand_enabled: null,
    result: '没有可解析的行',
    x_search_calls: 11,
  } as const
  const r = await collectNext(
    id,
    { check: good, collect: (j) => readSearchReceipt({ ...j, verifyLinks: true }, receipt) },
    () => now,
  )
  assert.equal(r?.status, 'failed')
  assert.equal(r?.calls, 11)
  assert.equal(r?.quota, 2)
  assert.equal(r?.rejected, 1)
  assert.match(r!.detail, /未取得可解析/)
  assert.equal(revision(), before)
  assert.equal(claim(id, now + minute), undefined)
  const empty = await readSearchReceipt(
    { ...job, kind: 'discovery', verifyLinks: true },
    { ...receipt, result: '[]' },
  )
  assert.equal(empty.rejected, 0)
  assert.equal(empty.calls, 11)
})

test('手动检查只刷新订阅回执，不解除既有保护，不启动后台检索', async () => {
  const { recordUsage } = await import('../server/collection.ts')
  const { hold } = await import('../server/collector.ts')
  const id = make()
  configure(id, { enabled: true, limit: 90 })
  hold(id, '登录与订阅校验未通过，未发起付费调用。旧脚本缺失', Date.now())
  const reset = Date.now() + DAY
  recordUsage(id, { used_percent: 1, reset: new Date(reset).toISOString() })
  const checked = statusFor(id)
  assert.equal(checked.used, 1)
  assert.equal(checked.reset, reset)
  assert.equal(checked.limit, 90)
  assert.match(checked.paused!, /仍|已暂停/)
  assert.equal(claim(id), undefined)
  assert.throws(() => recordUsage(id, { used_percent: 0, reset: new Date(Date.now() - 1).toISOString() }))
  assert.equal(statusFor(id).used, 1)
  assert.equal(statusFor(id, reset + 1).used, undefined)
  configure(id, { enabled: false })
})
test('工坊拒绝缺失费用证明、额外余额、无效周期和非预期搜索，保留明确的零', async () => {
  const { readGrokReceipt } = await import('../server/grok.ts')
  const receipt = {
    plan: 'SuperGrok',
    usage_scope: 'included_only',
    used_percent: 0,
    reset: new Date(Date.now() + DAY).toISOString(),
    auto_topup: false,
    auto_topup_rule: 'absent',
    prepaid_balance_cents: 0,
    on_demand_enabled: null,
  }
  assert.equal(readGrokReceipt('check', receipt).used_percent, 0)
  for (const key of Object.keys(receipt))
    assert.throws(() => readGrokReceipt('check', { ...receipt, [key]: undefined }))
  for (const change of [
    { auto_topup: true },
    { on_demand_enabled: true },
    { prepaid_balance_cents: 1 },
    { used_percent: 100 },
    { reset: new Date(0).toISOString() },
    { auto_topup_rule: 'unverified' },
    { plan: 'other' },
    { usage_scope: 'api' },
  ])
    assert.throws(() => readGrokReceipt('check', { ...receipt, ...change }))
  const draft = { ...receipt, result: '已完成', x_search_calls: 0 }
  assert.equal(readGrokReceipt('draft', draft).result, '已完成')
  assert.throws(() => readGrokReceipt('search', draft))
  assert.throws(() => readGrokReceipt('draft', { ...draft, x_search_calls: 1 }))
  assert.equal(readGrokReceipt('search', { ...draft, x_search_calls: 1 }).x_search_calls, 1)
})
