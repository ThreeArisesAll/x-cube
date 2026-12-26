import assert from 'node:assert/strict'
import { test } from 'node:test'
import { activePage, navigation, mergedDestination, studioRequest } from '../src/navigation.ts'

const location = (path: string, lang = 'zh-CN') => new URL('/' + lang + path, 'http://localhost')

test('写作台仅在服务端所需数据变化时变更请求，保留编辑用的完整查询参数', () => {
  const request = (query: string) => studioRequest(new URLSearchParams(query))
  assert.equal(request(''), 'writing-view?filter=')
  assert.equal(request('tab=tools&group=media'), 'personal')
  for (const [before, after] of [
    ['', 'start=sheet-' + crypto.randomUUID()],
    ['trial=first&arm=A&goal=leads', 'trial=second&arm=B&goal=bookmarks'],
    ['tab=board', 'tab=calendar'],
    ['tab=review&draft=1&goal=leads', 'tab=review&draft=2&goal=replies'],
    ['tab=versions&draft=1&format=串推', 'tab=versions&draft=2&format=短片'],
    ['tab=trials&trial=first', 'trial=new&tab=trials'],
    ['tab=ops&draft=1', 'tab=ops'],
    ['tab=engage&view=readers', 'tab=engage&view=readers&mode=对话&root=3'],
    ['ref=1&idea=2&topic=A+B', 'topic=A%20B&idea=2&ref=1&ref=3&start=rank_row'],
    ['tab=ideas&goal=leads', 'tab=ideas&tab=tools&goal=leads&goal=replies'],
  ])
    assert.equal(request(before), request(after), after)
  const params = new URLSearchParams('start=sheet-123&goal=leads&ref=1&ref=2')
  const original = params.toString()
  studioRequest(params)
  assert.equal(params.toString(), original)
})

test('写作台保留参考帖、素材、话题、模板、选题目标与互动上下文的精确值', () => {
  for (const query of [
    'ref=123456&idea=AbC&topic=AI%2B中文+%26+素材&formula=first',
    'tab=ideas&goal=leads&ref=123456',
    'tab=engage&post=123456',
    'tab=engage&view=readers',
    'tab=review&idea=AbC',
    'tab=voice&ref=123456',
    'tab=IDEAS&topic=AI',
  ]) {
    const params = new URLSearchParams(query)
    const url = new URL(studioRequest(params), 'http://localhost')
    assert.equal(url.pathname, '/writing-view')
    const filter = new URLSearchParams(url.searchParams.get('filter')!)
    assert.deepEqual(Object.fromEntries(filter), Object.fromEntries(params), query)
  }
})

test('写作台与我的 X 的直达入口和分组链接分别指向唯一页面', () => {
  assert.equal(navigation.account.title, '我的 X')
  const seen = new Set<string>()
  for (const section of ['studio', 'account'] as const) {
    const { direct, groups } = navigation[section]
    assert.deepEqual(
      direct.map((page) => page.id),
      section === 'studio'
        ? ['write', 'drafts', 'ideas', 'rankings', 'radar', 'tools']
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
