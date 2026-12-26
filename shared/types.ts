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
  articleTitle?: string
  background?: import('./editorial').Background
  annotations?: import('./editorial').Annotation[]
  revisionUndo?: import('./editorial').RevisionUndo
  edits?: import('./editorial').EditRecord[]
  derivation?: import('./formats').Derivation
  brief?: import('./creator').Brief
  selected?: string
  publication?: import('./creator').Published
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
  review?: { at: number; note: string; lesson?: string; leads?: number }
  ready?: boolean
  planned?: number
  delivery?: import('./delivery').Delivery
  parts?: import('./thread').Section[]
  quote?: string
  firstText?: string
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
  bio: string
  owner: boolean
}
export type KeyInfo = {
  right?: import('./interface').KeyRight
  id: string
  name: string
  prefix: string
  at: number
  last?: number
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
  writer?: 'grok' | 'codex'
  trackWorks?: boolean
  trackReplies?: boolean
  rankRegistration?: boolean
  goal?: string
  healthGoal?: string
  notifications?: boolean
  template?: string
  revenue?: Revenue
  visibility?: Visibility
  collectionLimit?: number
  balancedCollection?: boolean
  autoRefresh?: boolean
  query?: string
}
export type VideoInfo = {
  bytes?: number
  imported?: boolean
  fromDraft?: string
  script?: string
  narrated?: boolean
  chapterStarts?: number[]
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
  readers?: import('./readers').ReaderNote[]
  clips?: import('./readers').ReaderMessage[]
  replyOptions?: {
    id: string
    text: string
    replies: number | null
    at: number
    loaded: number
    more: boolean
    updated?: number
    message?: string
  }[]
  readerLines?: import('./readers').ReaderMessage[]
  rates?: import('./spending').Rates
  publishing?: import('./spending').PublishingView
  trials?: import('./trials').Trial[]
  tracking?: import('./tracking').Tracking
  results?: Record<string, import('./tracking').Conversion>
  creator?: import('./creator').Creator
  ideas?: import('./ideas').Idea[]
  media?: import('./ideas').Media[]
  canPublish?: boolean
  followup?: {
    enabled: boolean
    checks: Record<string, { next: number; failures: number; message: string }>
  }
  conversations?: import('./engagement').Conversation[]
  opportunities?: import('./engagement').Opportunity[]
  suggestions?: import('./ideas').Suggestion[]
  honors?: ReturnType<typeof import('./editions').boardHonors>
  badges?: { checked: number; individuals: number; repeated: number; pending: number; latest: number }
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
  signals: Signal[]
  keys: KeyInfo[]
  visits: { at: number; tool: string }[]
  dataAt: number
  providers: { grok: boolean; video: boolean; transcription?: boolean; narration?: boolean }
  videos: VideoInfo[]
  origin: string
}
export type SourcePayload = { posts: Partial<Post>[]; people?: Person[]; signals?: Signal[] }
export const appName = 'X 工坊'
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
