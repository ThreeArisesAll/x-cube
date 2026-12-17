import { channels } from '../shared/collection.ts'
import type { CollectionRun, Feed } from '../shared/collection.ts'
import { HOUR } from '../shared/types.ts'

// The receipt is a pre-call account-wide reading. Fractional spending is only an estimate.
export function pacedIntervals(
  feeds: Feed[],
  runs: CollectionRun[],
  limit: number,
  used: number | undefined,
  reset: number | undefined,
  now: number,
) {
  if (used == null || !reset || reset <= now || used >= limit) return
  const history = runs.filter((r) => r.quota != null && r.started <= now).slice(0, 120)
  let earliest = 0
  while (earliest < history.length - 1 && history[earliest + 1].quota! <= history[earliest].quota!)
    earliest++
  if (earliest < 10) return
  const spent = (history[0].quota! - history[earliest].quota!) / earliest
  if (spent <= 0) return
  const available = (limit - used) / ((reset - now) / HOUR) / spent
  const table = feeds.flatMap(({ kind }) => {
    const minutes = channels[kind].minutes
    if (!minutes) return []
    const standard = 60 / minutes
    const steady = kind === 'author' || kind === 'refresh' || kind === 'recent' ? 1 : standard / 4
    return [{ kind, standard, steady }]
  })
  const standard = table.reduce((n, f) => n + f.standard, 0),
    steady = table.reduce((n, f) => n + f.steady, 0)
  if (!table.length || available >= standard) return
  const extra = Math.max(0, available - steady) / Math.max(0.001, standard - steady)
  const factor = Math.min(1, available / steady)
  const times = table.map((f) => {
    const perHour = f.steady * factor + (f.standard - f.steady) * extra
    return [f.kind, Math.ceil(60 / perHour)] as const
  })
  return Object.fromEntries(times)
}
