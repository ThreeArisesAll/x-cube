import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Post } from '../shared/types.ts'
import { DAY } from '../shared/types.ts'
import { authorOf, emptyCreator, ownExamples } from '../shared/creator.ts'
const dir = mkdtempSync(join(tmpdir(), 'creator-test-'))
process.env.WORKSHOP_DATA = dir
const { createProfile, ingest, user, postsFor, db } = await import('../server/store.ts')
const { mutate, addDrafts } = await import('../server/actions.ts')
const { writingPrompt } = await import('../server/grok.ts')
const { writingView } = await import('../server/writing.ts')
after(() => {
  db.close()
  rmSync(dir, { recursive: true, force: true })
})
const named = createProfile('author1', 'A').me.id
const sample = (
  id: string,
  handle = 'author1',
  text = '实测记录。第二天终于解决了问题。',
): Partial<Post> => ({
  handle,
  id,
  at: Date.now() - 2 * DAY,
  text,
  views: 300,
  likes: 5,
  bookmarks: 20,
})
test('浏览器直接登记、回收真实正文，不创建账号或把工作区交给其他作者', () => {
  const id = createProfile(null, '').me.id
  const [d] = addDrafts(id, ['登记原稿'], '手写草稿')
  const url = 'https://x.com/author1/status/971001'
  mutate(id, 'draft', { id: d.id, url: url + '?s=1', status: '已发布' })
  ingest({ posts: [sample('971001')] }, 'FxEmbed')
  const saved = user(id).drafts[0]
  assert.equal(saved.url, url)
  assert.equal(saved.publication?.text, '登记原稿')
  assert.equal(saved.publication?.observed?.text, sample('971001').text)
  assert.equal(user(named).drafts.length, 0)
  assert(user(id).me.browserOnly && !user(id).me.owner)
  const [other] = addDrafts(id, ['重复稿'], '手写草稿')
  assert.throws(() => mutate(id, 'draft', { id: other.id, url }), /已关联/)
  assert.throws(
    () => mutate(id, 'draft', { id: other.id, url: url.replace('author1', 'author2') }),
    /作者不符/,
  )
  assert.throws(
    () => mutate(id, 'draft', { id: other.id, url: 'https://x.com/author2', status: '已发布' }),
    /有效/,
  )
  assert.throws(() => mutate(named, 'draft', { id: d.id, text: 'cross workspace' }))
})
test('匿名档案绑定与解除只改变本人创作上下文，具名工作区不能改本人作者', () => {
  const id = createProfile(null, '').me.id
  mutate(id, 'creator', { ...emptyCreator, publicHandle: '@Author1' })
  assert.equal(authorOf(user(id)), 'Author1')
  const [d] = addDrafts(id, ['未发布'], '手写草稿')
  assert.throws(() => mutate(id, 'draft', { id: d.id, url: 'https://x.com/other/status/971003' }))
  assert.equal(
    writingView(id, { grok: false, email: false, video: false }, '', '?tab=voice').posts[0].id,
    '971001',
  )
  mutate(id, 'creator', { ...emptyCreator, version: 1 })
  assert.equal(authorOf(user(id)), '')
  mutate(named, 'creator', { ...emptyCreator, publicHandle: 'someone' })
  assert.equal(authorOf(user(named)), 'author1')
})
test('文风只取本人原创，重算和过期提交不会抹掉人工选择和规则', () => {
  ingest(
    { posts: [sample('971002', 'other', '他人声音'), { ...sample('971003'), type: '引用' }] },
    'FxEmbed',
  )
  const id = createProfile(null, '').me.id
  const input = {
    ...emptyCreator,
    publicHandle: 'author1',
    rules: '不写虚构经历',
    avoid: '太强了',
    learn: true,
  }
  mutate(id, 'creator', input)
  assert.throws(() => mutate(id, 'creator', input), /新版本/)
  for (const post of ['971002', '971003'])
    assert.throws(() => mutate(id, 'creator', { ...input, version: 1, examples: [post] }), /原创/)
  mutate(id, 'creator', { ...input, version: 1, examples: ['971001'] })
  const u = user(id)
  assert.equal(u.creator?.rules, input.rules)
  assert.deepEqual(u.creator?.learned?.sourceIds, ['971001'])
  const posts = postsFor(['author1', 'other'])
  assert.equal(ownExamples(posts, 'author1', u.creator).length, 1)
  const prompt = writingPrompt({ op: 'write', text: '创意写作', ref: '971002' }, { ...u, posts })
  const context = JSON.parse(prompt.split('\n').at(-1)!)
  assert.deepEqual(context.voice, [sample('971001').text])
  assert.equal(context.identity.avoid, input.avoid)
  assert.equal(context.reference.text, '他人声音')
  assert(!writingPrompt({ op: 'translate', text: '原文' }, { ...u, posts }).includes(input.rules))
  mutate(id, 'creator', { ...input, version: 2, usePosts: false })
  assert.equal(user(id).creator?.learned, undefined)
  assert.equal(ownExamples(posts, 'author1', user(id).creator).length, 0)
})
test('保留创作目标、组内选稿、修改历史和并发保护', () => {
  const brief = { goal: 'leads', topic: '工具', angle: '实测', reason: '读者询问' }
  const [d1, d2] = addDrafts(named, ['甲', '乙', '丙'], '起草', '971002', brief)
  const save = (id: string, selected: string) => mutate(named, 'draft', { id, selected })
  save(d1.id, '细节清楚')
  save(d2.id, '可操作')
  const rows = user(named).drafts
  assert.equal(rows[0].selected, undefined)
  assert.equal(rows[1].selected, '可操作')
  assert.equal(rows[1].brief?.goal, 'leads')
  assert.throws(
    () => mutate(named, 'draft', { id: d1.id, expected: d1.updated, text: '迟到的编辑' }),
    /刷新/,
  )
  assert.equal(user(named).drafts[0].text, '甲')
  mutate(named, 'draft', { id: d2.id, text: '修改后' })
  assert.deepEqual(user(named).drafts[1].versions, ['乙'])
})

