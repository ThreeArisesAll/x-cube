import { test } from 'node:test'
import assert from 'node:assert/strict'
import { alignParagraphs } from '../src/creation/compare.ts'
import { dailyPerformance } from '../src/pages/performance.ts'
import { navigationGroups, navigation, currentDestination } from '../src/navigation.ts'
import { DAY } from '../shared/types.ts'
import { articleLength } from '../shared/editorial.ts'

test('长文字数忽略空白，按 Unicode 码点统计正文', () => {
  assert.equal(articleLength('  开篇\n\n第二段　🕊\tX  '), 7)
  assert.equal(articleLength(' \n\t　'), 0)
})

test('两条主线分组重排后保留原入口和所有深链接', () => {
  for (const section of ['studio', 'account'] as const) {
    const all = [...navigation[section].direct, ...navigation[section].groups.flatMap((g) => g.links)]
    const links = navigationGroups(section).flatMap((g) => g.links)
    assert.deepEqual(links.map((v) => v.to).sort(), all.map((v) => v.to).sort())
    for (const v of links)
      assert.equal(currentDestination(section, new URL('http://localhost/zh-TW' + v.to)), v)
  }
  assert.equal(currentDestination('studio', new URL('http://localhost/en/studio?tab=voice'))?.id, 'voice')
  assert.equal(
    currentDestination('studio', new URL('http://localhost/en/studio?tab=versions'))?.id,
    'tools',
  )
  assert.equal(
    currentDestination(undefined, new URL('http://localhost/zh-CN/settings?tab=mcp'))?.id,
    'settings',
  )
})

test('对照稿件按未变段落对齐，保留换行与多字节字形', () => {
  assert.deepEqual(alignParagraphs('旧稿\n正文\n\n同段\n\n末尾', '开场🕊️\n\n中间\n\n同段'), [
    ['旧稿\n正文', '开场🕊️'],
    ['', '中间'],
    ['同段', '同段'],
    ['末尾', ''],
  ])
  const a = Array.from({ length: 600 }, (_, i) => '旧' + i).join('\n\n')
  const b = Array.from({ length: 605 }, (_, i) => '新' + i).join('\n\n')
  const rows = alignParagraphs(a, b)
  assert.equal(
    rows
      .map((r) => r[0])
      .filter(Boolean)
      .join('\n\n'),
    a,
  )
  assert.equal(rows.map((r) => r[1]).join('\n\n'), b)
})

test('作品走势使用北京时间自然日，保留实测零、缺测与可用样本数', () => {
  const at = Date.parse('2026-01-01T00:00:05+08:00')
  const posts = [
    { at, views: 0, bookmarks: 3, replies: 0 },
    { at: at - 6000, views: 25, bookmarks: null, replies: 1 },
    { at: at - DAY, views: null, bookmarks: 7, replies: 0 },
    { at: at - DAY * 2, views: null, bookmarks: 2, replies: 0 },
    { at: at - DAY * 5, views: 999, bookmarks: 999, replies: 10 },
    { at: at + 1, views: 999, bookmarks: 999, replies: 10 },
  ]
  assert.deepEqual(dailyPerformance(posts, at, 4, 'views'), [
    { name: '12-29', count: 0, total: 0, value: null },
    { name: '12-30', count: 0, total: 1, value: null },
    { name: '12-31', count: 1, total: 2, value: 25 },
    { name: '01-01', count: 1, total: 1, value: 0 },
  ])
  assert.deepEqual(
    dailyPerformance(posts, at, 2, 'bookmarks').map((d) => d.value),
    [7, 3],
  )
})
