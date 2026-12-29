import { test } from 'node:test'
import assert from 'node:assert/strict'
import { compareLines, editions } from '../src/creation/comparison.ts'
import type { Draft } from '../shared/types.ts'

test('对照可还原两个原稿的段落、空行、空格和混排文字', () => {
  for (const [a, b] of [
    ['', '第一句。'],
    ['\n', ''],
    ['  上一句\n第二段\n\n', ' 上一句\n改过\n第二段\n'],
    ['她告诉我：“明天，学校放假。”', '她朝街对面一指：“明天，学校放假。”'],
    ['比数据更准的🔎是 B 站。\n\n第三行', '比数据更准的🧑🏽‍💻是 X。\n第二行'],
    ['甲'.repeat(3000), '乙'.repeat(3000)],
    ['a\n'.repeat(2000), 'b\n'.repeat(1400)],
  ]) {
    const { lines, count } = compareLines(a, b)
    assert.equal(
      lines
        .filter((l) => l.left >= 0)
        .map((l) =>
          l.parts
            .filter((p) => !p.added)
            .map((p) => p.value)
            .join(''),
        )
        .join('\n'),
      a,
    )
    assert.equal(
      lines
        .filter((l) => l.right >= 0)
        .map((l) =>
          l.parts
            .filter((p) => !p.removed)
            .map((p) => p.value)
            .join(''),
        )
        .join('\n'),
      b,
    )
    assert.ok(count > 0)
    assert.deepEqual(
      [...new Set(lines.flatMap((l) => [l.blankHit, ...l.parts.map((p) => p.hit)]).filter(Boolean))],
      Array.from({ length: count }, (_, i) => i + 1),
    )
  }
  assert.equal(compareLines('保留\n\n换行', '保留\n\n换行').count, 0)
})
test('连续替换合为一处，插入与移除段落不改变后文的对应关系', () => {
  const result = compareLines(
    '她告诉我：“明天，学校放假。”\n这是一句。\n结尾',
    '她朝街对面一指：“明天，学校放假。”\n结尾',
  )
  assert.equal(result.count, 2)
  assert.equal(result.lines[1].right, -1)
  assert.equal(result.lines.at(-1)?.left, 2)
  assert.equal(result.lines.at(-1)?.right, 1)
})
test('改动未存时对照上次保存，落稿后回到上一稿，同组备选与初稿分开', () => {
  const d: Draft = {
    id: 'one',
    text: '当前',
    firstText: '最初',
    versions: ['上一稿', '更早'],
    mode: '手写',
    status: '草稿',
    group: 'a',
    updated: 9,
    at: 1,
  }
  const all = [d, { ...d, id: 'two', text: '备选' }, { ...d, id: 'other', group: 'b' }]
  assert.equal(editions(d, all, '正在改')[0].text, d.text)
  assert.deepEqual(
    editions(d, all, d.text).map((v) => v.text),
    ['上一稿', '更早', '最初', '备选'],
  )
  assert.equal(editions({ ...d, firstText: '更早' }, all, d.text).length, 3)
})
