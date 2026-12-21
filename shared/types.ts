export type Metric = 'views' | 'likes' | 'reposts' | 'replies' | 'bookmarks' | 'quotes'
export type Metrics = Record<Metric, number | null>
export type Format = '纯文字' | '视频' | '图片' | '长文'
export type Sample = { at: number; views: number; source?: string } & Partial<Omit<Metrics, 'views'>>
export type ArticleRating = {
  scores: [number, number, number, number]
  notes: string[]
  total: number
  grade: 'S' | 'A' | 'B' | 'C'
  excerpt: boolean
  at: number
}
export type Post = Metrics & {
  rating?: ArticleRating
  analysis?: { structure: string; opening: string; closing: string; subject: string; promotional: boolean }
  id: string
  handle: string
  name: string
  avatar?: string
  followers?: number | null
  at: number
  fetched: number
  text: string
  title?: string
  articleCheckedAt?: number
  articleReadAt?: number
  form: Format
  type: '原创' | '引用' | '回复' | '转发'
  article?: string
  source: string
  url: string
  topic?: string
  structure?: string
  opening?: string
  closing?: string
  history: Sample[]
  baseline?: number
  hotOnly?: boolean
  unavailableAt?: number
  sponsored?: boolean
  region?: 'zh' | 'overseas'
  mentions?: string[]
  quoted?: { id: string; handle: string }
  relation?: { type: '回复' | '转发'; handle: string; at: number; parent?: string }
}
export type Snapshot = {
  at: number
  source?: string
  followers: number | null
  following: number | null
  posts: number | null
}
export type Person = {
  handle: string
  name: string
  bio?: string
  avatar?: string
  field?: string
  history: Snapshot[]
  dailyFollowers?: Record<string, number>
}
export type Alert = {
  inAppOnly?: boolean
  id: string
  title: string
  text: string
  at: number
  href: string
  read?: boolean
  postIds?: string[]
}
export type Draft = {
  id: string
  at: number
  text: string
  source?: string
  mode: string
  group: string
  status: '草稿' | '已发布' | '归档'
  url?: string
  updated: number
  scheduled?: number
  versions?: string[]
}
export type Profile = {
  browserOnly?: boolean
  id: string
  handle: string
  name: string
  avatar?: string
  field: string
  created: number
  code: string
  bio: string
  owner: boolean
}
export type Reward = {
  id: string
  url: string
  author: string
  date: string
  kind: string
  status: string
  at: number
  points: number
  feedback?: string
}
export type KeyInfo = { id: string; name: string; prefix: string; at: number; last?: number }
export type Ledger = { at: number; points: number; reason: string }
export type Group = {
  id: string
  name: string
  slogan: string
  link: string
  leader: string
  members: string[]
  created: number
}
export type Signal = {
  badge?: { visibleAt: number; missingAt: number; confirmedAt: number; recoveredAt?: number }
  handle: string
  kind: 'frozen' | 'lost_blue' | 'demonetized' | 'payouts'
  text: string
  url?: string
  at: number
  recovered?: boolean
}
export type Revenue = {
  active?: boolean
  region?: string
  tier?: string
  verified?: number
  impressions?: number
  income?: { date: string; views: number; amount: number }[]
}
export type Evidence = { type: string; at: number; url: string; summary: string }
export type Visibility = { at: number; checks: Record<string, string>; note: string; evidence?: Evidence[] }
export type Preferences = {
  rankRegistration?: boolean
  goal?: string
  healthGoal?: string
  email?: string
  weekly?: boolean
  daily?: boolean
  news?: boolean
  notifications?: boolean
  template?: string
  revenue?: Revenue
  visibility?: Visibility
  hideCard?: boolean
  hidePromo?: number
  hideShare?: boolean
  collectionLimit?: number
  balancedCollection?: boolean
  autoRefresh?: boolean
  query?: string
}
export type PromptItem = {
  id: string
  category: string
  name: string
  author: string
  likes: number
  images: string[]
  text: string
  url?: string
}
export type VideoInfo = {
  id: string
  title: string
  ratio: string
  at: number
  state: 'queued' | 'rendering' | 'done' | 'failed'
  progress: number
  chapters: string[]
  error?: string
}
export type LockedAccount = {
  handle: string
  views: number
  received: number
  growth: number | null
  sent: number | null
  pair: { from: number; to: number; before: number; after: number; value: number } | null
  value: number | null
  posts: number
  followers: number | null
}
export type Edition = {
  state: 'sealed' | 'delayed' | 'missing'
  key: string
  weekly: boolean
  cutoff: number
  sealed: number
  sourceAt: number
  posts: Record<string, string[]>
  values: Record<string, Metrics & { fetched: number }>
  growth: LockedAccount[]
  impact: LockedAccount[]
}
export type FormulaCopy = {
  id: string
  name: string
  opening: string
  flow: string
  template: string
  at: number
  postIds: string[]
}
export type Workshop = {
  honors?: ReturnType<typeof import('./editions').boardHonors>
  badges?: { checked: number; individuals: number; repeated: number; pending: number; latest: number }
  shares?: { id: string; at: number; title: string }[]
  award?: { day: string; rank: number }
  topic?: {
    name: string
    offset: number
    handles: string[]
    count: number
    views: number
    bookmarks: number
    first: number
    starter: string
    examples: string[]
  }
  daily?: import('./editions').DailyBoard
  authorScope?: 'all' | 'ai' | 'discovery' | 'excluded' | 'expanded'
  authorBoards?: Record<'day' | 'week', ReturnType<typeof import('./analytics').appearances>>
  selectedRank?: { id: string; rank: number }
  insight?: {
    related: Post[]
    quotes: Post[]
    ranking: ReturnType<typeof import('../server/postHistory.ts').postHistory>
  }
  research?: import('./research').Research
  collectionView?: { posts: number; authors: number; baselines: number }
  liveAccounts?: {
    mode: 'auto' | 'list' | 'expanded'
    scope: 'all' | 'ai' | 'expanded' | 'likes' | 'indexed'
    search: string
    total: number
    rows: ReturnType<typeof import('./analytics').rankAccounts>
  }
  liveBoard?: {
    mode: 'auto' | 'list' | 'expanded'
    scope: 'all' | 'ai' | 'expanded' | 'likes' | 'indexed'
    basis: Record<
      string,
      {
        kind: import('./coverage.ts').LeaderSnapshot['top'][number]['entry']
        hotAt?: number
        lastHit?: number
        searchReading: boolean
        indexed?: import('./audience.ts').IndexHit
        observed: number
      }
    >
    admitted: number
    ai: number
    searchOnly: number
    indexedOnly: number
    search: string
    total: number
    offset: number
    high: number
    measured: number
    leaders: string[]
  }
  patternCopies: FormulaCopy[]
  editions: Edition[]
  revision: number
  me: Profile
  people: Person[]
  posts: Post[]
  alerts: Alert[]
  drafts: Draft[]
  prefs: Preferences
  watched: string[]
  ledger: Ledger[]
  groups: Group[]
  members: Pick<Profile, 'id' | 'handle' | 'name' | 'avatar'>[]
  rewards: Reward[]
  referred: Pick<Profile, 'id' | 'handle' | 'name' | 'created'>[]
  signals: Signal[]
  keys: KeyInfo[]
  visits: { at: number; tool: string }[]
  prompts: PromptItem[]
  checkins: string[]
  tasks: Record<string, string[]>
  dataAt: number
  providers: { grok: boolean; video: boolean; email: boolean }
  videos: VideoInfo[]
  origin: string
}
export type SourcePayload = { posts: Partial<Post>[]; people?: Person[]; signals?: Signal[] }
export const metrics: Record<Metric, string> = {
  views: '曝光数',
  replies: '评论数',
  bookmarks: '收藏数',
  reposts: '转发数',
  quotes: '引用数',
  likes: '点赞数',
}
export const structures = [
  '一句话',
  '单个资源推荐',
  '故事',
  '观点加论据',
  '清单',
  '进展汇报',
  '作品展示',
  '新闻转述',
  '资源合集',
  '问答',
  '对比',
  '框架或公式',
  '步骤教程',
  '提示词或模板',
]
export const openings = ['直接提问', '具体成果开头', '故事或场景', '直说要教什么', '直接抛观点', '展示作品']
export const closings = ['引导看评论区', '提问', '引导行动', '没有收尾']
export const formOptions: Format[] = ['纯文字', '图片', '视频', '长文']
export const windows: Record<string, number> = {
  '1h': 1,
  '6h': 6,
  '24h': 24,
  '72h': 72,
  '7d': 168,
  '30d': 720,
  all: 1e7,
}
export const HOUR = 3600000,
  DAY = 86400000
export const checkRewards = [2, 2, 3, 2, 5, 2, 8]
export function slug(input: string) {
  const match = /^(?:https?:\/\/(?:www\.)?(?:twitter|x)\.com\/(\w{1,15})(?:[\/?#].*)?|@?(\w{1,15}))$/i.exec(
    input.trim(),
  )
  return match?.[1] || match?.[2] || ''
}
export const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase()
export const dateKey = (at = Date.now()) => new Date(at + HOUR * 8).toISOString().slice(0, 10)
export const dayAt = (key: string) => Date.parse(key + 'T00:00:00+08:00')
export const weekKey = (time: number) =>
  dateKey(time - ((new Date(time + 8 * HOUR).getUTCDay() + 6) % 7) * DAY)
export function streak(days: string[], at = Date.now()) {
  const today = dateKey(at)
  const done = days.includes(today)
  let n = 0
  while (days.includes(dateKey(at - (n + (done ? 0 : 1)) * DAY))) n++
  return { done, n, idx: done ? (n - 1) % 7 : n % 7 }
}
