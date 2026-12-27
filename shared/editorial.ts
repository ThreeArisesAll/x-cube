import type { Draft } from './types.ts'
import { asSections } from './thread.ts'

export type Background = { facts: string; privateNotes: string }
export type Anchor = { part: number; start: number; quote: string }
export type Annotation = {
  id: string
  anchor?: Anchor
  resolved: boolean
  messages: { by: 'me' | 'ai'; text: string; at: number }[]
}
export type EditRecord = { kind: 'manual' | 'assisted' | 'undo' | 'import'; at: number; title?: string }
export type Revision = {
  edits: { target: number; text: string }[]
  replies: { id: string; reply: string; resolved: boolean }[]
}
export type Question = { text: string; anchor?: Anchor }
export type Article = { title: string; text: string; questions: Question[] }
export type RevisionPreview = {
  revision: Revision
  sections: string[]
  title?: string
}
export type RevisionUndo = {
  sections: string[]
  title?: string
  annotations: Annotation[]
}

export function articleTitle(d: Draft) {
  return d.derivation?.format === 'X 长文' ? d.derivation.title : d.articleTitle
}
export function articleLength(text: string) {
  return Array.from(text.replace(/\s/g, '')).length
}
export function draftBlocks(d: Draft) {
  const blocks = asSections(d).map(({ text }, part) => ({ part, text }))
  const title = articleTitle(d)
  if (title !== undefined) blocks.unshift({ part: -1, text: title })
  return blocks
}

export function anchored(d: Draft, a: Anchor) {
  const section = a.part === -1 ? articleTitle(d) : asSections(d)[a.part]?.text
  return a.start >= 0 && section?.slice(a.start, a.start + a.quote.length) === a.quote
}

export function moveAnnotations(d: Draft, before: ReturnType<typeof draftBlocks>) {
  const after = draftBlocks(d)
  for (const { anchor: a } of d.annotations || []) {
    if (!a || a.start < 0) continue
    const previous = before.find((b) => b.part === a.part)?.text
    const current = after.find((b) => b.part === a.part)?.text
    if (previous === current || !previous) continue
    const moved = after.filter((b) => b.part >= 0 && b.text === previous)
    if (a.part >= 0 && moved.length === 1) {
      a.part = moved[0].part
      continue
    }
    const start = current?.indexOf(a.quote) ?? -1
    if (
      start >= 0 &&
      previous.indexOf(a.quote) === previous.lastIndexOf(a.quote) &&
      start === current?.lastIndexOf(a.quote)
    ) {
      a.start = start
      continue
    }
    const left = previous.slice(Math.max(0, a.start - 16), a.start)
    const context = left + a.quote + previous.slice(a.start + a.quote.length, a.start + a.quote.length + 16)
    const index = current?.indexOf(context) ?? -1
    a.start = index >= 0 && index === current?.lastIndexOf(context) ? index + left.length : -1
  }
}

export function pendingComments(d: Draft) {
  return (d.annotations || []).filter(
    (c) => !c.resolved && c.messages.at(-1)?.by === 'me' && (!c.anchor || anchored(d, c.anchor)),
  )
}

export function revisionTargets(d: Draft) {
  const comments = pendingComments(d)
  if (comments.some((c) => !c.anchor))
    return draftBlocks(d).map(({ part, text }) => ({ part, start: 0, quote: text }))
  const sorted = comments.map((c) => c.anchor!).sort((a, b) => a.part - b.part || a.start - b.start)
  const result: Anchor[] = []
  for (const a of sorted) {
    const prev = result.at(-1)
    if (prev && prev.part === a.part && prev.start + prev.quote.length > a.start) {
      prev.quote += a.quote.slice(prev.start + prev.quote.length - a.start)
    } else result.push({ ...a })
  }
  return result
}
