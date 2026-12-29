import { after, test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import {
  blankKnowledge,
  citedEntries,
  excerptLines,
  knowledgeText,
  recommendations,
  refOf,
  ready,
  type Layer,
  type KnowledgeInput,
} from '../shared/knowledge.ts'
import { DAY } from '../shared/types.ts'
import { citationReport } from '../shared/feedback.ts'
import type { Post } from '../shared/types.ts'
import type { Idea } from '../shared/ideas.ts'
import type { Trial } from '../shared/trials.ts'

const dir = mkdtempSync(join(tmpdir(), 'xw-knowledge-'))
process.env.WORKSHOP_DATA = dir
const { db, createProfile, user, workspaceDb, save, put } = await import('../server/store.ts')
const { saveKnowledge, library, history, resolveKnowledge } = await import('../server/knowledge.ts')
const { addDrafts, mutate } = await import('../server/actions.ts')
const { writingPrompt } = await import('../server/grok.ts')
const { studioTool } = await import('../server/studioTools.ts')
after(() => {
  db.close()
  rmSync(dir, { force: true, recursive: true })
})
const space = () => createProfile(null, '').me.id
const list = (owner: string) => library(user(owner))
function create(owner: string, layer: Layer, fields: Partial<KnowledgeInput> = {}) {
  return saveKnowledge(owner, {
    expected: 0,
    fields: { ...blankKnowledge(layer), body: '现场实测记录', title: '工程样本', ...fields },
    status: 'active',
  })
}

test('已有选题和判断只读生成候选，确认及修订不覆盖原文或其他工作区', () => {
  const a = space(),
    b = space()
  const idea = mutate(a, 'idea', {
    title: '工程窗口',
    notes: '模拟材料\n实测 30 次。\n保密段落',
    links: ['https://example.org/source'],
  }) as Idea
  const [d] = addDrafts(a, ['甲', '乙', '丙'], '起草', undefined, {
    ideaId: idea.id,
    topic: '投标',
    goal: 'replies',
    details: '实测：30 次\n判断和限制：先核对日期\n问题：有没有反例？',
  })
  const before = JSON.stringify(user(a))
  const proposed = list(a)
  assert.equal(proposed.length, 3)
  assert.equal(proposed.filter(ready).length, 0)
  assert.equal(proposed.find((i) => i.layer === 'insight')?.body, '先核对日期')
  assert.equal(proposed.find((i) => i.layer === 'insight')?.trace?.draft, d.id)
  assert.equal(
    workspaceDb(a).prepare("SELECT count(*) n FROM docs WHERE collection LIKE 'knowledge-%'").get()?.n,
    0,
  )
  const original = proposed.find((i) => i.id === 'idea:' + idea.id)!
  assert.deepEqual(excerptLines(original.body), ['实测 30 次。'])
  const cmd = {
    id: original.id,
    expected: 0,
    stamp: original.trace?.stamp,
    status: 'active',
    fields: { ...original, body: '实测 30 次。', role: '本人实测' },
  }
  assert.throws(() => saveKnowledge(b, cmd))
  const confirmed = saveKnowledge(a, cmd)
  assert.equal(JSON.stringify(user(a)), before)
  assert.equal(list(a).length, 3)
  assert.equal(confirmed.version, 1)
  assert.equal(confirmed.trace?.quote, idea.notes)
  assert.throws(() => saveKnowledge(a, cmd))
  assert.throws(() => resolveKnowledge(user(b), [refOf(confirmed)]))
  assert.equal(history(b, confirmed.id).length, 0)
  assert.equal(db.prepare("SELECT count(*) n FROM docs WHERE collection LIKE 'knowledge-%'").get()?.n, 0)
  assert.equal(
    db.prepare("SELECT count(*) n FROM system.settings WHERE collection LIKE 'knowledge-%'").get()?.n,
    0,
  )
  mutate(a, 'idea', { ...idea, expected: idea.updated, notes: '新的实测结果' })
  const changed = list(a).find((item) => item.id === confirmed.id)!
  assert(changed.warnings.length && changed.latest)
  assert.throws(() => resolveKnowledge(user(a), [refOf(confirmed)]))
  assert.throws(() => saveKnowledge(a, { ...cmd, expected: 1 }))
  const newer = saveKnowledge(a, {
    ...cmd,
    stamp: changed.latest.stamp,
    expected: 1,
    fields: { ...confirmed, body: '新的实测结果' },
    reason: '重新实测',
  })
  assert.equal(newer.trace?.quote, '新的实测结果')
  assert.deepEqual(
    history(a, confirmed.id).map((i) => i.body),
    ['新的实测结果', '实测 30 次。'],
  )
})

test('判断关联证据，原始资料过期或被改动后阻止引用。保存旧稿只记录当时版本，派生长文沿用', () => {
  const a = space(),
    b = space()
  const other = create(b, 'material')
  assert.throws(() => create(a, 'insight', { evidence: [refOf(other)] }))
  const material = create(a, 'material')
  const claim = create(a, 'insight', { scope: '项目 A', limits: '样本少', evidence: [refOf(material)] })
  assert.throws(() => create(a, 'material', { evidence: [refOf(material)] }))
  const refs = [refOf(claim)]
  const selected = resolveKnowledge(user(a), refs)
  const [d] = addDrafts(a, ['一篇原稿'], '手写', undefined, { goal: 'bookmarks' }, selected.citations)
  mutate(a, 'derive', { id: d.id, expected: d.updated, format: 'X 长文', text: d.text, title: '项目 A' })
  assert.deepEqual(
    user(a).drafts.map((d) => d.citations),
    [refs, refs],
  )
  const edit = { id: claim.id, expected: 1, status: 'active', fields: { ...claim, body: '换一个判断' } }
  assert.throws(() => saveKnowledge(a, edit), /原因/)
  saveKnowledge(a, { ...edit, reason: '新证据' })
  assert.throws(() => resolveKnowledge(user(a), refs))
  const revised = list(a).find((item) => item.id === claim.id)!
  assert(ready(revised))
  saveKnowledge(a, { id: material.id, expected: 1, status: 'paused' })
  assert(!ready(list(a).find((item) => item.id === claim.id)!))
  assert.throws(() => resolveKnowledge(user(a), [refOf(revised)]))
  const active = saveKnowledge(a, { id: material.id, expected: 2, status: 'active' })
  assert.throws(() => resolveKnowledge(user(a), [refOf(revised)]))
  const checked = saveKnowledge(a, {
    ...edit,
    expected: 2,
    fields: { ...revised, evidence: [refOf(active)] },
    reason: '核对新版',
  })
  assert.equal(resolveKnowledge(user(a), [refOf(checked)]).context, knowledgeText(checked))
  const expired = create(a, 'material', { until: '2099-01-01' })
  assert(!ready(library(user(a), Date.UTC(2099, 0, 3)).find((i) => i.id === expired.id)!))
  assert.throws(() => create(a, 'material', { until: '2001-01-01' }))
  assert.throws(() => create(a, 'material', { links: ['javascript:void(0)'] }))
  assert.throws(() => create(a, 'material', { title: '    ' }))
  assert.throws(() => resolveKnowledge(user(a), [refOf(checked), refOf(checked)]))
})

test('已选判断主动找回原始材料，互相否定的同范围判断先核对。停用后可再次引用', () => {
  const id = space()
  const data = create(id, 'material')
  const positive = create(id, 'insight', { body: '工程项目需要踏勘。', evidence: [refOf(data)] })
  assert.equal(recommendations(list(id), '', 'bookmarks', undefined, [refOf(positive)])[0].item.id, data.id)
  const negative = create(id, 'insight', { body: '工程项目不需要踏勘' })
  const both = list(id).filter((i) => i.conflicts)
  assert.equal(both.length, 2)
  assert.throws(() => resolveKnowledge(user(id), [refOf(negative)]))
  saveKnowledge(id, { id: negative.id, status: 'paused', expected: negative.version })
  assert(resolveKnowledge(user(id), [refOf(positive)]).context?.includes(positive.body))
  create(id, 'insight', { body: negative.body, scope: '仅限第二批次' })
  assert(!list(id).some((i) => i.conflicts))
})

test('表达建议只从不同稿组的手工改动提取，保留真实对照，AI 改写和未标记版本不算', () => {
  const a = space()
  const edit = (text: string, method: object) => {
    const drafts = addDrafts(a, [text, text, text], '起草')
    for (const d of drafts) mutate(a, 'draft', { id: d.id, text: '新的记录', ...method })
  }
  edit('首先，对照样本！', { manualEdit: true })
  edit('首先，机器人改写！', { assisted: true })
  edit('首先，未知来源！', {})
  assert.equal(list(a).length, 0)
  edit('首先，项目案例！', { manualEdit: true })
  const candidate = list(a).find((item) => item.body.includes('首先'))!
  assert.equal(candidate.trace?.samples?.length, 2)
  assert(candidate.trace.samples.every((s) => s.before.startsWith('首先') && s.after === '新的记录'))
  assert(!ready(candidate))
  const enabled = saveKnowledge(a, {
    id: candidate.id,
    expected: 0,
    status: 'active',
    stamp: candidate.trace.stamp,
  })
  assert.equal(resolveKnowledge(user(a), [refOf(enabled)]).context, knowledgeText(enabled))
  saveKnowledge(a, { id: candidate.id, expected: 1, status: 'archived', stamp: candidate.trace.stamp })
  assert.throws(() => resolveKnowledge(user(a), [refOf(enabled)]))
})

test('仅选中的内容进入本人起草，按目标过滤，不带入来源私注、改稿对照或其他操作', () => {
  const a = space()
  const m = create(a, 'material', { body: '原始数据二十次' })
  const v = create(a, 'voice', { body: '先问后答' })
  const r = create(a, 'review', { body: '未选中的咨询建议', goal: 'leads' })
  const hidden = create(a, 'insight', { body: '私人信息', title: '保密' })
  const rows = list(a)
  assert(!recommendations(rows, '工程', 'bookmarks').some((item) => item.item.id === r.id))
  assert(recommendations(rows, '工程', 'leads').some((item) => item.item.id === r.id))
  assert.throws(() => resolveKnowledge(user(a), [refOf(r)], 'replies'))
  const ctx = { ...user(a), posts: [], knowledge: resolveKnowledge(user(a), [refOf(m), refOf(v)]).context }
  const prompt = writingPrompt({ op: 'write', text: '选题' }, ctx)
  assert(prompt.includes(m.body) && prompt.includes(v.body))
  assert(!prompt.includes(hidden.body) && !prompt.includes(r.body))
  assert(!writingPrompt({ op: 'rewrite', text: 'A' }, ctx).includes(m.body))
  assert(!writingPrompt({ op: 'write', text: 'A' }, { ...ctx, knowledge: undefined }).includes(m.body))
})

test('发布复盘与实验区分观察和可采纳策略，重开实验和数据反转撤回原引用', () => {
  const a = createProfile('kb_review', '').me.id
  const [d] = addDrafts(a, ['发布内容'], '手写', undefined, { goal: 'replies' })
  mutate(a, 'draft', { id: d.id, url: 'https://x.com/kb_review/status/876543' })
  mutate(a, 'draft', { id: d.id, review: { note: '有人追问', lesson: '再试一篇' } })
  assert.equal(list(a).find((i) => i.layer === 'review')?.goal, 'replies')
  const trial = mutate(a, 'trial', {
    title: '两种开头',
    A: '先问',
    B: '先答',
    metric: 'leads',
    minimum: 3,
    target: 1,
    factors: '不同时段',
  }) as Trial
  const u = user(a)
  const ids = Array.from({ length: 6 }, (_, i) => String(870000 + i))
  u.results = {}
  for (const [n, id] of ids.entries()) {
    put('post', id, {
      id,
      handle: 'kb_review',
      text: '新开头',
      history: [],
      type: '原创',
      at: Date.now() - 2 * DAY,
    })
    u.results[id] = { leads: n < 3 ? 8 : 2, handle: 'kb_review', at: Date.now() }
    u.trials![0].samples[id] = n < 3 ? 'A' : 'B'
  }
  save(u)
  mutate(a, 'trial', {
    id: trial.id,
    expected: trial.updated,
    action: 'decide',
    adopted: true,
    lesson: '先提问',
  })
  const source = list(a).find((i) => i.trace?.trial)!
  const approved = saveKnowledge(a, {
    id: source.id,
    stamp: source.trace!.stamp,
    status: 'active',
    expected: 0,
  })
  assert(resolveKnowledge(user(a), [refOf(approved)], 'leads').context?.includes('先提问'))
  const strategies = () =>
    (studioTool(a, 'read', 'get_creator_profile', {}) as { strategies: string[] }).strategies
  assert.deepEqual(strategies(), ['先提问'])
  const updated = user(a)
  for (const id of ids.slice(0, 3)) updated.results![id].leads = 0
  save(updated)
  assert.match(list(a).find((i) => i.id === approved.id)!.blocked!, /复测/)
  assert.deepEqual(strategies(), [])
  assert.throws(() => resolveKnowledge(user(a), [refOf(approved)], 'leads'))
  mutate(a, 'trial', { id: trial.id, expected: updated.trials![0].updated, action: 'reopen' })
  assert(!ready(list(a).find((i) => i.id === approved.id)!))
})

test('一份选题可拆出多条原文，保留来源并隔离未选段落，更新原文时每份摘录独立复核', () => {
  const a = space()
  const b = space()
  const notes = '样本共 240 项。\n其中 32 项通过。\n不公开备注'
  const idea = mutate(a, 'idea', {
    title: '核验记录',
    notes,
    links: ['https://example.org/report'],
  }) as Idea
  const source = list(a)[0]
  const take = (body: string) => ({
    excerptOf: source.id,
    stamp: source.trace!.stamp,
    status: 'active',
    expected: 0,
    fields: { ...blankKnowledge('material'), title: '原始数字', role: '本人实测', body, links: idea.links },
  })
  const one = take('样本共 240 项。')
  assert.throws(() => saveKnowledge(b, one))
  assert.throws(() => saveKnowledge(a, { ...one, stamp: 'other' }))
  assert.throws(() => saveKnowledge(a, take('样本共 24 项。')), /原文/)
  const m = saveKnowledge(a, one)
  assert.throws(() => saveKnowledge(a, one), /另存/)
  const n = saveKnowledge(a, take('其中 32 项通过。'))
  assert.equal(list(a).length, 3)
  assert.equal(user(a).ideas![0].notes, notes)
  assert.equal(m.trace?.quote, notes)
  assert.equal(n.trace?.sourceId, source.id)
  const refs = [refOf(m)]
  const prompt = resolveKnowledge(user(a), refs).context!
  assert(prompt.includes('240') && !prompt.includes('32') && !prompt.includes('不公开'))
  const facts = citedEntries(list(a), refs)[0].facts!
  assert(facts.has('240') && !facts.has('24') && !facts.has('32') && facts.has(idea.links[0]))
  const simulation = create(a, 'material', { role: '模拟示例', body: '模拟 240 项' })
  assert.equal(citedEntries(list(a), [refOf(simulation)])[0].facts, undefined)
  const insight = create(a, 'insight', { evidence: refs })
  mutate(a, 'idea', { ...idea, expected: idea.updated, notes: notes + '\n补充说明' })
  for (const ref of [m, n, insight]) assert.throws(() => resolveKnowledge(user(a), [refOf(ref)]))
  const change = list(a).find((i) => i.id === m.id)!
  const revision = { id: m.id, expected: 1, stamp: change.latest!.stamp, fields: one.fields }
  assert.throws(() => saveKnowledge(a, { ...revision, status: 'pending' }), /复核/)
  const updated = saveKnowledge(a, { ...revision, status: 'active', reason: '总数未变' })
  assert.equal(updated.trace?.sourceId, source.id)
  assert(!citedEntries(list(a), refs)[0].item)
  assert(resolveKnowledge(user(a), [refOf(updated)]).context)
  assert.throws(() => resolveKnowledge(user(a), [refOf(n)]))
  assert.equal(history(a, m.id)[1].trace?.quote, notes)
  assert.equal(list(b).length, 0)
})

test('只有问题的稿件先待确认，未回答时不能作为判断发送，更新适用范围也需要记录原因', () => {
  const a = space()
  const [d] = addDrafts(a, ['草稿一', '草稿二'], '起草', undefined, {
    goal: 'bookmarks',
    details: '问题：适用于哪一组？\n换地区还有效吗？',
  })
  const [candidate] = list(a)
  assert.equal(list(a).length, 1)
  assert.equal(candidate.trace?.draft, d.id)
  assert.equal(candidate.question, '适用于哪一组？\n换地区还有效吗？')
  const cmd = { id: candidate.id, expected: 0, status: 'active', stamp: candidate.trace?.stamp }
  assert.throws(() => saveKnowledge(a, cmd), /请填写内容/)
  const claimed = saveKnowledge(a, { ...cmd, fields: { ...candidate, body: '仅适用于测试组。' } })
  assert(knowledgeText(claimed).includes('尚待核实的问题'))
  const adjust = { ...cmd, expected: 1, fields: { ...claimed, scope: '第一批' } }
  assert.throws(() => saveKnowledge(a, adjust), /原因/)
  assert.throws(() => saveKnowledge(a, { ...adjust, status: 'pending' }), /原因/)
  assert.equal(saveKnowledge(a, { ...adjust, reason: '样本只覆盖第一批' }).version, 2)
})

test('引用表现按版次、指标分组，缺测不补零，创作实验之外的实测只产生待确认的观察', () => {
  const a = createProfile('usage_test', '').me.id
  const rule = create(a, 'voice')
  const now = Date.now()
  const posts: Post[] = []
  let ref = refOf(rule)
  for (const [n, bookmarks] of [0, 4, 9, undefined, 3, 8].entries()) {
    if (n === 5)
      ref = refOf(
        saveKnowledge(a, {
          id: rule.id,
          expected: 1,
          status: 'active',
          fields: { ...rule, body: '改写开头' },
        }),
      )
    const [d] = addDrafts(a, ['写作练习'], '起草', undefined, { goal: n === 4 ? 'replies' : 'bookmarks' }, [
      ref,
    ])
    const id = String(890000 + n)
    const post = {
      id,
      handle: 'usage_test',
      type: '原创',
      at: now - 2 * DAY,
      text: d.text,
      history: [{ at: now - DAY, views: 1000, bookmarks, replies: 1 }],
    } as Post
    put('post', id, post)
    posts.push(post)
    mutate(a, 'draft', { id: d.id, url: 'https://x.com/usage_test/status/' + id })
  }
  const report = citationReport({ ...user(a), posts }, rule.id, now)
  assert.equal(report.works.length, 6)
  assert.equal(report.summaries.length, 3)
  const group = report.summaries.find((g) => g.total === 4)!
  assert.equal(group.version, 1)
  assert.equal(group.measured, 3)
  assert.equal(group.median, 4)
  assert(report.summaries.filter((g) => g !== group).every((g) => g.median == null))
  const reviews = list(a).filter((i) => i.layer === 'review')
  assert.equal(reviews.length, 5)
  assert(reviews.every((i) => i.status === 'pending' && !ready(i)))
  assert.equal(list(space()).length, 0)
})

test('改稿学习提取作者反复删除的具体短语，自动和混合编辑均不计入', () => {
  const id = space()
  const revise = (topic: string, assisted: boolean) => {
    const [d] = addDrafts(id, ['我特别想强调，' + topic], '起草')
    mutate(id, 'draft', { id: d.id, text: topic, manualEdit: true, assisted })
  }
  revise('先核对样本。', false)
  revise('检查数据来源。', true)
  assert.equal(list(id).length, 0)
  revise('看清适用条件。', false)
  const rule = list(id).find((i) => i.title.includes('我特别想强调'))!
  assert.equal(rule.trace?.samples?.length, 2)
  assert(!rule.trace?.samples?.some((s) => s.after.includes('数据来源')))
  assert(!ready(rule))
})

test('知识修订中断会回滚，保留旧版、草稿引用、编辑器和恢复副本', () => {
  const id = space()
  const m = create(id, 'material')
  const [draft] = addDrafts(id, ['已有手稿'], '手写', undefined, { goal: 'bookmarks' }, [refOf(m)])
  const conn = workspaceDb(id)
  conn
    .prepare('INSERT INTO editors(key,value,version,updated) VALUES(?,?,?,?)')
    .run('studio.' + id, '"未提交的修改"', 3, Date.now())
  conn
    .prepare('INSERT INTO recoveries(id,key,value,saved,reason) VALUES(?,?,?,?,?)')
    .run('original', 'studio.' + id, '"另一个版本"', Date.now(), 'conflict')
  const snapshot = () =>
    ['docs', 'editors', 'recoveries'].map((name) =>
      conn.prepare('SELECT * FROM ' + name + ' ORDER BY rowid').all(),
    )
  const before = snapshot()
  conn.exec(
    "CREATE TEMP TRIGGER reject_knowledge BEFORE UPDATE ON docs WHEN NEW.collection='knowledge-entry' BEGIN SELECT RAISE(ABORT, 'write interrupted'); END",
  )
  const change = { id: m.id, expected: m.version, status: 'active', fields: { ...m, body: '修改后的摘录' } }
  assert.throws(() => saveKnowledge(id, change), /write interrupted/)
  assert.deepEqual(snapshot(), before)
  conn.exec('DROP TRIGGER reject_knowledge')
  saveKnowledge(id, change)
  assert.deepEqual(snapshot().slice(1), before.slice(1))
  assert.equal(history(id, m.id)[1].body, m.body)
  assert.deepEqual(user(id).drafts[0].citations, draft.citations)
})
test('双稿保存可更换引用，过期或跨工作区的选择不能覆盖正文及历史', () => {
  const owner = space(),
    other = space()
  const entry = create(owner, 'material')
  const ref = refOf(entry)
  const [draft] = addDrafts(owner, ['初稿'], '手写草稿', undefined, {
    title: '街角的对话',
    goal: 'bookmarks',
  })
  const update = { id: draft.id, text: '第二版', manualEdit: true, expected: draft.updated }
  assert.throws(
    () => mutate(owner, 'draft', { ...update, citations: [refOf(create(other, 'material'))] }),
    /知识/,
  )
  assert.throws(
    () => mutate(owner, 'draft', { ...update, citations: [{ ...ref, version: ref.version + 1 }] }),
    /知识/,
  )
  assert.deepEqual(user(owner).drafts[0].versions, undefined)
  assert.equal(user(owner).drafts[0].text, '初稿')
  mutate(owner, 'draft', { ...update, citations: [ref] })
  const current = user(owner).drafts[0]
  assert.equal(current.brief?.title, '街角的对话')
  assert.deepEqual(current.citations, [ref])
  assert.deepEqual(current.versions, ['初稿'])
  assert.throws(() => mutate(owner, 'draft', { ...update, citations: [] }), /已在别处更新/)
  assert.deepEqual(user(owner).drafts[0].citations, [ref])
  mutate(owner, 'draft', { id: draft.id, expected: current.updated, citations: [] })
  assert.equal(user(owner).drafts[0].citations, undefined)
  assert.deepEqual(user(owner).drafts[0].versions, ['初稿'])
})

test('单稿选择配图可覆盖选题默认值，未选择时保持旧行为', () => {
  const owner = space(),
    other = space()
  const img = mutate(owner, 'image', {
    name: '记录.png',
    data: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  }) as { id: string }
  const idea = mutate(owner, 'idea', { title: '例子', images: [img.id] }) as Idea
  const brief = { ideaId: idea.id, goal: 'bookmarks' }
  assert.equal(addDrafts(owner, ['甲'], '手写', undefined, brief)[0].parts?.[0].images[0], img.id)
  assert.equal(addDrafts(owner, ['乙'], '手写', undefined, brief, undefined, [])[0].parts, undefined)
  assert.deepEqual(addDrafts(owner, ['丙'], '手写', undefined, undefined, undefined, [img.id])[0].parts, [
    { text: '丙', images: [img.id] },
  ])
  assert.throws(() => addDrafts(other, ['另稿'], '手写', undefined, undefined, undefined, [img.id]), /图片/)
  assert.throws(
    () => addDrafts(owner, ['重复'], '手写', undefined, undefined, undefined, [img.id, img.id]),
    /重复/,
  )
  assert.equal(user(other).drafts.length, 0)
  assert.equal(user(owner).drafts.length, 3)
})
test('改完正文后选用理由仍对应原来那一版，超过十二次改稿仍可找回', () => {
  const owner = space()
  const [first, other] = addDrafts(owner, ['甲', '乙'], '起草')
  mutate(owner, 'draft', { id: first.id, text: '甲改', selected: '这句具体。' })
  for (let i = 0; i < 14; i++)
    mutate(owner, 'draft', { id: first.id, text: '修订稿' + i, manualEdit: true })
  const current = user(owner).drafts[0]
  assert.equal(current.versions?.length, 12)
  assert.deepEqual(current.selectedHistory, { text: '甲改', step: 14 })
  const recorded = list(owner).find((i) => i.id === 'pick:' + first.id)
  assert.equal(recorded?.trace?.quote, '甲改')
  assert.equal(recorded?.body, '这句具体。')
  mutate(owner, 'draft', { id: first.id, keepSelection: true, selected: '调整理由' })
  assert.deepEqual(user(owner).drafts[0].selectedHistory, { text: '甲改', step: 14 })
  mutate(owner, 'draft', { id: other.id, selected: '已选用' })
  assert.equal(user(owner).drafts[0].selectedHistory, undefined)
  assert.equal(user(owner).drafts[0].selected, undefined)
  assert.equal(user(owner).drafts[1].selected, '已选用')
})
