import { exclusions, type Exclusions } from '../../shared/coverage.ts'

import { z } from 'zod'
import { DAY, same } from '../../shared/types.ts'
import type { Person, Post } from '../../shared/types.ts'
import { isChinese } from '../../shared/analytics.ts'
import { normalized, parseLink, snowflake } from '../ingest.ts'

export const sourceName = 'FxEmbed'
const identifier = z.string().regex(/^\d{1,20}$/)
const username = z.string().regex(/^\w{1,15}$/)
const ref = z.object({ id: identifier, screen_name: username })
const author = ref.extend({
  name: z.string().optional(),
  avatar_url: z.string().nullish(),
  description: z.unknown().optional(),
  protected: z.literal(false),
  followers: z.unknown(),
  following: z.unknown(),
  statuses: z.unknown(),
  verification: z.unknown().optional(),
})
const verification = z.object({
  verified: z.boolean(),
  type: z.enum(['individual', 'organization', 'government']).nullable(),
})
function badgeReading(value: unknown) {
  const row = verification.safeParse(value)
  if (!row.success) return
  const { verified, type } = row.data
  if (!verified && type === null) return 'none'
  if (verified && type) return type === 'individual' ? 'individual' : 'other'
}
const facet = z.object({
  type: z.string(),
  original: z.string().nullish(),
  replacement: z.string().nullish(),
  id: z.unknown().optional(),
})
const status = z.object({
  type: z.literal('status'),
  id: identifier,
  url: z.string(),
  author,
  text: z.string(),
  lang: z.string().nullish(),
  created_timestamp: z.number().positive(),
  created_at: z.string(),
  likes: z.unknown(),
  reposts: z.unknown(),
  quotes: z.unknown(),
  views: z.unknown(),
  replies: z.unknown(),
  bookmarks: z.unknown(),
  replying_to: z.unknown(),
  reposted_by: z.unknown(),
  provider: z.literal('twitter'),
  quote: z.unknown().optional(),
  raw_text: z.object({ facets: z.array(facet).catch([]) }).nullish(),
  media: z
    .object({ photos: z.array(z.unknown()).nullish(), videos: z.array(z.unknown()).nullish() })
    .nullish(),
  article: z
    .object({
      title: z.string().nullish(),
      preview_text: z.string().nullish(),
      content: z.unknown().optional(),
    })
    .nullish(),
})
const response = z.object({
  code: z.union([z.literal(200), z.literal(204)]),
  results: z.array(z.unknown()).max(250),
  cursor: z.object({ bottom: z.string().max(4096).nullish() }).nullish(),
})
export type Identity = { id: string; handle: string }
export type Peer = Identity & { strength: number }
export type Page = {
  description?: string
  changedName?: { handle: string; proof: string }
  badge?: 'individual' | 'none' | 'other' | 'conflict'
  observedIds: string[]
  posts: Post[]
  earlier: Post[]
  accountPosts: Post[]
  people: Person[]
  peers: Peer[]
  rows: number
  drop: Exclusions
  invalid: number
  oldest: number
  latest: number
  next?: string
  hasChinese: boolean
}
const count = (n: unknown) =>
  typeof n === 'number' && Number.isSafeInteger(n) && n >= 0 && n < 1e13 ? n : null
const clean = (s: string) =>
  s.replace(/[\u202a-\u202e\u2066-\u2069\u200b\uFEFF\u{e0000}-\u{e007f}]/gu, '').trim()
