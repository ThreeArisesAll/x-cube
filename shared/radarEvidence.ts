import { aiSubject } from './audience.ts'
import { channelMatches, multiple } from './analytics.ts'
import { examplesByAuthor, matchedEffect, promotional, topicOf } from './radar.ts'
import type { Axis, PatternPoint, matchedSample } from './radar.ts'
import type { Post } from './types.ts'

type Sample = ReturnType<typeof matchedSample>
type Effect = ReturnType<typeof matchedEffect>
type Label = Exclude<Axis, 'topic'>

// Keep each author's hit threshold fixed when changing the population.
export function restrictAuthors(sample: Sample, accept: (p: PatternPoint) => boolean): Sample {
  return sample.flatMap(({ list, threshold }) => {
    const rows = list.filter(accept)
    return rows.length >= 6
      ? [{ list: rows, threshold, wins: rows.filter((p) => p.views! > threshold).length }]
      : []
  })
}
function direction(s: Effect) {
  return s.n < 10 ? 0 : s.low != null && s.low > 0 ? 1 : s.high != null && s.high < 0 ? -1 : 0
}
const unreliable = new Set([
  '框架或公式',
  '步骤教程',
  '选项式提问',
  '收藏转发引导',
  '私信或加群引导',
  '未识别',
])
export function evidenceTier(axis: Label, name: string, full: Effect, focused: Effect, small: Effect) {
  const a = direction(full),
    b = direction(focused)
  const consistent = !!b && b === a
  const suppressed = axis === 'opening' || unreliable.has(name) || (axis === 'type' && name === '原创')
  const tier = suppressed
    ? '仅统计'
    : consistent && focused.n >= 30
      ? b > 0
        ? '多用'
        : '少用'
      : a || b
        ? '先看看'
        : '证据不足'
  return { tier, smallConfirmed: !suppressed && consistent && direction(small) === b }
}
export function radarReference(p: Post) {
  return (
    aiSubject(p) &&
    !promotional(p) &&
    !channelMatches(p, 'deal') &&
    !!p.baseline &&
    (p.views ?? 0) >= 1000 &&
    !/擦边|成人内容|成人视频|#NSFW/i.test(p.text)
  )
}
export function topicExamples(posts: Post[], at: number) {
  return examplesByAuthor(
    posts
      .filter(radarReference)
      .sort(
        (a, b) =>
          (multiple(b, at, false) ?? 0) - (multiple(a, at, false) ?? 0) || (b.views ?? 0) - (a.views ?? 0),
      ),
  )
}

// Repeated exposure from many independent authors can make one launch dominate examples.
// Only treat specific, non-major product names as a campaign signal.
export function concentrated(rows: Post[], at: number) {
  const seen = new Map<string, Set<string>>()
  for (const p of rows) {
    if ((multiple(p, at, false) ?? 0) < 3) continue
    const name = topicOf(p)
    if (
      !/^#?[a-z][a-z0-9-]{2,25}$/i.test(name) ||
      /^#?(?:AI|ChatGPT|Codex|OpenAI|Claude|Anthropic|Grok|GPT|Gemini|Google|DeepSeek|Microsoft|Midjourney|Qwen|Meta|Apple|Sora|Nvidia|Tencent|ByteDance)\d*$/i.test(
        name,
      )
    )
      continue
    const authors = seen.get(name) ?? new Set<string>()
    authors.add(p.handle.toLowerCase())
    seen.set(name, authors)
  }
  return new Set([...seen].filter(([, set]) => set.size >= 8).map(([name]) => name))
}
export function cardExamples(
  rows: Post[],
  at: number,
  axis: Label,
  name: string,
  blocked: Set<string>,
  used: Set<string>,
) {
  const score = (p: Post) => {
    const n = multiple(p, at, false) ?? 0
    return (
      Number(n >= 3 && n <= 20) * 4 +
      Number(p.structure !== '一句话' && p.type !== '引用' && p.form !== '纯文字') * 2
    )
  }
  const eligible = rows.filter(
    (p) =>
      p[axis] === name &&
      !used.has(p.id) &&
      !blocked.has(topicOf(p)) &&
      (name !== '清单' || /(?:^|\s)(?:\d+[.、)）]|[①-⑨]|[一二三四五六七八九]、)/mu.test(p.text)) &&
      (name !== '引导看评论区' || p.text.includes('评论区')),
  )
  const picked = examplesByAuthor(
    eligible.sort((a, b) => score(b) - score(a) || (b.views ?? 0) - (a.views ?? 0)),
  )
  for (const p of picked) used.add(p.id)
  return picked.map((p) => ({
    id: p.id,
    handle: p.handle,
    views: p.views!,
    ratio: multiple(p, at, false)!,
  }))
}
