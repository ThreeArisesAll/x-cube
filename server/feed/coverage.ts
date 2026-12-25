import { checkStats } from './revisit.ts'
import { historyStatus } from './history.ts'
import { gapStats } from './gaps.ts'
import { indexedCandidates } from './indexed.ts'
import { rollingPosts } from '../liveBoard.ts'

import { audience } from '../audience.ts'
import { db, get, revision, put, transaction, recordChanges } from '../store.ts'
import { DAY, HOUR, type Post } from '../../shared/types.ts'
import { original, isChinese, measuredSurge, rankPosts } from '../../shared/analytics.ts'
import type { Coverage, BatchRow, CoverageSample, LeaderSnapshot } from '../../shared/coverage.ts'
import { setFeed, feedPlan } from './roster.ts'

export function refreshIndex(now = Date.now()) {
  const plan = feedPlan()
  const cadence = 2 * HOUR
  const close = 10 * 60000
  const slot = Math.floor((now - close) / cadence) * cadence + close
  const at = get<number>('meta', 'dataAt')
  if (!at || !plan.enabled || at < slot || at > now || (plan.indexedAt ?? 0) >= slot) return
  const run = indexedCandidates(rollingPosts(at - DAY), now)
  transaction(() => {
    if ((feedPlan().indexedAt ?? 0) >= slot) return
    put('local-index', String(now), run)
    db.prepare("DELETE FROM docs WHERE collection='local-index' AND id<?").run(String(at - 14 * DAY))
    setFeed({
      indexedAt: now,
      indexedCount: run.candidates,
      indexedHits: run.hits.length,
      indexedThreshold: run.threshold,
    })
    recordChanges({ posts: [], people: [] })
  })
  return run
}
let current: { version: number; ranking: Coverage['ranking'] } | undefined
export function rankingVolume(now = Date.now()) {
  const version = revision()
  if (current?.version === version) return current.ranking
  const at = get<number>('meta', 'dataAt') || now
  const ranking = tally(rollingPosts(at - DAY), at)
  current = { version, ranking }
  return ranking
}
function tally(rows: Post[], at: number) {
  const authors = new Set<string>()
  const result: Coverage['ranking'] = {
    at,
    hotOnly: 0,
    accountPosts: 0,
    foreign: 0,
    posts: 0,
    authors: 0,
    native: 0,
    quotes: 0,
    measured: 0,
    recentNative: 0,
    observed90m: 0,
    freshest: 0,
    byHour: Array(24).fill(0),
  }
  for (const p of rows) {
    if (p.at > at || !original(p) || (p.hotOnly && p.unavailableAt)) continue
    const foreign = p.region === 'overseas' || !isChinese(p.text)
    if (!p.hotOnly) {
      result.accountPosts++
      if (foreign) result.foreign++
    }
    if (foreign) continue
    result.posts++
    if (p.hotOnly) result.hotOnly++
    if (p.source === 'FxEmbed') {
      result.native++
      if (p.at >= at - 6 * HOUR) {
        result.recentNative++
        if ((p.history.at(-1)?.at ?? 0) >= at - 90 * 60000) result.observed90m++
      }
    }
    if (p.type === '引用') result.quotes++
    if (measuredSurge(p, at)) result.measured++
    authors.add(p.handle.toLowerCase())
    result.freshest = Math.max(result.freshest, p.at)
    result.byHour[Math.max(0, 23 - Math.floor((at - p.at) / HOUR))]++
  }
  result.authors = authors.size
  return result
}
const rosterQuery =
  db.prepare(`SELECT count(*) total,count(nullif(checked,0)) checked,count(*) filter(where active=1) active,
 count(*) filter(where due>0 AND due<=?) due, count(*) filter(where checked=0) pending,
 count(*) filter(where failures>0) failed,count(*) filter(where succeeded>=? AND volume>0) fresh FROM feed_authors`)
const dayQuery =
  db.prepare(`SELECT total(requests) calls,total(received) received,total(added) added,total(updated) updated,
 total(rejected) invalid,total(success) success,total(attempted) attempted FROM feed_batches WHERE finished>=?`)
const hourQuery = db.prepare(
  `SELECT total(added) added,total(success) checked,total(updated) changed FROM feed_batches WHERE finished>=?`,
)
const depth = db.prepare(`SELECT count(*) checked,count(*) filter(where incomplete=0) complete,
 count(*) filter(where incomplete=1) partial,count(cursor) pending,count(*) filter(where repeated=1) stalled
 FROM feed_windows WHERE scanned>=? AND oldest>0`)
const latest = db.prepare('SELECT * FROM feed_batches ORDER BY seq DESC LIMIT 8')
const delays = db.prepare(`SELECT count(*) FILTER (WHERE f.cursor IS NULL) authors,
 coalesce(?-min(a.due) FILTER (WHERE f.cursor IS NULL),0) authorLag,
 count(f.cursor) continuations,coalesce(?-min(a.due) FILTER (WHERE f.cursor IS NOT NULL),0) pageLag,
 coalesce(?-(SELECT min(due) FROM post_checks WHERE due<=? AND expires>?),0) checkLag
 FROM feed_authors a LEFT JOIN feed_windows f ON f.handle=a.handle WHERE a.due>0 AND a.due<=?`)
db.exec(`CREATE TABLE IF NOT EXISTS system.feed_samples(
 observed INTEGER PRIMARY KEY, at INTEGER UNIQUE, posts INTEGER, authors INTEGER, native INTEGER,
 measured INTEGER, freshest INTEGER, pending INTEGER, checksDue INTEGER)`)
