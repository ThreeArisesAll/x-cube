import { diffArrays } from 'diff'

export function alignParagraphs(before: string, after: string) {
  const a = before.split(/\n{2,}/),
    b = after.split(/\n{2,}/)
  const changes = diffArrays(a, b, { maxEditLength: 500 }) ?? [
    { removed: true, added: false, value: a },
    { removed: false, added: true, value: b },
  ]
  const rows: [string, string][] = []
  for (let i = 0; i < changes.length; i++) {
    const part = changes[i]
    if (!part.removed && !part.added) {
      for (const s of part.value) rows.push([s, s])
      continue
    }
    const left = part.removed ? part.value : []
    let right = part.added ? part.value : []
    if (part.removed && changes[i + 1]?.added) {
      i++
      right = changes[i].value
    }
    for (let j = 0; j < Math.max(left.length, right.length); j++) rows.push([left[j] || '', right[j] || ''])
  }
  return rows
}
