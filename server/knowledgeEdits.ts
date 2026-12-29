import type { Draft } from '../shared/types.ts'
import type { Trace } from '../shared/knowledge.ts'

type Sample = NonNullable<Trace['samples']>[number]
const phrases = [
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
]

function difference(previous: string, current: string) {
  const a = Array.from(previous),
    b = Array.from(current)
  let first = 0,
    last = 0
  while (first < a.length && a[first] === b[first]) first++
  while (
    last < a.length - first &&
    last < b.length - first &&
    a[a.length - last - 1] === b[b.length - last - 1]
  )
    last++
  const start = Math.max(0, first - 30)
  const clip = (s: string[]) =>
    (start ? '…' : '') + s.slice(start, start + 160).join('') + (s.length > start + 160 ? '…' : '')
  return {
    before: clip(a),
    after: clip(b),
    removed: a
      .slice(first, a.length - last)
      .join('')
      .trim(),
    added: b
      .slice(first, b.length - last)
      .join('')
      .trim(),
  }
}

export function editSuggestions(drafts: Draft[]) {
  const hits = new Map<string, Map<string, Sample>>()
  for (const d of drafts
    .filter((d) => d.status !== '归档' && d.versions?.length)
    .sort((a, b) => b.updated - a.updated)
    .slice(0, 80)) {
    for (const [i, before] of (d.versions || []).entries()) {
      if (d.editOrigins?.[i] !== 'manual') continue
      const after = i === 0 ? d.text : d.versions![i - 1]
      if (!before || !after || before === after) continue
      const diff = difference(before, after)
      const add = (rule: string) => {
        const group = hits.get(rule) || new Map<string, Sample>()
        if (!group.has(d.group)) group.set(d.group, { draft: d.id, before: diff.before, after: diff.after })
        hits.set(rule, group)
      }
      if (before.length > 15 && after.length < before.length * 0.8) add('精简正文，删去重复说明。')
      if (/[！!]/u.test(before) && !/[！!]/u.test(after)) add('少用感叹号，用具体内容表达语气。')
      if (/\p{Extended_Pictographic}/u.test(before) && !/\p{Extended_Pictographic}/u.test(after))
        add('正文不加装饰性表情。')
      if (before.split(/\n+/).length < after.split(/\n+/).length) add('不同意思分段写，避免一整段说完。')
      if (!/\d/.test(before.slice(0, 30)) && /\d/.test(after.slice(0, 30)))
        add('有已核实的数据时，优先在开头给出。')
      if (/[？?]$/.test(before) && !/[？?]$/.test(after)) add('结尾直接收住，不用问题引导互动。')
      if (!/[？?]/.test(before.slice(0, 50)) && /[？?]/.test(after.slice(0, 50)))
        add('用一个具体问题开场。')
      for (const phrase of phrases) {
        if (before.includes(phrase) && !after.includes(phrase))
          add('删去套话「' + phrase + '」，直接写下一句。')
      }
      const removed = diff.removed.replace(/^[\p{P}\s]+|[\p{P}\s]+$/gu, '')
      const added = diff.added.replace(/^[\p{P}\s]+|[\p{P}\s]+$/gu, '')
      if (/^[\p{L} ]{2,20}$/u.test(removed) && removed !== added) {
        if (!added && !phrases.includes(removed) && !after.includes(removed))
          add('删去「' + removed + '」。')
        else if (/^[\p{L} ]{2,20}$/u.test(added)) add('把「' + removed + '」改为「' + added + '」。')
      }
    }
  }
  return [...hits]
    .filter(([, group]) => group.size >= 2)
    .map(([rule, group]) => ({ rule, count: group.size, samples: [...group.values()].slice(0, 6) }))
}
