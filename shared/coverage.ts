export type Exclusions = {
  replies: number
  reposts: number
  context: number
  outside: number
  language: number
  duplicate: number
}
export const exclusions = (): Exclusions => ({
  replies: 0,
  reposts: 0,
  context: 0,
  outside: 0,
  language: 0,
  duplicate: 0,
})
export function sumExclusions(result: Exclusions, more: Exclusions) {
  for (const key of Object.keys(result) as (keyof Exclusions)[]) result[key] += more[key]
}
export type FeedPlan = {
  historyAdded?: number
  historyUpdated?: number
  lastDrop?: Exclusions
  enabled: boolean
  timelineUntil?: number
  detailsUntil?: number
  lastPause?: { code: number; at: number; until: number; route: 'status' | 'timeline'; retryAfter?: number }
  cooldown?: number
  warning?: string
  heartbeat?: number
  started?: number
  indexedAt?: number
  indexedCount?: number
  indexedThreshold?: number
  indexedHits?: number
  nextReview?: number
  reviewAt?: number
  reviewed?: number
  verified?: number
  reviewIssue?: string
  nextDirectory?: number
  directoryAt?: number
  directoryCount?: number
  directoryIssue?: string
}
export type BatchRow = {
  seq: number
  started: number
  finished: number
  attempted: number
  success: number
  requests: number
  received: number
  rejected: number
  eligible: number
  added: number
  updated: number
  discovered: number
  sample: string[]
  issue: string
}
export type LeaderSnapshot = {
  method: 'tracked-search' | 'public-index'
  comparisons: Record<
    | 'strict'
    | 'likes'
    | 'expanded'
    | 'withoutDirectory'
    | 'latest'
    | 'indexed'
    | 'roster'
    | 'text'
    | 'clock',
    { total: number; ids: string[] }
  >
  observed: number
  at: number
  mode: 'auto' | 'list' | 'expanded'
  total: number
  indexedTop?: LeaderSnapshot['top']
  strictTop?: LeaderSnapshot['top']
  top: {
    id: string
    handle: string
    views: number | null
    observed: number
    source: string
    entry: 'tracked' | 'search' | 'likes' | 'expanded' | 'directory' | 'index'
  }[]
}
export type CoverageSample = {
  selected: number | null
  observed: number
  at: number
  posts: number
  authors: number
  native: number
  measured: number
  freshest: number
  pending: number
  checksDue: number
}
export type Coverage = {
  firstVisits: { attempted: number; success: number; oldest: number }
  gapPages: { checked: number; complete: number; failed: number; pending: number; due: number; lag: number }
  issues: { issue: string; authors: number; next: number }[]
  delay: { authors: number; authorLag: number; continuations: number; pageLag: number; checkLag: number }
  historical: { total: number; waiting: number; pages: number; added: number; failed: number }
  samples: CoverageSample[]
  checks: {
    consolidated: number
    overdue: number
    urgent: number
    grouped: { requests: number; confirmed: number; targets: number; failed: number }
    pendingReferences: number
    retryReferences: number
    reclassified: number
    issues: { reason: string; n: number }[]
    planned: number
    due: number
    requests: number
    measured: number
    measuredHour: number
    failed: number
  }
  plan: FeedPlan
  now: number
  version: number
  depth: { checked: number; complete: number; partial: number; pending: number; stalled: number }
  roster: {
    total: number
    checked: number
    active: number
    due: number
    pending: number
    failed: number
    fresh: number
  }
  lastDay: {
    calls: number
    received: number
    added: number
    updated: number
    invalid: number
    success: number
    attempted: number
  }
  lastHour: { added: number; checked: number; changed: number }
  selected: Coverage['ranking']
  ranking: {
    hotOnly: number
    accountPosts: number
    foreign: number
    at: number
    posts: number
    authors: number
    native: number
    quotes: number
    measured: number
    recentNative: number
    observed90m: number
    freshest: number
    byHour: number[]
  }
  recent: BatchRow[]
}
