import Papa from 'papaparse'
import { z } from 'zod'
import { authorOf } from '../shared/creator.ts'
import { same } from '../shared/types.ts'
import type { Post } from '../shared/types.ts'
import type { ResultKey, Conversion } from '../shared/tracking.ts'
import { get, requireThat, uid } from './store.ts'
import type { UserData } from './store.ts'
import { parseLink } from './ingest.ts'
import { registerPost } from './drafts.ts'

const names: Record<ResultKey, string[]> = {
  impressions: ['impressions', '曝光量', '曝光数', '展示次数', '浏览量', 'views', '展示量', '曝光'],
  visits: [
    'profile visits',
    'profile clicks',
    'user profile clicks',
    '个人资料访问次数',
    '个人资料点击次数',
    '主页访问',
  ],
  clicks: ['url clicks', 'link clicks', 'url 点击次数', '链接点击次数', '链接点击'],
  follows: ['new follows', 'new followers', 'follows', '新关注者', '新增关注', '新增粉丝'],
  engagements: ['engagements', '互动次数', '互动总数'],
  leads: ['咨询', '咨询量', 'leads'],
  orders: ['成交', '订单', 'orders'],
}

export function importResults(u: UserData, raw: unknown, now: number) {
  const author = authorOf(u)
  requireThat(author, '请先关联自己的公开账号')
  const { data, errors } = Papa.parse<Record<string, string>>(
    z
      .string()
      .max(8_000_000)
      .parse(raw)
      .replace(/^\uFEFF/, ''),
    {
      header: true,
      skipEmptyLines: 'greedy',
      transformHeader: (s) => s.toLowerCase().trim(),
    },
  )
  requireThat(
    !errors.length && data.length && data.length <= 20000,
    '请检查 CSV 表头和列数，最多 20,000 行',
  )
  const changed = new Map<string, Conversion>()
  for (const [i, row] of data.entries()) {
    const value = (...keys: string[]) => keys.map((k) => row[k]?.trim()).find(Boolean)
    const url = value(
      'post link',
      'tweet permalink',
      'permalink',
      'url',
      '帖子链接',
      '推文链接',
      '帖子永久链接',
    )
    const link = url ? parseLink(url) : null
    const id = value('post id', 'tweet id', 'id', '帖子 id', '推文 id', '帖子id') || link?.id
    const p = id && get<Post>('post', id)
    const h = value('handle', '账号')?.replace(/^@/, '')
    const line = '第 ' + (i + 2) + ' 行'
    requireThat(
      id &&
        p &&
        same(author, p.handle) &&
        (!h || same(h, author)) &&
        (!url || (link?.id === id && (same(link.handle, 'i') || same(link.handle, author)))),
      line + '未匹配本人已收录的帖子，请先导入公开作品或核对账号和编号',
    )
    requireThat(!changed.has(id), line + '重复，请每篇只保留一行累计数据')
    const entry: Conversion = { ...u.results?.[id], handle: author, at: now }
    let count = 0
    for (const k of Object.keys(names) as ResultKey[]) {
      const s = value(...names[k])
      if (!s || /^(?:—|-|n\/a)$/i.test(s)) continue
      const n = Number(s.replaceAll(',', ''))
      requireThat(
        /^(?:\d+|\d{1,3}(?:,\d{3})+)$/.test(s) && Number.isSafeInteger(n),
        line + '含无效的计数，请用非负整数或留空',
      )
      entry[k] = n
      count++
    }
    requireThat(count, line + '没有可识别的分析指标')
    changed.set(id, entry)
  }
  u.results = { ...u.results, ...Object.fromEntries(changed) }
  return changed.size
}
export function recordDiscovered(u: UserData, key: string, now: number) {
  const p = get<Post>('post', key)
  requireThat(
    p && same(authorOf(u), p.handle) && !p.unavailableAt && ['原创', '引用'].includes(p.type),
    '请选择已收录的本人作品',
  )
  const draft = {
    id: uid(),
    at: p.at,
    updated: now,
    group: uid(),
    mode: '站外发布',
    text: p.text || p.title || p.url,
    status: '草稿' as const,
  }
  registerPost(u, draft, p.url, now)
  u.drafts.unshift(draft)
  return draft
}
