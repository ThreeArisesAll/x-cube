import { aiSubject } from '../shared/audience.ts'
import {
  cardExamples,
  concentrated,
  evidenceTier,
  restrictAuthors,
  radarReference,
} from '../shared/radarEvidence.ts'
import { rollingPosts } from './liveBoard.ts'
import { audience } from './audience.ts'
import { baselines, classify, inRange, trackedOriginal } from '../shared/analytics.ts'
import { matchedEffect, matchedSample, groupedPatterns, promotional } from '../shared/radar.ts'
import type { Axis, PatternPoint } from '../shared/radar.ts'
import type { EvidenceRow } from '../shared/research.ts'
import { DAY } from '../shared/types.ts'
import type { Post } from '../shared/types.ts'
import { db, get, revision } from './store.ts'

type Dimension = Exclude<Axis, 'topic'>
const readings = db.prepare(`SELECT value FROM docs INDEXED BY post_published WHERE collection='post'
 AND json_extract(value,'$.at') BETWEEN ? AND ? ORDER BY json_extract(value,'$.at') DESC,id DESC`)

function* observations(at: number) {
  const early = at - 14 * DAY
  yield* rollingPosts(early).sort((a, b) => b.at - a.at || b.id.localeCompare(a.id))
  for (const row of readings.iterate(at - 30 * DAY, early - 1)) yield JSON.parse(String(row.value)) as Post
}
// Keep only the five dimensions and the observations needed by the comparison.
// The ordering also fixes the order in which authors are sampled by the bootstrap.
function prepare(at: number, version: number) {
  const group = audience(at)
  const focused = new Set<PatternPoint>()
  const followers = new Map<string, number>()
  const raw: Post[] = []
  const points: PatternPoint[] = [],
    recent: PatternPoint[] = []
  for (const p of observations(at)) {
    if (!trackedOriginal(p) || !group.member(p.handle)) continue
    const labels = classify(p)
    const point: PatternPoint = {
      at: p.at,
      handle: p.handle.toLowerCase(),
      views: p.views,
      fetched: p.fetched,
      type: p.type,
      form: p.form,
      opening: p.opening ?? labels.opening,
      structure: p.structure ?? labels.structure,
      closing: p.closing ?? labels.closing,
    }
    if (p.followers != null && !followers.has(point.handle)) followers.set(point.handle, p.followers)
    if (aiSubject(p) && !promotional(p)) {
      focused.add(point)
      if (inRange(p, at, 7) && (p.views ?? 0) >= 1000) raw.push({ ...p, ...labels, ...point, history: [] })
    }
    points.push(point)
    if (inRange(p, at, 14) && !promotional(p)) recent.push(point)
  }
  const median = baselines(points, at)
  for (const p of recent) p.baseline = median.get(p.handle)
  const sample = matchedSample(points, at)
  const niche = restrictAuthors(sample, (p) => focused.has(p))
  const small = niche.filter(({ list }) => (followers.get(list[0].handle) ?? Infinity) < 10000)
  const examples = raw.filter((p) => {
    p.baseline = median.get(p.handle)
    return radarReference(p)
  })
  return {
    niche,
    small,
    examples,
    blocked: concentrated(examples, at),
    at,
    version,
    recent,
    sample,
    results: new Map<Dimension, EvidenceRow[]>(),
  }
}
let cache: ReturnType<typeof prepare> | undefined
export function evidenceFor(axis: Dimension): EvidenceRow[] {
  const at = get<number>('meta', 'dataAt') || Date.now(),
    version = revision()
  if (!cache || cache.at !== at || cache.version !== version) {
    cache = undefined
    cache = prepare(at, version)
  }
  const { results, recent, sample } = cache
  const old = results.get(axis)
  if (old) return old
  const { niche, small, examples, blocked } = cache
  const used = new Set<string>()
  const summary = groupedPatterns(recent, at, (p) => p[axis] || '未识别').map(({ rows, ...data }) => {
    const full = matchedEffect(sample, axis, data.name)
    const focus = matchedEffect(niche, axis, data.name)
    const subset = matchedEffect(small, axis, data.name)
    const result = evidenceTier(axis, data.name, full, focus, subset)
    return {
      ...data,
      ...full,
      ...result,
      focused: focus,
      small: subset,
      examples:
        result.tier === '仅统计' || result.tier === '证据不足'
          ? []
          : cardExamples(examples, at, axis, data.name, blocked, used),
    }
  })
  results.set(axis, summary)
  return summary
}
