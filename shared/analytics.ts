import { distinctArticles } from './articles.ts'
import { DAY, HOUR, dateKey, dayAt, same, weekKey, windows, metrics } from './types.ts'
import type { Metric, Post, Person, Snapshot, Edition } from './types.ts'

export function median(xs: number[]) {
  if (!xs.length) return 0
  const sorted = [...xs].sort((a, b) => a - b),
    i = sorted.length >> 1
  return (sorted[i] + sorted[(sorted.length - 1) >> 1]) / 2
}
export const sum = <T>(items: T[], fn: (t: T) => number | null | undefined) =>
  items.reduce((a, p) => a + (fn(p) ?? 0), 0)
export const byAuthor = (posts: Post[], handle: string) => posts.filter((p) => same(p.handle, handle))
export const original = (p: Pick<Post, 'type'>) => p.type === '原创' || p.type === '引用'
export function quotesPost(p: Post, reference: Pick<Post, 'id' | 'handle'>) {
  if (p.type !== '引用' || p.id === reference.id) return false
  if (p.quoted) return p.quoted.id === reference.id && same(p.quoted.handle, reference.handle)
  if (!p.text.includes(reference.id)) return false
  for (const link of p.text.matchAll(
    /https?:\/\/(?:(?:www|mobile)\.)?(?:twitter|x)\.com\/(\w{1,15})\/status(?:es)?\/(\d{5,23})(?!\d)/gi,
  )) {
    if (link[2] === reference.id && same(link[1], reference.handle)) return true
  }
  return false
}
// A later detail check can establish a parent link. It cannot change which
// posts counted toward an earlier closed board. Use only when replaying that cutoff.
export function typeAt(p: Post, at: number): Post['type'] {
  return p.relation && p.relation.at > at ? (p.quoted ? '引用' : '原创') : p.type
}
export const trackedOriginal = (p: Post) => original(p) && !p.hotOnly && p.region !== 'overseas'
export const inRange = (p: Pick<Post, 'at'>, at: number, days: number) =>
  p.at <= at && p.at > at - days * DAY
