import type { Draft } from './types.ts'
import { articleTitle } from './editorial.ts'

export type Habit = { rule: string; enabled: boolean; sources: string[] }
export type Example = {
  id: string
  draftId: string
  at: number
  title: boolean
  before: string
  after: string
  legacy: boolean
}

function excerpt(before: string, after: string) {
  const a = Array.from(before),
    b = Array.from(after)
  let first = 0
  while (first < a.length && a[first] === b[first]) first++
  const start = Math.max(0, first - 30)
  const clip = (s: string[]) =>
    (start ? '…' : '') + s.slice(start, start + 160).join('') + (s.length > start + 160 ? '…' : '')
  return { before: clip(a), after: clip(b) }
}
export function editHistory(drafts: Draft[]) {
  const samples: Example[] = []
  const hits = new Map<string, Set<string>>()
  function consider(e: Example, before: string, after: string) {
    if (e.legacy) return
    const add = (rule: string) => {
      if (!hits.has(rule)) hits.set(rule, new Set())
      hits.get(rule)!.add(e.id)
    }
    const lead = e.title ? '标题' : '正文'
    if (before.length > 15 && after.length < 0.8 * before.length)
      add(lead + '精简到只保留关键信息，删去重复说明。')
    if (/[！!]/u.test(before) && !/[！!]/u.test(after)) add(lead + '少用感叹号，用具体内容表达语气。')
    if (/\p{Extended_Pictographic}/u.test(before) && !/\p{Extended_Pictographic}/u.test(after))
      add(lead + '不加装饰性表情。')
    if (!e.title && before.split(/\n+/).length < after.split(/\n+/).length)
      add('不同意思分段写，避免一整段说完。')
    if (!/[\d]/.test(before.slice(0, 30)) && /\d/.test(after.slice(0, 30)))
      add(lead + '有已核实的数据时，优先在开头给出。')
    if (/[？?]$/.test(before) && !/[？?]$/.test(after)) add(lead + '结尾直接收住，不用问题引导互动。')
    for (const phrase of [
      '众所周知',
      '值得一提的是',
      '总而言之',
      '毫无疑问',
      '不得不说',
      '在这个时代',
      '你怎么看',
      '你觉得呢',
      '说实话',
      '首先',
      '其次',
      '最后',
    ]) {
      if (before.includes(phrase) && !after.includes(phrase))
        add('删去套话「' + phrase + '」，直接写下一句。')
    }
  }
  const recent = drafts
    .filter((d) => d.status !== '归档' && d.versions?.length)
    .sort((a, b) => b.updated - a.updated)
    .slice(0, 80)
  for (const d of recent) {
    for (const [i, previous] of (d.versions || []).entries()) {
      const edit = d.edits?.[i]
      if (edit && edit.kind !== 'manual') continue
      const push = (before: string, after: string, title: boolean) => {
        if (!before || !after || before === after) return
        const at = edit?.at ?? d.updated
        const e: Example = {
          id: d.id + '.' + (edit ? at : at + '.' + i) + (title ? '.title' : '.text'),
          draftId: d.id,
          at,
          title,
          legacy: !edit,
          ...excerpt(before, after),
        }
        samples.push(e)
        consider(e, before, after)
      }
      push(previous, i === 0 ? d.text : d.versions![i - 1], false)
      if (edit?.title !== undefined)
        push(edit.title, (i === 0 ? articleTitle(d) : d.edits?.[i - 1].title) || '', true)
    }
  }
  const suggestions = [...hits]
    .filter(([, ids]) => ids.size >= 2)
    .sort((a, b) => b[1].size - a[1].size)
    .map(([rule, ids]) => ({ rule, enabled: true, sources: [...ids].slice(0, 6) }))
  return { samples: samples.sort((a, b) => b.at - a.at), suggestions }
}
