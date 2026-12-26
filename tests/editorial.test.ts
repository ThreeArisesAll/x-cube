import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Draft } from '../shared/types.ts'
import type { Idea } from '../shared/ideas.ts'
import { emptyCreator } from '../shared/creator.ts'
import { anchored, pendingComments, revisionTargets, type RevisionPreview } from '../shared/editorial.ts'
import { localPitches, ownLines, speakers } from '../shared/extraction.ts'
import { editHistory } from '../shared/habits.ts'
import { localNote, noteCount, noteProject, noteText } from '../shared/rednote.ts'

const root = mkdtempSync(join(tmpdir(), 'xw-editorial-'))
process.env.WORKSHOP_DATA = root
const { createProfile, user, db, save } = await import('../server/store.ts')
const { addDrafts, mutate } = await import('../server/actions.ts')
const { editorialPreview } = await import('../server/editorialAI.ts')
const { previewRevision } = await import('../server/editorial.ts')
const { writingPrompt, aiRequest } = await import('../server/grok.ts')
const { saveEditor } = await import('../server/editors.ts')
const { studioTool } = await import('../server/studioTools.ts')
const me = createProfile(null, '').me.id
const other = createProfile(null, '').me.id
after(() => {
  db.close()
  rmSync(root, { recursive: true, force: true })
})
const ref = (d: { id: string; updated: number }) => ({ id: d.id, expected: d.updated })
const act = (d: Draft, op: string, body: object = {}) =>
  mutate(me, 'editorial', { ...ref(d), op, ...body }) as Draft
const current = (d: Draft) => user(me).drafts.find((row) => row.id === d.id)!
const sent = (text: string) => JSON.parse(text.split('\n').at(-1)!)
const background = { facts: '实测记录 12 分钟', privateNotes: '私有段落 PRIVATE_9911' }
const png =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='

test('逐字稿只提取本人署名行，AI 摘录和入库都核实原话、来源版本及工作区', async () => {
  const notes =
    '[00:11:05] 小王：试过一次，只花了 12 分钟。\n小王二：这句话不能归给小王。\n这里没有署名。\n小王: 原来需要手动，后来只要一步。'
  assert.deepEqual(speakers(notes), ['小王', '小王二'])
  const lines = ownLines(notes, '小王')
  assert.deepEqual(lines, ['试过一次，只花了 12 分钟。', '原来需要手动，后来只要一步。'])
  assert.equal(ownLines(notes, null).length, 4)
  const pitches = localPitches(lines)
  assert.equal(pitches.length, 2)
  const image = mutate(me, 'image', { name: '示意', data: png }) as { id: string }
  const material = mutate(me, 'idea', {
    title: '演示笔记',
    kind: '素材',
    notes,
    links: ['https://example.org'],
    images: [image.id],
  }) as Idea
  const input = { ...ref(material), speaker: '小王' }
  const bad = { ...pitches[1], quote: '这句话不能归给小王。' }
  const result = await editorialPreview(me, 'extract', input, async (prompt) => {
    assert(!prompt.includes('不能归给') && !prompt.includes('这里没有署名'))
    assert.deepEqual(sent(prompt).lines, lines)
    return JSON.stringify([pitches[0], bad, pitches[0]])
  })
  assert.deepEqual(result, [pitches[0]])
  assert.throws(() => mutate(me, 'pitches', { ...input, pitches: [pitches[0], bad] }), /原话/)
  assert.throws(() => mutate(other, 'pitches', { ...input, pitches }), /素材/)
  assert.throws(() => mutate(me, 'pitches', { ...input, speaker: undefined, pitches }))
  assert.equal(user(me).ideas!.length, 1)
  const [idea] = mutate(me, 'pitches', { ...input, pitches: [pitches[0]] }) as Idea[]
  assert.deepEqual(idea.images, [image.id])
  assert.equal(idea.links[0], 'https://example.org')
  assert.equal(idea.evidence?.materialId, material.id)
  assert.equal(idea.evidence?.speaker, '小王')
  assert.equal(idea.notes, pitches[0].quote)
  assert.throws(() => mutate(me, 'pitches', { ...input, pitches: [pitches[1], pitches[0]] }), /提炼过/)
  assert.equal(user(me).ideas!.length, 2)
  assert.throws(() => mutate(me, 'idea', { ...ref(material), delete: true }), /来源素材/)
  assert.throws(() => mutate(me, 'idea', { ...ref(material), kind: '选题' }), /来源素材/)
  mutate(me, 'idea', { ...ref(material), notes: '更新后的原话' })
  assert.throws(() => mutate(me, 'pitches', { ...input, pitches }), /已变化/)
  const updated = mutate(me, 'idea', { ...ref(idea), evidence: { quote: '伪造' }, notes: '另记' }) as Idea
  assert.deepEqual(updated.evidence, idea.evidence)
  assert.throws(() => mutate(me, 'idea', { ...ref(updated), kind: '素材' }), /不能改/)
})