export function baselines(posts: Iterable<Pick<Post, 'at' | 'handle' | 'views' | 'type'>>, at: number) {
  const groups = new Map<string, number[]>()
  for (const p of posts)
    if (original(p) && p.views != null && p.at <= at - DAY && p.at >= at - 30 * DAY) {
      const k = p.handle.toLowerCase(),
        list = groups.get(k) ?? []
      list.push(p.views)
      groups.set(k, list)
    }
  const map = new Map<string, number>()
  for (const [key, values] of groups) if (values.length >= 10) map.set(key, Math.max(200, median(values)))
  return map
}
export function ageFraction(h: number) {
  return h < 1 ? 0.11 : h < 2 ? 0.36 : h < 3 ? 0.46 : h < 6 ? 0.56 : h < 12 ? 0.73 : h < 24 ? 0.91 : 1
}
export function multiple(p: Pick<Post, 'baseline' | 'views' | 'at'>, at: number, age = true) {
  return p.views != null && p.baseline
    ? p.views / (p.baseline * (age ? ageFraction((at - p.at) / HOUR) : 1))
    : null
}
export function pace(p: Post, at: number) {
  if (p.views == null) return null
  // A later likes-only collection does not create a fresh views observation.
  const last = p.history.length ? p.history.findLast((x) => x.at <= at) : { at: p.fetched, views: p.views }
  if (!last || last.at > at || last.at < at - 2 * HOUR || last.at < p.at) return null
  let previous: typeof last | undefined
  for (const sample of p.history) {
    const age = last.at - sample.at
    if (sample.at < p.at || age < 40 * 60000 || age > 90 * 60000) continue
    if (!previous || Math.abs(age - HOUR) < Math.abs(last.at - previous.at - HOUR)) previous = sample
  }
  const estimated = !previous
  if (!previous) {
    if (at - p.at >= HOUR || last.at === p.at || p.history.some((x) => x.at < last.at)) return null
    previous = { at: p.at, views: 0 }
  }
  const elapsed = last.at - previous.at,
    delta = last.views - previous.views
  return {
    value: Math.round((delta * HOUR) / elapsed),
    estimated,
    elapsed,
    delta,
    latest: last.at,
    previous: previous.at,
  }
}
export const velocity = (p: Post, at: number) => pace(p, at)?.value ?? null
export const measuredSurge = (p: Post, at: number) => trackedOriginal(p) && pace(p, at)?.estimated === false
export function surgeLeaders(posts: Post[], at: number) {
  const measured = posts
    .filter(trackedOriginal)
    .flatMap((p) => {
      const speed = velocity(p, at)
      return speed == null ? [] : [{ id: p.id, speed }]
    })
    .sort((a, b) => b.speed - a.speed || b.id.localeCompare(a.id))
  return new Set(
    measured
      .slice(0, Math.ceil(measured.length * 0.05))
      .filter((p) => p.speed >= 200)
      .map((p) => p.id),
  )
}
export function isChinese(text: string) {
  const s = text.replace(/https?:\/\/\S+|[@#]\w+/g, '').trim()
  const zh = (s.match(/\p{Script=Han}/gu) || []).length,
    kana = (s.match(/[\u3040-\u30ff]/g) || []).length
  return kana < Math.max(3, zh / 4) && (zh > 0 || s.split(/\s+/).length <= 2)
}
export function worthComment(p: Post) {
  const replies = p.replies ?? 0,
    both = replies + (p.quotes ?? 0)
  return (
    (replies >= 15 && p.views != null && p.views > 0 && both / p.views >= 0.0075) ||
    replies >= 150 ||
    (both >= 30 && p.likes != null && both >= p.likes * 0.12)
  )
}
export const engagement = (p: Post) =>
  5 * ((p.replies ?? 0) + (p.quotes ?? 0) + (p.bookmarks ?? 0)) + (p.reposts ?? 0) + 0.708 * (p.likes ?? 0)
export function classify(p: Pick<Post, 'text' | 'form' | 'title' | 'source' | 'article' | 'analysis'>) {
  if (p.analysis) {
    const { structure, opening, closing } = p.analysis
    return { structure, opening, closing }
  }
  const text = p.article || p.text
  const s = [p.title, text].filter(Boolean).join(' '),
    start = s.trim().slice(0, 46)
  const excerpt = p.source === 'X Search' && !p.article
  function structure() {
    if (/未显示标题|没有正文|无摘要/.test(s)) return '未识别'
    if (/对比|比较|比.{1,12}(更|好|省)|\bvs\.?\s|差别/i.test(s)) return '对比'
    if (/提示词|prompt|模板/i.test(s)) return '提示词或模板'
    if (/整理.{0,8}(个|条|套)|资源合集|工具箱/.test(s)) return '资源合集'
    if (
      /步骤|教程|第一步|教你|教人|手把手|怎么做|入门|攻略|指南|如何.{1,14}(搭|做|配置|创建|使用|起步)/.test(
        s,
      )
    )
      return '步骤教程'
    if (
      /第[一二三]|\b1[、.．)）]|清单|[三四五六七八九十\d]+(条|种|项|个)(技巧|建议|经验|方法|用法|坑|注意|教训)/.test(
        s,
      )
    )
      return '清单'
    if (/公式|框架|方法论| = /.test(s)) return '框架或公式'
    if (/我[说问]|[问答]：/.test(s) && /[?？]/.test(s)) return '问答'
    if (/实战复盘|复盘|开发进度|上线|月报|本周|入账|第.{0,3}天|新版本|更新|迭代|进展/.test(s))
      return '进展汇报'
    if (/推荐|开源|分享.{0,12}(工具|网站|扩展|插件|项目|仓库)|介绍.{0,14}(插件|资源|网站)/.test(s))
      return '单个资源推荐'
    if (p.form === '视频' || /摄影|动画|海报|插画|作品|配图|画作|绘画|成片|宣传片/.test(s))
      return '作品展示'
    if (/发布|推出|宣布|报道|曝光|停止服务/.test(s)) return '新闻转述'
    if (
      /自述|经历|纪实|那年|昨天|今天|朋友|小时候|故事|我为什么|我让|我说|上次|剧组|发烧|从.{1,15}到/.test(
        start,
      )
    )
      return '故事'
    if (
      /认为|讨论|因为|实测|解读|分析|理由|证据|观点|估计|认同|解释|称.{5,}/.test(s) ||
      p.form === '长文' ||
      s.length >= 45
    )
      return '观点加论据'
    return '一句话'
  }
  const opening = /[?？]/.test(start)
    ? '直接提问'
    : /\d/.test(start)
      ? '具体成果开头'
      : /我|朋友|那天/.test(start)
        ? '故事或场景'
        : /教程|教你|如何/.test(start)
          ? '直说要教什么'
          : p.form === '视频'
            ? '展示作品'
            : excerpt
              ? '未识别'
              : '直接抛观点'
  const closing = /评论区|留言/.test(s.slice(-65))
    ? '引导看评论区'
    : /[?？]\s*$/.test(s)
      ? '提问'
      : /收藏|转发|关注/.test(s.slice(-55))
        ? '引导行动'
        : excerpt
          ? '未识别'
          : '没有收尾'
  return { structure: structure(), opening, closing }
}
export function enrich(posts: Post[], at: number) {
  const med = baselines(posts, at)
  return posts
    .map((p) => ({ ...classify(p), ...p, baseline: med.get(p.handle.toLowerCase()) }))
    .sort((a, b) => b.at - a.at || b.id.localeCompare(a.id))
}
export function tags(p: Post, at: number) {
  const n = p.views ?? 0
  const scale =
    n >= 1e8
      ? '亿级'
      : n >= 1e7
        ? '千万级'
        : n >= 1e6
          ? '百万级'
          : n >= 1e5
            ? '十万级'
            : n >= 1e4
              ? '万级'
              : ''
  return [
    scale ? scale + (n >= 1e6 ? ' · 爆款' : '') : '',
    at - p.at < HOUR ? '新帖' : '',
    worthComment(p) ? '值得评论' : '',
  ].filter(Boolean)
}
export const eligibleArticle = (p: Post) =>
  p.form === '长文' &&
  !(p.region === 'overseas' && p.unavailableAt) &&
  (p.region === 'overseas'
    ? (p.bookmarks ?? 0) >= 100 || (p.likes ?? 0) >= 200 || (p.views ?? 0) >= 1e4
    : (p.bookmarks ?? 0) >= 300 ||
      (p.likes ?? 0) >= 3000 ||
      (p.reposts ?? 0) >= 300 ||
      (p.replies ?? 0) >= 300)
export function articleActions(p: Post, posts: Post[], at = p.fetched) {
  const pool = posts.filter(
    (x) =>
      x.form === '长文' &&
      original(x) &&
      inRange(x, at, 90) &&
      (x.region === 'overseas') === (p.region === 'overseas') &&
      x.views != null &&
      !x.sponsored &&
      !x.analysis?.promotional,
  )
  const discussion = (p.replies ?? 0) + (p.quotes ?? 0)
  const reposts = (p.reposts ?? 0) + (p.quotes ?? 0),
    v = Math.max(1, p.views ?? 0)
  const r = (t: Post) => ((t.reposts ?? 0) + (t.quotes ?? 0)) / Math.max(1, t.views ?? 0)
  const pct = (t: Post) => (t.bookmarks ?? 0) / Math.max(1, t.views ?? 0)
  const high = (fn: (q: Post) => number, ratio: number) =>
    pool.filter((t) => fn(t) > fn(p)).length < pool.length * ratio
  return [
    (p.reposts ?? 0) >= 150 || reposts >= 180 || (reposts >= 10 && high(r, 0.3)) ? '值得转发' : '',
    (p.replies ?? 0) >= 150 ||
    (discussion >= 30 && p.likes != null && discussion >= p.likes * 0.12) ||
    ((p.replies ?? 0) >= 15 &&
      ((p.replies ?? 0) + (p.quotes ?? 0)) / v > 0 &&
      high((q) => ((q.replies ?? 0) + (q.quotes ?? 0)) / Math.max(q.views ?? 0, 1), 0.25))
      ? '值得评论'
      : '',
    (p.bookmarks ?? 0) >= 300 ||
    ((p.bookmarks ?? 0) >= 150 && (p.article?.length ?? 0) >= 1200) ||
    ((p.bookmarks ?? 0) >= 50 && high(pct, 0.3))
      ? '值得二创'
      : '',
    p.region === 'overseas' ? '值得翻译' : '',
  ].filter(Boolean)
}
export function quality(p: Post, posts: Post[], at: number) {
  const pool = posts.filter(
    (x) =>
      x.form === '长文' && x.views && x.region !== 'overseas' && inRange(x, at, 90) && at - x.at >= DAY,
  )
  if (!p.views || pool.length < 2) return null
  const projected = at - p.at < DAY
  if (projected) {
    const fraction = ageFraction((at - p.at) / HOUR)
    const extrapolate = (v: number | null) => (v == null ? null : Math.round(v / fraction))
    p = {
      ...p,
      views: extrapolate(p.views),
      likes: extrapolate(p.likes),
      bookmarks: extrapolate(p.bookmarks),
      replies: extrapolate(p.replies),
      quotes: extrapolate(p.quotes),
      reposts: extrapolate(p.reposts),
    }
  }
  const rate = median(pool.map((x) => engagement(x) / x.views!))
  function percentile(fn: (p: Post) => number, rows = pool) {
    return rows.length ? rows.filter((x) => fn(x) < fn(p)).length / rows.length : 0
  }
  const size = percentile((t) => Math.log1p(engagement(t)))
  const efficiency = percentile((t) => (engagement(t) + 2000 * rate) / ((t.views ?? 0) + 2000))
  const valid = pool.filter((x) => x.baseline)
  const rel =
    !p.baseline || valid.length < 2
      ? null
      : percentile((t) => Math.log(Math.min(30, Math.max(0.03, (t.views ?? 0) / t.baseline!))), valid)
  const score = Math.round(
    100 * (rel == null ? 0.55 * size + 0.45 * efficiency : 0.45 * size + 0.35 * efficiency + 0.2 * rel),
  )
  return { size, efficiency, rel, score, projected, count: pool.length }
}
export function channelMatches(p: Post, channel = 'all') {
  switch (channel) {
    case 'image':
    case 'photo':
      return p.form === '图片'
    case 'video':
      return p.form === '视频'
    case 'article':
      return p.form === '长文'
    case 'prompt':
      return /提示词|prompt/i.test(p.text)
    case 'deal':
    case 'free':
      return /免费|羊毛|限免|白嫖/.test(p.text)
    case 'tutorial':
      return /教程|方法|实测|步骤|指南|攻略/.test(p.text)
    case 'dark':
    case 'darkhorse':
      return p.followers != null && p.followers < 1e4 && (p.views ?? 0) >= 1e4
    case 'text':
      return p.form === '纯文字'
    default:
      return true
  }
}
export type RankOpts = {
  window?: string
  sort?: string
  tab?: string
  channel?: string
  structure?: string
  q?: string
  zone?: string
  action?: string
  articles?: boolean
  allContributors?: boolean
  from?: number
  to?: number
}
export function rankPosts(posts: Post[], at: number, o: RankOpts = {}) {
  const surge = o.tab === 'surge',
    sort = o.sort || (surge ? 'surge' : 'views')
  if (surge && posts.filter((p) => measuredSurge(p, at)).length < 20) return []
  const from = o.from ?? at - (windows[o.window ?? ''] ?? (o.articles ? 168 : 24)) * HOUR
  const filtered = posts.filter(
    (p) =>
      original(p) &&
      !(p.hotOnly && p.unavailableAt) &&
      p.at >= from &&
      p.at <= (o.to ?? at) &&
      (!o.q ||
        (p.text + ' ' + p.handle + ' ' + p.name + ' ' + (p.title ?? ''))
          .toLowerCase()
          .includes(o.q.toLowerCase())) &&
      (!o.structure || p.structure === o.structure) &&
      channelMatches(p, o.channel) &&
      (o.articles
        ? p.form === '长文' && (o.zone === 'overseas') === (p.region === 'overseas')
        : p.region !== 'overseas' && isChinese(p.text)) &&
      (!surge || (!p.hotOnly && velocity(p, at) != null)),
  )
  const score = (p: Post) =>
    sort === 'surge'
      ? velocity(p, at)
      : sort === 'mult'
        ? multiple(p, at, false)
        : sort === 'weighted'
          ? engagement(p)
          : sort === 'quality'
            ? quality(p, posts, at)?.score
            : sort === 'time'
              ? p.at
              : p[Object.hasOwn(metrics, sort) ? (sort as Metric) : 'views']
  const candidates =
    o.articles && o.zone === 'overseas'
      ? [...filtered].sort((a, b) => (b.views ?? 0) - (a.views ?? 0)).slice(0, 500)
      : filtered
  const ranked = o.articles
    ? distinctArticles(candidates.filter(eligibleArticle), posts, (p) => quality(p, posts, at)?.score ?? -1)
    : candidates
  const sorted = ranked
    .map((p) => ({ p, n: score(p) ?? -1 }))
    .sort(
      (a, b) =>
        b.n - a.n ||
        (b.p.views ?? 0) - (a.p.views ?? 0) ||
        (o.articles ? (b.p.bookmarks ?? 0) - (a.p.bookmarks ?? 0) : 0) ||
        b.p.id.localeCompare(a.p.id),
    )
    .map((x) => x.p)
  if (!o.articles) return sorted
  const matches = o.action ? sorted.filter((p) => articleActions(p, posts, at).includes(o.action!)) : sorted
  return o.allContributors ? matches : matches.slice(0, o.zone === 'overseas' ? 100 : 50)
}
export const lastSnap = (
  p?: Person,
  key: keyof Omit<Snapshot, 'at' | 'source'> = 'followers',
  at = Infinity,
) => p?.history.findLast((s) => s.at <= at && s[key] != null)
export function observationChanges(person: Person, posts: Post[], from: number, to: number) {
  const readings = person.history.filter((s) => s.at <= to)
  const times = byAuthor(posts, person.handle)
    .filter((p) => p.at <= to && p.type !== '转发')
    .sort((a, b) => a.at - b.at)
  let offset = 0
  const prev: Partial<Record<'followers' | 'following' | 'posts', Snapshot>> = {}
  return readings
    .map((row, index) => {
      const earlier = readings[index - 1]?.at
      let published = 0,
        replies = 0
      while (offset < times.length && times[offset].at <= row.at) {
        const post = times[offset++]
        if (earlier == null || post.at <= earlier) continue
        if (post.type === '回复') replies++
        else published++
      }
      function metric(key: 'followers' | 'following' | 'posts') {
        const previous = prev[key],
          value = row[key]
        if (value == null) return null
        prev[key] = row
        return { value, change: previous ? value - previous[key]! : null, since: previous?.at }
      }
      return {
        at: row.at,
        source: row.source,
        followers: metric('followers'),
        following: metric('following'),
        posts: metric('posts'),
        earlier,
        minutes: earlier ? Math.max(1, Math.round((row.at - earlier) / 60000)) : 0,
        published: earlier ? published : null,
        replies: earlier ? replies : null,
      }
    })
    .filter((r) => r.at >= from)
}
export function dailyGrowth(person: Person, day: string) {
  const recorded = person.dailyFollowers?.[day]
  if (recorded != null) return recorded
  const from = dayAt(day)
  const near = (at: number) =>
    person.history
      .filter((v) => v.followers != null && Math.abs(v.at - at) < 3 * HOUR)
      .sort((a, b) => Math.abs(a.at - at) - Math.abs(b.at - at))[0]
  const before = near(from),
    after = near(from + DAY)
  return before && after ? after.followers! - before.followers! : null
}
export function change(
  person: Person,
  at: number,
  range: number,
  key: keyof Omit<Snapshot, 'at' | 'source'> = 'followers',
) {
  return changePair(person, at, range, key)?.value ?? null
}
export function changePair(
  person: Person,
  at: number,
  range: number,
  key: keyof Omit<Snapshot, 'at' | 'source'> = 'followers',
  fixed = false,
) {
  if (range <= 0) return null
  const end = lastSnap(person, key, at)
  if (!end) return null
  const target = (fixed ? at : end.at) - range
  const error =
    range <= HOUR ? 35 * 60000 : range <= DAY ? 3 * HOUR : range <= 7 * DAY ? 12 * HOUR : 2 * DAY
  if (at - end.at > (!fixed && range <= HOUR ? 2 * HOUR : error)) return null
  let start: Snapshot | undefined
  for (const s of person.history) {
    if (s.at >= end.at || s[key] == null || Math.abs(s.at - target) > error) continue
    if (!start || Math.abs(s.at - target) < Math.abs(start.at - target)) start = s
  }
  if (!start) return null
  return {
    from: start.at,
    to: end.at,
    before: start[key]!,
    after: end[key]!,
    value: end[key]! - start[key]!,
  }
}
export type AccountPost = Pick<
  Post,
  'handle' | 'at' | 'views' | 'replies' | 'followers' | 'baseline' | 'type' | 'hotOnly'
>
export function rankAccounts(
  people: Iterable<Person>,
  posts: Iterable<AccountPost>,
  at: number,
  board = 'posts',
  win = '24h',
  from?: number,
) {
  const range = from == null ? (windows[win] ?? 24) * HOUR : at - from
  const grouped = new Map<
    string,
    { views: number; received: number; times: number[]; viral: number; followers?: number | null }
  >()
  for (const p of posts) {
    if (p.at < at - range || p.at > at || p.hotOnly || (p.type !== '原创' && p.type !== '引用')) continue
    const key = p.handle.toLowerCase()
    let stats = grouped.get(key)
    if (!stats) {
      stats = { views: 0, received: 0, times: [], viral: 0, followers: p.followers }
      grouped.set(key, stats)
    }
    stats.views += p.views ?? 0
    stats.received += p.replies ?? 0
    stats.times.push(p.at)
    if (board === 'viral' && (multiple(p, at) ?? 0) > 2) stats.viral++
  }
  return Array.from(people, (person) => {
    const stats = grouped.get(person.handle.toLowerCase())
    const views = stats?.views ?? 0,
      received = stats?.received ?? 0,
      dates = stats?.times ?? []
    const pair = changePair(person, at, range, 'followers', from != null)
    const growth = pair?.value ?? null
    const total = changePair(person, at, range, 'posts', from != null)
    const sent =
      total == null
        ? null
        : Math.max(0, total.value - dates.filter((t) => t > total.from && t <= total.to).length)
    const value =
      board === 'replies'
        ? sent
        : board === 'received'
          ? received
          : board === 'growth'
            ? growth
            : board === 'total_views'
              ? views
              : board === 'efficiency'
                ? views / (dates.length || 1)
                : board === 'viral'
                  ? (stats?.viral ?? 0)
                  : dates.length
    const profile: Person = { handle: person.handle, name: person.name, avatar: person.avatar, history: [] }
    return {
      person: profile,
      views,
      received,
      growth,
      pair,
      sent,
      value,
      posts: dates.length,
      followers: lastSnap(person, 'followers', at)?.followers ?? stats?.followers ?? null,
    }
  })
    .filter((x) => x.value != null && (board === 'growth' || x.value > 0))
    .sort((a, b) => b.value! - a.value! || b.views - a.views || (b.followers ?? 0) - (a.followers ?? 0))
}
export function dailyWindow(date: string, weekly = false) {
  const day = dayAt(date),
    from = weekly ? dayAt(weekKey(day)) : day,
    to = from + (weekly ? 7 : 1) * DAY - 1
  return { from, to, freeze: to + 1 + 8 * HOUR, key: dateKey(from) }
}
export function dailyPosts(
  posts: Post[],
  at: number,
  date: string,
  weekly = false,
  articles = false,
  channel = 'all',
  measuredAt?: number,
) {
  const { from, to, freeze } = dailyWindow(date, weekly)
  const rows = posts
    .filter((p) => !p.hotOnly && p.at >= from && p.at <= Math.min(at, to))
    .map((p) => atClose(p, measuredAt ?? freeze))
  return rankPosts(rows, at, {
    from,
    to: Math.min(to, at),
    articles,
    channel,
    sort: articles ? 'bookmarks' : 'views',
  }).slice(0, articles ? 50 : 100)
}
function atClose(p: Post, cutoff: number) {
  if (p.fetched <= cutoff) return p
  const sample = p.history.findLast((s) => s.at <= cutoff) ?? p.history[0]
  if (!sample) return p
  const { at, ...values } = sample
  return { ...p, ...values, fetched: at }
}
export function growthLeaders(
  people: Iterable<Person>,
  posts: Iterable<AccountPost>,
  end: number,
  from: number,
  weekly: boolean,
) {
  const rows = rankAccounts(people, posts, end, 'growth', weekly ? '7d' : '24h', from + 8 * HOUR)
  return (weekly ? rows.filter((row) => row.growth != null && row.growth > 0) : rows).slice(0, 100)
}
export function dailyAccounts(
  people: Person[],
  posts: Post[],
  at: number,
  date: string,
  weekly = false,
  growth = false,
  measuredAt?: number,
) {
  const { from, to, freeze } = dailyWindow(date, weekly)
  if (weekly || growth) return growthLeaders(people, posts, Math.min(freeze, at), from, weekly)
  const snapshot = posts
    .filter((p) => p.at >= from && p.at <= to)
    .map((p) => atClose(p, measuredAt ?? freeze))
  return rankAccounts(people, snapshot, Math.min(to, at), 'total_views', '24h', from).slice(0, 100)
}
export function performance(posts: Post[], at: number) {
  const values = posts.map((p) => multiple(p, at)).filter((v): v is number => v != null)
  return {
    median: values.length ? median(values) : null,
    high: values.filter((n) => n >= 2).length,
    above: values.filter((n) => n > 1).length,
    total: values.length,
  }
}

export type Appearance = {
  date: string
  postId: string
  handle: string
  rank: number
  views: number | null
  period: 'day' | 'week'
  reconstructed: boolean
}
export function appearances(
  posts: Post[],
  at: number,
  handle: string,
  period: 'day' | 'week' = 'day',
  editions: Edition[] = [],
  periodRows?: (date: string, weekly: boolean) => Post[],
) {
  const weekly = period === 'week'
  const groups = Object.groupBy(
    posts.filter((p) => p.at <= at && (original(p) || p.relation)),
    (p) => (weekly ? weekKey(p.at) : dateKey(p.at)),
  )
  const matches: Appearance[] = []
  for (const [date, group] of Object.entries(groups)) {
    const freeze = dailyWindow(date, weekly).freeze
    const sealed = editions.find((e) => e.key === date && e.weekly === weekly)
    if (
      sealed?.state === 'missing' ||
      !group?.some((p) => same(p.handle, handle)) ||
      (!sealed && at < freeze)
    )
      continue
    const board = sealed
      ? sealed.posts.all.slice(0, 20).map((id) => {
          const row = group.find((p) => p.id === id)
          return row ? { ...row, ...sealed.values[id] } : undefined
        })
      : dailyPosts(periodRows ? periodRows(date, weekly) : group, at, date, weekly)
    board.slice(0, 20).forEach((p, i) => {
      if (p && same(p.handle, handle))
        matches.push({
          date,
          postId: p.id,
          handle: p.handle,
          rank: i + 1,
          views: p.views,
          period,
          reconstructed: !sealed,
        })
    })
  }
  const ordered = matches.sort((a, b) => b.date.localeCompare(a.date) || a.rank - b.rank)
  const confirmed = ordered.filter((item) => !item.reconstructed)
  const days = [...new Set(confirmed.map((x) => x.date))]
  let longest = 0,
    streak = 0
  for (let i = 0; i < days.length; i++) {
    const gap = weekly ? 7 : 1
    const last = days[i - 1] || ''
    const consecutive =
      i > 0 &&
      (dayAt(last) - dayAt(days[i]) === DAY * gap ||
        (editions.some((e) => e.weekly === weekly && e.key === last) &&
          editions.some((e) => e.weekly === weekly && e.key === days[i]) &&
          !editions.some(
            (e) => e.state !== 'missing' && e.weekly === weekly && e.key > days[i] && e.key < last,
          )))
    streak = consecutive ? streak + 1 : 1
    longest = Math.max(streak, longest)
  }
  return {
    items: ordered,
    count: confirmed.length,
    days: days.length,
    wins: confirmed.filter((r) => r.rank === 1).length,
    longest,
  }
}

export function interactionPeers(posts: Post[], owner: string): [string, number][] {
  const peers = new Map<string, [string, number]>()
  for (const p of posts) {
    if (!same(p.handle, owner) || p.type === '转发') continue
    const targets = new Map<string, string>()
    const add = (handle?: string) => {
      if (handle && /^\w{1,15}$/.test(handle) && !same(handle, owner) && !targets.has(handle.toLowerCase()))
        targets.set(handle.toLowerCase(), handle)
    }
    add(p.quoted?.handle)
    if (p.relation?.type === '回复') add(p.relation.handle)
    for (const h of p.mentions ?? []) add(h)
    for (const m of p.text.matchAll(/(?:^|[^a-zA-Z0-9_])@([a-zA-Z0-9_]{1,15})\b/g)) add(m[1])
    for (const [key, h] of targets) {
      const previous = peers.get(key)
      const weight =
        p.type === '引用' && (!p.quoted || same(h, p.quoted.handle))
          ? 3
          : p.type === '回复' && (!p.relation || same(h, p.relation.handle))
            ? 2
            : 1
      peers.set(key, [previous?.[0] ?? h, (previous?.[1] ?? 0) + weight])
    }
  }
  return [...peers.values()].sort(([a, x], [b, y]) => y - x || a.localeCompare(b))
}
