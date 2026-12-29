import { createPortal } from 'react-dom'
import { useEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import {
  BookOpen,
  Compass,
  Feather,
  FileText,
  Grid2X2,
  Inbox,
  LayoutGrid,
  Paperclip,
  PenLine,
  Search,
  Settings,
  Sun,
} from 'lucide-react'
import { A, t, useApp } from '../core'
import { entryPath } from '../../shared/knowledge'
import { useKnowledge } from '../creation/KnowledgePicker'
import { activePage, isToday, navigation, type Destination, type Section } from '../navigation'
import { Modal } from './ui'
import './section-nav.css'

const today = { id: 'today', to: '/studio', label: '今日选题', icon: Sun }
const { studio, account } = navigation
const directory = [
  { label: '创作', links: [today, ...studio.direct.slice(0, 4)] },
  {
    label: '灵感与工具',
    links: [
      ...studio.direct.slice(4),
      { id: 'versions', to: '/studio?tab=versions', label: '一稿多用', icon: Feather },
      { id: 'voice', to: '/studio?tab=voice', label: '创作者档案', icon: PenLine },
    ],
  },
  { label: '排期与复盘', links: studio.groups.flatMap((g) => g.links) },
  { label: account.title, links: account.direct },
  ...account.groups,
  { label: '工作区', links: [{ id: 'settings', to: '/settings', label: '设置', icon: Settings }] },
]
const sections = [
  [today, ['today']],
  [studio.direct[0], ['write', 'drafts', 'tools']],
  [studio.direct[2], ['ideas', 'knowledge', 'rankings', 'radar']],
  [studio.groups[1].links[1], ['board', 'ops', 'engage', 'review']],
  [account.direct[0], ['account']],
] as const
function usePage(section?: Section) {
  const loc = useLocation()
  if (!section) return 'settings'
  if (loc.pathname.endsWith('/studio') && isToday(loc.search)) return 'today'
  return activePage(section, loc).id
}

export function SectionNav({ section }: { section?: Section }) {
  const id = usePage(section)
  const active = section === 'account' ? 'account' : id
  return (
    <nav className="primary-nav" aria-label={t('主导航')}>
      {sections.map(([link, ids]) => (
        <A key={link.id} to={link.to} aria-current={ids.some((key) => key === active) ? 'page' : undefined}>
          {t(link.id === 'overview' ? account.title : link.label)}
        </A>
      ))}
    </nav>
  )
}

function Directory({ close, section, search }: { close: () => void; section?: Section; search: boolean }) {
  const { w } = useApp()
  const [input, set] = useState('')
  const query = input.trim().toLowerCase()
  const field = useRef<HTMLInputElement>(null)
  const knowledge = useKnowledge(!!query)
  const id = usePage(section)
  useEffect(() => {
    if (search) field.current?.focus()
  }, [search])
  const matches = (...parts: (string | undefined)[]) => parts.join(' ').toLowerCase().includes(query)
  const groups: { label: string; links: Destination[] }[] = directory.map((g) => ({
    label: g.label,
    links: g.links.filter((l) => matches(t(l.label), t(g.label), l.label)),
  }))
  if (query) {
    groups.unshift(
      {
        label: '草稿箱',
        links: w.drafts
          .filter((d) => matches(d.text, d.brief?.title, d.brief?.topic, d.brief?.angle))
          .slice(0, 6)
          .map((d) => ({
            id: d.id,
            label: d.brief?.title || d.brief?.topic || d.text,
            to: '/drafts?draft=' + encodeURIComponent(d.id),
            icon: FileText,
          })),
      },
      {
        label: '选题与素材',
        links: (w.ideas || [])
          .filter((i) => matches(i.title, i.topic, i.notes, i.angle, ...i.links))
          .slice(0, 6)
          .map((i) => ({
            id: i.id,
            label: i.title,
            to: '/studio?tab=ideas&item=' + encodeURIComponent(i.id) + '#library',
            icon: Paperclip,
          })),
      },
      {
        label: '个人知识库',
        links: (knowledge.items || [])
          .filter((i) => matches(i.title, i.topic, i.body))
          .slice(0, 6)
          .map((i) => ({ id: i.id, label: i.title, to: entryPath(i.id), icon: BookOpen })),
      },
    )
  }
  return (
    <Modal wide title={search ? '搜索工作区' : '全部功能'} className="directory" close={close}>
      <div
        className="stack"
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing) return
          const items = Array.from(e.currentTarget.querySelectorAll('a'))
          const i = items.findIndex((a) => a === document.activeElement)
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault()
            const target = i + (e.key === 'ArrowDown' ? 1 : -1)
            if (target < 0 || target >= items.length) field.current?.focus()
            else items[target].focus()
          } else if (e.key === 'Enter' && query && document.activeElement === field.current) {
            e.preventDefault()
            items[0]?.click()
          }
        }}
      >
        <input
          ref={field}
          type="search"
          placeholder={t('搜索功能、草稿、选题、素材和知识')}
          aria-label={t('搜索工作区')}
          value={input}
          onChange={(e) => set(e.target.value)}
        />
        <div className="directory-list">
          {groups
            .filter((g) => g.links.length)
            .map((g) => (
              <section key={g.label}>
                <h3>{t(g.label)}</h3>
                {g.links.map(({ to, icon: Icon, label, id: key }) => (
                  <A key={to} to={to} onClick={close} aria-current={key === id ? 'page' : undefined}>
                    <Icon size={17} />
                    <span className="ellipsis">{t(label)}</span>
                  </A>
                ))}
              </section>
            ))}
        </div>
        {query && knowledge.error && <p className="bad">{t(knowledge.error)}</p>}
        {groups.every((g) => !g.links.length) && (
          <p className="empty">{t(knowledge.loading ? '加载中…' : '没有匹配的内容')}</p>
        )}
      </div>
    </Modal>
  )
}

