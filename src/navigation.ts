import {
  BadgeDollarSign,
  Bell,
  BookOpen,
  CalendarDays,
  ChartLine,
  ChartNoAxesCombined,
  Columns3,
  Compass,
  Eye,
  Fingerprint,
  FlaskConical,
  GalleryHorizontalEnd,
  Gauge,
  Inbox,
  Layers,
  LayoutDashboard,
  ListOrdered,
  MessagesSquare,
  Newspaper,
  PenLine,
  Radar,
  Stethoscope,
  Trophy,
  UsersRound,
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
    ],
    groups: [
      {
        label: '创作工具',
        links: [
          studio('tools', '运营工具', Wrench),
          studio('versions', '一稿多用', Layers),
          studio('voice', '创作者档案', Fingerprint),
        ],
      },
      {
        label: '排期与发布',
        links: [
          studio('board', '内容看板', Columns3),
          studio('calendar', '内容日历', CalendarDays),
          studio('ops', '发布管理', Gauge),
        ],
      },
      {
        label: '互动与复盘',
        links: [
          studio('engage', '互动中心', MessagesSquare),
          { id: 'readers', label: '读者需求', to: '/studio?tab=engage&view=readers', icon: UsersRound },
          studio('review', '发布复盘', ChartNoAxesCombined),
          studio('trials', '创作实验', FlaskConical),
        ],
      },
    ],
  },
  account: {
    title: '个人账号',
    direct: [
      { id: 'overview', label: '总览', to: '/account', icon: LayoutDashboard },
      account('brief', '今日简报', Newspaper, '简报'),
      account('posts', '我的帖子', ListOrdered, '帖子'),
      account('articles', '我的长文', BookOpen, '长文'),
      account('cards', '我的卡片', GalleryHorizontalEnd, '卡片'),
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

function sectionPath({ pathname, search, hash }: Pick<URL, 'pathname' | 'search' | 'hash'>) {
  const path = pathname.split('/')[2]
  const params = new URLSearchParams(search)
  const tab = params.get('tab')
  if (path === 'studio' || path === 'account') {
    if (path === 'account' && !tab && hash === '#alerts') return '/account?tab=alerts'
    if (path === 'studio' && tab === 'engage' && params.get('view') === 'readers')
      return '/studio?tab=engage&view=readers'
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
