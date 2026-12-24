import { FeedError } from '../server/feed/http.ts'
import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DAY } from '../shared/types.ts'
import { readerReport, demandIdea, intents } from '../shared/readers.ts'
const dir = mkdtempSync(join(tmpdir(), 'x-reader-'))
process.env.WORKSHOP_DATA = dir
const { db, user, ingest, createProfile, get } = await import('../server/store.ts')
const { mutate } = await import('../server/actions.ts')
const { readerHistory } = await import('../server/readers.ts')
after(() => {
  db.close()
  rmSync(dir, { recursive: true, force: true })
})
const at = Date.now() - DAY
const make = (n: number) => String(BigInt(at - 1288834974657 + n * 1000) << 22n)
const url = (h: string, n: number) => 'https://x.com/' + h + '/status/' + make(n)
const id = createProfile('tester', '测试').me.id
const other = createProfile('othertest', '独立').me.id
const report = () => readerReport(user(id), readerHistory(user(id), Date.now()))
test('多层回复、同人重复提问、本人回应和独立对话可追溯到原始证据', () => {
  const posts = [
    ['tester', '一周的本地实测', -1],
    ['first', '请问成本多少？', 0],
    ['first', '具体如何收费？', 0],
    ['second', '请问成本有多少？', 1],
    ['tester', '已经给出明细', 2],
    ['tester', '重新打包好了', -1],
    ['first', '能开源吗？', 5],
  ] as const
  ingest(
    {
      posts: posts.map(([handle, text, parent], i) => ({
        id: make(i),
        at: at + i * 1000,
        text,
        handle,
        type: parent === -1 ? '原创' : '回复',
        relation:
          parent === -1
            ? undefined
            : { type: '回复', parent: make(parent), at: at + i * 1000, handle: posts[parent][0] },
      })),
    },
    '数据导入',
  )
  const r = report()
  assert.equal(r.threads.length, 2)
  const demand = r.demands.find((d) => d.kind === '费用')!
  assert.deepEqual([demand.authors, demand.rows.length, demand.pending], [2, 3, 2])
  assert.equal(demandIdea(demand).links?.length, 4)
  assert.equal(r.people.find((r) => r.handle === 'first')?.label, '长期读者')
  assert(!intents('这是本月费用合计').length)
  assert(intents('这套流程一直报错').includes('困难'))
  assert(intents('能不能发一个源码链接？').includes('源码'))
  mutate(id, 'conversation', { id: make(1), state: '已回复', note: '已在评论区补充' })
  assert.equal(report().demands.find((d) => d.kind === '费用')!.pending, 1)
  mutate(id, 'reader', { handle: 'first', label: '同行', memo: '下次谈开发', tags: ['开发', '开发'] })
  assert.equal(report().people[0].profile?.tags.length, 1)
  assert.equal(report().people[0].label, '同行')
  assert.equal(user(other).readers, undefined)
  assert.throws(() => mutate(id, 'reader', { handle: 'first', label: '客户', memo: '', tags: [] }), /变化/)
})
test('手工评论保留在本工作区，去重、防错链、可以跟进并清除', () => {
  const csv = 'url,parent,text\n' + url('privateclip', 12) + ',' + url('tester', 0) + ',请问有教程吗？'
  for (let i = 0; i < 2; i++) assert.equal(mutate(id, 'comments-import', { csv }), 1)
  assert.equal(user(id).clips?.length, 1)
  assert.equal(get('post', make(12)), undefined)
  assert.equal(user(other).clips, undefined)
  assert.throws(() => mutate(other, 'conversation', { id: make(12), state: '已回复' }))
  assert.throws(() => mutate(id, 'comments-import', { csv: csv.replace('/tester/', '/false/') }))
  mutate(id, 'conversation', { id: make(12), state: '待跟进', note: '补教程', next: Date.now() + DAY })
  assert.equal(report().demands.find((d) => d.kind === '教程')?.rows[0].record?.note, '补教程')
  mutate(id, 'comments-clear', {})
  assert.equal(user(id).clips?.length, 0)
  assert(!report().inbox.find((p) => p.id === make(12)))
})