test('手填规则和写作背景显式进入指定任务，私有备注、禁用习惯和历史例句不随稿发送', async () => {
  const profile = {
    ...emptyCreator,
    habits: [
      { rule: '先说结果', sources: ['样例编号'], enabled: true },
      { rule: '禁用习惯', sources: [], enabled: false },
    ],
  }
  mutate(me, 'creator', profile)
  const input = aiRequest.parse({ op: 'write', text: '选定的原文', background })
  const w = { ...user(me), posts: [], ...background }
  const prompt = writingPrompt(input, w)
  assert.equal(sent(prompt).facts, background.facts)
  assert.deepEqual(sent(prompt).identity.preferences, ['先说结果'])
  for (const value of [background.privateNotes, '样例编号', '禁用习惯']) assert(!prompt.includes(value))
  assert(!writingPrompt({ ...input, op: 'translate' }, w).includes(background.facts))
  const [d] = addDrafts(me, ['正文'], '起草', undefined, undefined, { background })
  assert.equal(current(d).background?.privateNotes, background.privateNotes)
  for (const name of ['compare_drafts', 'list_drafts']) {
    const answer = studioTool(me, 'read', name, name === 'compare_drafts' ? { id: d.id } : {})
    assert(!JSON.stringify(answer).includes('PRIVATE_9911'))
  }
  const questions = await editorialPreview(me, 'questions', ref(d), async (p) => {
    assert(!p.includes(background.privateNotes))
    assert.equal(sent(p).facts, background.facts)
    return JSON.stringify([
      { part: 0, quote: '正文', text: '请核实。' },
      { part: 0, quote: '不存在', text: '无效引文' },
    ])
  })
  assert.deepEqual(questions, [{ text: '请核实。', anchor: { part: 0, start: 0, quote: '正文' } }])
  const noted = act(d, 'questions', { questions })
  assert.equal(pendingComments(noted).length, 0)
  const replied = act(noted, 'reply', { comment: noted.annotations![0].id, text: '请换成实测数据' })
  assert.equal(pendingComments(replied).length, 1)
  const updated = act(replied, 'save', { sections: ['正文'], background: { privateNotes: '更新本地备注' } })
  assert.equal(updated.background?.facts, '')
  assert.equal(updated.versions, undefined)
})

