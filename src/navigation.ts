import {
  BadgeDollarSign,
  Bell,
  BookOpen,
  ChartLine,
  ChartNoAxesCombined,
  Columns3,
  Compass,
  Eye,
  Gauge,
  Inbox,
  LayoutDashboard,
  ListOrdered,
  MessagesSquare,
  Newspaper,
  PenLine,
  Radar,
  Stethoscope,
  Trophy,
  UserRoundPen,
  Settings2,
  Wrench,
  type LucideIcon,
} from 'lucide-react'

export type Section = 'studio' | 'account'
export type Destination = {
  id: string
  label: string
  to: string
  icon: LucideIcon
  short?: string
}
export type NavGroup = { label: string; links: Destination[] }
type Navigation = {
  title: string
  direct: Destination[]
  groups: NavGroup[]
}

function studio(id: string, label: string, icon: LucideIcon, short?: string): Destination {
  return { id, label, icon, short, to: '/studio?tab=' + id }
}

function account(id: string, label: string, icon: LucideIcon, short?: string): Destination {
  return { id, label, icon, short, to: '/account?tab=' + id }
}

export const navigation: Record<Section, Navigation> = {
  studio: {
    title: '写作台',
    direct: [
      { id: 'write', label: '起草', to: '/studio', icon: PenLine },
      { id: 'drafts', label: '草稿箱', to: '/drafts', icon: Inbox },
      studio('ideas', '选题与素材', Compass, '选题'),
      { id: 'rankings', label: '榜单', to: '/rankings', icon: Trophy },
      { id: 'radar', label: '范式雷达', short: '雷达', to: '/radar', icon: Radar },
      studio('tools', '创作工具', Wrench, '工具'),
    ],
    groups: [
      {
        label: '排期与发布',
        links: [studio('board', '内容计划', Columns3), studio('ops', '发布管理', Gauge)],
      },
      {
        label: '互动与复盘',
        links: [
          studio('engage', '互动中心', MessagesSquare),
          studio('review', '发布复盘', ChartNoAxesCombined),
        ],
      },
    ],
  },
  account: {
    title: '我的 X',
    direct: [
      { id: 'overview', label: '总览', to: '/account', icon: LayoutDashboard },
      account('brief', '今日简报', Newspaper, '简报'),
      account('posts', '我的帖子', ListOrdered, '帖子'),
      account('articles', '我的长文', BookOpen, '长文'),
    ],
    groups: [
      {
        label: '账号分析',
        links: [
          account('trend', '账号走势', ChartLine),
          account('profile', '定位与写法', Compass),
          account('health', '健康与风险', Stethoscope),
          account('revenue', '创作者收益', BadgeDollarSign),
        ],
      },
      {
        label: '观察与提醒',
        links: [
          { id: 'watchlist', label: '观察名单', to: '/watchlist', icon: Eye },
          account('alerts', '全部提醒', Bell),
        ],
      },
    ],
  },
}

export const creatorPage = studio('voice', '创作者档案', UserRoundPen)
export const settingsPage: Destination = { id: 'settings', label: '设置', icon: Settings2, to: '/settings' }
export function studioRequest(params: URLSearchParams) {
  const tab = params.get('tab')
  if (tab === 'tools') return 'personal'
  const filter = new URLSearchParams()
  function include(...keys: string[]) {
    for (const key of keys) {
      const value = params.get(key)
      if (value) filter.set(key, value)
    }
  }
  if (tab === 'calendar' || tab === 'board') filter.set('tab', 'board')
  else if (tab === 'engage') {
    filter.set('tab', tab)
    include(params.get('view') === 'readers' ? 'view' : 'post')
  } else {
    include('tab', 'ref', 'idea')
    if (tab === 'ideas') include('goal')
    else if (!['review', 'ops', 'trials', 'voice', 'versions'].includes(tab || ''))
      include('topic', 'formula')
  }
  return 'writing-view?filter=' + encodeURIComponent(filter.toString())
}
export function navigationGroups(section: Section): NavGroup[] {
  const { direct, groups } = navigation[section]
  if (section === 'account') return [{ label: '我的 X', links: direct }, ...groups]
  const [write, drafts, ideas, rankings, radar, tools] = direct
  return [
    { label: '创作', links: [write, drafts, ideas, tools] },
    { label: '发现', links: [rankings, radar] },
    { label: '运营', links: groups.flatMap((group) => group.links) },
  ]
}

function sectionPath({ pathname, search, hash }: Pick<URL, 'pathname' | 'search' | 'hash'>) {
  const path = pathname.split('/')[2]
  const params = new URLSearchParams(search)
  const tab = params.get('tab')
  if (path === 'studio' || path === 'account') {
    if (path === 'account' && !tab && hash === '#alerts') return '/account?tab=alerts'
    if (path === 'studio') {
      if (tab === 'versions' || tab === 'voice') return '/studio?tab=tools'
      if (tab === 'calendar') return '/studio?tab=board'
      if (tab === 'trials') return '/studio?tab=review'
    }
    return '/' + path + (tab ? '?tab=' + encodeURIComponent(tab) : '')
  }
  if (path === 'polyglot' || path === 'tools') return '/studio?tab=tools'
  if (path === 'insight' || path === 'u') return '/rankings'
  return '/' + path
}

export function activePage(section: Section, location: Pick<URL, 'pathname' | 'search' | 'hash'>) {
  const { direct, groups } = navigation[section]
  const to = sectionPath(location)
  return (
    direct.find((link) => link.to === to) ??
    groups.flatMap((group) => group.links).find((link) => link.to === to) ??
    direct[0]
  )
}

export function currentDestination(
  section: Section | undefined,
  location: Pick<URL, 'pathname' | 'search' | 'hash'>,
) {
  const page = location.pathname.split('/')[2]
  if (page === 'settings') return settingsPage
  if (page === 'studio' && new URLSearchParams(location.search).get('tab') === 'voice') return creatorPage
  if (section) return activePage(section, location)
}

export function mergedDestination({ pathname, search, hash }: Pick<URL, 'pathname' | 'search' | 'hash'>) {
  const path = pathname.replace(/^\/(?:zh-CN|zh-TW|en)\//, '').replace(/\/$/, '')
  if (path === 'radar' && hash === '#your-writing') return '/account?tab=profile#writing'
  if (path === 'tools/textcard') return '/textcard/editor/' + search + hash
  if (path === 'tools/de-ai') {
    const params = new URLSearchParams(search)
    params.set('mode', 'human')
    return '/tools/rewrite-text?' + params + hash
  }
}
