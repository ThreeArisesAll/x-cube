import type { Post } from './types.ts'
import type { CollectionRun } from './collection.ts'
import { DAY, HOUR } from './types.ts'
import { original } from './analytics.ts'
export type Policy = {
  mode: 'expanded' | 'auto' | 'list'
  ai: string[]
  general: string[]
  excluded: string[]
}
export type IndexHit = { id: string; observed: number; likes: number; terms: number }
export type RankingScope = 'all' | 'ai' | 'expanded' | 'likes' | 'indexed'
// Only classify authors, never boost a post's score. Explicit lists can replace this local estimate.
const ai =
  /\b(?:AI|LLM|GPT|ChatGPT|Grok|Claude|Gemini|Codex|OpenAI|Anthropic|Midjourney|AIGC|DeepSeek|Cursor|Agents?|Skills?|Prompt|Sora|OpenClaw|Ollama|Copilot|ComfyUI|ChatBot)\b|大模型|智能体|人工智能|提示词|生成式|豆包|即梦|可灵|通义|算力/i
const general =
  /\b(?:Vercel|BTC|ETH|USDT|Binance|Web3|Solana|Crypto|BTCUSD|TSLA|NVIDIA)\b|编程|代码|开源|大厂|程序员|开发者|谷歌|微软|字节跳动|科技|量化|英伟达|美股|加密货币|比特币|以太坊/i
const categories = new WeakMap<Post, number>()
function category(p: Post) {
  let n = categories.get(p)
  if (n === undefined) {
    const content = p.text + ' ' + (p.title || '')
    n = ai.test(content) ? 2 : general.test(content) ? 1 : 0
    categories.set(p, n)
  }
  return n
}
export function aiSubject(p: Post) {
  return category(p) === 2
}
export function buildAudience(
  config: Policy,
  posts: Iterable<Post>,
  receipts: CollectionRun[],
  registered: string[],
  at: number,
  directory: ReadonlyMap<string, { track: string | null; at: number }> = new Map(),
  readFull?: (id: string) => Post | undefined,
  index: ReadonlyMap<string, IndexHit> = new Map(),
) {
  const core = new Set(config.ai),
    tracked = new Set([...registered.map((h) => h.toLowerCase()), ...config.general, ...core])
  const blocked = new Set(config.excluded)
  const first = new Map<string, number>()
  const lastHit = new Map<string, number>()
  const verified = new Map<string, Set<number>>()
  const hot = new Set<string>(),
    directlyFound = new Set<string>()
  for (const run of receipts) {
    if (
      !run.finished ||
      run.finished > at ||
      run.finished < at - 7 * DAY ||
      !run.calls ||
      !['partial', 'complete'].includes(run.status)
    )
      continue
    if (run.kind === 'hot')
      for (const id of run.postIds) {
        const measured = run.searchReadings?.[id] ?? run.started ?? run.finished
        if (measured > run.finished || measured < run.started) continue
        hot.add(id)
        if (run.searchReadings?.[id] === measured) {
          const times = verified.get(id) ?? new Set<number>()
          times.add(measured)
          verified.set(id, times)
        }
        lastHit.set(id, Math.max(lastHit.get(id) ?? 0, measured))
        first.set(id, Math.min(first.get(id) ?? Infinity, measured))
      }
    if (run.kind === 'recent' || run.kind === 'archive') for (const id of run.postIds) directlyFound.add(id)
  }
  const prior = new Set<string>()
  const weakDirectory = new Set<string>()
  if (config.mode === 'auto') {
    const counts = new Map<
      string,
      { total: number; tech: number; ai: number; video: number; linked: boolean }
    >()
    for (const p of posts) {
      if (
        !original(p) ||
        p.at > at ||
        p.at < at - 7 * DAY ||
        p.hotOnly ||
        p.unavailableAt ||
        p.region === 'overseas' ||
        !['FxEmbed', 'X Search'].includes(p.source)
      )
        continue
      const h = p.handle.toLowerCase()
      if (directlyFound.has(p.id)) tracked.add(h)
      const c = counts.get(h) ?? { total: 0, tech: 0, ai: 0, video: 0, linked: false }
      const code = category(p)
      c.total++
      if (p.form === '视频') c.video++
      if (p.type === '引用' || p.mentions?.length) c.linked = true
      if (code) c.tech++
      if (code === 2) c.ai++
      counts.set(h, c)
    }
    const onlyGeneral = new Set(config.general)
    for (const [h, c] of counts) {
      // A directory alone can include disconnected video aggregation feeds.
      // This hypothesis applies only to the experimental public index.
      if (c.total >= 10 && c.video * 2 >= c.total && !c.linked) weakDirectory.add(h)
      if (c.tech >= 2 && c.tech * 2 >= c.total) tracked.add(h)
      if (c.ai >= 2 && c.ai * 2 >= c.total && !onlyGeneral.has(h)) core.add(h)
    }
  }
  for (const h of tracked) prior.add(h)
  if (config.mode === 'auto')
    for (const [handle, record] of directory) {
      if (record.at <= at && record.at >= at - 7 * DAY) tracked.add(handle.toLowerCase())
    }
  for (const h of blocked) {
    prior.delete(h)
    core.delete(h)
    tracked.delete(h)
  }
  const corroborated = (h: string) => prior.has(h) || (tracked.has(h) && !weakDirectory.has(h))
  const member = (handle: string, scope: RankingScope = 'all') => {
    const h = handle.toLowerCase()
    return (
      !blocked.has(h) &&
      (scope === 'expanded' ||
        config.mode === 'expanded' ||
        (scope === 'indexed'
          ? corroborated(h)
          : (scope === 'ai' ? core : scope === 'likes' ? prior : tracked).has(h)))
    )
  }
  function select(
    posts: Post[],
    scope: RankingScope,
    includeHot: boolean,
    trial?: 'roster' | 'text' | 'clock',
  ) {
    const experiment = scope === 'indexed' && config.mode === 'auto'
    const admission =
      experiment && trial !== 'text' && trial !== 'clock' ? 'indexed' : scope === 'indexed' ? 'all' : scope
    if (scope === 'expanded') return blocked.size ? posts.filter((p) => member(p.handle, scope)) : posts
    if (config.mode === 'expanded' && !blocked.size) return posts
    const matches: Post[] = []
    for (const p of posts) {
      if (member(p.handle, admission)) {
        if (!p.hotOnly) matches.push(p)
        else if (includeHot && !p.unavailableAt && hot.has(p.id)) matches.push(p)
      } else if (includeHot && scope !== 'ai' && !p.unavailableAt && !blocked.has(p.handle.toLowerCase())) {
        const discovered =
          scope === 'likes' && config.mode === 'auto' && p.source === 'FxEmbed' && (p.likes ?? 0) >= 1000
        const match = experiment && trial !== 'roster' && trial !== 'clock' ? index.get(p.id) : undefined
        if (
          !hot.has(p.id) &&
          match &&
          match.observed <= at &&
          match.likes >= 1000 &&
          p.source === 'FxEmbed'
        ) {
          const row = hotReading(readFull?.(p.id) ?? p, match.observed, at, true)
          if (row) matches.push(row)
          continue
        }
        if (!hot.has(p.id) && !discovered) continue
        if (!hot.has(p.id) || scope === 'likes') matches.push(p.hotOnly ? p : { ...p, hotOnly: true })
        else {
          const full = readFull?.(p.id) ?? p
          const align = experiment && (!trial || trial === 'clock')
          const reading = hotReading(full, first.get(p.id)!, at, align, lastHit.get(p.id))
          if (reading) matches.push(reading)
        }
      }
    }
    return matches
  }
  function role(handle: string) {
    if (blocked.has(handle.toLowerCase())) return 'excluded' as const
    if (config.mode === 'expanded') return 'expanded' as const
    if (member(handle, 'ai')) return 'ai' as const
    return member(handle) ? ('all' as const) : ('discovery' as const)
  }
  function reason(p: Post, scope: RankingScope = 'all') {
    if (scope === 'expanded' || config.mode === 'expanded') return 'expanded' as const
    if (scope === 'indexed' && p.hotOnly && !hot.has(p.id) && index.has(p.id)) return 'index' as const
    if (p.hotOnly) return hot.has(p.id) ? ('search' as const) : ('likes' as const)
    return prior.has(p.handle.toLowerCase()) ? ('tracked' as const) : ('directory' as const)
  }
  return {
    member,
    select,
    role,
    hot,
    core,
    tracked,
    directory,
    first,
    lastHit,
    searchReading: (p: Post) => verified.get(p.id)?.has(p.history.at(-1)?.at ?? p.fetched) ?? false,
    index,
    reason,
    mode: config.mode,
  }
}

