import twitter from 'twitter-text'
import type { Draft } from './types.ts'
export type Section = { text: string; images: string[]; video?: string }
export const perPost = 280
export const asSections = (d: Draft): Section[] => d.parts || [{ text: d.text, images: [] }]
export const bodyOf = (parts: Section[]) =>
  parts
    .map((p) => p.text.trim())
    .join('\n\n')
    .trim()
const graphemes = new Intl.Segmenter('zh', { granularity: 'grapheme' })
// twitter-text 3 predates several ZWJ sequences. Count a modern emoji cluster as one
// known emoji without changing the author's original code points.
export function postLength(value: string) {
  return twitter.parseTweet(value.normalize('NFC').replace(/\p{RGI_Emoji}/gv, '🙂')).weightedLength
}
function tokens(value: string) {
  const result: { s: string; n: number }[] = []
  function append(s: string) {
    for (const { segment } of graphemes.segment(s)) {
      const code = segment.charCodeAt(0)
      result.push({
        s: segment,
        n:
          segment.length === 1
            ? code <= 4351 ||
              (code >= 8192 && code <= 8205) ||
              (code >= 8208 && code <= 8223) ||
              (code >= 8242 && code <= 8247)
              ? 1
              : 2
            : postLength(segment),
      })
    }
  }
  let i = 0
  for (const {
    indices: [start, end],
  } of twitter.extractUrlsWithIndices(value)) {
    append(value.slice(i, start))
    result.push({ s: value.slice(start, end), n: 23 })
    i = end
  }
  append(value.slice(i))
  return result
}
export function splitText(value: string, limit = perPost) {
  const units = tokens(value.trim())
  const parts: string[] = []
  let start = 0
  while (start < units.length) {
    let length = 0,
      end = start,
      stop = 0,
      soft = 0
    while (end < units.length && length + units[end].n <= limit) {
      const { s, n } = units[end++]
      length += n
      if (length >= limit * 0.5 && /[。？！!?\n；;]$/.test(s)) stop = end
      if (length >= limit * 0.65 && /[\s，,、]$/.test(s)) soft = end
    }
    if (end < units.length) end = stop || soft || end
    if (end <= start) throw Error('单个字符或链接超过单条上限')
    const join = () =>
      units
        .slice(start, end)
        .map((u) => u.s)
        .join('')
        .trim()
    let chunk = join()
    while (postLength(chunk) > limit && end > start + 1) {
      end--
      chunk = join()
    }
    if (chunk) parts.push(chunk)
    start = end
  }
  return parts
}
export function splitSections(sections: Section[]) {
  return sections.flatMap((s) => {
    const split = splitText(s.text)
    return split.length
      ? split.map((text, i) => ({
          text,
          images: i ? [] : s.images,
          ...(!i && s.video ? { video: s.video } : {}),
        }))
      : [s]
  })
}
export function reorder<T>(list: T[], from: number, to: number) {
  if (from < 0 || from >= list.length || to < 0 || to >= list.length || from === to) return list
  const result = list.slice()
  result.splice(to, 0, result.splice(from, 1)[0])
  return result
}
export function threadIssues(parts: Section[]) {
  const issues: string[] = []
  if (!parts.length || parts.length > 50) issues.push('请保留 1 到 50 条推文')
  const seen = new Set<string>()
  parts.forEach((part, i) => {
    const label = '第 ' + (i + 1) + ' 条'
    const text = part.text.trim()
    if (!text) issues.push(label + '没有正文')
    if (twitter.hasInvalidCharacters(text)) issues.push(label + '包含无效字符')
    if (postLength(text) > perPost) issues.push(label + '超过 280 加权字符')
    if (text && seen.has(text)) issues.push(label + '与前文完全重复')
    if (part.video && part.images.length) issues.push(label + '图片和视频不能混用')
    if (part.images.length > 4) issues.push(label + '配图超过 4 张')
    seen.add(text)
  })
  return issues
}
export function openingAdvice(parts: Section[]) {
  const first = parts[0]?.text.trim() || ''
  if (!first) return '先把最重要的结论或问题写在第一条。'
  if (/^(今天(想|来)|大家好|最近(想|发现)|众所周知)/.test(first))
    return '开头有寒暄或铺垫。试着将可核实的结果移到第一句。'
  const n = first.split(/[。！？\n]/)[0].length
  if (n > 60) return '第一句较长，试着只保留对象、动作和结果。'
  if (!/[?？\d]/.test(first.slice(0, 50))) return '首段可以补一个具体场景、数字或读者问题。'
  return '首段有具体数字或问题。检查后文是否给出了对应依据。'
}

export function continuity(parts: Section[]) {
  const notes: string[] = []
  if (parts.length < 2) return notes
  for (const [i, part] of parts.entries()) {
    const label = part.text.trim().match(/^[(（[]?(\d{1,2})\s*[/／]\s*(\d{1,2})[)）\]]?(?:\s|[.、—:：]|$)/)
    if (label && (Number(label[1]) !== i + 1 || Number(label[2]) !== parts.length))
      notes.push('第 ' + (i + 1) + ' 条的手写编号与当前顺序不符。')
    if (i && /(下条|下一条|接下来|下文|往下看|👇)\s*[。！!：:]*$/.test(part.text) && i === parts.length - 1)
      notes.push('末条仍在预告后文，请补全或收尾。')
    if (
      i &&
      parts[i - 1].text.trim().length >= 12 &&
      parts[i - 1].text.trim().slice(0, 12) === part.text.trim().slice(0, 12)
    )
      notes.push('第 ' + (i + 1) + ' 条和上一条的开头重复，检查衔接。')
  }
  return notes
}