test('限定改动范围，拒绝错误回复和旧版本，串推配图、引用、批注与历史可还原', async () => {
  const image = mutate(me, 'image', { name: '示意', data: png }) as { id: string }
  const [original] = addDrafts(me, ['正文。第一次 20 分钟。'], '起草', undefined, undefined, { background })
  const parts = [
    { text: original.text, images: [image.id] },
    { text: '另一条 https://example.org', images: [] },
  ]
  const d = mutate(me, 'draft', {
    ...ref(original),
    parts,
    quote: 'https://x.com/one/status/234567',
  }) as Draft
  const anchor = { part: 0, start: d.text.indexOf('20'), quote: '20 分钟' }
  assert.throws(() => act(d, 'add', { anchor: { ...anchor, start: 0 }, text: '错位' }), /原文/)
  const marked = act(d, 'add', { anchor, text: '请核对计时' })
  assert.throws(() => act(d, 'resolve', { comment: marked.annotations![0].id, resolved: true }), /更新/)
  assert.throws(() => mutate(other, 'editorial', { ...ref(marked), op: 'add', text: '别人的草稿' }), /更新/)
  const revision = {
    edits: [{ target: 0, text: '12 分钟' }],
    replies: [{ id: marked.annotations![0].id, reply: '已核实', resolved: true }],
  }
  const preview = (await editorialPreview(me, 'revise', ref(marked), async (p) => {
    assert(!p.includes('PRIVATE_9911') && p.includes(background.facts))
    assert.deepEqual(sent(p).targets, [{ ...anchor, target: 0 }])
    return JSON.stringify(revision)
  })) as RevisionPreview
  assert.equal(preview.sections[0], '正文。第一次 12 分钟。')
  assert.deepEqual(current(marked), marked)
  assert.throws(
    () => act(marked, 'apply', { revision: { ...revision, edits: [{ target: 1, text: '其他段落' }] } }),
    /位置/,
  )
  assert.throws(
    () =>
      act(marked, 'apply', {
        revision: { ...revision, replies: [{ ...revision.replies[0], id: '其他' }] },
      }),
    /逐条/,
  )
  assert.deepEqual(current(marked), marked)
  const applied = act(marked, 'apply', { revision })
  assert.equal(applied.annotations![0].resolved, true)
  assert.equal(applied.annotations![0].messages[1].by, 'ai')
  assert.deepEqual(applied.parts![0].images, [image.id])
  assert.deepEqual(applied.parts![1], parts[1])
  assert.equal(applied.quote, d.quote)
  assert.equal(applied.versions![0], marked.text)
  assert.throws(() => act(marked, 'apply', { revision }), /更新/)
  const undone = act(applied, 'undo')
  assert.deepEqual(undone.parts, parts)
  assert.deepEqual(undone.annotations, marked.annotations)
  assert.equal(undone.versions![0], applied.text)
  assert.throws(() => act(undone, 'undo'), /撤回/)
  assert.equal(editHistory([undone]).samples.length, 1)
  const all = act(undone, 'add', { text: '全文核查' })
  assert.throws(
    () =>
      previewRevision(all, {
        edits: [{ target: 1, text: '丢失链接' }],
        replies: all.annotations!.map((c) => ({ id: c.id, reply: '已核实', resolved: true })),
      }),
    /遗漏/,
  )
  await assert.rejects(
    editorialPreview(me, 'revise', ref(all), async () => {
      act(all, 'remove', { comment: all.annotations![0].id })
      return JSON.stringify(revision)
    }),
    /已在别处/,
  )
})

test('有重复片段或原文消失时暂停处理，重新定位后可继续，重叠选区合并', () => {
  let [d] = addDrafts(me, ['甲和乙的故事。'], '手写草稿')
  d = act(d, 'add', { anchor: { part: 0, start: 0, quote: '甲和乙' }, text: '先介绍人物' })
  d = act(d, 'add', { anchor: { part: 0, start: 2, quote: '乙的故事' }, text: '再讲过程' })
  assert.deepEqual(revisionTargets(d), [{ part: 0, start: 0, quote: '甲和乙的故事' }])
  d = mutate(me, 'draft', { ...ref(d), text: '开头。甲和乙的故事。' }) as Draft
  assert.equal(d.annotations![0].anchor!.start, 3)
  d = mutate(me, 'draft', { ...ref(d), text: '甲和乙、甲和乙。' }) as Draft
  assert(!anchored(d, d.annotations![0].anchor!))
  assert.equal(pendingComments(d).length, 0)
  const comment = d.annotations![0].id
  d = act(d, 'attach', { comment, anchor: { part: 0, start: 4, quote: '甲和乙' } })
  assert.equal(pendingComments(d).length, 1)
  const u = user(me)
  u.drafts.find((row) => row.id === d.id)!.delivery = {
    id: 'locked',
    state: 'queued',
    attempts: 0,
    due: 1,
    changed: 1,
    handle: 'x',
    ids: [],
    message: '',
  }
  save(u)
  assert.throws(() => act(d, 'resolve', { comment, resolved: true }), /排期/)
})

