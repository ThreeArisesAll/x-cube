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

// Keep only the five dimensions and the observations needed by the comparison.
// The ordering also fixes the order in which authors are sampled by the bootstrap.
function prepare(at: number, version: number) {
  const points: PatternPoint[] = [],
    recent: PatternPoint[] = []
  for (const row of readings.iterate(at - 30 * DAY, at)) {
    const p = JSON.parse(String(row.value)) as Post
    if (!trackedOriginal(p)) continue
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
    points.push(point)
    if (inRange(p, at, 14) && !promotional(p)) recent.push(point)
  }
  const median = baselines(points, at)
  for (const p of recent) p.baseline = median.get(p.handle)
  return {
    at,
    version,
    recent,
    sample: matchedSample(points, at),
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
  const summary = groupedPatterns(recent, at, (p) => p[axis] || '未识别').map(({ rows, ...data }) => ({
    ...data,
    ...matchedEffect(sample, axis, data.name),
  }))
  results.set(axis, summary)
  return summary
}