const articleContent = z.object({
  blocks: z
    .array(z.object({ type: z.string(), text: z.string() }))
    .min(1)
    .max(5000),
})
function articleText(article: z.infer<typeof status>['article'], now: number) {
  if (!article?.content) return
  const content = articleContent.safeParse(article.content)
  if (!content.success) return
  const body = clean(
    content.data.blocks
      .filter((b) => b.type !== 'atomic')
      .map((b) => b.text)
      .join('\n\n'),
  )
  const plain = (s: string) => s.normalize('NFKC').replace(/\s+/g, '')
  const preview = plain(clean(article.preview_text || '')).replace(/\.+$/, '')
  if (!body || body.length > 120000 || plain(body).length <= preview.length) return
  if (preview && !plain(body).startsWith(preview.slice(0, 40))) return
  return { article: body, articleReadAt: now }
}
function checkIdentity(p: z.infer<typeof status>, now: number) {
  const link = parseLink(p.url)
  const t = snowflake(p.id)
  return (
    link &&
    link.id === p.id &&
    same(link.handle, p.author.screen_name) &&
    Number.isFinite(t) &&
    t <= now &&
    Math.abs(t - p.created_timestamp * 1000) < 1000 &&
    Math.abs(t - Date.parse(p.created_at)) < 1000
  )
}
const single = z.object({ code: z.literal(200), status })
export class ValidationIssue extends Error {}
function confirmedStatus(raw: unknown, id: string, handle: string, now: number) {
  const result = single.safeParse(raw)
  if (!result.success) throw new ValidationIssue('原帖字段不完整或不可公开')
  const p = result.data.status
  if (p.id !== id || !same(p.author.screen_name, handle)) throw new ValidationIssue('原帖编号或作者不符')
  if (!checkIdentity(p, now)) throw new ValidationIssue('链接或发帖时间不符')
  return p
}
export function resolveIdentity(raw: unknown, id: string, handle: string, now = Date.now()): Identity {
  const p = confirmedStatus(raw, id, handle, now)
  return { id: p.author.id, handle: p.author.screen_name }
}
function quotedStatus(p: z.infer<typeof status>, published: number) {
  const embedded = p.quote ? status.safeParse(p.quote) : null
  return embedded?.success &&
    embedded.data.id !== p.id &&
    !embedded.data.reposted_by &&
    checkIdentity(embedded.data, published)
    ? embedded.data
    : undefined
}
function counters(p: z.infer<typeof status>) {
  return {
    followers: count(p.author.followers),
    views: count(p.views),
    likes: count(p.likes),
    replies: count(p.replies),
    reposts: count(p.reposts),
    quotes: count(p.quotes),
    bookmarks: count(p.bookmarks),
  }
}
const parentStatus = z.object({ screen_name: username, status: identifier, url: z.string() })
function confirmedRelation(p: z.infer<typeof status>, now: number): Post['relation'] {
  if (p.reposted_by) {
    const actor = ref.safeParse(p.reposted_by)
    if (
      actor.success &&
      actor.data.id === p.author.id &&
      same(actor.data.screen_name, p.author.screen_name)
    )
      return { type: '转发', handle: actor.data.screen_name, at: now }
    throw new ValidationIssue('回复或转帖来源不符')
  }
  if (p.replying_to) {
    const parent = parentStatus.safeParse(p.replying_to)
    if (parent.success) {
      const link = parseLink(parent.data.url)
      if (
        link &&
        same(link.handle, parent.data.screen_name) &&
        link.id === parent.data.status &&
        snowflake(link.id) < snowflake(p.id)
      )
        return { type: '回复', handle: link.handle, parent: link.id, at: now }
    }
    throw new ValidationIssue('回复或转帖缺少可核对的父帖')
  }
}
function replyEvidence(p: z.infer<typeof status>, now: number) {
  try {
    return confirmedRelation(p, now)
  } catch {
    return undefined
  }
}
export function matchesArticle(p: Post, overseas: boolean) {
  return p.form === '长文' && !!p.title && p.type === '原创' && (p.region === 'overseas') === overseas
}
export function measurePost(raw: unknown, stored: Post, now = Date.now()) {
  const p = confirmedStatus(raw, stored.id, stored.handle, now)
  if (stored.at !== snowflake(p.id)) throw new ValidationIssue('链接或发帖时间不符')
  const relation = confirmedRelation(p, now)
  if (stored.source === 'X Search') {
    const identity = { id: p.author.id, handle: p.author.screen_name }
    const page = parseTimeline({ code: 200, results: [p] }, identity, now, stored.at, {
      active: true,
      tracked: true,
    })
    const row = page.posts[0] ?? page.accountPosts[0]
    if (!row) throw new ValidationIssue('无法核实原帖类型')
    if (stored.form === '长文' && !matchesArticle(row, stored.region === 'overseas'))
      throw new ValidationIssue('原帖长文类型或分区不符')
    if (row.views == null) throw new ValidationIssue('没有有效浏览量')
    return { ...row, relation, hotOnly: stored.hotOnly }
  }
  const m = counters(p)
  if (m.views == null) throw new ValidationIssue('没有有效浏览量')
  const quote = quotedStatus(p, stored.at)
  return normalized(
    {
      ...stored,
      ...m,
      ...(p.article
        ? {
            form: '长文' as const,
            title: stored.articleCheckedAt
              ? stored.title
              : clean(p.article.title || '').slice(0, 290) || stored.title,
            ...articleText(p.article, now),
          }
        : {}),
      type: relation?.type ?? stored.type,
      relation,
      fetched: now,
      history: [],
      quoted: quote ? { id: quote.id, handle: quote.author.screen_name } : stored.quoted,
    },
    sourceName,
    now,
  )
}
export function chineseText(text: string) {
  const plain = text.replace(/https?:\/\/\S+|@\w+/gu, ' ')
  return /\p{Script=Han}/u.test(plain) && isChinese(plain)
}
function activity(value: { likes?: unknown; views?: unknown }) {
  const n = count(value.likes) ?? 0,
    views = count(value.views) ?? 0
  if (n >= 1000) return 95
  if (views >= 100000) return 65
  if (views >= 20000 || n >= 200) return 18
  return 5
}
function picture(url?: string | null) {
  return url && /^https:\/\/pbs\.twimg\.com\/profile_images\//.test(url) ? url : undefined
}
export function parseTimeline(
  raw: unknown,
  expected: Identity,
  now: number,
  from = now - DAY,
  options: { history?: boolean; tracked?: boolean; active?: boolean } = {},
): Page {
  const body = response.parse(raw)
  const rows = body.results
  const drop = exclusions()
  let invalid = 0,
    oldest = Infinity,
    latest = 0,
    hasChinese = false
  const posts = new Map<string, Post>(),
    peers = new Map<string, Peer>()
  let description: string | undefined
  let account: Person | undefined
  let badge: Page['badge']
  const candidate = (id: unknown, handle: unknown, strength: number) => {
    if (
      typeof id !== 'string' ||
      typeof handle !== 'string' ||
      id === expected.id ||
      !/^[0-9]{1,20}$/.test(id) ||
      !/^\w{1,15}$/.test(handle)
    )
      return
    const prior = peers.get(id)
    if (!prior || strength > prior.strength) peers.set(id, { id, handle, strength })
  }
  const uncertain: Post[] = [],
    earlier: Post[] = [],
    accountPosts: Post[] = []
  const observed = new Set<string>()
  const names = new Map<string, { handle: string; proof: string }>()
  for (const row of rows) {
    const parsed = status.safeParse(row)
    if (!parsed.success) {
      invalid++
      continue
    }
    const p = parsed.data,
      a = p.author
    if (p.reposted_by) {
      observed.add('rt:' + p.id)
      drop.reposts++
      continue
    }
    if (a.id !== expected.id) {
      if (
        !same(a.screen_name, expected.handle) &&
        !p.replying_to &&
        chineseText(p.text) &&
        checkIdentity(p, now) &&
        snowflake(p.id) >= from
      )
        candidate(a.id, a.screen_name, activity(p))
      drop.context++
      continue
    }
    if (!checkIdentity(p, now)) {
      invalid++
      continue
    }
    if (!same(a.screen_name, expected.handle)) {
      if (!p.replying_to && snowflake(p.id) >= from) {
        const key = a.screen_name.toLowerCase()
        if (!names.has(key) || snowflake(names.get(key)!.proof) < snowflake(p.id))
          names.set(key, { handle: a.screen_name, proof: p.id })
      }
      invalid++
      continue
    }
    if (observed.has(p.id)) {
      drop.duplicate++
      continue
    }
    observed.add(p.id)
    const badgeValue = badgeReading(a.verification)
    if (badgeValue) badge = badge && badge !== badgeValue ? 'conflict' : badgeValue
    const published = snowflake(p.id)
    oldest = Math.min(published, oldest)
    latest = Math.max(published, latest)
    const avatar = picture(a.avatar_url)
    const name = clean(a.name || '').slice(0, 100) || a.screen_name
    if (!account && typeof a.description === 'string') description = clean(a.description).slice(0, 1000)
    account ??= {
      handle: a.screen_name,
      name,
      avatar,
      history: [
        {
          at: now,
          followers: count(a.followers),
          following: count(a.following),
          posts: count(a.statuses),
          source: sourceName,
        },
      ],
    }
    const facets = p.raw_text?.facets || []
    const article =
      p.article ||
      facets.some(
        (f) =>
          f.type === 'url' &&
          /^https:\/\/(?:www\.)?(?:x|twitter)\.com\/i\/article\/\d+/.test(f.replacement || ''),
      )
    const title = clean(p.article?.title || '').slice(0, 290)
    const preview = clean(p.article?.preview_text || '')
    const caption = clean(p.text)
    const text = preview && (!caption || /^https?:\/\/\S+$/i.test(caption)) ? preview : caption || title
    const content = [title, preview, text].filter(Boolean).join(' ')
    const chinese = chineseText(content)
    if (chinese) hasChinese = true
    const ref = quotedStatus(p, published)
    if (ref && chineseText(ref.text))
      candidate(ref.author.id, ref.author.screen_name, snowflake(ref.id) >= from ? activity(ref) : 5)
    const mentions = facets.filter((f) => f.type === 'mention' && f.original)
    if (chinese && published >= now - 3 * DAY) {
      for (const mention of mentions.slice(0, 3))
        candidate(mention.id, mention.original?.replace(/^@/, ''), p.replying_to ? 2 : 3)
    }
    if (p.replying_to && (!options.tracked || published < from)) {
      drop.replies++
      continue
    }
    if (published < from && (!options.history || published < now - 30 * DAY || count(p.views) == null)) {
      drop.outside++
      continue
    }
    const media = p.media?.videos?.length ? '视频' : p.media?.photos?.length ? '图片' : undefined
    const short = content.replace(/https?:\/\/\S+|[@#]\w+/g, '').trim()
    const unclassified =
      (!p.lang || p.lang === 'und' || p.lang === 'zxx') &&
      isChinese(short) &&
      short.length <= 30 &&
      !!(media || article || p.quote || text)
    if ([p.views, p.likes, p.replies, p.reposts, p.bookmarks].every((n) => count(n) == null)) {
      invalid++
      continue
    }
    try {
      const item = normalized(
        {
          id: p.id,
          handle: a.screen_name,
          url: p.url,
          name,
          avatar,
          at: published,
          fetched: now,
          text: (text || title).slice(0, 6000),
          title: title || undefined,
          ...articleText(p.article, now),
          ...counters(p),
          form: article ? '长文' : media || '纯文字',
          type: p.replying_to ? '回复' : p.quote ? '引用' : '原创',
          relation: p.replying_to ? replyEvidence(p, now) : undefined,
          region: !chinese && !unclassified ? 'overseas' : 'zh',
          quoted: ref ? { handle: ref.author.screen_name, id: ref.id } : undefined,
          mentions: [
            ...new Set(
              [
                ...mentions.map((f) => f.original!.replace(/^@/, '')),
                ...(ref ? [ref.author.screen_name] : []),
              ].filter((h) => /^\w{1,15}$/.test(h)),
            ),
          ].slice(0, 60),
        },
        sourceName,
        now,
      )
      if (p.replying_to) {
        accountPosts.push(item)
        drop.replies++
      } else if (published < from) {
        earlier.push(item)
        drop.outside++
      } else if (item.region === 'overseas') {
        accountPosts.push(item)
        drop.language++
      } else if (chinese) posts.set(p.id, item)
      else uncertain.push(item)
    } catch {
      invalid++
    }
  }
  const admitted = hasChinese || options.active || options.tracked
  if (hasChinese || options.active) for (const p of uncertain) posts.set(p.id, p)
  else {
    drop.language += uncertain.length
    if (options.tracked) for (const p of uncertain) accountPosts.push({ ...p, region: 'overseas' })
  }
  return {
    description: admitted ? description : undefined,
    changedName: !account && names.size === 1 ? names.values().next().value : undefined,
    observedIds: [...observed],
    badge,
    rows: rows.length,
    posts: [...posts.values()],
    earlier: admitted ? earlier : [],
    accountPosts: admitted ? accountPosts : [],
    people: account && admitted ? [account] : [],
    peers: hasChinese ? [...peers.values()] : [],
    drop,
    invalid,
    oldest,
    latest,
    next: body.cursor?.bottom || undefined,
    hasChinese,
  }
}

export function conversationPage(raw: unknown, root: Post, known: Map<string, string>, now = Date.now()) {
  const value = single
    .extend({
      thread: z.array(z.unknown()).max(1000).nullish(),
      replies: z.array(z.unknown()).max(1000).nullish(),
      cursor: z.object({ bottom: z.string().max(4096).nullish() }).nullish(),
    })
    .parse(raw)
  const source = confirmedStatus(value, root.id, root.handle, now)
  if (source.reposted_by || source.replying_to) throw new ValidationIssue('请从本人原创或引用打开讨论')
  const parents = new Map(known)
  parents.set(root.id, root.handle)
  const rows: Post[] = []
  const candidates = new Map<string, z.infer<typeof status>>()
  for (const input of [...(value.thread || []), ...(value.replies || [])]) {
    const result = status.safeParse(input)
    if (!result.success) continue
    const p = result.data
    if (!checkIdentity(p, now) || p.id === root.id || p.reposted_by || !p.replying_to) continue
    candidates.set(p.id, p)
  }
  for (const p of [...candidates.values()].sort((a, b) => (BigInt(a.id) < BigInt(b.id) ? -1 : 1))) {
    const relation = replyEvidence(p, now)
    if (!relation?.parent || !same(parents.get(relation.parent) || '', relation.handle)) continue
    if (parents.has(p.id) && !same(parents.get(p.id)!, p.author.screen_name)) continue
    const text = clean(p.text).slice(0, 6000)
    if (!text) continue
    const post = normalized(
      {
        id: p.id,
        handle: p.author.screen_name,
        text,
        at: snowflake(p.id),
        type: '回复',
        relation,
        ...counters(p),
      },
      sourceName,
      now,
    )
    rows.push(post)
    parents.set(p.id, post.handle)
  }
  return { rows, cursor: value.cursor?.bottom || undefined, received: candidates.size }
}
