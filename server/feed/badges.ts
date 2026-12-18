import { DAY, HOUR, same } from '../../shared/types.ts'
import type { Signal, Workshop } from '../../shared/types.ts'
import type { Scanned } from './roster.ts'
import { all, get, put } from '../store.ts'

type BadgeState = {
  id: string
  baseline: 'individual' | 'none' | 'other'
  since: number
  last: number
  stableAt: number
  pending?: number
  event?: string
}
const confirmation = 15 * 60_000
const gap = 6 * HOUR

// Each fresh first page counts once. Missing fields, old cursors and failed
// requests never imply anything about the owner's subscription or identity.
export function observeBadge({ account, target, page, error }: Scanned) {
  if (target.cursor || target.gapFill || !account) return
  const handle = account.handle.toLowerCase()
  const prior = get<BadgeState>('badge', handle)
  const owner = page?.people.find((p) => same(p.handle, handle))
  const at = owner?.history[0]?.at
  const current = page?.badge
  if (at && prior && at <= prior.last) return
  if (error || !at || !current || current === 'conflict') {
    if (prior?.pending && prior.id === account.id) {
      delete prior.pending
      put('badge', handle, prior)
    }
    return
  }
  if (
    !prior ||
    prior.id !== account.id ||
    at - prior.last > gap ||
    current === 'other' ||
    prior.baseline === 'other'
  ) {
    put('badge', handle, {
      id: account.id,
      baseline: current,
      since: at,
      last: at,
      stableAt: at,
    } satisfies BadgeState)
    return
  }
  prior.last = at
  if (current === prior.baseline) {
    prior.stableAt = at
    delete prior.pending
  } else if (!prior.pending || at - prior.pending > gap) {
    prior.pending = at
  } else if (at - prior.pending >= confirmation) {
    if (current === 'none') {
      const item: Signal = {
        handle: account.handle,
        kind: 'lost_blue',
        at: prior.pending,
        text: '公开资料连续两次未显示个人认证。该变化不能证明平台处罚或停订。',
        badge: { visibleAt: prior.stableAt, missingAt: prior.pending, confirmedAt: at },
      }
      prior.event = item.handle + '-' + item.kind + '-' + item.at
      put('signal', prior.event, item)
    } else if (prior.event) {
      const item = get<Signal>('signal', prior.event)
      if (item?.badge) {
        item.badge.recoveredAt = at
        item.recovered = true
        put('signal', prior.event, item)
      }
      delete prior.event
    }
    prior.stableAt = at
    prior.baseline = current
    delete prior.pending
  }
  put('badge', handle, prior)
}

export function badgeStats(at: number): NonNullable<Workshop['badges']> {
  const result = { checked: 0, individuals: 0, repeated: 0, pending: 0, latest: 0 }
  for (const reading of all<BadgeState>('badge')) {
    if (reading.last < at - DAY || reading.baseline === 'other') continue
    result.checked++
    if (reading.last - reading.since >= confirmation) result.repeated++
    if (reading.pending && at - reading.pending <= gap) result.pending++
    if (reading.baseline === 'individual') result.individuals++
    result.latest = Math.max(result.latest, reading.last)
  }
  return result
}
