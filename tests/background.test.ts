import { test } from 'node:test'
import { strict as assert } from 'node:assert'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { mkdtempSync, rmSync } from 'node:fs'
import { setTimeout as wait } from 'node:timers/promises'
import { HOUR } from '../shared/types.ts'

const folder = mkdtempSync(join(tmpdir(), 'workshop-boot-'))
process.env.WORKSHOP_DATA = folder
const { db, createProfile, get, all } = await import('../server/store.ts')
const { startPublicFeed } = await import('../server/feed/worker.ts')
const { activate, feedPlan, setFeed, requestTimeline } = await import('../server/feed/roster.ts')
const { coverageFor } = await import('../server/feed/coverage.ts')
const root = 'StartCold',
  other = 'NextHandle'
const published = Math.floor((Date.now() - 120000) / 1000) * 1000
const event = (n: number, handle: string, userId: string, mention = false) => {
  const ts = published - n * 1000,
    id = String(((BigInt(ts) - 1288834974657n) << 22n) + 85n)
  return {
    type: 'status',
    id,
    url: 'https://x.com/' + handle + '/status/' + id,
    provider: 'twitter',
    author: {
      id: userId,
      screen_name: handle,
      name: handle,
      protected: false,
      followers: 620 + n,
      following: 200,
      statuses: 400,
    },
    text: '公开动态 ' + n,
    lang: 'zh',
    created_timestamp: ts / 1000,
    created_at: new Date(ts).toUTCString(),
    views: 44 + n,
    reposts: 0,
    likes: n,
    replies: 0,
    bookmarks: 0,
    quotes: 0,
    replying_to: null,
    reposted_by: null,
    raw_text: { facets: mention ? [{ type: 'mention', original: '@' + other, id: '12346' }] : [] },
  }
}
async function until(predicate: () => boolean) {
  const stop = Date.now() + 6000
  while (!predicate() && Date.now() < stop) await wait(15)
  assert.ok(predicate(), '后台任务未按时完成')
}
test('空帖库从已核验的本人公开账号发现新作者，暂停撤回未完成任务，重启后续读且不重复入库', async (t) => {
  const u = createProfile(root, '隔离环境')
  assert.equal(all('post').length, 0)
  assert.equal(feedPlan().enabled, false)
  let active: ReturnType<typeof startPublicFeed> | undefined
  const paths: string[] = []
  const original = event(1, root, '12345', true),
    peer = event(2, other, '12346'),
    older = event(3 * 3600, root, '12345')
  const fake = t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    const request = new URL(url)
    assert.equal(request.host, 'api.fxtwitter.com')
    assert.equal(init.credentials, 'omit')
    assert.equal(init.redirect, 'error')
    assert.equal(init.method, undefined)
    const headers = new Headers(init.headers)
    assert.ok(!headers.has('cookie') && !headers.has('authorization'))
    paths.push(request.pathname)
    if (request.pathname === '/2/status/' + older.id)
      return Response.json({ code: 200, status: { ...older, views: 99999 } })
    if (paths.length === 2) {
      assert.equal(request.pathname, '/2/profile/id:12346/statuses')
      activate(false)
      active!.changed()
      assert.ok(init.signal?.aborted)
    }
    const post = request.pathname.includes('12346') ? peer : original
    return Response.json({ code: 200, results: [post, post] })
  })
  try {
    const { seedAuthor } = await import('../server/feed/roster.ts')
    const detailsUntil = Date.now() + HOUR
    seedAuthor(root, '12345', null, '已核验账号', 1000, Date.now())
    seedAuthor('NeedsProof', null, '2133349202230000000', '单帖证明', 80, Date.now())
    setFeed({ nextDirectory: Date.now() + 2 * HOUR, enabled: true, detailsUntil })
    active = startPublicFeed()
    await until(
      () => paths.length >= 2 && !get<{ holder: string }>('meta', 'public-timeline-lease')?.holder,
    )
    active.close()
    assert.equal(coverageFor().ranking.posts, 1)
    assert.equal(all('person').length, 1)
    assert.equal(db.prepare('SELECT due FROM feed_authors WHERE handle=?').get(other)?.due, 0)
    assert.equal(
      db.prepare("SELECT due FROM feed_authors WHERE handle='NeedsProof'").get()?.due,
      detailsUntil,
    )
    assert.ok(paths.every((path) => path.startsWith('/2/profile/')))
    assert.equal(feedPlan().enabled, false)
    activate(true)
    active = startPublicFeed()
    await until(() => coverageFor().ranking.posts >= 2)
    assert.equal(all('person').length, 2)
    assert.equal(all('post').length, 2)
    assert.equal(coverageFor().ranking.native, 2)
    assert.deepEqual(
      paths.map((x) => x.toLowerCase()),
      ['/2/profile/id:12345/statuses', '/2/profile/id:12346/statuses', '/2/profile/id:12346/statuses'],
    )
    assert.throws(() => requestTimeline(u.me.id, root), /刚刚/)
    requestTimeline(u.me.id, root, Date.now() + 90000)
    active.changed()
    await until(
      () => paths.length >= 4 && !get<{ holder: string }>('meta', 'public-timeline-lease')?.holder,
    )
    assert.equal(all('post').length, 2)
    assert.equal(coverageFor().ranking.posts, 2)
    assert.ok(coverageFor().lastDay.updated >= 1)
    assert.equal(fake.mock.callCount(), 4)
    active.close()
    const { ingest } = await import('../server/store.ts')
    const { trackObserved } = await import('../server/feed/revisit.ts')
    const fetched = Date.now() - 2 * HOUR
    ingest({ posts: [{ url: older.url, text: older.text, fetched, views: 150 }] }, 'FxEmbed')
    trackObserved([older.id], fetched)
    const timelineUntil = Date.now() + HOUR
    setFeed({ timelineUntil, detailsUntil: undefined })
    db.prepare('UPDATE feed_authors SET due=0').run()
    active = startPublicFeed()
    await until(() => get<{ views: number }>('post', older.id)?.views === 99999)
    assert.deepEqual(paths.slice(4), ['/2/status/' + older.id])
    assert.equal(feedPlan().timelineUntil, timelineUntil)
    assert.equal(feedPlan().cooldown, undefined)
  } finally {
    active?.close()
    fake.mock.restore()
    db.close()
    rmSync(folder, { recursive: true, force: true })
  }
})

