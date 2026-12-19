import { audience } from './audience.ts'
import type { Person, Edition, Post } from '../shared/types.ts'
import { DAY, dateKey, weekKey } from '../shared/types.ts'
import { dailyWindow } from '../shared/analytics.ts'
import { boardWinners, makeEdition, boardHonors } from '../shared/editions.ts'
import { all, alert, db, get, put, revision, transaction, save, postsFor } from './store.ts'
import type { UserData } from './store.ts'

// Midnight UTC is 08:00 in Beijing. Select a recorded observation independently of when this tick runs.
const observations = (day: number) => get<{ first: number; last: number }>('board-observation', String(day))
function closingObservation(cutoff: number, now: number) {
  const last = observations(cutoff - DAY)?.last
  const first =
    observations(cutoff)?.first ??
    observations(cutoff + DAY)?.first ??
    observations(cutoff + 2 * DAY)?.first
  if (first === cutoff) return cutoff
  if (last && last >= cutoff - 90 * 60000) return last
  if (first && first <= now && first <= cutoff + 2 * DAY) return first
  if (now >= cutoff + 2 * DAY) return null
  return undefined
}
const published = db.prepare(
  `SELECT value FROM docs INDEXED BY post_published WHERE collection='post' AND json_extract(value,'$.at') BETWEEN ? AND ?`,
)
function lock(cutoff: number, asOf: number | null, now: number) {
  const day = dateKey(cutoff - DAY)
  const includeWeek = weekKey(cutoff) === dateKey(cutoff)
  const range = dailyWindow(day, includeWeek)
  const pool = asOf
    ? Array.from(published.iterate(range.from, range.to), (r) => JSON.parse(String(r.value)) as Post)
    : []
  const group = asOf ? audience(asOf) : undefined
  const included = group ? group.select(pool, 'all', false) : []
  const people = group ? all<Person>('person').filter((p) => group.member(p.handle)) : []
  for (const weekly of includeWeek ? [false, true] : [false]) {
    const { key } = dailyWindow(day, weekly)
    const id = (weekly ? 'week-' : 'day-') + key
    if (get('edition', id)) continue
    if (asOf == null) {
      const missed: Edition = {
        state: 'missing',
        key,
        weekly,
        cutoff,
        sourceAt: 0,
        sealed: 0,
        posts: {},
        values: {},
        impact: [],
        growth: [],
      }
      put('edition', id, missed)
      continue
    }
    const edition = makeEdition(people, included, asOf, day, weekly, Math.max(cutoff, asOf))
    put('edition', id, edition)
    const winners = boardWinners(edition, included)
    for (const u of all<UserData>('user')) {
      const hits = winners.get(u.me.handle.toLowerCase())
      if (!hits) continue
      const records = boardHonors(all<Edition>('edition'), postsFor([u.me.handle]), u.me.handle)
      for (const win of hits)
        alert(u, {
          inAppOnly: true,
          id: id + '-' + win.name,
          title: win.name + ' · 第 ' + win.rank + ' 名',
          at: now,
          text:
            edition.key +
            ' 的' +
            win.name +
            (edition.state === 'delayed' ? '已延后定格' : '已定格') +
            '，这是你第 ' +
            records.find((r) => r.name === win.name)!.history.length +
            ' 次进入这张榜的前十名。',
          href: win.path,
        })
      save(u)
    }
  }
  put('meta', 'boardCutoff', cutoff)
}
export function sealDue(now = Date.now()) {
  const start = get<number>('meta', 'boardsStarted')
  if (start == null) {
    put('meta', 'boardsStarted', now)
    return
  }
  const latest = Math.floor(now / DAY) * DAY
  const next = () => (get<number>('meta', 'boardCutoff') ?? Math.floor(start / DAY) * DAY) + DAY
  if (next() > latest) return
  transaction(() => {
    let changed = false
    for (let cutoff = next(); cutoff <= latest; cutoff += DAY) {
      const observed = closingObservation(cutoff, now)
      if (observed === undefined) break
      lock(cutoff, observed, now)
      changed = true
    }
    if (changed) put('meta', 'revision', revision() + 1)
  })
}