const { recommend } = await import('../shared/ideas.ts')
const { similarity, reviewOriginality } = await import('../shared/originality.ts')
test('选题依据个人方向、时效、观察和作者数量排序，用过来源不重复，广告和自己的帖子不进入参考', () => {
  const id = createProfile(null, '').me.id
  const now = Date.now()
  const rows = ['开源硬件', '无人机', '单人话题'].flatMap((topic, i) =>
    Array.from(
      { length: i === 2 ? 1 : 5 },
      (_, j) =>
        ({
          id: String(100000 + i * 10 + j),
          text: topic + ' 作者分享',
          handle: 'writer' + j,
          topic,
          at: now - 10000,
          views: 200,
          bookmarks: 3,
          type: '原创',
          history: [],
        }) as unknown as Post,
    ),
  )
  rows.push({ ...rows[1], handle: 'author1', id: '100090' }, { ...rows[1], sponsored: true, id: '100091' })
  mutate(id, 'creator', { ...emptyCreator, publicHandle: 'author1', pillars: '无人机 40%' })
  const scope = () => ({ ...user(id), dataAt: now })
  const out = recommend(scope(), rows, [], 'bookmarks')
  assert.deepEqual(
    out.map((r) => r.topic),
    ['无人机', '开源硬件'],
  )
  assert(out[0].score > out[1].score)
  assert.equal(out[1].count, 5)
  assert.equal(out[0].rising, false)
  mutate(id, 'idea', { title: '选中的方向', topic: '无人机' })
  addDrafts(id, ['写过的参考'], '起草', '100000')
  const next = recommend(scope(), rows, [], 'bookmarks')
  assert.equal(next.length, 1)
  assert(!next[0].sources.some((p) => p.id === '100000'))
})
test('本地素材和图片按工作区校验，拒绝非法网址和跨区关联，已关联不可静默删除', async () => {
  const { readImage } = await import('../server/ideas.ts')
  const id = createProfile(null, '').me.id
  const img = mutate(id, 'image', {
    data: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
    name: 'example.png',
  }) as { id: string }
  assert(readImage(user(id), img.id).bytes.length > 20)
  assert.throws(() => readImage(user(named), img.id))
  assert.throws(() => mutate(named, 'idea', { title: '跨区', images: [img.id] }))
  assert.throws(() => mutate(id, 'idea', { title: '非法', links: ['javascript:alert(1)'] }))
  const idea = mutate(id, 'idea', {
    title: '灵感 A',
    images: [img.id],
    links: ['https://x.com/author1/status/971001?abc=1'],
  }) as import('../shared/ideas.ts').Idea
  assert.equal(idea.links[0], 'https://x.com/author1/status/971001')
  assert.throws(() => mutate(id, 'image-delete', { id: img.id }))
  assert.throws(() =>
    addDrafts(named, ['其他人的记录'], '手写草稿', undefined, { goal: 'bookmarks', ideaId: idea.id }),
  )
  const [draft] = addDrafts(id, ['我的记录'], '手写草稿', undefined, { goal: 'replies', ideaId: idea.id })
  assert.throws(() => mutate(id, 'idea', { id: idea.id, expected: idea.updated, delete: true }), /关联草稿/)
  mutate(id, 'draft', { id: draft.id, delete: true })
  mutate(id, 'idea', { id: idea.id, expected: idea.updated, delete: true })
  mutate(id, 'image-delete', { id: img.id })
  assert.throws(() => readImage(user(id), img.id))
})
test('中文去标点、全角、英文与链接的措辞检查，有出处的数字仍需核对', () => {
  const s = '今天把旧设备改造成了可以离线运行的独立打字机'
  assert(similarity(s, '昨天没想到，今天把旧设备，改造成了可以离线运行的独立打字机。').high)
  assert(similarity('ＴＥＳＴ abcdefghijklmnop', 'test abcdefghijklmnop').high)
  assert.equal(
    similarity('你好 https://x.com/abc/status/333333', 'abc https://x.com/abc/status/333333').coverage,
    0,
  )
  const u = user(named)
  const review = reviewOriginality(
    { ...u.drafts[0], text: '我花了 20 元。太强了！', source: '971001' },
    { ...u, creator: { ...emptyCreator, avoid: '太强了，震撼' }, posts: postsFor(['author1']) },
  )
  assert.deepEqual(review.forbidden, ['太强了'])
  assert(review.experience)
  assert.equal(review.facts[0].source, undefined)
})

