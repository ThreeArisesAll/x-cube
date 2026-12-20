import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { HOUR } from '../shared/types.ts'
import { parseTimeline } from '../server/feed/parse.ts'
import { FeedError } from '../server/feed/http.ts'
import { rememberPage, knownPage } from '../server/feed/pages.ts'
import { scanAuthor } from '../server/feed/reader.ts'
import type { Target } from '../server/feed/roster.ts'
const dir = mkdtempSync(join(tmpdir(), 'xw-batch-'))
process.env.WORKSHOP_DATA = dir
const { get, db, all } = await import('../server/store.ts')
const { seedAuthor, reserveFirstReads, commitPages, dueAuthors } = await import('../server/feed/roster.ts')
const { runChecks, dueChecks } = await import('../server/feed/revisit.ts')
const { groupDue, measureGroup, groupOutcome } = await import('../server/feed/grouped.ts')
after(() => {
  db.close()
  rmSync(dir, { recursive: true, force: true })
})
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

test('优先保留观察名单，候选轮流按最早发现和公开证据强度首读', () => {
  for (const [i, priority] of [1, 2, 3, 8, 15, 50, 1000].entries())
    seedAuthor('queue' + i, String(i + 1), null, '测试', priority, now + i)
  assert.deepEqual(
    dueAuthors(Date.now(), 1, 0).map((p) => p.handle),
    ['queue6'],
  )
  assert.deepEqual(
    reserveFirstReads(Date.now(), 4).map((p) => p.handle),
    ['queue0', 'queue1', 'queue5', 'queue4'],
  )
  assert.deepEqual(
    reserveFirstReads(Date.now(), 4).map((p) => p.handle),
    ['queue2', 'queue3'],
  )
})
test('新线索读取一页，低互动原作入库但不重复派单，不递归引入单次提及', async () => {
  const t = { ...target, sample: true }
  seedAuthor(t.handle, t.userId, null, '测试', 60, now)
  const row = post(21)
  const result = await scanAuthor(t, async (path) => {
    assert.match(path, /since=/)
    return { code: 200, results: [row], next: 'second-page' }
  })
  assert.equal(result.calls, 1)
  assert.equal(result.depth, undefined)
  assert.equal(result.page?.posts.length, 1)
  commitPages([result], now, now + 100)
  assert.ok(get('post', row.id))
  assert.equal(db.prepare('SELECT 1 FROM post_checks WHERE id=?').get(row.id), undefined)
  assert.equal(db.prepare('SELECT 1 FROM feed_authors WHERE handle=?').get('Example'), undefined)
  assert.equal(db.prepare('SELECT 1 FROM feed_windows WHERE handle=?').get(t.handle), undefined)
})
test('原始页合并复采逐条校验数字作者和读数，漏项仍可单独读取', async () => {
  const rows = [40, 41, 42, 43, 44].map((n) => post(n))
  const page = parseTimeline({ code: 200, results: rows }, who, now)
  commitPages([{ target, account: who, page, calls: 1 }], now, now + 100)
  const signal = new AbortController().signal
  const ids = rows.map((p) => p.id)
  const job = { id: ids[0], failures: 0 }
  assert.equal(groupDue(ids, Date.now(), new Set()).length, 0)
  rememberPage(who.id, undefined, page, now)
  assert.equal(groupDue(ids, Date.now(), new Set([who.handle.toLowerCase()])).length, 0)
  const result = await runChecks(
    [job],
    signal,
    async (path) => {
      assert.match(path, /profile/)
      assert.match(path, /with_replies=1/)
      return {
        code: 200,
        results: [
          rows[0],
          rows[0],
          { ...rows[1], author: { ...author, id: '998' } },
          rows[2],
          { ...rows[3], views: null },
        ],
      }
    },
    new Set(),
  )
  assert.equal(result?.requests, 1)
  assert.deepEqual(all('timeline-checks'), [{ requests: 1, targets: 5, confirmed: 2, failed: 0 }])
  const missed = dueChecks(Date.now(), 20)
  assert.deepEqual(new Set(missed.map((j) => j.id)), new Set([ids[1], ids[3], ids[4]]))
  const single = await runChecks(
    missed,
    signal,
    async (path) => {
      assert.match(path, /status/)
      return { code: 200, status: rows.find((row) => path.endsWith(row.id)) }
    },
    new Set(),
  )
  assert.equal(single?.requests, 3)
  assert.equal(dueChecks(Date.now(), 20).length, 0)
})
test('整页出错不撤回原帖，遵循上游暂停，命中过低时暂停分组', async () => {
  const rows = [50, 51, 52].map((n) => post(n))
  const page = parseTimeline({ code: 200, results: rows }, who, now)
  commitPages([{ target, account: who, page, calls: 1 }], now, now + 100)
  const after = Date.now() + HOUR + 1
  const ids = rows.map((r) => r.id)
  rememberPage(who.id, undefined, page, now)
  const g = groupDue(ids, after, new Set())[0]
  const x = await measureGroup(g, new AbortController().signal, async () => {
    throw new FeedError(429, '暂停', after)
  })
  assert.equal(x.retryAt, after)
  assert.equal(x.result.length, 0)
  assert.equal(dueChecks(Date.now(), 20).length, 3)
  const later = after + HOUR + 5
  groupOutcome(later, 5, 1, 0)
  assert.equal(groupDue(ids, later, new Set()).length, 0)
  assert.equal(groupDue(ids, later + 600000, new Set()).length, 1)
})
test('只复用同一数字账号一天内确实返回过对应原帖的分页游标', async () => {
  const rows = [61, 62, 63].map((n) => post(n))
  const page = parseTimeline({ code: 200, results: rows }, who, now)
  commitPages([{ target, account: who, page, calls: 1 }], now, now + 100)
  const after = Date.now() + 5 * HOUR
  const ids = rows.map((p) => p.id)
  rememberPage(who.id, 'saved+page', page, now)
  assert.equal(knownPage(ids[0], '111', now), undefined)
  assert.equal(knownPage(ids[0], who.id, now + 24 * HOUR), undefined)
  const group = groupDue(ids, after, new Set())[0]
  const data = await measureGroup(group, new AbortController().signal, async (path) => {
    assert.match(path, /with_replies=1&cursor=saved%2Bpage/)
    return { code: 200, results: rows }
  })
  assert.deepEqual(
    data.result.map((p) => p.id),
    ids,
  )
})
test('仅在刚刚测得池外低互动读数时合并下次任务，失败或高互动原帖保留单帖回访', async () => {
  const { checkStats } = await import('../server/feed/revisit.ts')
  const rows = [71, 72, 73, 74].map((i) => post(i))
  const page = parseTimeline({ code: 200, results: rows }, who, now)
  commitPages([{ target, account: who, page, calls: 1 }], now, now + 100)
  const job = (id: string) => db.prepare('SELECT failures,due FROM post_checks where id=?').get(id)
  const read = new AbortController().signal
  for (const [index, p] of rows.entries()) {
    assert(job(p.id))
    await runChecks(
      [{ id: p.id, failures: 0 }],
      read,
      async () => {
        if (index === 1) throw new FeedError(500, '失败')
        return { code: 200, status: { ...p, views: index === 2 ? 9000 : 950 } }
      },
      undefined,
      () => index !== 3,
    )
  }
  assert.equal(job(rows[0].id), undefined)
  assert.equal(job(rows[1].id)?.failures, 1)
  assert.equal(job(rows[2].id)?.failures, 0)
  assert.equal(job(rows[3].id)?.failures, 0)
  assert.equal(checkStats(Date.now()).consolidated, 1)
})
test('公开简介只认当期数字账号和本人时间线，旧游标、改名和本地自填资料不污染访客', async () => {
  const { publicBio } = await import('../server/feed/roster.ts')
  const { guestView } = await import('../server/guest.ts')
  const { ingest } = await import('../server/store.ts')
  const stamp = Date.now() - 3000
  const update = (n: number, bio: unknown, cursor?: string) => {
    const row = { ...post(510 + n), author: { ...author, description: bio } }
    const page = parseTimeline({ code: 200, results: [row] }, who, stamp + n)
    commitPages([{ target: { ...target, cursor }, account: who, page, calls: 1 }], stamp + n, stamp + n)
  }
  update(0, '公开\u200b简介')
  assert.equal(publicBio(who.handle, stamp - 1), undefined)
  assert.equal(publicBio(who.handle, stamp), '公开简介')
  ingest(
    { posts: [], people: [{ handle: who.handle, name: who.handle, bio: '私人说明', history: [] }] },
    '数据导入',
  )
  const view = guestView('http://127.0.0.1', 'creator', who.handle)
  assert.equal(view.people[0].bio, '公开简介')
  assert(!JSON.stringify(view).includes('私人说明'))
  update(10, '旧页', 'previous')
  update(11, undefined)
  assert.equal(publicBio(who.handle, stamp + 12), '公开简介')
  db.prepare("UPDATE feed_authors SET userId='9999' WHERE handle=?").run(who.handle)
  assert.equal(publicBio(who.handle, stamp + 12), undefined)
  db.prepare('UPDATE feed_authors SET userId=? WHERE handle=?').run(who.id, who.handle)
  update(12, '')
  assert.equal(publicBio(who.handle, stamp + 12), undefined)
})
test('池外线索首读后复查，弱线索随日常发现，活跃原帖独立回访，跟踪账号仍按十五分钟', () => {
  const sample = { ...target, sample: true }
  const schedule = db.prepare('select due from feed_authors where handle=?')
  const page = (num: number, views: number, at: number) =>
    parseTimeline({ code: 200, results: [{ ...post(num), views }] }, who, at)
  const t = Date.now() - 60000
  const check = (target: Target, n: number, v: number, delay: number) => {
    const data = page(n, v, t + n)
    commitPages([{ target, account: who, page: data, calls: 1 }], t, t + n)
    assert.equal(schedule.get(target.handle)?.due, t + n + delay)
    return data.posts[0]
  }
  check(sample, 801, 120, 4 * HOUR)
  check({ ...sample, succeeded: t }, 802, 130, 24 * HOUR)
  const busy = check({ ...sample, succeeded: t }, 803, 22000, 4 * HOUR)
  assert.ok(db.prepare('select due from post_checks where id=?').get(busy.id))
  check({ ...target, priority: 1000 }, 804, 200, 15 * 60000)
  check(target, 805, 100, HOUR)
})
test('排队清空而慢请求仍在途时才能首读，补入请求共用每秒八次限速', async (t) => {
  const { idleSlots, readPublic } = await import('../server/feed/http.ts')
  assert.equal(await idleSlots(), 0)
  const held = Promise.withResolvers<void>()
  const stamps: number[] = []
  t.mock.method(globalThis, 'fetch', async () => {
    const first = !stamps.length
    stamps.push(performance.now())
    if (first) await held.promise
    return Response.json({ code: 200 })
  })
  const pending = readPublic('/2/status/9999999999999999011')
  try {
    const room = await idleSlots()
    assert.equal(room, 8)
    await Promise.all(
      Array.from({ length: room }, () => readPublic('/2/profile/id:9876/statuses?with_replies=1')),
    )
    assert.equal(stamps.length, 9)
    assert.ok(stamps[8] - stamps[0] >= 980)
  } finally {
    held.resolve()
    await pending
  }
  assert.equal(await idleSlots(), 0)
})
