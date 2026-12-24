import type { Signal } from './types'
export const channels = {
  patterns: { name: '雷达写法提炼', minutes: 1440 },
  timeline: { name: '账号分段回补', minutes: 0 },
  reports: { name: '公开自述核查', minutes: 720 },
  lookup: { name: '指定检索', minutes: 0 },
  archive: { name: '分日回补', minutes: 0 },
  recent: { name: '赛道新帖', minutes: 15 },
  author: { name: '账号跟踪', minutes: 60 },
  refresh: { name: '互动复采', minutes: 15 },
  hot: { name: '中文热帖', minutes: 120 },
  articles: { name: '中文长文', minutes: 120 },
  overseas: { name: '外文长文', minutes: 240 },
  profile: { name: '账号指标', minutes: 60 },
  discovery: { name: '作者池轮巡', minutes: 60 },
  history: { name: '历史补采', minutes: 120 },
}
export type Channel = keyof typeof channels
export type Feed = { kind: Channel; target: string }
export type Outcome = 'running' | 'complete' | 'partial' | 'empty' | 'failed' | 'interrupted'
export type CollectionRun = Feed & {
  id: string
  started: number
  finished?: number
  reason: 'auto' | 'manual'
  status: Outcome
  added: number
  updated: number
  profiles: number
  rejected: number
  calls: number
  candidates?: number
  patterns?: number
  detail: string
  postIds: string[]
  searchReadings?: Record<string, number>
  evidence?: string[]
  handles: string[]
  from: number
  to: number
  quota?: number
}
export type FeedState = Feed & {
  key: string
  due: number
  queued?: boolean
  last?: CollectionRun
  success?: number
  days?: number
  once?: boolean
  interval?: number
}
export type Backfill = {
  days: string[]
  total: number
  added: number
  success: number
  missing: string[]
  next: number
  started: number
  finished?: number
}
export type AuthorBackfill = {
  remaining: string[]
  total: number
  added: number
  qualified: string[]
  missing: string[]
  started: number
  finished?: number
}
export type TimeSlice = { from: number; to: number }
export type AccountBackfill = {
  handle: string
  days: number
  remaining: TimeSlice[]
  missing: TimeSlice[]
  total: number
  added: number
  updated: number
  success: number
  next: number
  started: number
  finished?: number
}
export type InboxReceipt = { name: string; time: number; detail: string; success: boolean }
export type Inbox = { enabled: boolean; error?: string; location: string; recent: InboxReceipt[] }
export type CollectionStatus = {
  masterEnabled: boolean
  publicConfigured: boolean
  publicFeed: boolean
  publicCooldown?: number
  timelineUntil?: number
  detailsUntil?: number
  publicHeartbeat?: number
  trackedTimes: { handle: string; succeeded: number; due: number; reason?: string }[]
  inbox: Inbox
  timeline?: AccountBackfill
  pending?: Signal[]
  balanced: boolean
  archive?: Backfill
  baselines?: AuthorBackfill
  enabled: boolean
  revision: number
  now: number
  running?: CollectionRun
  queue: FeedState[]
  recent: CollectionRun[]
  paused?: string
  used?: number
  reset?: number
  limit: number
  totals: {
    added: number
    updated: number
    profiles: number
    runs: number
    errors: number
    calls: number
    authors: number
    measured: number
    fresh: number
  }
}
export const defaultQuery = 'AI OR GPT OR Claude OR Gemini OR Codex OR DeepSeek OR 智能体'
export const defaultCeiling = 90
