import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { HOUR, DAY } from '../shared/types.ts'
import type { Post } from '../shared/types.ts'
import {
  reading,
  windows,
  rate,
  baseline,
  performanceReview,
  writingHint,
  daily,
} from '../shared/feedback.ts'
const dir = mkdtempSync(join(tmpdir(), 'xw-review-'))
process.env.WORKSHOP_DATA = dir
const { createProfile, ingest, user, postsFor, db, get } = await import('../server/store.ts')
const { mutate, addDrafts } = await import('../server/actions.ts')
const { checkPublications, publicationStatus } = await import('../server/feed/publications.ts')
const { normalized } = await import('../server/ingest.ts')
after(() => {
  db.close()
  rmSync(dir, { recursive: true, force: true })
})
const now = Date.now() - 5000
const mine = createProfile('author', '作者')
const make = (n: number, age = n + 2) =>
  normalized(
    {
      id: String(810000 + n),
      handle: 'author',
      at: now - age * DAY,
      text: n % 2 ? '怎么选更好的工具？' : '我做了一组实验，比较输入与输出',
      topic: '咖啡',
      views: 3000,
      bookmarks: 400,
      history: [1, 6, 24, 168]
        .filter((h) => age * 24 >= h)
        .map((h) => ({
          at: now - age * DAY + h * HOUR,
          views: 1000,
          likes: 3,
          replies: 2,
          bookmarks: n % 2 ? 100 : 50,
        })),
    },
    '数据导入',
    now,
  )
test('选择与目标时间最近的曝光样本，区分未到期、缺测、零和空字段', () => {
  const p = make(0)
  assert.equal(reading(p, windows[0], p.at + HOUR - 1), undefined)
  assert.equal(reading(p, windows[0], p.at + HOUR)?.views, 1000)
  assert.equal(reading(p, windows[3], now), undefined)
  assert.equal(rate(reading(p, daily, now), 'bookmarks'), 50)
  assert.equal(rate(reading(p, daily, now), 'leads'), null)
  const s = { at: p.at + 24 * HOUR, views: 900, bookmarks: 0 }
  assert.equal(rate(s, 'bookmarks'), 0)
  assert.equal(rate(s, 'replies'), null)
  assert.equal(rate({ ...s, views: 0 }, 'bookmarks'), null)
  assert.equal(reading({ ...p, history: [{ ...s, at: s.at + 2 * HOUR + 1 }] }, daily, now), undefined)
  assert.equal(
    reading({ ...p, history: [{ ...s, at: s.at - 100 }, s, { ...s, at: s.at + 100 }] }, daily, now),
    s,
  )
})
test('同账号同形式的历史基准只含发布前可得样本，排除自己的未来数据和其他作者', () => {
  const p = make(0)
  const rows = [
    make(1),
    make(2),
    make(3),
    { ...make(4), handle: 'foreign' },
    make(5, 1),
    make(6, 2.1),
    make(7, 99),
    p,
  ]
  const r = baseline(p, rows, 'bookmarks', daily, now)
  assert.equal(r.n, 3)
  assert.equal(r.median, 100)
  assert.equal(baseline(p, rows.slice(0, 2), 'bookmarks', daily, now).median, null)
})
test('复盘按真实目标输出观察和试验，咨询只认用户登记，改链接会清除旧结论', () => {
  const rows = Array.from({ length: 10 }, (_, i) => make(i))
  ingest({ posts: rows }, '数据导入')
  const id = mine.me.id
  const w = () => ({ ...user(id), posts: postsFor(['author']) })
  assert.equal(performanceReview(w(), 'bookmarks', now).measured, 10)
  const f = performanceReview(w(), 'bookmarks', now).findings.find((f) => f.axis === '开头')
  assert(f && f.n === 5 && f.median === 100 && f.other === 50)
  assert(writingHint(w(), 'bookmarks', now))
  assert.equal(performanceReview(w(), 'leads', now).measured, 0)
  const [d] = addDrafts(id, ['实测'], '手写', undefined, { goal: 'leads' })
  assert.throws(() => mutate(id, 'draft', { id: d.id, review: { note: '未发布' } }))
  mutate(id, 'draft', { id: d.id, url: rows[0].url })
  mutate(id, 'draft', { id: d.id, review: { note: '没有收到咨询', leads: 0, lesson: '标明适用读者' } })
  assert.equal(performanceReview(w(), 'leads', now).measured, 1)
  mutate(id, 'draft', { id: d.id, url: rows[1].url })
  assert.equal(user(id).drafts[0].review, undefined)
})
function publicStatus(handle: string, at: number) {
  const id = String(((BigInt(at) - 1288834974657n) << 22n) + 17n)
  return {
    type: 'status',
    id,
    url: 'https://x.com/' + handle + '/status/' + id,
    provider: 'twitter',
    author: {
      id: '78765',
      screen_name: handle,
      protected: false,
      followers: 200,
      name: '作者',
      following: 10,
      statuses: 5,
    },
    lang: 'zh',
    text: '这篇是发布后读到的公开原文',
    created_at: new Date(at).toUTCString(),
    created_timestamp: Math.floor(at / 1000),
    views: 999,
    likes: 5,
    bookmarks: 1,
    replies: 3,
    quotes: 2,
    reposts: 0,
    replying_to: null,
    reposted_by: null,
  }
}
test('自动复查走已有公开读取，核对身份、去重、超期、错误退避，私有稿件不发到外部', async () => {
  const u = createProfile(null, '')
  const a = publicStatus('NewAuthor', now - HOUR)
  const b = publicStatus('Wrong', now - 2 * HOUR)
  const c = publicStatus('Older', now - 9 * DAY)
  for (const [index, p] of [a, b, c].entries()) {
    const [d] = addDrafts(u.me.id, ['本地稿件' + index], '手写')
    mutate(u.me.id, 'draft', { id: d.id, url: p.url })
  }
  const called: string[] = []
  const read = async (path: string) => {
    called.push(path)
    return { code: 200, status: a }
  }
  await checkPublications(new AbortController().signal, read, now)
  assert.deepEqual(called.sort(), [a.id, b.id].map((id) => '/2/status/' + id).sort())
  assert.equal(get<Post>('post', a.id)?.views, 999)
  assert.equal(user(u.me.id).drafts[2].publication?.observed?.text, a.text)
  assert(!get<Post>('post', b.id))
  assert(publicationStatus(b.id)?.failures === 1)
  await checkPublications(new AbortController().signal, read, now + 60000)
  assert.equal(called.length, 2)
})

test('手动复查只可读取当前工作区已登记的编号，对照同一作者的正文和读数', async () => {
  const { refreshRegistered } = await import('../server/feed/publications.ts')
  const id = createProfile(null, '').me.id
  const [d] = addDrafts(id, ['本地备忘内容，不得外发'], '手写')
  const p = publicStatus('Personal', now - 9 * DAY)
  const calls: string[] = []
  const read = async (path: string) => {
    calls.push(path)
    return { code: 200, status: p }
  }
  await assert.rejects(refreshRegistered(id, d.id, read))
  mutate(id, 'draft', { id: d.id, url: p.url })
  await assert.rejects(refreshRegistered(mine.me.id, d.id, read))
  assert.equal(calls.length, 0)
  await refreshRegistered(id, d.id, read)
  assert.deepEqual(calls, ['/2/status/' + p.id])
  const registered = user(id).drafts[0]
  assert.equal(registered.publication?.observed?.text, p.text)
  assert.equal(registered.text, d.text)
  assert.equal(get<Post>('post', p.id)?.views, p.views)
})
