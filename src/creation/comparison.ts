import { diffArrays, diffChars } from 'diff'
import type { Draft } from '../../shared/types.ts'

type Phrase = { value: string; added?: boolean; removed?: boolean; hit?: number }
export type ParallelLine = { left: number; right: number; parts: Phrase[]; blankHit?: number }
export type Comparison = { lines: ParallelLine[]; count: number }
export type Edition = {
  text: string
  draft?: Draft
  kind: 'previous' | 'saved' | 'first' | 'past' | 'variant'
  selected?: boolean
  step?: number
}

export function editions(draft: Draft, all: Draft[], text: string): Edition[] {
  const versions: Edition[] = []
  if (text !== draft.text)
    versions.push({ kind: 'saved', text: draft.text, selected: !!draft.selected && !draft.selectedHistory })
  for (const [i, value] of (draft.versions || []).entries()) {
    versions.push({
      kind: i === 0 ? 'previous' : 'past',
      text: value,
      step: i + 1,
      selected: draft.selectedHistory?.step === i + 1,
    })
  }
  if (draft.firstText && versions.at(-1)?.text !== draft.firstText)
    versions.push({ kind: 'first', text: draft.firstText })
  const chosen = draft.selectedHistory
  if (chosen && !versions.some((v) => v.selected)) {
    if (versions.at(-1)?.kind === 'first' && versions.at(-1)?.text === chosen.text)
      versions.at(-1)!.selected = true
    else versions.push({ kind: 'past', step: chosen.step, text: chosen.text, selected: true })
  }
  for (const other of all)
    if (other.group === draft.group && other.id !== draft.id) {
      versions.push({ kind: 'variant', text: other.text, draft: other })
    }
  return versions
}

const clauses = (value: string) => value.split(/([，。！？“”：；、,.:;!?])/u).filter(Boolean)

function fragments(a: string, b: string): Phrase[] {
  if (a === b) return [{ value: a }]
  const diff = diffChars(a, b, { maxEditLength: 1200 })
  if (diff && (a.includes(b) || b.includes(a))) return diff
  if (
    diff &&
    diff.reduce((n, p) => n + (p.removed || p.added ? p.count : 0), 0) <= (a.length + b.length) * 0.54
  )
    return diff
  return [...(a ? [{ value: a, removed: true }] : []), ...(b ? [{ value: b, added: true }] : [])]
}

function phrases(a: string, b: string) {
  if (!a || !b || a === b) return fragments(a, b)
  const diff = diffArrays(clauses(a), clauses(b), { maxEditLength: 600 })
  if (!diff) return fragments(a, b)
  let left = '',
    right = ''
  const result: Phrase[] = []
  function flush() {
    if (left || right) result.push(...fragments(left, right))
    left = right = ''
  }
  for (const part of diff) {
    if (part.added) right += part.value.join('')
    else if (part.removed) left += part.value.join('')
    else {
      flush()
      result.push({ value: part.value.join('') })
    }
  }
  flush()
  return result
}

export function compareLines(before: string, after: string): Comparison {
  const source = before.split('\n')
  const target = after.split('\n')
  const changes = diffArrays(source, target, { maxEditLength: 1200 }) || [
    { value: source, removed: true, added: false },
    { value: target, added: true, removed: false },
  ]
  const lines: ParallelLine[] = []
  let count = 0,
    l = 0,
    r = 0
  const del: string[] = [],
    ins: string[] = []
  function pair(a?: string, b?: string) {
    const parts = phrases(a || '', b || '')
    let same = true
    for (const p of parts) {
      if (p.added || p.removed) {
        if (same) count++
        p.hit = count
        same = false
      } else same = true
    }
    const blankHit = a !== b && !a && !b ? ++count : undefined
    lines.push({ left: a === undefined ? -1 : l++, right: b === undefined ? -1 : r++, parts, blankHit })
  }
  function flush() {
    for (let i = 0; i < Math.max(del.length, ins.length); i++) pair(del[i], ins[i])
    del.length = ins.length = 0
  }
  for (const c of changes) {
    if (c.added) ins.push(...c.value)
    else if (c.removed) del.push(...c.value)
    else {
      flush()
      c.value.forEach((s) => pair(s, s))
    }
  }
  flush()
  return { lines, count }
}
