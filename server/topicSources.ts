import { authorOf, goalFor, goals } from '../shared/creator.ts'
import { DAY, HOUR, same, type Post } from '../shared/types.ts'
import type { IdeaChannel, TopicOrigin, TopicPlan } from '../shared/autoIdeas.ts'
import { recommend } from '../shared/ideas.ts'
import { ready, refOf, unavailableReviews, type KnowledgeItem } from '../shared/knowledge.ts'
import { readerReport, demandIdea } from '../shared/readers.ts'
import { performanceReview, nextExperiment } from '../shared/feedback.ts'
import { relatedWords } from '../shared/radar.ts'
import { original } from '../shared/analytics.ts'
import { get, hash, postsFor, type UserData } from './store.ts'
import { library } from './knowledge.ts'
import { preloadWindow, rollingPosts } from './liveBoard.ts'
import { readerHistory } from './readers.ts'

export type TopicLead = {
  origin: TopicOrigin
  label: string
  excerpt: string
  links: string[]
  revision?: number
}
export type SourceBatch = {
  leads: TopicLead[]
  counts: Partial<Record<IdeaChannel, number>>
  unavailable: IdeaChannel[]
  stale: boolean
  prior: string[]
}
export function snippet(value: string, limit = 220) {
  return value
    .replace(/https?:\/\/\S+|\S+@\S+\.\S+|@[\w]+|\b\d{8,}\b/giu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, limit)
}
function origin(kind: IdeaChannel, identity: string): TopicOrigin {
  return { kind, key: hash(kind + '|' + identity).slice(0, 24) }
}
function fromEntry(kind: IdeaChannel, item: KnowledgeItem): TopicLead {
  return {
    origin: {
      ...origin(kind, item.id),
      knowledge: refOf(item),
      idea: item.trace?.idea,
      trial: item.trace?.trial,
      draft: item.trace?.draft,
    },
    label: snippet(item.title, 100),
    excerpt: [
      kind === 'material' ? item.role : '',
      snippet(item.body, 240),
      item.scope && snippet(item.scope, 90),
      item.limits && snippet(item.limits, 90),
      item.question && snippet(item.question, 80),
    ]
      .filter(Boolean)
      .join(' · '),
    links: item.links,
  }
}

export function gatheredKeys(u: UserData) {
  return new Set(u.ideas?.flatMap((i) => i.auto?.origins.map((x) => x.key) || []) || [])
}