test('只从真实手改提炼重复习惯，保留 X 长文标题改动，AI 仅看到勾选的例子', async () => {
  const [original] = addDrafts(me, ['某个很长的开头！'], '起草')
  let d = mutate(me, 'derive', {
    ...ref(original),
    title: '先说结果！',
    text: original.text,
    format: 'X 长文',
  }) as Draft
  d = act(d, 'save', { sections: ['第一段！'], title: '先说结果', background })
  d = act(d, 'save', { sections: ['第一段。'], title: '结果是什么？', background })
  d = act(d, 'save', { sections: ['第二段！'], title: '我的例子', background })
  d = act(d, 'save', { sections: ['第二段。'], title: '我的例子', background })
  const { samples, suggestions } = editHistory([d])
  assert(samples.some((e) => e.title && e.before === '先说结果！'))
  const rule = suggestions.find((h) => h.rule.includes('感叹号'))!
  assert.equal(rule.sources.length, 2)
  const learned = await editorialPreview(me, 'habits', { ids: rule.sources }, async (p) => {
    assert(!p.includes('先说结果') && !p.includes(background.privateNotes))
    assert.equal(sent(p).examples.length, 2)
    return JSON.stringify([{ rule: '结论用句号。', examples: [0, 1] }])
  })
  assert.deepEqual(learned, [{ rule: '结论用句号。', enabled: true, sources: rule.sources }])
  await assert.rejects(
    editorialPreview(me, 'habits', { ids: rule.sources }, async () =>
      JSON.stringify([{ rule: '错误', examples: [0, 0] }]),
    ),
    /样例/,
  )
  await assert.rejects(editorialPreview(other, 'habits', { ids: rule.sources }), /改稿记录/)
  assert.deepEqual(
    user(me).creator!.habits!.map((h) => h.rule),
    ['先说结果', '禁用习惯'],
  )
})

test('小红书版独立保存并校验标题和话题，不包含私有备注，不产生发布任务', async () => {
  const [d] = addDrafts(
    me,
    ['真实经历。'.repeat(600)],
    '起草',
    undefined,
    { topic: '工作记录', goal: 'leads' },
    { background },
  )
  const baseline = current(d)
  const copy = localNote(d)
  assert(noteCount(copy.title) <= 20 && noteCount(noteText(copy.body, copy.tags.join(' '))) <= 1000)
  assert.equal(noteText('文案', '#主题, 主题 #第二个'), '文案\n\n#主题 #第二个')
  const answer = await editorialPreview(me, 'rednote', ref(d), async (p) => {
    assert(!p.includes(background.privateNotes) && p.includes(background.facts))
    return JSON.stringify(copy)
  })
  assert.deepEqual(answer, copy)
  await assert.rejects(
    editorialPreview(me, 'rednote', ref(d), async () =>
      JSON.stringify({ ...copy, title: '长'.repeat(21) }),
    ),
  )
  await assert.rejects(
    editorialPreview(me, 'rednote', ref(d), async () =>
      JSON.stringify({ ...copy, body: '字'.repeat(1000) }),
    ),
  )
  const raw = JSON.stringify(noteProject(copy, d.updated, '杂志编辑'))
  const key = 'edition.' + me + '.' + d.id + '.rednote'
  const result = saveEditor(me, { key, raw, version: 0 })
  assert.equal(result.entry?.raw, raw)
  assert.throws(() => saveEditor(other, { key, raw, version: 0 }))
  assert.throws(() => saveEditor(me, { key, raw: '{}', version: 1 }))
  assert.deepEqual(current(d), baseline)
  assert(!current(d).delivery)
})

test('直接起草长文分离标题、正文和待确认问题，不能按短帖排队或拆成多段', async () => {
  const { parseArticle } = await import('../server/editorialAI.ts')
  const { publicationCommand } = await import('../server/publishing.ts')
  const id = createProfile('article_writer', '').me.id
  const title = '第一次复测'
  const text = '## 现场记录\n\n重新测了两次。'
  const question = { quote: '重新测了两次', text: '计时记录在哪里？' }
  const article = parseArticle(
    JSON.stringify({ title, text, questions: [question, { quote: '正文中找不到', text: '错误片段' }] }),
  )
  assert.equal(article.questions.length, 1)
  const [d] = addDrafts(id, [text], 'X 长文', undefined, { goal: 'bookmarks' }, { background, article })
  assert.equal(d.articleTitle, title)
  assert.equal(d.annotations![0].messages[0].text, question.text)
  assert(!d.text.includes(question.text))
  assert(anchored(d, d.annotations![0].anchor!))
  const prompt = writingPrompt(
    { op: 'longform', text },
    { ...user(id), posts: [], facts: background.facts },
  )
  assert(
    prompt.includes('Markdown') && prompt.includes(background.facts) && !prompt.includes('PRIVATE_9911'),
  )
  assert.throws(() => parseArticle('不完整的生成结果'))
  assert.throws(
    () =>
      mutate(id, 'draft', {
        ...ref(d),
        parts: [
          { text: '第一条', images: [] },
          { text: '第二条', images: [] },
        ],
      }),
    /长文/,
  )
  assert.throws(
    () =>
      publicationCommand(
        id,
        d.id,
        { action: 'queue', confirm: true, expected: d.updated, approval: 'test-code' },
        { handle: 'article_writer', approval: 'test-code', token: 'test' },
      ),
    /长文/,
  )
  assert(!user(id).drafts[0].delivery)
})