const dock = [
  ['today', '今日', '/studio', Sun],
  ['ideas', '素材', '/studio?tab=ideas', Compass],
  ['write', '写作', '/studio?tab=write', PenLine],
  ['drafts', '草稿', '/drafts', Inbox],
] as const
export function Finder({ section }: { section?: Section }) {
  const [mode, set] = useState<'browse' | 'search'>()
  const loc = useLocation()
  const id = usePage(section)
  useEffect(() => set(undefined), [loc])
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (
        (event.metaKey || event.ctrlKey) &&
        event.key.toLowerCase() === 'k' &&
        !event.isComposing &&
        !document.querySelector('dialog[open]')
      ) {
        event.preventDefault()
        set('search')
      }
    }
    document.addEventListener('keydown', key)
    return () => document.removeEventListener('keydown', key)
  }, [])
  return (
    <>
      <button
        className="top-trigger"
        title={t('搜索工作区') + ' · ⌘ K / Ctrl K'}
        aria-label={t('搜索工作区')}
        aria-keyshortcuts="Meta+k Control+k"
        onClick={() => set('search')}
      >
        <Search size={20} />
      </button>
      <button
        className="top-trigger browse"
        title={t('全部功能')}
        aria-label={t('全部功能')}
        onClick={() => set('browse')}
      >
        <Grid2X2 size={19} />
      </button>
      {createPortal(
        <nav className="dock" aria-label={t('快捷导航')}>
          {dock.map(([key, label, to, Icon]) => (
            <A key={key} to={to} aria-current={id === key ? 'page' : undefined}>
              <Icon size={18} />
              {t(label)}
            </A>
          ))}
          <button onClick={() => set('browse')}>
            <LayoutGrid size={18} />
            {t('更多')}
          </button>
        </nav>,
        document.body,
      )}
      {mode && <Directory section={section} search={mode === 'search'} close={() => set(undefined)} />}
    </>
  )
}
