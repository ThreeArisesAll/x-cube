import assert from 'node:assert/strict'
import { test } from 'node:test'
import { activePage, navigation } from '../src/navigation.ts'

const location = (path: string, lang = 'zh-CN') => new URL('/' + lang + path, 'http://localhost')

test('写作台与个人账号的直达入口和分组链接分别指向唯一页面', () => {
  const seen = new Set<string>()
  for (const section of ['studio', 'account'] as const) {
    const { direct, groups } = navigation[section]
    assert.deepEqual(
      direct.map((page) => page.id),
      section === 'studio'
        ? ['write', 'drafts', 'ideas', 'rankings', 'radar']
        : ['overview', 'brief', 'posts', 'articles', 'cards'],
    )
    for (const page of [...direct, ...groups.flatMap((group) => group.links)]) {
      assert(!seen.has(page.to), page.to)
      seen.add(page.to)
      for (const lang of ['zh-CN', 'zh-TW', 'en']) {
        assert.equal(activePage(section, location(page.to, lang)), page)
      }
    }
  }
})

test('过滤参数、话题和榜单详情保留所属的写作台入口', () => {
  for (const [path, expected] of [
    ['/studio?ref=7251789&start=rank_row', 'write'],
    ['/drafts?draft=42&status=草稿', 'drafts'],
    ['/studio?tab=ideas&goal=leads#library', 'ideas'],
    ['/rankings?tab=surge&window=1h', 'rankings'],
    ['/rankings/daily/accounts/2026-12-23', 'rankings'],
    ['/rankings/articles/123456', 'rankings'],
    ['/u/demo', 'rankings'],
    ['/insight/123456', 'rankings'],
    ['/radar/topics/写作?sort=time', 'radar'],
    ['/tools/rewrite-text', 'tools'],
    ['/polyglot', 'tools'],
    ['/studio?group=media&tab=tools', 'tools'],
    ['/studio?tab=engage&post=123456', 'engage'],
    ['/studio?root=123456&view=readers&tab=engage', 'readers'],
    ['/studio?tab=versions&draft=123', 'versions'],
    ['/studio?tab=unknown', 'write'],
  ]) {
    assert.equal(activePage('studio', location(path)).id, expected, path)
  }
})

test('账号简报、作品、体检锚点和旧提醒链接能直接定位分组', () => {
  for (const [path, expected] of [
    ['/account?tab=brief&goal=replies', 'brief'],
    ['/account?post=123456&tab=posts', 'posts'],
    ['/account?tab=articles&article=123456', 'articles'],
    ['/account?tab=cards&card=week', 'cards'],
    ['/account?tab=health#visibility', 'health'],
    ['/account#alerts', 'alerts'],
    ['/account?tab=brief#alerts', 'brief'],
    ['/watchlist?tab=posts', 'watchlist'],
    ['/account?tab=unknown', 'overview'],
  ]) {
    assert.equal(activePage('account', location(path)).id, expected, path)
  }
})