test('公开对话只接纳可回溯同一原帖的回复，跨页去重，故障保留结果且不进入公开榜', async () => {
  const { collectReplies, threadOptions, publicLines } = await import('../server/feed/replies.ts')
  const { ingest } = await import('../server/store.ts')
  const owner = createProfile('threadtester', '')
  const now = Date.now() - 3600000
  const post = (n: number) => {
    const at = now - n
    const id = String(BigInt(at - 1288834974657) << 22n)
    return {
      type: 'status',
      provider: 'twitter',
      url: 'https://x.com/test/status/' + id,
      id,
      created_at: new Date(at).toUTCString(),
      created_timestamp: Math.floor(at / 1000),
      text: '能发教程吗？',
      author: { id: '200', screen_name: 'test', protected: false, followers: 1, following: 0, statuses: 4 },
      replies: 4,
      likes: 2,
      bookmarks: 3,
      views: 80,
      reposts: 1,
      quotes: 0,
      replying_to: null as null | object,
      reposted_by: null,
    }
  }
  const focal = post(88700)
  const root = {
    ...focal,
    author: { ...focal.author, screen_name: 'threadtester' },
    url: 'https://x.com/threadtester/status/' + focal.id,
  }
  ingest(
    { posts: [{ id: root.id, handle: 'threadtester', text: '讨论开始', at: now - 88700, type: '原创' }] },
    '数据导入',
  )
  const response = (n: number, who: string, parent: typeof root) => {
    const raw = post(n)
    return {
      ...raw,
      author: { ...raw.author, screen_name: who, id: '43' + n },
      url: 'https://x.com/' + who + '/status/' + raw.id,
      replying_to: { screen_name: parent.author.screen_name, status: parent.id, url: parent.url },
    }
  }
  const r = response(88600, 'myreader', root)
  const follow = response(88500, 'morepeople', r)
  const forged = response(88440, 'unrelated', { ...root, author: { ...root.author, screen_name: 'wrong' } })
  const page = { code: 200, status: root, replies: [r, r, forged], cursor: { bottom: 'cursor+one' } }
  const read = async () => page
  const first = await collectReplies(owner.me.id, root.id, false, undefined, read)
  assert.equal(first.added, 1)
  assert.equal((await collectReplies(owner.me.id, root.id, false, undefined, read)).added, 0)
  assert.equal(
    (
      await collectReplies(owner.me.id, root.id, true, undefined, async (path) => {
        assert.match(path, /cursor=cursor%2Bone/)
        return { ...page, replies: [follow] }
      })
    ).added,
    1,
  )
  assert.equal(threadOptions(owner)[0].more, false)
  assert.equal(publicLines(owner).length, 2)
  assert(!get('post', r.id))
  await assert.rejects(
    collectReplies(owner.me.id, root.id, false, undefined, async () => {
      throw new FeedError(500, '上游异常')
    }),
    /上游异常/,
  )
  assert.equal(publicLines(owner).length, 2)
  const other = createProfile('elsewhere1', '')
  await assert.rejects(collectReplies(other.me.id, root.id, false, undefined, read))
  assert(!publicLines(other).length)
})

test('转化需人工确认本人来源，重复咨询按作者去重，成交优先，移除会更新汇总', async () => {
  const { attributed } = await import('../shared/attribution.ts')
  const update = (n: number, stage: string) => {
    const item = user(id).conversations?.find((c) => c.id === make(n))
    return mutate(id, 'conversation', {
      id: make(n),
      expected: item?.updated,
      state: '已回复',
      credit: stage ? { url: url('tester', 0), stage } : null,
    })
  }
  assert.throws(() =>
    mutate(id, 'conversation', {
      id: make(3),
      state: '已回复',
      credit: { url: url('other', 0), stage: '咨询' },
    }),
  )
  update(1, '咨询')
  update(2, '成交')
  update(3, '咨询')
  assert.deepEqual(attributed(user(id), make(0)), { readers: 2, customers: 1 })
  assert.deepEqual(attributed(user(other), make(0)), { readers: 0, customers: 0 })
  update(2, '')
  assert.deepEqual(attributed(user(id), make(0)), { readers: 2, customers: 0 })
})