export async function collectTopicSources(u: UserData, plan: TopicPlan, now: number): Promise<SourceBatch> {
  const author = authorOf(u)
  const at = Math.min(get<number>('meta', 'dataAt') || 0, now)
  const stale = !at || now - at > 3 * HOUR
  const goal = plan.goal === 'auto' ? goalFor(u.prefs.goal) : plan.goal
  const own = author ? postsFor([author]) : []
  const usedKeys = gatheredKeys(u)
  const usedMaterials = new Set(
    u.drafts.flatMap((d) => [d.brief?.ideaId, ...(d.citations || []).map((x) => x.id)]).filter(Boolean),
  )
  const automated = new Set(u.ideas?.filter((i) => i.auto).map((i) => i.id))
  const terms = relatedWords(
    [u.creator?.pillars, u.creator?.positioning, u.creator?.audience].join(' '),
  ).slice(0, 64)
  const relevance = (lead: TopicLead) => {
    const text = (lead.label + ' ' + lead.excerpt).toLowerCase()
    return terms.filter((t) => text.includes(t)).length
  }
  let known: KnowledgeItem[] | undefined
  const entries = () => (known ??= library(u, now))
  const eligible = (i: KnowledgeItem) =>
    ready(i) && (plan.goal === 'auto' || !i.goal || i.goal === plan.goal)
  const readers = () => {
    if (!author) return []
    const report = readerReport(u, readerHistory(u, at || now))
    return report.demands
      .filter((d) => d.pending)
      .map((d) => {
        const idea = demandIdea(d)
        const questions = d.rows
          .filter((row) => !row.answered)
          .slice(-2)
          .map((row) => snippet(row.text, 110))
        return {
          origin: origin('reader', d.key),
          label: snippet(idea.title!, 90),
          excerpt: [idea.reason, ...questions].join(' · '),
          links: idea.links || [],
        }
      })
  }
  const materials = () => {
    const rows = entries().filter(
      (i) =>
        i.layer === 'material' &&
        eligible(i) &&
        !usedMaterials.has(i.id) &&
        (!i.trace?.idea || (!usedMaterials.has(i.trace.idea) && !automated.has(i.trace.idea))),
    )
    const sources = new Map(entries().map((i) => [i.id, i]))
    const old = (u.ideas || []).filter(
      (i) => i.kind === '素材' && !usedMaterials.has(i.id) && sources.get('idea:' + i.id)?.version === 0,
    )
    return [
      ...rows.map((i) => fromEntry('material', i)),
      ...old.map((i) => ({
        origin: { ...origin('material', 'idea:' + i.id), idea: i.id },
        label: snippet(i.title, 100),
        excerpt: snippet([i.topic, i.angle].join(' ')),
        links: i.links,
        revision: i.updated,
      })),
    ]
  }
  const reviews = () => {
    const blocked = unavailableReviews(entries())
    const knownReviews = entries().filter((i) => i.layer === 'review' && eligible(i))
    const result = knownReviews.map((i) => fromEntry('review', i))
    const accounted = new Set(knownReviews.map((i) => i.id))
    for (const trial of u.trials || []) {
      const id = 'trial:' + trial.id
      if (!trial.decision?.adopted || !same(trial.author, author) || blocked.has(id) || accounted.has(id))
        continue
      const found = entries().find((i) => i.id === id)
      if (!found || (plan.goal !== 'auto' && found.goal !== plan.goal)) continue
      result.push({
        origin: { ...origin('review', id), trial: trial.id },
        label: snippet(trial.title, 90),
        excerpt: snippet(trial.decision.lesson),
        links: [],
        revision: trial.updated,
      })
    }
    if (!author) return result
    for (const target of plan.goal === 'auto'
      ? (Object.keys(goals) as (keyof typeof goals)[])
      : [plan.goal]) {
      const findings = performanceReview({ ...u, posts: own }, target, now).findings
      for (const row of findings.filter((f) => f.median > f.other).slice(0, 4)) {
        const examples = row.examples
          .map((r) => own.find((p) => p.id === r.id))
          .filter((p): p is Post => !!p)
        result.push({
          origin: origin('review', [target, row.axis, row.label].join('|')),
          label: goals[target] + ' · ' + snippet(row.label, 65),
          excerpt: snippet(
            [
              nextExperiment(row),
              (target === 'leads' ? '累计咨询' : '24 小时每千曝光' + goals[target]) +
                '中位数 ' +
                Number(row.median.toFixed(2)) +
                '（' +
                row.n +
                ' 篇），对照 ' +
                Number(row.other.toFixed(2)) +
                '（' +
                row.otherN +
                ' 篇），仅供复测',
              ...examples.slice(0, 2).map((p) => snippet(p.title || p.text, 72)),
            ].join(' · '),
            300,
          ),
          links: row.examples.map((e) => e.url),
        })
      }
    }
    return result
  }
  const gather: Record<IdeaChannel, () => TopicLead[]> = {
    hot: () =>
      stale
        ? []
        : recommend({ ...u, dataAt: at }, rollingPosts(at - 2 * DAY), own, goal, 32).map((s) => ({
            origin: origin(
              'hot',
              s.sources
                .map((p) => p.id)
                .sort()
                .join('|'),
            ),
            label: snippet(s.topic, 80),
            excerpt: [
              s.authors + ' 位作者，' + s.count + ' 条讨论',
              ...s.sources.map((p) => snippet(p.text, 125)),
            ].join(' · '),
            links: s.sources.map((p) => p.url),
          })),
    material: materials,
    insight: () =>
      entries()
        .filter((i) => i.layer === 'insight' && eligible(i))
        .map((i) => fromEntry('insight', i)),
    reader: readers,
    review: reviews,
  }
  const counts: SourceBatch['counts'] = {}
  const unavailable: IdeaChannel[] = []
  const results = await Promise.allSettled(
    plan.channels.map(async (kind) => {
      if (kind === 'hot' && !stale) await preloadWindow(at, 2 * DAY)
      if (kind === 'reader' && author && at) await preloadWindow(at, 3 * DAY)
      const eligible = gather[kind]().filter((l) => l.label && !usedKeys.has(l.origin.key))
      return eligible
        .map((lead) => ({ lead, rank: relevance(lead) }))
        .sort((a, b) => b.rank - a.rank)
        .slice(0, kind === 'hot' ? 12 : 6)
        .map((x) => x.lead)
    }),
  )
  const leads = results.flatMap((row, n) => {
    const kind = plan.channels[n]
    if (row.status === 'rejected') {
      unavailable.push(kind)
      return []
    }
    counts[kind] = row.value.length
    return row.value
  })
  const prior = [
    ...new Set(
      [
        ...(u.ideas || [])
          .filter((i) => i.kind === '选题')
          .sort((a, b) => b.updated - a.updated)
          .slice(0, 60)
          .map((i) => snippet(i.title, 86)),
        ...own
          .filter((p) => original(p) && !p.unavailableAt && now - p.at < 90 * DAY)
          .sort((a, b) => b.at - a.at)
          .slice(0, 30)
          .map((p) => snippet(p.title || p.text, 65)),
      ].filter(Boolean),
    ),
  ]
  return { counts, leads, prior, unavailable, stale: stale && plan.channels.includes('hot') }
}
