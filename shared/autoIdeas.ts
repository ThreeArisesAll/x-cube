import type { Goal } from './creator.ts'
import type { Reference } from './knowledge.ts'

export const ideaChannels = {
  hot: '热点',
  material: '素材',
  insight: '认知',
  reader: '读者需求',
  review: '复盘',
} as const
export type IdeaChannel = keyof typeof ideaChannels
export const channelKeys = Object.keys(ideaChannels) as IdeaChannel[]
export const scoreNames = {
  fit: '定位契合',
  audience: '读者需求',
  value: '实用价值',
  novelty: '新颖度',
  evidence: '依据充分度',
} as const
export type TopicScores = Record<keyof typeof scoreNames, number>
export function topicScore(scores: TopicScores) {
  return Math.round(
    (scores.fit * 25 +
      scores.audience * 25 +
      scores.value * 20 +
      scores.novelty * 15 +
      scores.evidence * 15) /
      100,
  )
}
export type TopicPlan = {
  enabled: boolean
  time: string
  minimum: number
  limit: number
  goal: Goal | 'auto'
  channels: IdeaChannel[]
}
export function defaultTopicPlan(): TopicPlan {
  return { enabled: false, time: '08:00', minimum: 75, limit: 5, goal: 'auto', channels: [...channelKeys] }
}
export type TopicOrigin = {
  kind: IdeaChannel
  key: string
  knowledge?: Reference
  idea?: string
  trial?: string
  draft?: string
}
export type AutoTopic = {
  run: string
  day: string
  provider: 'codex' | 'grok'
  profileVersion: number
  origins: TopicOrigin[]
  score: number
  scores: TopicScores
  reader: string
  verify: string
}
export const runLabels = {
  running: '筛选中',
  complete: '已入库',
  empty: '没有新选题',
  failed: '运行失败',
  cancelled: '已取消',
  interrupted: '运行中断',
} as const
export type TopicRun = {
  id: string
  day: string
  started: number
  finished?: number
  provider: AutoTopic['provider']
  profileVersion: number
  manual: boolean
  status: keyof typeof runLabels
  counts: Partial<Record<IdeaChannel, number>>
  unavailable: IdeaChannel[]
  stale?: boolean
  evaluated: number
  duplicates: number
  below: number
  excluded?: { duplicate: number; unrelated: number; weak: number }
  saved: string[]
  message?: string
}
export type TopicBook = {
  version: number
  account?: string
  plan: TopicPlan
  runs: TopicRun[]
}
export type TopicStatus = TopicBook & {
  timezone: string
  today: string
  next?: number
  canRun: boolean
  missingProfile: boolean
  paused: boolean
  accountChanged: boolean
}
export function localDay(at: number) {
  const d = new Date(at)
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, '0'),
    String(d.getDate()).padStart(2, '0'),
  ].join('-')
}
export function dailyTime(at: number, time: string, offset = 0) {
  const d = new Date(at)
  const [hour, minute] = time.split(':').map(Number)
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + offset, hour, minute).getTime()
}
