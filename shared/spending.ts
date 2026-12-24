import twitter from 'twitter-text'
import { asSections } from './thread.ts'
import type { Draft, VideoInfo } from './types.ts'
export const segmentBytes = 3 * 1024 * 1024
export const maxStatusReads = 20
// USD per request. Media has no assumed price; only the operator can provide a ceiling.
export const defaultRates = {
  identity: 0.01,
  post: 0.015,
  link: 0.2,
  media: null as number | null,
  day: null as number | null,
  month: null as number | null,
}
export type Rates = typeof defaultRates
export type Charge = 'identity' | 'post' | 'link' | 'media'
export const units = (amount: number) => Math.round(amount * 1000000)
export const dollars = (n: number) => '$' + (n / 1000000).toFixed(6).replace(/0{1,3}$/, '')
export const postCharge = (text: string, quote?: string): Charge =>
  quote || twitter.extractUrlsWithIndices(text).length || /https?:\/\//i.test(text) ? 'link' : 'post'
export function estimate(d: Draft, videos: VideoInfo[], rates: Rates) {
  const calls: Record<Charge, number> = { identity: 1, post: 0, link: 0, media: 0 }
  let unknown = false
  for (const [i, p] of asSections(d).entries()) {
    calls[postCharge(p.text, i === 0 ? d.quote : undefined)]++
    calls.media += p.images.length
    if (p.video) {
      const bytes = videos.find((v) => v.id === p.video)?.bytes
      if (!bytes) unknown = true
      calls.media += 2 + Math.ceil((bytes || 0) / segmentBytes) + maxStatusReads
    }
  }
  const cost = (Object.keys(calls) as Charge[]).reduce((n, k) => n + calls[k] * units(rates[k] || 0), 0)
  return { calls, cost, unknown: unknown || (calls.media > 0 && rates.media == null) }
}
export type Usage = { requests: number; cost: number; unknown: number }
export type PublishEvent = {
  at: number
  draft: string
  job: string
  message: string
  cost?: number | null
  request?: Charge
}
export type AccessState = { state: 'none' | 'manual' | 'renewable' | 'invalid'; expires?: number }
export type PublishingView = {
  access: AccessState
  rates: Rates
  day: Usage
  month: Usage
  events: PublishEvent[]
}
export function localDay(at: number) {
  const d = new Date(at)
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, '0'),
    String(d.getDate()).padStart(2, '0'),
  ].join('-')
}
export function aboveLimit(amount: number, total: Usage, limit: number | null) {
  return limit != null && (total.unknown > 0 || amount + total.cost > units(limit))
}