const samples = db.prepare(`SELECT s.*,json_extract(d.value,'$.total') selected FROM feed_samples s
 LEFT JOIN docs d ON d.collection='ranking-head' AND d.id=cast(s.observed AS TEXT)
 WHERE observed>=? ORDER BY observed DESC`)
export function leaderboardSample(at: number, observed: number): LeaderSnapshot {
  const group = audience(at)
  const publicRows = rollingPosts(at - DAY).filter((p) => p.source === 'FxEmbed' || p.source === 'X Search')
  const rows = rankPosts(group.select(publicRows, 'all', true), at)
  const broad = rankPosts(group.select(publicRows, 'expanded', true), at)
  const head = (rows: Post[], scope: 'indexed' | 'all') =>
    rows.slice(0, 100).map((p) => ({
      id: p.id,
      handle: p.handle,
      views: p.views,
      source: p.source,
      observed: p.history.at(-1)?.at ?? p.fetched,
      entry: group.reason(p, scope),
    }))
  const indexed = rankPosts(group.select(broad, 'indexed', true), at)
  const enhanced = group.mode === 'auto'
  const primary = enhanced ? indexed : rows
  const ids = new Set(primary.map((p) => p.id))
  const control = (data: Post[]) => ({ total: data.length, ids: data.slice(0, 100).map((p) => p.id) })
  return {
    method: enhanced ? 'public-index' : 'tracked-search',
    comparisons: {
      strict: control(rows),
      expanded: control(broad),
      indexed: control(indexed),
      roster: control(rankPosts(group.select(broad, 'indexed', true, 'roster'), at)),
      text: control(rankPosts(group.select(broad, 'indexed', true, 'text'), at)),
      clock: control(rankPosts(group.select(broad, 'indexed', true, 'clock'), at)),
      likes: control(group.select(broad, 'likes', true)),
      latest: control(broad.filter((p) => ids.has(p.id))),
      withoutDirectory: control(
        broad.filter((p) => group.member(p.handle, 'likes') || group.hot.has(p.id)),
      ),
    },
    at,
    observed,
    mode: group.mode,
    total: primary.length,
    strictTop: enhanced ? head(rows, 'all') : undefined,
    top: head(primary, enhanced ? 'indexed' : 'all'),
  }
}
export function recordCoverage(now = Date.now()) {
  const last = db.prepare('SELECT observed,at FROM feed_samples ORDER BY observed DESC LIMIT 1').get()
  if (last && Number(last.observed) > now - 15 * 60000) return
  const r = rankingVolume(now)
  if (!r.posts || (last && Number(last.at) >= r.at)) return
  const pending = Number(
    db.prepare('SELECT count(*) n FROM feed_authors WHERE due>0 AND due<=?').get(now)!.n,
  )
  const checksDue = Number(
    db.prepare('SELECT count(*) n FROM post_checks WHERE due<=? AND expires>?').get(now, now)!.n,
  )
  const snapshot = leaderboardSample(r.at, now)
  transaction(() => {
    const saved = db
      .prepare('INSERT OR IGNORE INTO feed_samples VALUES(?,?,?,?,?,?,?,?,?)')
      .run(now, r.at, r.posts, r.authors, r.native, r.measured, r.freshest, pending, checksDue)
    if (saved.changes) put('ranking-head', String(now), snapshot)
    db.prepare("DELETE FROM docs WHERE collection='ranking-head' AND CAST(id AS INTEGER)<?").run(
      now - 7 * DAY,
    )
    db.prepare('DELETE FROM feed_samples WHERE observed<?').run(now - 7 * DAY)
  })
}
export function coverageFor(now = Date.now()): Coverage {
  const ranking = rankingVolume(now)
  const group = audience(ranking.at)
  const selected = tally(
    group.select(rollingPosts(ranking.at - DAY), group.mode === 'auto' ? 'indexed' : 'all', true),
    ranking.at,
  )
  return {
    selected,
    firstVisits: db
      .prepare(
        `SELECT total(json_extract(value,'$.attempted')) attempted,total(json_extract(value,'$.success')) success,
      coalesce(?-(SELECT min(discovered) FROM feed_authors WHERE checked=0),0) oldest FROM system.settings WHERE collection='first-visits' AND id>=?`,
      )
      .get(now, String(now - HOUR)) as Coverage['firstVisits'],
    gapPages: gapStats(now),
    issues: db
      .prepare(
        'SELECT reason AS issue,count(*) authors,min(due) next FROM feed_authors WHERE failures>0 AND reason IS NOT NULL GROUP BY reason ORDER BY authors DESC',
      )
      .all() as Coverage['issues'],
    historical: historyStatus(),
    samples: samples.all(now - DAY) as CoverageSample[],
    checks: checkStats(now),
    plan: feedPlan(),
    version: revision(),
    now,
    ranking,
    delay: delays.get(now, now, now, now, now, now) as Coverage['delay'],
    depth: depth.get(now - DAY) as Coverage['depth'],
    roster: rosterQuery.get(now, now - HOUR) as Coverage['roster'],
    lastDay: dayQuery.get(now - DAY) as Coverage['lastDay'],
    lastHour: hourQuery.get(now - HOUR) as Coverage['lastHour'],
    recent: latest
      .all()
      .map((item) => ({ ...item, sample: JSON.parse(String(item.sample)) })) as BatchRow[],
  }
}
