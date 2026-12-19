import { z } from 'zod'
import type { cardExamples, evidenceTier } from './radarEvidence.ts'
import type { Post } from './types.ts'
import type { formulas } from './formulas.ts'
import type { coverage, topics, patternStats, matchedEffect } from './radar.ts'
export type Topic = ReturnType<typeof topics>[number]
export type Pattern = ReturnType<typeof patternStats>[number]
export type EvidenceRow = Omit<Pattern, 'rows'> &
  ReturnType<typeof matchedEffect> &
  ReturnType<typeof evidenceTier> & {
    focused: ReturnType<typeof matchedEffect>
    small: ReturnType<typeof matchedEffect>
    examples: ReturnType<typeof cardExamples>
  }
export type Research = {
  writing?: { ideas: Pick<Topic, 'id' | 'name' | 'authors'>[]; related: Post[] }
  cards: ReturnType<typeof formulas>
  brief?: {
    authors: number
    recent: number
    hot: Post[]
    suggestions: Post[]
    topics: Topic[]
    replies: Post[]
  }
  radar?: {
    weekly: ReturnType<typeof coverage>
    compare: ReturnType<typeof coverage>
    days: number
    topicCount: number
    topicPosts: number
    page: number
    pages: number
    topics: Topic[]
    table: Record<string, Pattern[]>
  }
}

export const selection = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('morning') }),
  z.object({ kind: z.literal('week') }),
  z.object({ kind: z.literal('examples'), query: z.string().max(120) }),
  z.object({
    kind: z.literal('playbook'),
    query: z.string().max(4000),
    days: z.union([z.literal(1), z.literal(7), z.literal(30)]),
    metric: z.enum(['views', 'likes', 'bookmarks', 'replies', 'reposts']),
  }),
])

export type SampleRequest = z.infer<typeof selection>
export type SampleResult = {
  total: number
  authors: number
  views: number
  bookmarks: number
  trends: Pick<Topic, 'id' | 'name' | 'count'>[]
  items: Post[]
}
