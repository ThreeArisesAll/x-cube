import type { DatabaseSync } from 'node:sqlite'
import { DAY, HOUR, type Post } from '../../shared/types.ts'
import { original, isChinese } from '../../shared/analytics.ts'
import { relatedWords } from '../../shared/radar.ts'
import type { IndexHit } from '../../shared/audience.ts'

// Discrete public corpus searches, separate from the X Search receipts.
// No model output, authors, rank labels or reference site input.
export function indexedCandidates(posts: Iterable<Post>, at: number) {
  const rows: IndexHit[] = []
  const seen = new Set<string>()
  for (const p of posts) {
    if (
      seen.has(p.id) ||
      p.source !== 'FxEmbed' ||
      p.region === 'overseas' ||
      p.unavailableAt ||
      !original(p) ||
      p.at < at - DAY ||
      p.at > at ||
      p.fetched > at ||
      (p.likes ?? 0) < 1000
    )
      continue
    const sample = p.history.findLast((s) => s.at <= at && s.source === 'FxEmbed')
    if (!sample || sample.at < at - 2 * HOUR || (sample.likes ?? 0) < 1000 || !isChinese(p.text)) continue
    const body = p.text.replace(/https?:\S+|@[\w]+/gi, ' ')
    const terms = relatedWords(body).filter((word) => /\p{Script=Han}/u.test(word)).length
    if (!terms) continue
    rows.push({ id: p.id, observed: sample.at, likes: sample.likes!, terms })
    seen.add(p.id)
  }
  const counts = rows.map((r) => r.terms).sort((a, b) => a - b)
  const threshold = counts.length ? counts[Math.ceil(counts.length * 0.75) - 1] : 0
  return { at, candidates: rows.length, threshold, hits: rows.filter((r) => r.terms >= threshold) }
}
export function indexAt(db: DatabaseSync, at: number) {
  const matches = new Map<string, IndexHit>()
  const records = db.prepare(
    "SELECT value FROM docs WHERE collection='local-index' AND id BETWEEN ? AND ? ORDER BY id",
  )
  for (const r of records.iterate(String(at - 7 * DAY), String(at))) {
    const run = JSON.parse(String(r.value)) as ReturnType<typeof indexedCandidates>
    if (run.at > at) continue
    for (const hit of run.hits) if (!matches.has(hit.id) && hit.observed <= run.at) matches.set(hit.id, hit)
  }
  return matches
}
