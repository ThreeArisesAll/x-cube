import { classify } from '../shared/analytics.ts'
import { topicOf, promotional } from '../shared/radar.ts'
import type { Post } from '../shared/types.ts'

const textInputs = [
  'text',
  'article',
  'title',
  'topic',
  'form',
  'structure',
  'opening',
  'closing',
  'sponsored',
  'source',
] as const

// Recounting likes or views leaves segmentation and writing labels unchanged.
export function annotate(p: Post, previous?: Post): Post {
  if (previous?.analysis && textInputs.every((k) => p[k] === previous[k]))
    return { ...p, analysis: previous.analysis }
  const { analysis, ...raw } = p
  const labels = classify(raw)
  return {
    ...raw,
    analysis: { ...labels, subject: topicOf({ ...labels, ...raw }), promotional: promotional(raw) },
  }
}
