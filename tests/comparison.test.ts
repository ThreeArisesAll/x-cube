import { test } from 'node:test'
import assert from 'node:assert/strict'
import { compareHead } from '../shared/comparison.ts'
const entries = [true, false, true, false].map((hot, i) => ({ id: String(i + 1), views: 500 - i, hot }))
test('前列重合、同名次、缺席惩罚、分组与逆序分别计算，不把窗外命中算重合', () => {
  assert.deepEqual(compareHead(entries, ['3', '2', '7', '9', '8', '4']), {
    shared: 2,
    exact: 1,
    meanError: 1,
    cappedError: 1.75,
    inversions: 1,
    pairs: 1,
    positions: [null, 2, 1, 6],
    searchRows: { count: 2, shared: 1 },
    regularRows: { count: 2, shared: 1 },
  })
  const empty = compareHead(entries, [])
  assert.equal(empty.meanError, null)
  assert.equal(empty.cappedError, 2.5)
  const same = compareHead(entries, ['1', '2', '3', '4'])
  assert.equal(same.exact, 4)
  assert.equal(same.cappedError, 0)
})

test('共同前列的每个名次差都能分解为名单增减和共同帖内的次序变化', async () => {
  const { rankMovement } = await import('../shared/comparison.ts')
  for (const head of [['3', '7', '2', '1'], ['1', '2', '9', '6'], ['7', '3', '8', '9', '1'], []]) {
    const refs = rankMovement(entries, head)
    for (const [i, item] of refs.entries()) {
      const index = head.indexOf(entries[i].id)
      if (index < 0 || index >= entries.length) assert.equal(item, null)
      else assert.equal(item!.localOnlyAbove - item!.referenceOnlyAbove + item!.commonOrderShift, index - i)
    }
  }
})
