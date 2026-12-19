import { DAY } from './types.ts'
import type { Post } from './types.ts'
import { original, trackedOriginal, median, multiple, inRange, sum } from './analytics.ts'
const segmenter = new Intl.Segmenter('zh', { granularity: 'word' })
const skipWords = new Set(
  'ai 的 这些 一个 这个 分享 最新 实测 模型 工具 实战 工作 自己 没有 今天 可以 发布 更新 免费 介绍 推荐 报告 视频 原创 发现 作者 功能 相关 内容 创作 技术 推文 图片 话题 文章 体验 使用 教程 什么 如何 关于 测试 https http www com the and to for new with you this from'.split(
    ' ',
  ),
)
const cachedTopics = new WeakMap<Post, string>()
function subject(post: Post) {
  const raw = (post.topic || post.title || post.text)
    .normalize('NFKC')
    .replace(/https?:\/\/\S+|@\w+/g, ' ')
    .trim()
  const hash = raw.match(/[#＃]([\p{L}\p{N}_]{2,32})/u)
  if (hash && !skipWords.has(hash[1].toLowerCase())) return '#' + hash[1].toLowerCase()
  // Keep compound names and version numbers together. A product label must actually occur in the post.
  const product = raw.match(
    /\b(?:Claude\s*(?:Code|Opus|Sonnet)|Gemini\s*(?:Agent|Notebook)|Muse\s*Video|ChatGPT|GPT|DeepSeek|Claude|Gemini|Codex|Grok|OpenAI|Kling|Sora|NotebookLM|Midjourney|Antigravity|Qwen)(?:[ -]?\d+(?:\.\d+)?)?/i,
  )?.[0]
  if (product) {
    const stem = product.replace(/[\s-]/g, '').toLowerCase()
    const key = stem.replace(/[0-9.]+$/, '')
    const suffix = stem.slice(key.length)
    const title: Record<string, string> = {
      claudecode: 'Claude Code',
      claudeopus: 'Claude Opus',
      claudesonnet: 'Claude Sonnet',
      geminiagent: 'Gemini Agent',
      gemininotebook: 'Gemini Notebook',
      musevideo: 'Muse Video',
      gpt: 'GPT',
      chatgpt: 'ChatGPT',
      openai: 'OpenAI',
      deepseek: 'DeepSeek',
      notebooklm: 'NotebookLM',
    }
    return (
      (title[key] || key[0].toUpperCase() + key.slice(1)) +
      (suffix ? (key === 'gpt' ? '-' : ' ') + suffix : '')
    )
  }
  const entities = raw.match(/[a-z][a-z0-9.+-]{2,27}/gi) || []
  const choice = entities.find((name) => !skipWords.has(name.toLowerCase()))
  if (choice) return choice.slice(0, 1).toUpperCase() + choice.slice(1).toLowerCase()
  if (post.topic && post.topic.length <= 18 && !skipWords.has(post.topic.toLowerCase())) return post.topic
  const tokens = [...segmenter.segment(raw.slice(0, 140))].filter(
    (x) =>
      x.isWordLike &&
      x.segment.length >= 2 &&
      !skipWords.has(x.segment.toLowerCase()) &&
      !/^\d+$/.test(x.segment),
  )
  return (
    tokens
      .slice(0, 2)
      .map((x) => x.segment)
      .join('') ||
    post.structure ||
    post.form
  )
}
export function topicOf(p: Post) {
  if (p.analysis) return p.analysis.subject
  const cached = cachedTopics.get(p)
  if (cached) return cached
  const name = subject(p)
  cachedTopics.set(p, name)
  return name
}
// Rolling day buckets use the same cutoff as the comparisons, not the local calendar.
export function coverage(posts: Post[], at: number, days = 7) {
  const buckets = Array.from({ length: days * 2 }, () => new Set<string>())
  const authors = [new Set<string>(), new Set<string>()],
    counts = [0, 0]
  for (const p of posts) {
    if (!trackedOriginal(p)) continue
    const age = Math.floor((at - p.at) / DAY)
    if (age < 0 || age >= buckets.length) continue
    const index = age < days ? 0 : 1,
      handle = p.handle.toLowerCase()
    counts[index]++
    authors[index].add(handle)
    buckets[age].add(handle)
  }
  const period = (i: number) => ({
    count: counts[i],
    authors: authors[i].size,
    observed: buckets.slice(i * days, (i + 1) * days).filter((b) => b.size >= 2).length,
  })
  const current = period(0),
    previous = period(1)
  return { days, current, previous, comparable: current.observed === days && previous.observed === days }
}

export function promotional(p: Post) {
  if (p.analysis) return p.analysis.promotional
  return (
    p.sponsored === true ||
    /(?:^|\s)#(?:ad|sponsored)\b|广告合作|付费推广|赞助内容|使用我的邀请码|输入我的优惠码|扫码.{0,4}(入群|领取)/i.test(
      [p.text, p.title].join(' '),
    )
  )
}
export function examplesByAuthor(rows: Post[], limit = 3) {
  const seen = new Set<string>()
  return rows
    .filter((p) => {
      const key = p.handle.toLowerCase()
      if (seen.has(key)) return false
      seen.add(key)
      return true
    })
    .slice(0, limit)
}
export type PatternPoint = Pick<Post, 'handle' | 'at' | 'fetched' | 'views' | 'baseline' | Axis>
export function aboveBaseline(p: PatternPoint) {
  return (multiple(p, p.fetched, false) ?? 0) > 1
}
function periodScore<T extends PatternPoint>(rows: T[]) {
  const comparable = rows.filter((p) => p.baseline && p.views != null)
  const wins = comparable.filter(aboveBaseline)
  return {
    measured: comparable.length,
    winners: wins.length,
    win: comparable.length ? (100 * wins.length) / comparable.length : null,
    wins,
  }
}
export function topics(posts: Post[], at: number, days = 7) {
  const pool = posts.filter((p) => trackedOriginal(p) && p.at <= at)
  const active = new Set(pool.filter((p) => inRange(p, at, days)).map((p) => p.handle.toLowerCase())).size
  const groups = Object.groupBy(pool, topicOf)
  const { comparable } = coverage(pool, at, days)
  return Object.entries(groups)
    .flatMap(([name, list]) => {
      const all = list!
      if (all.length < 2 || new Set(all.map((p) => p.handle.toLowerCase())).size < 2) return []
      const rows = all
        .filter((p) => inRange(p, at, days))
        .sort((a, b) => (b.views ?? 0) - (a.views ?? 0) || b.at - a.at)
      if (!rows.length) return []
      const old = all.filter((p) => p.at <= at - days * DAY && inRange(p, at, days * 2))
      const activeRows = rows.filter((p) => !promotional(p))
      const authors = new Set(activeRows.map((p) => p.handle.toLowerCase())).size
      const priorAuthors = new Set(old.filter((p) => !promotional(p)).map((p) => p.handle.toLowerCase()))
        .size
      const earliest = all.reduce((first, p) => (p.at < first.at ? p : first), all[0])
      const share = authors / Math.max(1, active)
      const promotion = (rows.length - activeRows.length) / rows.length
      const style = Object.entries(
        Object.groupBy(
          activeRows.filter((p) => p.structure && p.structure !== '未识别'),
          (p) => p.structure!,
        ),
      )
        .flatMap(([name, items]) => {
          const { winners, measured } = periodScore(items!)
          return measured >= 4 && winners > measured / 2 ? [{ name, winners, measured }] : []
        })
        .sort((a, b) => b.winners - a.winners || b.winners / b.measured - a.winners / a.measured)[0]
      return [
        {
          name,
          id: encodeURIComponent(name),
          rows,
          authors,
          latest: rows.reduce((t, p) => Math.max(t, p.at), 0),
          first: earliest.at,
          starter: earliest.handle,
          active,
          share,
          promotion,
          style,
          count: rows.length,
          views: sum(rows, (p) => p.views),
          previous: old.length,
          delta: rows.length - old.length,
          priorAuthors,
          growth: authors - priorAuthors,
          rising: comparable && authors >= 3 && authors > priorAuthors && rows.length > old.length,
        },
      ]
    })
    .sort((a, b) => b.authors - a.authors || b.count - a.count || b.views - a.views)
}
export const trendingTopics = (posts: Post[], at: number, days = 7) =>
  topics(posts, at, days).filter((t) => t.authors >= 5)

export type Axis = 'form' | 'structure' | 'opening' | 'closing' | 'type' | 'topic'
const axisName = (p: Post, axis: Axis) => (axis === 'topic' ? topicOf(p) : p[axis] || '未识别')
export function patternStats(posts: Post[], at: number, axis: Axis) {
  const rows = posts.filter((p) => original(p) && inRange(p, at, 14) && !promotional(p))
  return groupedPatterns(rows, at, (p) => axisName(p, axis))
}
export function groupedPatterns<T extends PatternPoint>(rows: T[], at: number, group: (p: T) => string) {
  return Object.entries(Object.groupBy(rows, group))
    .map(([name, list]) => {
      const current = list!.filter((p) => p.at > at - 7 * DAY)
      const previous = list!.filter((p) => p.at <= at - 7 * DAY)
      const a = periodScore(current),
        b = periodScore(previous)
      return {
        name,
        count: current.length,
        previous: previous.length,
        delta: current.length - previous.length,
        authors: new Set(current.map((p) => p.handle.toLowerCase())).size,
        winners: a.winners,
        measured: a.measured,
        win: a.win == null ? null : Math.round(a.win),
        priorWins: b.winners,
        priorMeasured: b.measured,
        rateChange: a.win == null || b.win == null ? null : Math.round((a.win - b.win) * 10) / 10,
        median: median(current.flatMap((p) => (p.views == null ? [] : [p.views]))),
        rows: current.sort(
          (x, y) => Number(aboveBaseline(y)) - Number(aboveBaseline(x)) || (y.views ?? 0) - (x.views ?? 0),
        ),
      }
    })
    .filter((x) => x.count > 0)
    .sort((a, b) => b.winners - a.winners || b.count - a.count || b.authors - a.authors)
}
export function personalDistribution(posts: Post[], at: number, axis: Axis) {
  const pool = posts.filter(
    (p) => original(p) && p.views != null && at - p.at >= DAY && at - p.at <= 30 * DAY,
  )
  const values = pool.map((p) => p.views!).sort((a, b) => a - b)
  const valid = pool.length >= 10
  const threshold = values[Math.ceil(0.75 * values.length) - 1]
  const baseline = Math.max(200, median(values))
  const hit = (items: Post[]) => items.filter((p) => p.views! > threshold).length / items.length
  const average = valid ? hit(pool) : null
  const rows = Object.entries(Object.groupBy(pool, (p) => axisName(p, axis)))
    .map(([name, list]) => {
      const items = list!,
        rate = valid ? hit(items) : null
      return {
        name,
        count: items.length,
        share: items.length / pool.length,
        rate,
        relative: average == null || rate == null ? null : rate - average,
        multiple: valid ? median(items.map((p) => p.views! / baseline)) : null,
      }
    })
    .sort((a, b) => b.count - a.count)
  return { average, total: pool.length, rows }
}

// All labels in a data revision share the same per-author 75th percentile.
export function matchedSample(posts: PatternPoint[], at: number) {
  const rows = posts.filter((p) => original(p) && inRange(p, at, 30) && at - p.at >= DAY && p.views != null)
  const buckets = Object.values(Object.groupBy(rows, (p) => p.handle.toLowerCase()))
  return buckets.flatMap((list) => {
    if (!list || list.length < 10) return []
    const values = list.map((p) => p.views!).sort((a, b) => a - b)
    const threshold = values[Math.ceil(0.75 * values.length) - 1]
    const wins = values.filter((x) => x > threshold).length
    return [{ list, threshold, wins }]
  })
}
// Weighted within-author difference. Authors, not posts, are resampled.
export function matchedEffect(
  sample: ReturnType<typeof matchedSample>,
  axis: Axis,
  value: string,
  iterations = 2000,
) {
  const effects: { weight: number; effect: number }[] = []
  for (const { list, threshold, wins } of sample) {
    let used = 0,
      hits = 0
    for (const p of list)
      if (p[axis] === value) {
        used++
        if (p.views! > threshold) hits++
      }
    const rest = list.length - used
    if (Math.min(used, rest) < 3) continue
    effects.push({ weight: (used * rest) / list.length, effect: hits / used - (wins - hits) / rest })
  }
  const n = effects.length
  if (!n) return { n, diff: null, low: null, high: null }
  const diff = sum(effects, (e) => e.weight * e.effect) / sum(effects, (e) => e.weight)
  if (n < 10) return { n, diff, low: null, high: null }
  const draws: number[] = []
  let seed = 117
  for (let i = 0; i < iterations; i++) {
    let total = 0,
      weights = 0
    for (let j = 0; j < n; j++) {
      seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
      const e = effects[Math.floor((seed / 4294967296) * n)]
      total += e.weight * e.effect
      weights += e.weight
    }
    draws.push(total / weights)
  }
  draws.sort((a, b) => a - b)
  return {
    n,
    diff,
    low: draws[Math.floor(iterations * 0.025)],
    high: draws[Math.floor(iterations * 0.975)],
  }
}
const relatedTerms = new WeakMap<Post, string[]>()
export function relatedWords(s: string) {
  return [
    ...new Set(
      [...segmenter.segment(s.toLowerCase())]
        .filter((x) => x.isWordLike && x.segment.length >= 2)
        .map((x) => x.segment),
    ),
  ]
}
export function related(posts: Post[], text: string) {
  const q = new Set(relatedWords(text))
  return posts
    .map((p) => {
      let terms = relatedTerms.get(p)
      if (!terms) {
        terms = relatedWords([p.text, p.title, p.topic].join(' '))
        relatedTerms.set(p, terms)
      }
      return { p, hits: terms.filter((w) => q.has(w)).length }
    })
    .filter((x) => x.hits > 0)
    .sort((a, b) => b.hits - a.hits)
    .map((x) => x.p)
}
