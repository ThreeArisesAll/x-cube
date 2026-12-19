import Papa from 'papaparse'
import { z } from 'zod'
import { dateKey, dayAt, formOptions, metrics, slug, DAY } from '../shared/types.ts'
import type { SourcePayload, Person, Post, Metric } from '../shared/types.ts'
const handle = z.string().regex(/^[A-Za-z0-9_]{1,15}$/, '用户名格式不正确')
const num = z.number().nonnegative().max(1e13).nullable()
export const snapshot = z.object({
  at: z.number().positive(),
  followers: num,
  following: num,
  posts: num,
  source: z.string().max(64).optional(),
})
const avatar = z
  .string()
  .url()
  .refine((v) => /^https:\/\/pbs\.twimg\.com\//.test(v))
  .optional()
export const person = z.object({
  handle,
  name: z.string().max(100),
  avatar,
  field: z.string().max(60).optional(),
  bio: z.string().max(1000).optional(),
  history: z.array(snapshot).max(5000),
  dailyFollowers: z.record(z.iso.date(), z.number().int().min(-1e10).max(1e10)).optional(),
})
export const signal = z
  .object({
    handle,
    kind: z.enum(['frozen', 'lost_blue', 'demonetized', 'payouts']),
    at: z.number().positive(),
    text: z.string().min(1).max(1200),
    url: z
      .string()
      .regex(/^https:\/\/(?:www\.)?(?:x|twitter)\.com\/\w+\/status\/\d+/)
      .optional(),
    recovered: z.boolean().optional(),
  })
  .refine((x) => !['demonetized', 'payouts'].includes(x.kind) || x.url, '自述类记录需有原帖链接')
const postBase = z.object({
  id: z.string().regex(/^\d{5,23}$/),
  handle,
  name: z.string().max(100),
  avatar,
  followers: num.optional(),
  at: z.number().positive(),
  fetched: z.number().positive(),
  text: z.string().max(60000),
  title: z.string().max(300).optional(),
  articleCheckedAt: z.number().positive().optional(),
  articleReadAt: z.number().positive().optional(),
  type: z.enum(['原创', '引用', '回复', '转发']),
  form: z.enum(formOptions),
  source: z.string().max(64),
  url: z.string(),
  article: z.string().max(120000).optional(),
  history: z
    .array(
      z.object({
        at: z.number().positive(),
        views: z.number().nonnegative(),
        source: z.string().max(64).optional(),
        bookmarks: num.optional(),
        likes: num.optional(),
        quotes: num.optional(),
        reposts: num.optional(),
        replies: num.optional(),
      }),
    )
    .max(5000),
  views: num,
  bookmarks: num,
  replies: num,
  quotes: num,
  likes: num,
  reposts: num,
  hotOnly: z.boolean().optional(),
  unavailableAt: z.number().finite().positive().optional(),
  sponsored: z.boolean().optional(),
  topic: z.string().max(130).optional(),
  structure: z.string().max(80).optional(),
  opening: z.string().max(80).optional(),
  closing: z.string().max(80).optional(),
  region: z.enum(['zh', 'overseas']).optional(),
  mentions: z.array(handle).max(100).optional(),
  quoted: z.object({ handle, id: z.string().regex(/^\d{5,23}$/) }).optional(),
  relation: z
    .object({
      type: z.enum(['回复', '转发']),
      handle,
      at: z.number().positive(),
      parent: z
        .string()
        .regex(/^\d{16,20}$/)
        .optional(),
    })
    .optional(),
})
export function parseLink(raw: string) {
  const m =
    /^https?:\/\/(?:www\.|mobile\.)?(?:twitter|x)\.com\/(\w{1,15})\/status(?:es)?\/(\d{5,23})(?:[\/?#]|$)/i.exec(
      raw.trim(),
    )
  return m ? { handle: m[1], id: m[2] } : null
}
export function snowflake(id: string) {
  if (!/^\d{16,20}$/.test(id)) return NaN
  return Number(BigInt(id) >> 22n) + 1288834974657
}
export function normalized(
  input: Partial<Post> & { createdAt?: string },
  source: string,
  now = Date.now(),
): Post {
  const url = parseLink(input.url ?? ''),
    id = String(input.id ?? url?.id ?? ''),
    h = slug(input.handle || url?.handle || '')
  if (url && (url.id !== id || url.handle.toLowerCase() !== h.toLowerCase()))
    throw new Error('原帖链接与账号或 ID 不一致')
  const at = input.at ?? (snowflake(id) || Date.parse(input.createdAt || ''))
  const data = Object.fromEntries(Object.entries(input).filter(([, v]) => v != null && v !== ''))
  const numbers = Object.fromEntries(Object.keys(metrics).map((k) => [k, input[k as Metric] ?? null]))
  const fetched = Math.min(now, input.fetched ?? now)
  if (!Number.isFinite(at) || at > now + 60000 || fetched < at - 60000)
    throw new Error('帖子时间无效，检查时间戳和时区')
  const history = input.history ?? []
  return postBase.parse({
    ...data,
    ...numbers,
    id,
    handle: h,
    url: 'https://x.com/' + h + '/status/' + id,
    name: input.name || h,
    at,
    fetched,
    text: input.text ?? input.title ?? '',
    type: input.type || '原创',
    form: input.form || (input.article ? '长文' : '纯文字'),
    source,
    history: [
      ...history,
      ...(input.views != null &&
      !(source === '数据导入' && history.at(-1)?.views === input.views) &&
      !history.some((s) => s.at === fetched && s.views === input.views)
        ? [{ at: fetched, ...numbers, views: input.views, source }]
        : []),
    ],
  })
}
export function parseCSV(content: string, owner: string, now = Date.now()): SourcePayload {
  const { data, errors } = Papa.parse<Record<string, string>>(content.replace(/^\uFEFF/, ''), {
    header: true,
    skipEmptyLines: 'greedy',
    transformHeader: (s) => s.trim().toLowerCase(),
  })
  if (errors.length || !data.length || data.length > 20000)
    throw new Error('请检查 CSV 表头与行数。一次可导入 1–20,000 行')
  const rows: Post[] = [],
    people: Person[] = []
  const profile: Person = { name: owner, handle: owner, history: [] }
  for (const [i, row] of data.entries()) {
    const value = (...names: string[]) => names.map((k) => row[k]?.trim()).find(Boolean) ?? ''
    const n = (...names: string[]) => {
      const v = value(...names).replace(/,/g, '')
      return /^[0-9]+$/.test(v) ? Number(v) : null
    }
    const link = value(
      'post link',
      'tweet permalink',
      'permalink',
      'url',
      '帖子链接',
      '推文链接',
      '帖子永久链接',
    )
    const id = value('post id', 'tweet id', 'id', '帖子 id', '推文 id', '帖子id') || parseLink(link)?.id
    const timestamp = value('date', 'time', 'created_at', '发布时间', '日期', '时间')
    const at =
      snowflake(id ?? '') ||
      (/^\d{4}-\d\d-\d\d$/.test(timestamp) ? dayAt(timestamp) : Date.parse(timestamp))
    if (!id) {
      const follows = n('new follows', 'new followers', '新增关注者', '新增粉丝', '新关注者')
      const lost = n('unfollows', 'unfollowed', '取消关注', '取关', '流失粉丝')
      if (follows != null && lost != null) {
        if (!at || at > now + DAY) throw new Error('第 ' + (i + 2) + ' 行日期无效')
        const day = /^\d{4}-\d\d-\d\d$/.test(timestamp) ? timestamp : dateKey(at)
        profile.dailyFollowers ??= {}
        profile.dailyFollowers[day] = follows - lost
        if (n('followers', '粉丝', '粉丝数') == null) continue
      }
      const followers = n('followers', '粉丝', '粉丝数')
      if (!at || followers == null) throw new Error('第 ' + (i + 2) + ' 行缺少帖子 ID 或粉丝快照')
      profile.history.push({
        at,
        followers,
        following: n('following', '关注'),
        posts: n('posts', '发帖数'),
      })
      continue
    }
    const text = value('post text', 'tweet text', 'text', '推文内容', '帖子文本', '帖子内容', '正文')
    const form = value('form', '形式')
    const type = value('type', '类型')
    rows.push(
      normalized(
        {
          id,
          url: link,
          handle: parseLink(link)?.handle || value('handle', '账号') || owner,
          text,
          at,
          title: value('title', '标题'),
          article: value('article', '长文正文'),
          form: formOptions.find((f) => f === form),
          type:
            type === '引用' || type === '回复' || type === '转发'
              ? type
              : text.startsWith('@')
                ? '回复'
                : text.startsWith('RT @')
                  ? '转发'
                  : '原创',
          views: n('impressions', 'views', '曝光数', '展示量', '浏览量', '曝光量', '浏览次数', '展示次数'),
          likes: n('likes', '点赞', '点赞数', '喜欢次数'),
          reposts: n('reposts', 'retweets', '转推', '转帖', '转帖数', '转发数'),
          replies: n('replies', '回复', '回复数'),
          bookmarks: n('bookmarks', '书签', '书签数', '收藏数'),
          quotes: n('quotes', '引用', '引用数'),
        },
        'CSV',
        now,
      ),
    )
  }
  if (profile.history.length || profile.dailyFollowers) people.push(profile)
  return { posts: rows, people }
}
export function parseInput(content: string, handle: string, now = Date.now()): SourcePayload {
  const s = content.trim()
  if (!s) throw new Error('请选择非空文件')
  if (!s.startsWith('{') && !s.startsWith('[')) return parseCSV(s, handle, now)
  const json = JSON.parse(s)
  const raw = Array.isArray(json) ? { posts: json } : json
  return z
    .object({
      posts: z.array(z.record(z.string(), z.unknown())).max(20000).default([]),
      people: z.array(person).max(5000).default([]),
      signals: z.array(signal).max(5000).default([]),
    })
    .parse(raw) as SourcePayload
}
export function mergePost(before: Post | undefined, p: Post) {
  const latest =
    before && (before.fetched > p.fetched || (before.fetched === p.fetched && p.source === '数据导入'))
      ? before
      : p
  const older = latest === p ? before : p
  const history = [
    ...new Map([...(older?.history ?? []), ...latest.history].map((x) => [x.at, x])).values(),
  ]
    .sort((a, b) => a.at - b.at)
    .slice(-720)
  const combined = { ...older, ...latest, history }
  if (combined.unavailableAt && p.source === 'FxEmbed' && p.fetched > combined.unavailableAt)
    delete combined.unavailableAt
  if (older) {
    // A search excerpt cannot reclassify an original or overwrite its canonical body.
    const native =
      before?.source === 'FxEmbed' && p.source === 'X Search'
        ? before
        : p.source === 'FxEmbed' && before?.source === 'X Search'
          ? p
          : undefined
    if (native) {
      combined.source = native.source
      combined.name = native.name
      combined.text = native.text
      combined.type = native.type
      combined.form = native.form
      combined.region = native.region
      combined.mentions = native.mentions
      combined.quoted = native.quoted
      combined.title = native.title
      combined.at = native.at
    }
    if (!older.hotOnly || !latest.hotOnly) delete combined.hotOnly
    if (before?.relation && before.source === 'FxEmbed') combined.relation = before.relation
    if (before && (p.source === 'X 公开页面' || (p.source === 'X Search' && before.source !== 'X Search')))
      combined.source = before.source
    if (
      older.articleCheckedAt &&
      (!latest.articleCheckedAt || older.articleCheckedAt > latest.articleCheckedAt)
    ) {
      combined.title = older.title
      combined.form = '长文'
      combined.articleCheckedAt = older.articleCheckedAt
    }
    for (const key of Object.keys(metrics) as Metric[]) if (latest[key] == null) combined[key] = older[key]
    if (older.article && !latest.article) combined.article = older.article
    // Preserve the user's own text when an automatic read finds a public body.
    if (before?.article && !before.articleReadAt && p.articleReadAt) {
      combined.article = before.article
      delete combined.articleReadAt
    } else if (latest.article && !latest.articleReadAt) delete combined.articleReadAt
    if (!native && older.text.length > latest.text.length && latest.source === 'X Search')
      combined.text = older.text
  }
  if (combined.relation) combined.type = combined.relation.type
  return combined
}
export function articleAlert(p: Post, at: number) {
  const d = Math.floor((at - p.at) / DAY)
  if (p.form !== '长文' || d < 7 || d >= 14) return
  return {
    id: 'article-' + p.id,
    title: '长文再推',
    at: p.at + 7 * DAY,
    href: '/account?tab=articles&article=' + p.id,
    text:
      '你的长文「' +
      (p.title || p.text).slice(0, 38) +
      '」发布满 7 天了（' +
      (p.views ?? '—') +
      ' 浏览、' +
      (p.bookmarks ?? '—') +
      ' 收藏），可以带上新进展引用一次。',
  }
}