test('分镜按原稿生成，私有备注和批注不会带入，横竖屏均直接绘制相应画幅', async () => {
  const { animator } = await import('../server/animate.ts')
  const { readScenes, sceneLines } = await import('../shared/formats.ts')
  const { phrases } = await import('../server/narration.ts')
  const [d] = addDrafts(me, ['复盘用时'], '手写草稿', undefined, undefined, { background })
  const examples = [
    {
      title: '先记录',
      steps: ['确定起点', '记录耗时'],
      narration: '从准备材料开始，记录每一步需要的时间。',
    },
    { title: '再比较', steps: ['确认条件', '对照结果'], narration: '在同样条件下比较两次记录。' },
  ]
  const data = await editorialPreview(me, 'scenes', ref(d), async (p) => {
    assert(p.includes(background.facts) && !p.includes(background.privateNotes))
    return JSON.stringify(examples)
  })
  assert.deepEqual(data, examples)
  assert.deepEqual(readScenes(sceneLines(examples)), examples)
  assert.deepEqual(readScenes('开始｜准备，开机\n结束｜关机，收好')[0], {
    title: '开始',
    steps: ['准备', '开机'],
  })
  assert.throws(() => readScenes('开始｜准备，开机｜' + '说'.repeat(161) + '\n结束｜关机，收好'), /口播/)
  assert.deepEqual(phrases(examples[0]), [examples[0].narration])
  for (const [ratio, width, height] of [
    ['16:9', 1920, 1080],
    ['9:16', 1080, 1920],
    ['3:4', 864, 1152],
    ['1:1', 864, 864],
  ] as const) {
    const renderer = animator({ scenes: examples, title: '复盘', dir: root, ratio, narrated: true })
    const frame = renderer.draw(0, 0.7, false, '第一步')
    assert.equal(frame.width, width)
    assert.equal(frame.height, height)
  }
})
test('录音仅接收受支持的二进制容器，拒绝网址和清单', async () => {
  const { audioFormat } = await import('../server/transcription.ts')
  assert.equal(audioFormat(Buffer.from('RIFFsizeWAVEaudio')), 'wav')
  assert.equal(audioFormat(Buffer.from('0000ftypM4A ')), 'mov')
  assert.equal(audioFormat(Buffer.from('ID3audio')), 'mp3')
  assert.throws(() => audioFormat(Buffer.from('https://example.org/demo.mp3')), /音频格式/)
  assert.throws(() => audioFormat(Buffer.from('#EXTM3U\nfile:/private')), /音频格式/)
})

test('长文直接配图仍核对图库归属，按批注改稿和撤回保留图片顺序', () => {
  const image = (id: string) => (mutate(id, 'image', { name: '示意', data: png }) as { id: string }).id
  const first = image(me),
    second = image(me),
    foreign = image(other)
  const article = { title: '长文配图测试', questions: [] }
  const [d] = addDrafts(me, ['首段'], 'X 长文', undefined, undefined, { article })
  const body = { title: article.title, sections: [d.text], background }
  assert.throws(() => act(d, 'save', { ...body, images: [foreign] }), /工作区/)
  const attached = act(d, 'save', { ...body, images: [second, first] })
  const marked = act(attached, 'add', { text: '增加方法描述' })
  const applied = act(marked, 'apply', {
    revision: {
      edits: [{ target: 1, text: '首段。核对步骤。' }],
      replies: [{ id: marked.annotations![0].id, reply: '已增加', resolved: true }],
    },
  })
  assert.deepEqual(applied.parts![0].images, [second, first])
  assert.deepEqual(act(applied, 'undo').parts, attached.parts)
})