test('局部服务故障独立暂停，不能提前清除另一路或覆盖上游冷却指示', async () => {
  const { detailBackoff, backoff } = await import('../server/feed/worker.ts')
  const at = Date.now()
  const failures = { requests: 20, transient: 15, retryAt: 0 }
  assert.deepEqual(detailBackoff(failures, at, false), { detailsUntil: at + 300000 })
  assert.deepEqual(detailBackoff({ requests: 3, transient: 3, retryAt: 0 }, at, true), {
    detailsUntil: at + 300000,
  })
  assert.deepEqual(detailBackoff({ requests: 3, transient: 0, retryAt: 0 }, at, true), {
    detailsUntil: undefined,
  })
  assert.deepEqual(detailBackoff(undefined, at, false), {})
  assert.deepEqual(detailBackoff({ ...failures, retryAt: at + HOUR }, at, false), {})
  assert.ok(!Object.hasOwn(backoff([], at), 'timelineUntil'))
})

test('单条私密或不可用状态退出核验，不影响下一次公开读取', async (t) => {
  const { readPublic, activePause } = await import('../server/feed/http.ts')
  const requests = t.mock.method(globalThis, 'fetch', async (url: string) =>
    url.includes('/status/')
      ? Response.json({ code: 401, message: 'Private or unavailable post' }, { status: 401 })
      : Response.json({ code: 200, results: [] }),
  )
  await assert.rejects(
    () => readPublic('/2/status/9999999999999999003'),
    (e: { code: number; retryAt?: number }) => e.code === 401 && !e.retryAt,
  )
  assert.equal(activePause(), undefined)
  assert.deepEqual(await readPublic('/2/profile/id:1234/statuses?with_replies=1'), {
    code: 200,
    results: [],
  })
  assert.equal(requests.mock.callCount(), 2)
})
test('网络故障只显示分类，收到 503 的 Retry-After 后，等待中的读取不会继续发送', async (t) => {
  const { readPublic } = await import('../server/feed/http.ts')
  const { backoff } = await import('../server/feed/worker.ts')
  const edge = {
    calls: 1,
    error: '网络中断',
    target: {
      handle: 'offline',
      userId: '12',
      proof: null,
      priority: 0,
      checked: 0,
      succeeded: 0,
      due: 0,
      latest: 0,
      volume: 0,
      failures: 0,
      active: 1,
    },
  }
  const at = Date.now()
  assert.equal(backoff([edge, edge, edge], at, true).timelineUntil, at + 300000)
  assert.equal(backoff([edge, edge, { ...edge, refused: true }], at, true).timelineUntil, undefined)
  let n = 0
  const requests = t.mock.method(globalThis, 'fetch', async () => {
    if (!n++) throw new TypeError('不要泄漏原始请求地址', { cause: { code: 'ENOTFOUND' } })
    return Response.json({ code: 503 }, { status: 503, headers: { 'retry-after': '600' } })
  })
  await assert.rejects(() => readPublic('/2/status/9999999999999999000'), /域名解析失败/)
  await assert.rejects(
    () => readPublic('/2/status/9999999999999999001'),
    (error: { code: number; retryAt: number }) => error.code === 503 && error.retryAt >= at + 600000,
  )
  await assert.rejects(() => readPublic('/2/status/9999999999999999002'), /暂停中（HTTP 503）/)
  const { activePause } = await import('../server/feed/http.ts')
  assert.equal(activePause()?.code, 503)
  assert.ok(activePause()!.retryAfter! >= at + 600000)
  assert.equal(requests.mock.callCount(), 2)
})
