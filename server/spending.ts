import { z } from 'zod'
import type { Draft } from '../shared/types.ts'
import {
  localDay,
  aboveLimit,
  units,
  defaultRates,
  estimate,
  type Charge,
  type Usage,
  type Rates,
  type PublishEvent,
} from '../shared/spending.ts'
import { get, put, requireThat, type UserData } from './store.ts'
import { videoAsset } from './footage.ts'
const usd = z
  .number()
  .min(0)
  .max(1e6)
  .refine((n) => Math.abs(n * 1e6 - Math.round(n * 1e6)) < 0.00001, '请保留最多 6 位小数')
export const ratesSchema = z.object({
  identity: usd,
  post: usd,
  link: usd,
  media: usd.nullable(),
  day: usd.nullable(),
  month: usd.nullable(),
})
export function totals(id: string, key: string): Usage {
  return get<Usage>('publish-usage', id + ':' + key) ?? { requests: 0, cost: 0, unknown: 0 }
}
export function logFor(id: string) {
  return get<PublishEvent[]>('publish-events', id) || []
}
export function summary(u: UserData, now: number, events: boolean) {
  const day = localDay(now)
  return {
    rates: u.rates ?? defaultRates,
    day: totals(u.me.id, day),
    month: totals(u.me.id, day.slice(0, 7)),
    events: events ? logFor(u.me.id) : [],
  }
}
export function publicationLog(u: UserData, d: Draft, message: string, at = Date.now(), request?: Charge) {
  const state = d.delivery!
  const row: PublishEvent = { at, draft: d.id, job: state.id, message, request }
  if (request) {
    const value = (u.rates ?? defaultRates)[request]
    row.cost = value == null ? null : units(value)
    const today = localDay(at)
    checkFunds(u, row.cost ?? 0, row.cost == null, at)
    for (const key of [today, today.slice(0, 7)]) {
      const total = totals(u.me.id, key)
      total.requests++
      total.cost += row.cost || 0
      if (row.cost == null) total.unknown++
      put('publish-usage', u.me.id + ':' + key, total)
    }
  }
  put('publish-events', u.me.id, [row, ...logFor(u.me.id)].slice(0, 1500))
}
function checkFunds(u: UserData, amount: number, unknown: boolean, at: number) {
  const { rates, month, day } = summary(u, at, false)
  requireThat(
    !(unknown && (rates.day != null || rates.month != null)),
    '有未定价的上传请求，请先设置媒体单价或单次费用上界',
  )
  requireThat(!aboveLimit(amount, day, rates.day), '达到本机每日发布预算，或当天存在未定价调用')
  requireThat(!aboveLimit(amount, month, rates.month), '达到本机每月发布预算，或当月存在未定价调用')
}
export function deliveryEstimate(u: UserData, d: Draft, at: number, reserve = false) {
  const rates = u.rates || defaultRates
  function price(row: Draft) {
    const videos = (row.parts || []).flatMap((p) => {
      if (!p.video) return []
      const { video, size } = videoAsset(u, p.video)
      return [{ ...video, bytes: size }]
    })
    return estimate(row, videos, rates)
  }
  const first = price(d)
  if (reserve) {
    const day = localDay(at)
    const spent = summary(u, at, false)
    for (const other of u.drafts) {
      if (other.id === d.id || other.delivery?.state !== 'queued') continue
      const time = localDay(other.delivery.due)
      if (time.slice(0, 7) !== day.slice(0, 7)) continue
      const prev = price(other)
      for (const bucket of time === day ? [spent.day, spent.month] : [spent.month]) {
        bucket.cost += prev.cost
        bucket.unknown += Number(prev.unknown)
      }
    }
    requireThat(!aboveLimit(first.cost, spent.day, rates.day), '加上已排队的稿件会超出每日发布预算')
    requireThat(!aboveLimit(first.cost, spent.month, rates.month), '加上已排队的稿件会超出每月发布预算')
  }
  checkFunds(u, first.cost, first.unknown, at)
  return first
}
export function storeRates(u: UserData, input: unknown): Rates {
  const next = ratesSchema.parse(input)
  const old = u.rates || defaultRates
  if (u.drafts.some((d) => ['queued', 'running'].includes(d.delivery?.state || ''))) {
    requireThat(
      next.identity === old.identity &&
        next.media === old.media &&
        next.post === old.post &&
        next.link === old.link,
      '有任务执行或排队中，修改单价前请先处理任务',
    )
  }
  u.rates = next
  return next
}
