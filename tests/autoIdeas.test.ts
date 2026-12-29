import { after, test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { dailyTime, defaultTopicPlan, localDay, topicScore, type TopicPlan } from '../shared/autoIdeas.ts'
import { blankKnowledge, recommendations, refOf } from '../shared/knowledge.ts'
import { HOUR } from '../shared/types.ts'
import type { Idea } from '../shared/ideas.ts'
import type { SourceBatch } from '../server/topicSources.ts'
const dir = mkdtempSync(join(tmpdir(), 'xw-topics-'))
process.env.WORKSHOP_DATA = dir
const { db, createProfile, save, user, workspaceDb, ingest, put } = await import('../server/store.ts')
const { addDrafts, mutate } = await import('../server/actions.ts')
const { runTopics, setTopicPlan, topicBook, topicStatus } = await import('../server/autoIdeas.ts')
const { collectTopicSources } = await import('../server/topicSources.ts')
const { topicPrompt, readProposals } = await import('../server/topicModel.ts')
const { saveKnowledge, library } = await import('../server/knowledge.ts')
const { studioTool } = await import('../server/studioTools.ts')
after(() => {
  db.close()
  rmSync(dir, { recursive: true, force: true })
})
const now = Date.now()
const postId = (delta: number) => String(BigInt(now - delta - 1288834974657) << 22n)
const identity = {
  positioning: '澳洲工程师的实测',
  audience: '准备投标的小企业主',
  pillars: '工程',
  rules: '不发送的文风设置',
}
const create = (name: string, plan: Partial<TopicPlan> = {}) => {
  const id = createProfile(name, name).me.id
  mutate(id, 'creator', { version: 0, ...identity })
  mutate(id, 'prefs', { writer: 'codex' })
  setTopicPlan(id, { version: 0, plan: { ...defaultTopicPlan(), enabled: true, time: '00:00', ...plan } })
  return id
}
const proposal = (id = 1, title = '工程材料什么时候适合交给模型整理', score = 84) => ({
  sources: [id],
  title,
  topic: title,
  angle: '比较原件和识别结果',
  reader: '首次接单的小企业主',
  why: '降低漏项的风险',
  verify: '核对现场条件',
  goal: 'bookmarks',
  scores: { fit: score, audience: score, value: score, novelty: score, evidence: score },
})
const batch = (n = 1): SourceBatch => ({
  leads: Array.from({ length: n }, (_, i) => ({
    origin: { kind: 'hot', key: 'seed-' + i },
    label: '工程' + i,
    excerpt: '本地采样',
    links: ['https://x.com/public/status/' + (70001 + i)],
  })),
  prior: [],
  counts: { hot: n },
  unavailable: [],
  stale: false,
})
const payload = (ideas: ReturnType<typeof proposal>[], weak: number[] = []) =>
  JSON.stringify({ ideas, weak, duplicate: [], unrelated: [] })
const model = async () => payload([proposal()])
const collect = async () => batch()

test('五路并行提供独立候选，档案和匿名读者问题参与决策，私有原笔记、跟进内容与草稿不发送', async () => {
  const id = create('lead_author')
  const other = create('other_author')
  const idea = mutate(id, 'idea', {
    title: '设备报告',
    kind: '素材',
    notes: '未确认的长笔记',
    topic: '数据提取',
  }) as Idea
  mutate(id, 'idea', { title: '旧选题仅用于去重', notes: '不外发的选题笔记' })
  mutate(other, 'idea', { title: '其他工作区内容', kind: '素材' })
  addDrafts(id, ['私密草稿原文'], '手写')
  const m = saveKnowledge(id, {
    status: 'active',
    expected: 0,
    fields: { ...blankKnowledge('material'), title: '试验摘录', body: '屏幕识别同一个型号' },
  })
  saveKnowledge(id, {
    status: 'active',
    expected: 0,
    fields: {
      ...blankKnowledge('insight'),
      title: '核对步骤',
      body: '先查看型号',
      scope: '仅本人样本',
      limits: '不外推',
      evidence: [refOf(m)],
    },
  })
  saveKnowledge(id, {
    status: 'pending',
    expected: 0,
    fields: { ...blankKnowledge('insight'), title: '未确认的私人判断', body: '保密的原始观察' },
  })
  saveKnowledge(id, {
    status: 'active',
    expected: 0,
    fields: { ...blankKnowledge('review'), title: '收藏型选题', body: '给出清单' },
  })
  ingest(
    {
      posts: [
        {
          id: '920001',
          handle: 'writer_a',
          text: '工程手册查询',
          topic: '工程手册',
          at: now - HOUR,
          views: 500,
          type: '原创',
        },
        {
          id: '920002',
          handle: 'writer_b',
          text: '工程手册查询方法',
          topic: '工程手册',
          at: now - 2 * HOUR,
          views: 500,
          type: '原创',
        },
        { id: postId(HOUR), handle: 'lead_author', text: '零件核对', at: now - HOUR, type: '原创' },
        {
          id: postId(10000),
          handle: 'reader_a',
          text: '@lead_author 请问报价多少？',
          at: now - 10000,
          type: '回复',
          relation: { parent: postId(HOUR), handle: 'lead_author', at: now - 10000, type: '回复' },
        },
      ],
    },
    '数据导入',
  )
  const owner = user(id)
  owner.readers = [{ handle: 'reader_a', label: '新读者', tags: [], memo: '私有跟进信息', updated: now }]
  save(owner)
  const plan = topicBook(id).plan
  const data = await collectTopicSources(owner, plan, now + 1000)
  assert.deepEqual(data.counts, { hot: 1, material: 2, insight: 1, reader: 1, review: 1 })
  assert.equal(data.unavailable.length, 0)
  assert(data.leads.some((l) => l.origin.idea === idea.id))
  const prompt = topicPrompt(owner.creator!, plan, data, localDay(now))
  for (const piece of [
    '私密草稿原文',
    '未确认的长笔记',
    '不外发的选题笔记',
    '其他工作区内容',
    '未确认的私人判断',
    '私有跟进信息',
    '@lead_author',
    'reader_a',
    '文风设置',
  ])
    assert(!prompt.includes(piece), piece)
  for (const piece of [
    identity.positioning,
    identity.audience,
    '旧选题仅用于去重',
    '报价多少',
    '先查看型号',
    '给出清单',
    '屏幕识别',
  ])
    assert(prompt.includes(piece), piece)
  let calls = 0
  await runTopics(
    id,
    {},
    {
      model: async (_, provider) => {
        calls++
        assert.equal(provider, 'codex')
        return payload([{ ...proposal(), sources: [2, 4] }], [1, 3, 5, 6])
      },
      collect: async () => data,
    },
  )
  assert.equal(calls, 1)
  const row = user(id).ideas![0]
  const hints = recommendations(
    library(user(id)),
    '完全不同的主题',
    row.goal,
    row.id,
    [],
    row.auto!.origins.flatMap((o) => o.knowledge || []),
  )
  assert(hints.some((h) => h.reason === '本次选题的依据' && h.item.layer === 'insight'))
  assert.deepEqual(
    row.auto!.origins.map((s) => s.kind),
    ['material', 'insight'],
  )
  assert.equal(row.stage, '待研究')
  assert.equal(user(id).drafts.length, 1)
  assert.equal(user(other).ideas?.length, 1)
  assert.equal(db.prepare("SELECT count(*) AS n FROM docs WHERE collection='auto-ideas'").get()?.n, 0)
  assert.equal(
    db.prepare("SELECT count(*) AS n FROM system.settings WHERE collection='auto-ideas'").get()?.n,
    0,
  )
  assert.equal(
    workspaceDb(id).prepare("SELECT count(*) AS n FROM docs WHERE collection='auto-ideas'").get()?.n,
    1,
  )
})

test('本地时区定时、当日补跑、跨日去重和手动互斥，后台重启重读相同回执', async () => {
  const id = create('clocktest', { time: '08:00' })
  const due = dailyTime(now, '08:00')
  let time = due - 1,
    calls = 0
  const deps = {
    clock: () => time,
    collect,
    model: async () => {
      calls++
      return model()
    },
  }
  assert.equal(topicStatus(id, time).next, due)
  assert.equal(runTopics(id, {}, deps), undefined)
  time = due + 2 * HOUR
  const first = runTopics(id, {}, deps)
  assert(first)
  assert.equal(topicStatus(id, time).runs[0].status, 'running')
  assert.equal(runTopics(id, { manual: true, version: 1 }, deps), undefined)
  await first
  assert.equal(topicStatus(id, time).next, dailyTime(now, '08:00', 1))
  assert.equal(runTopics(id, {}, deps), undefined)
  assert.equal(runTopics(id, { manual: true, version: 1 }, deps), undefined)
  assert.equal(calls, 1)
  time = dailyTime(now, '09:00', 3)
  await runTopics(id, {}, deps)
  assert.equal(calls, 2)
  assert.equal(topicBook(id).runs.length, 2)
  assert.equal(topicBook(id).runs[0].duplicates, 1)
  assert.equal(topicBook(id).runs[0].status, 'empty')
  assert.equal(user(id).ideas?.length, 1)
  assert.equal(topicBook(id).runs[0].day, localDay(time))
})

test('停用、变更定位和来源修订均阻止异步回写；运行期间手工保存的内容不被旧快照覆盖', async () => {
  const id = create('changes')
  const active = topicBook(id).plan
  const manual = { manual: true, version: 1 }
  const run = runTopics(id, manual, { collect, model })
  setTopicPlan(id, { version: 1, plan: { ...active, enabled: false } })
  await run
  assert.equal(topicBook(id).runs[0].status, 'cancelled')
  assert.equal(user(id).ideas, undefined)
  assert.throws(() => setTopicPlan(id, { version: 1, plan: active }))
  await runTopics(
    id,
    { ...manual, version: 2 },
    {
      collect,
      model: async () => {
        mutate(id, 'creator', { ...identity, version: 1, audience: '新的读者' })
        return model()
      },
    },
  )
  assert.equal(topicBook(id).runs[0].status, 'cancelled')
  const source = saveKnowledge(id, {
    expected: 0,
    status: 'active',
    fields: { ...blankKnowledge('material'), title: '证据', body: '第一版' },
  })
  await runTopics(
    id,
    { ...manual, version: 2 },
    {
      collect: async () => {
        const b = batch()
        b.leads[0].origin = { kind: 'material', key: 'v1', knowledge: refOf(source) }
        return b
      },
      model: async () => {
        saveKnowledge(id, { id: source.id, expected: 1, status: 'paused' })
        return model()
      },
    },
  )
  assert.equal(topicBook(id).runs[0].status, 'failed')
  assert.equal(user(id).ideas, undefined)
  const item = { title: '保存到另一个页面的原稿', notes: '私有备注' }
  await runTopics(
    id,
    { ...manual, version: 2 },
    {
      collect,
      model: async () => {
        mutate(id, 'idea', item)
        return model()
      },
    },
  )
  assert.equal(user(id).ideas?.length, 2)
  assert.equal(user(id).ideas?.[1].notes, item.notes)
  assert.equal(topicBook(id).runs[0].status, 'complete')
})

test('AI 逐项交代每条候选，拒绝虚构来源、缺漏、重复编号、超分和额外网址', () => {
  const plan = defaultTopicPlan()
  for (const raw of [
    'not json',
    '[]',
    payload([]),
    payload([proposal(2)]),
    payload([proposal(1, '无效分数', 120)]),
    payload([proposal()], [1]),
    payload([{ ...proposal(), why: 'https://invented.invalid' }]),
  ]) {
    assert.throws(() => readProposals(raw, batch(), plan))
  }
  assert.equal(readProposals(payload([], [1]), batch(), plan).picks.length, 0)
  assert.equal(topicScore({ fit: 100, audience: 80, value: 100, novelty: 60, evidence: 40 }), 80)
})

test('历史选题、草稿及同批近似标题在本机再去重，按评分排序并限制条数，手改保留溯源', async () => {
  const id = create('dedup', { limit: 2, minimum: 80 })
  mutate(id, 'idea', { title: '如何检查零件型号和批次？', topic: '实体生意', notes: '不动原件' })
  const old = user(id).ideas![0]
  addDrafts(id, ['自用草稿正文'], '手写', undefined, { goal: 'bookmarks', topic: '施工图的比例尺' })
  const names = [
    '如何检查零件型号和批次',
    '施工图的比例尺',
    '未过最低分',
    '安装记录可以自动检查吗',
    '安装记录可以自动检查吗？',
    '客户服务是否值得外包',
    '设备采购先核对谁签字',
  ]
  const scores = [100, 99, 78, 89, 94, 98, 81]
  await runTopics(
    id,
    {},
    {
      collect: async () => batch(7),
      model: async () => payload(names.map((n, i) => proposal(i + 1, n, scores[i]))),
    },
  )
  const stored = user(id).ideas!
  assert.deepEqual(
    stored.slice(0, 2).map((i) => i.auto?.score),
    [98, 94],
  )
  assert.deepEqual(stored[2], old)
  assert.equal(topicBook(id).runs[0].duplicates, 3)
  assert.deepEqual(stored[0].links, ['https://x.com/public/status/70006'])
  mutate(id, 'idea', {
    ...stored[0],
    expected: stored[0].updated,
    title: '作者的新标题',
    auto: { score: 1 },
  })
  assert.equal(user(id).ideas![0].auto?.score, 98)
  const result = studioTool(id, 'read', 'list_ideas', {}) as { total: number }
  assert.equal(result.total, 3)
})

test('停采、无档案或无来源时不调用模型，失败和中断不自动重发，手动可恢复', async () => {
  const id = createProfile('no_profile', '').me.id
  assert.equal(topicStatus(id).missingProfile, true)
  assert.throws(
    () => setTopicPlan(id, { version: 0, plan: { ...defaultTopicPlan(), enabled: true } }),
    /目标读者/,
  )
  assert.throws(() => runTopics(id, { manual: true, version: 0 }))
  const a = create('retries')
  put('meta', 'collection-enabled', false)
  try {
    assert.equal(runTopics(a), undefined)
  } finally {
    put('meta', 'collection-enabled', true)
  }
  let calls = 0
  const retry = async () => {
    calls++
    throw Error('私人内容或模型回执')
  }
  await runTopics(a, {}, { collect: async () => batch(0), model: retry })
  assert.equal(topicBook(a).runs[0].status, 'empty')
  assert.equal(calls, 0)
  await runTopics(a, { manual: true, version: 1 }, { collect, model: retry })
  assert.equal(calls, 1)
  assert(!JSON.stringify(topicBook(a)).includes('私人内容'))
  assert.equal(runTopics(a, {}, { collect, model: retry }), undefined)
  const state = topicBook(a)
  state.runs[0].status = 'running'
  state.runs[0].started = now - HOUR
  put('auto-ideas', a, state)
  assert(!runTopics(a, {}, { collect, model: retry }))
  assert.equal(topicBook(a).runs[0].status, 'interrupted')
  await runTopics(a, { manual: true, version: 1 }, { collect, model })
  assert.equal(topicBook(a).runs[0].status, 'complete')
})

test('回执写入失败时整批回滚，原选题、草稿和编辑器均保持不变', async () => {
  const id = create('rollback')
  mutate(id, 'idea', { title: '已有选题', notes: '完整保留' })
  addDrafts(id, ['原稿'], '手写')
  const store = workspaceDb(id)
  store
    .prepare('INSERT INTO editors(key,value,version,updated) VALUES(?,?,1,1)')
    .run('studio.' + id, '"文字"')
  const before = user(id)
  store.exec(
    "CREATE TEMP TRIGGER refuse BEFORE UPDATE ON docs WHEN NEW.collection='auto-ideas' AND json_extract(NEW.value,'$.runs[0].status')='complete' BEGIN SELECT RAISE(ABORT,'simulated failure'); END",
  )
  await runTopics(id, {}, { collect, model })
  assert.deepEqual(user(id), before)
  assert.equal(topicBook(id).runs[0].status, 'failed')
  assert.equal(topicBook(id).runs[0].saved.length, 0)
  assert.equal(store.prepare('SELECT value FROM editors').get()?.value, '"文字"')
})

test('单路独立运行，公开数据过旧时跳过热点，禁用来源不进入候选', async () => {
  const id = create('freshness')
  const record = mutate(id, 'idea', { kind: '素材', title: '现场记录', notes: '原始数据不外发' }) as Idea
  const raw = saveKnowledge(id, {
    expected: 0,
    status: 'active',
    fields: { ...blankKnowledge('insight'), title: '先核对再报价', body: '替换旧设备前需要查型号' },
  })
  const selected = await collectTopicSources(
    user(id),
    { ...defaultTopicPlan(), channels: ['hot', 'insight'] },
    now + 5 * HOUR,
  )
  assert.deepEqual(selected.counts, { hot: 0, insight: 1 })
  assert(selected.stale)
  assert.equal(selected.leads[0].origin.knowledge?.id, raw.id)
  const incoming = await collectTopicSources(
    user(id),
    { ...defaultTopicPlan(), channels: ['material'] },
    now,
  )
  assert.equal(incoming.leads[0].origin.idea, record.id)
  let calls = 0
  await runTopics(
    id,
    {},
    {
      collect: async () => {
        mutate(id, 'idea', { ...record, expected: record.updated, title: '更新后的记录' })
        return incoming
      },
      model: async () => {
        calls++
        return model()
      },
    },
  )
  assert.equal(calls, 0)
  assert.equal(topicBook(id).runs[0].status, 'failed')
  assert.equal(user(id).ideas![0].title, '更新后的记录')
})

test('跨午夜的旧任务过期后不能覆盖新任务，回写和去重只读本工作区', async () => {
  const id = create('lease_test')
  let complete!: (result: string) => void
  const pending = new Promise<string>((resolve) => {
    complete = resolve
  })
  const start = dailyTime(now, '23:59')
  let time = start
  const deps = { collect, clock: () => time }
  const previous = runTopics(id, {}, { ...deps, model: () => pending })
  await new Promise<void>((resolve) => setImmediate(resolve))
  time = start + HOUR
  await runTopics(id, {}, { ...deps, model: async () => payload([proposal(1, '新日期的选题')]) })
  complete(payload([proposal(1, '过期任务的选题')]))
  await previous
  assert.deepEqual(
    topicBook(id).runs.map((r) => r.status),
    ['complete', 'interrupted'],
  )
  assert.deepEqual(
    user(id).ideas?.map((i) => i.title),
    ['新日期的选题'],
  )
})
