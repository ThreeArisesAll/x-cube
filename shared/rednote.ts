import type { Draft } from './types.ts'

export type PointCard = { heading: string; text: string }
export type NoteSlide = PointCard | { image: string }
export type NoteCopy = { title: string; body: string; tags: string[]; cards: PointCard[] }
export type NoteProject = {
  title: string
  body: string
  topics: string
  slides: NoteSlide[]
  sourceVersion: number
  theme: string
}
export const noteCount = (s: string) => Array.from(s).length
const clip = (text: string, n: number) => Array.from(text).slice(0, n).join('')
export function noteText(body: string, topics: string) {
  const tags = [...new Set(topics.split(/[\s,，、#]+/).filter(Boolean))].map((s) => '#' + s)
  return [body.trim(), tags.join(' ')].filter(Boolean).join('\n\n')
}
export function noteSource(d: Draft) {
  return d.derivation?.copy || d.text
}
export function localNote(d: Draft): NoteCopy {
  const source = noteSource(d)
    .replace(/^\s*[-#>*]+\s*/gm, '')
    .replace(/\*\*/g, '')
    .trim()
  const sentences = source
    .split(/\n+|(?<=[。！？!?])\s*/u)
    .map((s) => s.trim())
    .filter(Boolean)
  const headline = d.derivation?.title || d.articleTitle || d.brief?.topic || sentences[0] || d.text
  const tags = d.brief?.topic ? [clip(d.brief.topic.replace(/[\s#]+/g, ''), 14)].filter(Boolean) : []
  const cards = sentences.slice(0, 5).map((s, i) => {
    const [first, ...rest] = s.split(/[，,：:；;]/)
    const label = first.length <= 16 && rest.length && first.length > 1 ? first : ''
    return { heading: label || '要点 ' + (i + 1), text: clip(label ? rest.join('，') : s, 120) }
  })
  return {
    title: clip(headline, 20),
    body: clip(source, 1000 - noteCount(noteText('', tags.join(' '))) - 2),
    tags,
    cards,
  }
}
export function noteProject(copy: NoteCopy, sourceVersion: number, theme: string): NoteProject {
  return {
    title: copy.title,
    body: copy.body,
    topics: copy.tags.join(' '),
    slides: copy.cards,
    sourceVersion,
    theme,
  }
}