const { postLength, splitSections, splitText, threadIssues, reorder } = await import('../shared/thread.ts')
const { planItems, monthDays, dayStamp } = await import('../shared/planner.ts')
test('X 标准加权计数、NFC、emoji 和 URL 在拆串中保持完整', () => {
  for (const [s, n] of [
    ['你好', 4],
    ['é', 1],
    ['e\u0301', 1],
    ['👩🏽‍🚀', 2],
    ['🧑‍💻', 2],
    ['👨‍👩‍👧‍👦', 2],
    ['🇨🇳', 2],
    ['https://example.com/a/b/link', 23],
  ] as const)
    assert.equal(postLength(s), n, s)
  const url = 'https://example.com/' + 'a'.repeat(300)
  const parts = splitText('一'.repeat(137) + '\n' + url + ' 🧑‍💻'.repeat(50) + ' 五'.repeat(150))
  assert(parts.every((s) => postLength(s) <= 280))
  assert(parts.some((s) => s.includes(url)))
  assert.equal(parts.join('').match(/🧑‍💻/gu)?.length, 50)
  assert.deepEqual(
    splitText('字'.repeat(141)).map((s) => s.length),
    [140, 1],
  )
  const list = splitSections([
    { text: '字'.repeat(141), images: ['a'] },
    { text: '第二条', images: ['b'] },
  ])
  assert.deepEqual(
    reorder(list, 2, 0).map((p) => p.images),
    [['b'], ['a'], []],
  )
  assert(threadIssues([...list, list[1]]).some((s) => s.includes('重复')))
})
test('串推保留每段配图和引用，拒绝外部地址和静默覆盖，多次拆分不重复附图', () => {
  const id = createProfile(null, '').me.id
  const [d] = addDrafts(id, ['原文'], '手写')
  const img = mutate(id, 'image', {
    data: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
    name: 'one.png',
  }) as { id: string }
  const parts = [
    { text: '一段', images: [img.id] },
    { text: '二段', images: [] },
  ]
  assert.throws(() =>
    mutate(id, 'draft', { id: d.id, parts, quote: 'https://example.com/author/status/000123' }),
  )
  assert(!user(id).drafts[0].parts)
  mutate(id, 'draft', { id: d.id, parts, quote: 'https://x.com/author/status/123456?s=1' })
  const saved = user(id).drafts[0]
  assert.equal(saved.text, '一段\n\n二段')
  assert.equal(saved.quote, 'https://x.com/author/status/123456')
  assert.deepEqual(saved.versions, ['原文'])
  assert.throws(() => mutate(id, 'draft', { id: d.id, text: '原文' }), /串推/)
  assert.throws(() => mutate(id, 'image-delete', { id: img.id }), /稿件/)
})
test('看板区分计划、提醒和已发布，选稿与选题不重复，月历按本机跨年和闰年切换', () => {
  const id = createProfile(null, '').me.id
  const now = Date.now()
  const rows = (at = now) => planItems({ ...user(id), posts: [] }, at)
  const i = mutate(id, 'idea', { title: '作业', priority: '高', due: now + DAY }) as { id: string }
  assert.equal(rows()[0].stage, '灵感')
  const [a] = addDrafts(id, ['甲', '乙', '丙'], '标题', undefined, { goal: 'leads', ideaId: i.id })
  assert.equal(rows().length, 3)
  mutate(id, 'draft', { id: a.id, selected: '主稿' })
  assert.equal(rows().length, 1)
  assert.equal(rows()[0].stage, '写作中')
  mutate(id, 'draft', { id: a.id, scheduled: now + DAY })
  assert.equal(rows()[0].stage, '待发布')
  mutate(id, 'draft', { id: a.id, ready: false })
  assert.equal(rows()[0].at, undefined)
  mutate(id, 'draft', { id: a.id, url: 'https://x.com/example/status/141721' })
  assert.equal(rows()[0].stage, '已发布')
  assert.equal(rows(now + 2 * DAY)[0].stage, '待复盘')
  assert(
    monthDays(new Date(2024, 1, 1))
      .map(dayStamp)
      .includes('2024-02-29'),
  )
  assert(
    monthDays(new Date(2026, 11, 31))
      .map(dayStamp)
      .includes('2027-01-01'),
  )
  assert.equal(monthDays(new Date(2024, 1, 1)).length % 7, 0)
})
const { remindContacts } = await import('../server/engagement.ts')
const { interactions } = await import('../shared/engagement.ts')
test('互动按提及、观察与相关度推荐，私有备注隔离和提醒去重，打开评论不算已回复', () => {
  const id = createProfile(null, '').me.id,
    now = Date.now()
  const p = { ...sample('971111', 'writer', '请问 @author1 怎么解决这个问题？'), at: now - 1000 }
  ingest({ posts: [p] }, '数据导入')
  mutate(id, 'creator', { ...emptyCreator, publicHandle: 'author1' })
  const rows = interactions({ ...user(id), dataAt: now }, postsFor(['writer']), [])
  assert.equal(rows.length, 1)
  assert(rows[0].direct)
  assert.throws(() => mutate(id, 'task', { key: 'comment-971111' }), /未知操作/)
  assert(!user(id).conversations?.length)
  const c = mutate(id, 'conversation', {
    id: p.id,
    state: '待跟进',
    next: now + 60000,
    note: '只在此处',
  }) as import('../shared/engagement.ts').Conversation
  const u = user(id)
  assert.equal(remindContacts(u, now), false)
  assert.equal(remindContacts(u, now + 60000), true)
  assert.equal(remindContacts(u, now + 61000), false)
  assert.equal(u.alerts.filter((a) => a.id.startsWith('follow-')).length, 1)
  assert.equal(user(named).conversations, undefined)
  assert.throws(() =>
    mutate(id, 'conversation', {
      id: p.id,
      state: '已回复',
      expected: c.updated,
      reply: 'https://x.com/other/status/978888',
    }),
  )
  const res = mutate(id, 'conversation', { id: p.id, state: '已回复', expected: c.updated }) as typeof c
  assert(res.repliedAt && res.note === '只在此处')
  assert.throws(() => mutate(id, 'conversation', { id: p.id, state: '忽略', expected: c.updated }))
})

