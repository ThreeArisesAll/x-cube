import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { shortVersion, readScenes, scenesOf } from '../shared/formats.ts'
import { postLength } from '../shared/thread.ts'
import type { Draft } from '../shared/types.ts'
const path = mkdtempSync(join(tmpdir(), 'x-reuse-'))
process.env.WORKSHOP_DATA = path
const { db, user, createProfile } = await import('../server/store.ts')
const { addDrafts, mutate } = await import('../server/actions.ts')
const { capture, captureTargets } = await import('../server/capture.ts')
const { publicationCommand } = await import('../server/publishing.ts')
const { readImage } = await import('../server/ideas.ts')
after(() => {
  db.close()
  rmSync(path, { recursive: true, force: true })
})
const me = createProfile('writing', '').me.id
const other = createProfile('another', '').me.id
const png =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='
const source = { title: '来源文章', links: ['https://example.com/sources'], text: '实测需要多长时间？' }
test('收藏、选题、摘录、证据、起草与观察保留来源，不允许冒用账号或写入其他工作区', () => {
  const draft = capture(me, { ...source, mode: 'draft', requestId: 'req-draft', image: png })
  assert(draft.path.startsWith('/drafts?draft='))
  for (const mode of ['material', 'idea', 'evidence', 'write']) {
    const body = { ...source, mode, requestId: 'unique-' + mode }
    const result = capture(me, body)
    assert.equal(capture(me, body).path, result.path)
    assert.throws(() => capture(me, { ...body, title: '另一个标题' }), /请求/)
  }
  const w = user(me)
  assert.equal(w.ideas!.length, 5)
  assert.equal(w.ideas?.filter((i) => i.kind === '选题').length, 2)
  assert.equal(w.drafts.length, 1)
  assert(w.ideas!.every((i) => i.links[0] === source.links[0]))
  const media = w.drafts[0].parts![0].images[0]
  assert.equal(readImage(w, media).bytes.toString('base64'), png.split(',')[1])
  assert.throws(() => readImage(user(other), media))
  assert.equal(captureTargets(other, '').drafts.length, 0)
  const watch = {
    ...source,
    mode: 'watch',
    links: ['https://x.com/researcher/status/1234567890123456789'],
    requestId: 'watching',
  }
  capture(me, watch)
  capture(me, watch)
  assert.deepEqual(user(me).watched, ['researcher'])
  assert.throws(() => capture(me, { ...watch, requestId: 'test-link', links: ['file:///a'] }))
  assert.throws(() =>
    capture(me, { ...watch, requestId: 'test-credentials', links: ['https://person:pw@example.org/'] }),
  )
})
test('过期版本、跨区和排队草稿拒绝追加，失败回滚图片及来源', () => {
  const d = addDrafts(me, ['第一句'], '手写')[0]
  const input = {
    ...source,
    requestId: 'append-one',
    mode: 'append',
    draft: d.id,
    expected: d.updated,
    image: png,
  }
  assert.throws(() => capture(other, input))
  assert.equal(user(other).media, undefined)
  assert.equal(user(other).ideas, undefined)
  capture(me, input)
  const revised = user(me).drafts[0]
  assert(revised.text.includes(source.links[0]))
  assert.equal(revised.versions![0], '第一句')
  assert.throws(() => capture(me, { ...input, requestId: 'append-two' }), /变化/)
  const account = { handle: 'writing', token: 'test', approval: 'confirm-write' }
  publicationCommand(
    me,
    d.id,
    { action: 'queue', approval: account.approval, confirm: true, expected: revised.updated },
    account,
  )
  assert(!captureTargets(me, '').drafts.some((v) => v.id === d.id))
  assert.throws(
    () => capture(me, { ...input, requestId: 'append-redo', expected: user(me).drafts[0].updated }),
    /排期/,
  )
  assert.equal(user(me).ideas!.length, 6)
})
test('多形态生成保留同一选题和参考，原文与版本独立；X 长文不走发推接口', () => {
  const content = '文章第一段。'.repeat(35) + '\n\n第二段。'
  assert(postLength(shortVersion(content)) <= 280)
  assert(readScenes(scenesOf(content)).length >= 2)
  assert.throws(() => readScenes('不足一章'))
  const idea = user(me).ideas![0]
  const d = addDrafts(me, [content], '稿件', undefined, {
    goal: 'bookmarks',
    ideaId: idea.id,
    topic: '测试',
    references: ['12345'],
  })[0]
  const derive = (format: string, extra = {}) =>
    mutate(me, 'derive', {
      id: d.id,
      expected: d.updated,
      format,
      title: '原稿',
      text: content,
      ...extra,
    }) as Draft
  const thread = derive('串推')
  assert(thread.parts!.length >= 3)
  assert(thread.parts!.every((p) => postLength(p.text) <= 280))
  for (const kind of ['信息图', '图文卡片']) {
    assert.throws(() => derive(kind, { images: [png] }), /正文/)
    const row = derive(kind, { images: [png], caption: '成品' })
    assert.equal(row.derivation?.sourceId, d.id)
    assert.equal(row.derivation?.copy, d.text)
    assert.equal(row.brief?.ideaId, idea.id)
    assert.deepEqual(row.brief?.references, ['12345'])
    assert.equal(row.parts![0].images.length, 1)
  }
  const article = derive('X 长文', { text: '内容' })
  assert.throws(
    () =>
      publicationCommand(
        me,
        article.id,
        { action: 'queue', approval: 'test-code', expected: article.updated, confirm: true },
        { handle: 'writing', approval: 'test-code', token: 'test' },
      ),
    /长文/,
  )
  assert.equal(user(me).drafts.find((x) => x.id === d.id)!.text, content)
  assert.throws(() => mutate(me, 'draft', { id: d.id, delete: true }), /来源/)
  assert.throws(() => derive('短推', { expected: 1 }), /更新/)
})
