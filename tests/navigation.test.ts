import assert from 'node:assert/strict'
import { test } from 'node:test'
import { activePage, navigation, mergedDestination, isToday } from '../src/navigation.ts'

const location = (path: string, lang = 'zh-CN') => new URL('/' + lang + path, 'http://localhost')

test('写作台与我的 X 的直达入口和分组链接分别指向唯一页面', () => {
  assert.equal(navigation.account.title, '我的 X')
  const seen = new Set<string>()
  for (const section of ['studio', 'account'] as const) {
    const { direct, groups } = navigation[section]
    assert.deepEqual(
      direct.map((page) => page.id),
      section === 'studio'
        ? ['write', 'drafts', 'ideas', 'knowledge', 'rankings', 'radar', 'tools']
        : ['overview', 'brief', 'posts', 'articles'],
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
    ['/studio?tab=knowledge&layer=insight&entry=abc', 'knowledge'],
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
    ['/studio?root=123456&view=readers&tab=engage', 'engage'],
    ['/studio?tab=versions&draft=123', 'tools'],
    ['/studio?tab=voice', 'tools'],
    ['/studio?tab=calendar', 'board'],
    ['/studio?tab=trials&trial=new', 'review'],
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
    ['/account?tab=cards&card=week', 'overview'],
    ['/account?tab=health#visibility', 'health'],
    ['/account#alerts', 'alerts'],
    ['/account?tab=brief#alerts', 'brief'],
    ['/watchlist?tab=posts', 'watchlist'],
    ['/account?tab=unknown', 'overview'],
  ]) {
    assert.equal(activePage('account', location(path)).id, expected, path)
  }
})

test('合并后的工具链接保留草稿与页内定位', () => {
  for (const [from, to] of [
    ['/tools/textcard?draft=123', '/textcard/editor/?draft=123'],
    ['/tools/de-ai?draft=123', '/tools/rewrite-text?draft=123&mode=human'],
    ['/radar#your-writing', '/account?tab=profile#writing'],
  ]) {
    for (const lang of ['zh-CN', 'zh-TW', 'en']) {
      assert.equal(mergedDestination(location(from, lang)), to)
      assert.equal(mergedDestination(location(to, lang)), undefined)
    }
  }
  for (const path of [
    '/tools/my-cards',
    '/tools/account-duel?handle=demo',
    '/studio?tab=tools&group=account',
  ])
    assert.equal(mergedDestination(location(path)), undefined)
  assert.equal(mergedDestination(location('/tools/account-other')), undefined)
})
test('默认打开今日选题，既有参考帖、目标、实验、知识和选题链接保留写作意图', () => {
  assert.equal(isToday(''), true)
  assert.equal(isToday('?tab=today&goal=leads'), true)
  for (const search of [
    '?tab=write',
    '?goal=bookmarks',
    '?ref=773535',
    '?idea=demo',
    '?topic=x',
    '?trial=t&arm=A',
    '?tab=write&start=blank',
  ]) {
    assert.equal(isToday(search), false)
    assert.equal(activePage('studio', location('/studio' + search)).id, 'write')
  }
})
