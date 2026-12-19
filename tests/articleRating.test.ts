import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Post } from '../shared/types.ts'
const dir = mkdtempSync(join(tmpdir(), 'rating-sandbox-'))
process.env.WORKSHOP_DATA = dir
const { db, put } = await import('../server/store.ts')
const { reviewArticle, parseRating, savedRating } = await import('../server/articleRating.ts')
const { normalized } = await import('../server/ingest.ts')
after(() => {
  db.close()
  rmSync(dir, { recursive: true, force: true })
})
const raw = (scores: number[]) =>
  JSON.stringify({ scores, notes: ['数字有出处', '方法有新意', '步骤可复现', '有比较依据'] })
const text =
  '开头 @internal https://unused.invalid/demo test@private.invalid ' + '公开的模拟文字'.repeat(500) + '结尾'
const now = Date.now() - 10
const p = normalized(
  {
    id: '88288201',
    handle: 'fixture',
    at: now - 8000,
    fetched: now,
    article: text,
    form: '长文',
    articleReadAt: now,
    text: '测试',
    views: 145,
  },
  'FxEmbed',
  now,
)
test('长文四项上限和等级边界，非结构化结果不落库', () => {
  for (const [n, grade] of [
    [58, 'S'],
    [57, 'A'],
    [50, 'A'],
    [49, 'B'],
    [40, 'B'],
    [39, 'C'],
  ] as const) {
    const r = parseRating(raw([20, 19, Math.min(n - 39, 15), Math.max(n - 54, 0)]), false, now)
    assert.equal(r.total, n)
    assert.equal(r.grade, grade)
  }
  for (const s of ['abc', raw([21, 3, 4, 5]), raw([1, 2, 16, 3]), raw([-1, 0, 1, 2])])
    assert.throws(() => parseRating(s, false, now))
})
test('公开段落只发脱敏节选，两次并发共用结果。正文更换、撤下、用户投稿和摘要都不能读到旧分', async () => {
  put('post', p.id, p)
  let calls = 0
  const model = async (prompt: string) => {
    calls++
    assert.ok(prompt.includes('开头') && prompt.includes('结尾') && prompt.length < 3450)
    assert.doesNotMatch(prompt, /unused\.invalid|private\.invalid|@internal|fixture/)
    return raw([16, 17, 11, 12])
  }
  const pair = await Promise.all([reviewArticle(p.id, model), reviewArticle(p.id, model)])
  assert.deepEqual(pair[0], pair[1])
  assert.equal(pair[0].excerpt, true)
  assert.deepEqual(await reviewArticle(p.id, model), pair[0])
  assert.equal(calls, 1)
  assert.equal(savedRating({ ...p, article: text + '更改' }), undefined)
  for (const fields of [
    { articleReadAt: undefined },
    { article: undefined },
    { source: '数据导入' },
    { unavailableAt: now },
  ]) {
    const blocked: Post = { ...p, ...fields }
    assert.equal(savedRating(blocked), undefined)
    put('post', p.id, blocked)
    await assert.rejects(() => reviewArticle(p.id, model), /公开长文/)
  }
  assert.equal(calls, 1)
})
