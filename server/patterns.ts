import { z } from 'zod'
import { baselines, classify, inRange, trackedOriginal } from '../shared/analytics.ts'
import { promotional } from '../shared/radar.ts'
import { formulas } from '../shared/formulas.ts'
import type { Post, FormulaCopy } from '../shared/types.ts'
import { openings, structures, formOptions } from '../shared/types.ts'
import { grok } from './grok.ts'
export type PatternSource = { id: string; shape: string; examples: { id: string; text: string }[] }
export function patternSources(
  pool: Iterable<Post>,
  at: number,
  member?: (handle: string) => boolean,
): PatternSource[] {
  const candidates: Post[] = []
  // Only public readings enter the baseline. Live pattern selection depends on
  // winning examples in the last two weeks, never on their observation histories.
  function* readings() {
    for (const p of pool) {
      if (member && !member(p.handle)) continue
      if (p.source !== 'X Search' && p.source !== 'FxEmbed') continue
      if (inRange(p, at, 14) && trackedOriginal(p) && (p.views ?? 0) > 200 && !promotional(p)) {
        const row = { ...classify(p), ...p }
        if (row.structure !== '未识别' && row.opening !== '未识别') {
          candidates.push({ ...row, text: p.text.slice(0, 110), history: [], article: undefined })
        }
      }
      yield p
    }
  }
  const medians = baselines(readings(), at)
  const winning = candidates
    .filter((p) => {
      p.baseline = medians.get(p.handle.toLowerCase())
      return p.baseline && p.views != null && p.views > p.baseline
    })
    .sort((a, b) => b.at - a.at || b.id.localeCompare(a.id))
  return formulas(winning, at)
    .filter((f) => f.live && f.examples.length >= 2)
    .map((f) => ({
      id: f.id,
      shape: f.name,
      examples: f.examples.map((p) => ({ id: p.id, text: p.text.slice(0, 110) })),
    }))
}
const phrase = z
  .string()
  .trim()
  .min(2)
  .max(120)
  .refine((s) => !/(?:https?:|@\\w|<|\\d+%)/i.test(s))
const outputShape = z.tuple([
  z.number().int().nonnegative(),
  phrase,
  phrase,
  z.array(phrase).min(3).max(6),
  z.string().trim().min(15).max(400),
])
export function parsePatterns(raw: string, source: PatternSource[], time: number) {
  const content = raw
    .trim()
    .replace(/^\x60{3}(?:json)?\s*/i, '')
    .replace(/\s*\x60{3}$/, '')
  const rows = z.array(z.unknown()).parse(JSON.parse(content))
  const result: FormulaCopy[] = []
  const used = new Set<number>()
  for (const candidate of rows) {
    const parsed = outputShape.safeParse(candidate)
    if (!parsed.success) continue
    const [index, name, opening, steps, template] = parsed.data
    const input = source[index]
    if (
      !input ||
      used.has(index) ||
      name.length > 26 ||
      /(?:https?:|@\w|<|\d+%)/i.test(template) ||
      (template.match(/〔[^〕\n]{1,28}〕/g)?.length ?? 0) < 2
    )
      continue
    used.add(index)
    result.push({
      id: input.id,
      name,
      opening,
      flow: steps.join('→'),
      template,
      at: time,
      postIds: input.examples.map((p) => p.id),
    })
  }
  if (!result.length) throw Error('本轮未取得可核对的公式模板，原来的写法与证据不变。')
  return result
}
// The writing assistant needs structure, not original posts, user names or URLs.
export function patternPrompt(source: PatternSource[]) {
  const groups = source.map((group, index) => {
    const labels = group.shape.split(' · ')
    if (
      labels.length !== 3 ||
      !openings.includes(labels[0]) ||
      !structures.includes(labels[1]) ||
      !formOptions.some((f) => f === labels[2])
    )
      throw Error('未识别的写法标签，未发送提炼请求。')
    const samples = group.examples.map(({ text }) => text.replace(/https?:\/\/\S+|@\w+/gi, '').trim())
    const marks = [
      samples.length,
      samples.filter((s) => /[?？]/.test(s)).length,
      samples.filter((s) => /\d/.test(s)).length,
      samples.filter((s) => /\n/.test(s)).length,
      samples.filter((s) => /(?:^|\n)\s*(?:[-•①②③④]|\d+[.)、．])/.test(s)).length,
      samples.filter((s) => /之前|现在|但|曾经|不如|对比|分别|相比|比较/.test(s)).length,
    ]
    return [index, labels, marks]
  })
  return (
    '为中文 X 写作工作台设计可套用的原创模板。每组输入是 [编号,[开头,结构,格式],[独立作者数,有问句数,有数字数,换行数,列举数,对比数]]。统计来自每篇公开样本开头至多 110 字。用标签及反复出现的特征指导创作，不能据此推断实际话题、事实和效果。每组给一个不同的模板。仅输出合法 JSON 数组，内部每项为 [编号整数,"6至14字写法名","具体开头建议",["第一步","第二步","第三步"],"三行左右的填空稿，至少两个〔具体占位符〕"]。请用自然简体中文，保留编号，禁止输出账号、网址、虚构经历或数据。输入 ' +
    JSON.stringify(groups)
  )
}
export async function draftPatterns(source: PatternSource[]) {
  const r = await grok('draft', patternPrompt(source))
  const drafts = parsePatterns(r.result, source, Date.now())
  return { drafts, used: r.used_percent, reset: Date.parse(r.reset) }
}