test('识别迁移后的只读助手，显式隔离的运行目录不读取其他安装', async () => {
  const { helperPath } = await import('../server/grok.ts')
  const tail = 'skills/grok-x-twitter/scripts/grok_x.py'
  assert.equal(
    helperPath('/fake', undefined, () => true),
    '/fake/.agents/' + tail,
  )
  assert.equal(
    helperPath('/fake', undefined, (p) => String(p).includes('.codex')),
    '/fake/.codex/' + tail,
  )
  assert.equal(
    helperPath('/fake', '/local', () => false),
    '/local/' + tail,
  )
})
test('串推首条作为匹配依据，正文差异对照不误报后续段；未收录的短链不能推测作者', async () => {
  const { draftChecks } = await import('../server/writing.ts')
  const { continuity } = await import('../shared/thread.ts')
  const a = createProfile(null, '').me.id
  const [draft] = addDrafts(a, ['写一段'], '手写草稿')
  assert.throws(
    () => mutate(a, 'draft', { id: draft.id, url: 'https://x.com/i/status/53336665' }),
    /用户名/,
  )
  const parts = [
    { text: '1/2 今天实测', images: [] },
    { text: '3/4 这是正文和更多部分，下条', images: [] },
  ]
  assert.equal(continuity(parts).length, 2)
  mutate(a, 'creator', { version: 0, publicHandle: 'tester' })
  mutate(a, 'draft', { id: draft.id, parts })
  ingest({ posts: [{ ...sample('53336665', 'tester', parts[0].text), at: Date.now() - 1000 }] }, 'FxEmbed')
  const { matches } = draftChecks(a, draft.id, 'match')
  assert.equal(matches?.[0].coverage, 100)
  mutate(a, 'draft', { id: draft.id, url: 'https://x.com/i/status/53336665' })
  assert.equal(user(a).drafts[0].publication?.firstSection, parts[0].text)
})