// Keep the expanding discovery feed independent of the six-hour hot-search series.
// A confirmed roster author always uses the latest available reading instead.
export function hotReading(
  p: Post,
  first: number,
  at: number,
  fixed = false,
  latest = first,
): Post | undefined {
  const stop = Math.min(at, p.at + 3 * DAY)
  let chosen: Post['history'][number] | undefined
  for (const observation of p.history) {
    if (observation.at < first || observation.at > stop) continue
    if (observation.source !== 'FxEmbed' && observation.source !== 'X Search') continue
    if (
      !chosen ||
      (fixed
        ? Math.floor((observation.at - first) / (6 * HOUR)) > Math.floor((chosen.at - first) / (6 * HOUR))
        : observation.at - chosen.at >= 6 * HOUR)
    )
      chosen = observation
  }
  if (fixed && latest > first && latest <= stop && (chosen?.at ?? 0) < latest) {
    const newer = p.history.find(
      (h) => h.at >= latest && h.at <= stop && (h.source === 'FxEmbed' || h.source === 'X Search'),
    )
    if (newer) chosen = newer
  }
  if (!chosen)
    return p.fetched >= first && p.fetched <= stop && ['FxEmbed', 'X Search'].includes(p.source)
      ? { ...p, hotOnly: true }
      : undefined
  if (chosen.at === p.fetched && p.history.at(-1)?.at === p.fetched) return { ...p, hotOnly: true }
  const cutoff = chosen.at
  const result: Post = {
    ...p,
    hotOnly: true,
    source: chosen.source!,
    fetched: cutoff,
    views: chosen.views,
    likes: chosen.likes ?? null,
    bookmarks: chosen.bookmarks ?? null,
    replies: chosen.replies ?? null,
    reposts: chosen.reposts ?? null,
    quotes: chosen.quotes ?? null,
    history: p.history.filter((s) => s.at <= cutoff),
  }
  if ((p.articleReadAt ?? 0) > cutoff) {
    delete result.article
    delete result.articleReadAt
  }
  return result
}
