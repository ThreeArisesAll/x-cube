import { useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { useLocation } from 'react-router-dom'
import {
  ArrowRight,
  ChevronRight,
  CornerDownLeft,
  Feather,
  LayoutGrid,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
} from 'lucide-react'
import { A, t, useApp, useGo } from '../core'
import {
  currentDestination,
  creatorPage,
  navigation,
  navigationGroups,
  settingsPage,
  type Destination,
  type Section,
} from '../navigation'
import { useOpenSheets } from '../editorState'
import { toolSections } from '../tools/catalog'
import { Modal, SearchField } from './ui'
import './section-nav.css'

export function NewDraft() {
  const go = useGo()
  return (
    <button
      className="btn primary new-draft"
      title={t('新建草稿')}
      aria-label={t('新建草稿')}
      onClick={() => go('/studio?start=sheet-' + crypto.randomUUID())}
    >
      <Plus size={18} />
      <span>{t('新建草稿')}</span>
    </button>
  )
}

function move(event: KeyboardEvent<HTMLElement>) {
  const key = event.key
  if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(key)) return
  if (event.target instanceof HTMLInputElement && key !== 'ArrowDown') return
  const items = Array.from(
    event.currentTarget.querySelectorAll<HTMLElement>('input[type="search"],a,button:not(:disabled)'),
  ).filter((el) => el.getClientRects().length > 0)
  if (!items.length) return
  event.preventDefault()
  const index = items.indexOf(document.activeElement as HTMLElement)
  if (key === 'Home') items[0].focus()
  else if (key === 'End') items.at(-1)?.focus()
  else if (key === 'ArrowDown') items[(index + 1) % items.length].focus()
  else items[index <= 0 ? items.length - 1 : index - 1].focus()
}

export function SectionNav({
  section,
  collapsed,
  collapse,
  children,
}: {
  section?: Section
  collapsed?: boolean
  collapse?: () => void
  children: ReactNode
}) {
  const loc = useLocation(),
    active = currentDestination(section, loc)
  const { w } = useApp()
  const other = section === 'account' ? 'studio' : 'account'
  const OtherIcon = other === 'studio' ? Feather : LayoutGrid
  const toggleLabel = t(collapsed ? '展开导航' : '收起导航')
  function link({ id, to, label, icon: Icon }: Destination) {
    const title = t(id === 'write' ? '写作台' : label)
    const count =
      id === 'alerts'
        ? w.alerts.filter((a) => !a.read).length
        : id === 'drafts'
          ? w.drafts.filter((d) => d.status === '草稿').length
          : 0
    return (
      <A
        className="nav-link"
        key={id}
        to={to}
        aria-current={active?.id === id ? 'page' : undefined}
        aria-label={collapsed ? title : undefined}
        title={collapsed ? title : undefined}
      >
        <Icon size={18} aria-hidden="true" />
        <span>{title}</span>
        {count > 0 && <small>{count}</small>}
      </A>
    )
  }
  return (
    <nav className="section-nav" aria-label={t('主导航')} onKeyDown={move}>
      {collapse && (
        <div className="nav-brand">
          {!collapsed && (
            <A to="/studio" className="brand">
              <img src="/mark.svg" alt="" width={34} height={34} />
              {t('X 工坊')}
            </A>
          )}
          <button className="icon" title={toggleLabel} aria-label={toggleLabel} onClick={collapse}>
            {collapsed ? <PanelLeftOpen size={22} /> : <PanelLeftClose size={17} />}
          </button>
        </div>
      )}
      <NewDraft />
      {navigationGroups(section || 'studio').map(({ label, links }) => (
        <div className="nav-group" key={label} role="group" aria-label={t(label)}>
          <h2>{t(label)}</h2>
          {links.map(link)}
        </div>
      ))}
      <div className="nav-group nav-cross">
        <A
          to={navigation[other].direct[0].to}
          className="nav-link"
          aria-label={collapsed ? t(navigation[other].title) : undefined}
          title={t(navigation[other].title)}
        >
          <OtherIcon size={18} />
          <span>{t(navigation[other].title)}</span>
          <ChevronRight size={15} />
        </A>
        {link(creatorPage)}
      </div>
      <div className="nav-group nav-end">
        {link(settingsPage)}
        {children}
      </div>
    </nav>
  )
}

const pages = [
  ...(['studio', 'account'] as const).flatMap((s) =>
    navigationGroups(s).flatMap((g) =>
      g.links.map((p) =>
        p === navigation[s].direct[0] ? [navigation[s].title, p.to, p.label] : [p.label, p.to],
      ),
    ),
  ),
  ...toolSections.flatMap((g) => g.tools.map(([label, , , to]) => [label, to])),
  ['创作库', '/studio?tab=ideas#library'],
  ['日历', '/studio?tab=calendar'],
  ['创作实验', '/studio?tab=trials'],
  ['读者需求', '/studio?tab=engage&view=readers'],
  ['设置', '/settings'],
  ['密码保护', '/settings#password'],
  ['MCP / CLI', '/settings?tab=mcp'],
  ['采集设置', '/settings#collection'],
  ['运营指南', '/guides'],
  ['方法论', '/methodology'],
  ['隐私说明', '/privacy'],
]

function resultLabel(name: string, term: string, detail?: string) {
  if (!term) return name
  const at = name.toLowerCase().indexOf(term)
  const text = at >= 0 ? name : detail
  if (!text) return name
  const index = at >= 0 ? at : text.toLowerCase().indexOf(term)
  if (index < 0) return name
  const end = index + term.length
  const match = <mark>{text.slice(index, end)}</mark>
  if (at >= 0 && at < 10)
    return (
      <>
        {name.slice(0, at)}
        {match}
        {name.slice(end)}
      </>
    )
  const before = Array.from(text.slice(Math.max(0, index - 12), index))
    .slice(-6)
    .join('')
  const after = Array.from(text.slice(end, end + 160))
    .slice(0, 80)
    .join('')
  return (
    <>
      {name}
      <small className="ellipsis">
        {before.length < index && '…'}
        {before}
        {match}
        {after}
        {end + after.length < text.length && '…'}
      </small>
    </>
  )
}

export function QuickSearch({ close }: { close: () => void }) {
  const [query, set] = useState('')
  const list = useRef<HTMLDivElement>(null)
  const { w } = useApp()
  const sheets = useOpenSheets()
  const term = query.trim().toLowerCase()
  const filter = (s: string) => s.toLowerCase().includes(term)
  const pageTerm = term.replace(/\s/g, '')
  const matchesPage = (s: string) => s.toLowerCase().replace(/\s/g, '').includes(pageTerm)
  const results = [
    ...sheets
      .filter((s) => filter(s.title || t('未命名草稿')))
      .slice(0, 8)
      .map((s) => [s.title || t('未命名草稿'), t('编辑中'), s.to]),
    ...w.drafts
      .filter((d) => filter([d.articleTitle, d.derivation?.title, d.brief?.topic, d.text].join(' ')))
      .sort((a, b) => b.updated - a.updated)
      .slice(0, 10)
      .map((d) => [
        d.articleTitle || d.derivation?.title || d.text,
        t(d.status),
        '/drafts?draft=' + d.id,
        [d.derivation?.title, d.brief?.topic, d.text].join(' ').trim(),
      ]),
    ...(w.ideas || [])
      .filter((i) => filter(i.title + ' ' + i.notes))
      .slice(0, 10)
      .map((i) => [i.title, t(i.kind), '/studio?idea=' + i.id, i.notes]),
    ...pages
      .filter(([name, , alias]) =>
        [name, alias].some((label) => label && (matchesPage(label) || matchesPage(t(label)))),
      )
      .map(([name, to]) => [t(name), t('页面'), to]),
  ]
  return (
    <Modal className="quick-search" title="搜索与跳转" close={close}>
      <div
        className="stack"
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing) return
          if (e.key === 'Escape') {
            e.preventDefault()
            close()
            return
          }
          if (e.key === 'Enter' && e.target instanceof HTMLInputElement) {
            e.preventDefault()
            list.current?.querySelector('a')?.click()
          } else move(e)
        }}
      >
        <SearchField
          data-initial-focus
          value={query}
          label="搜索草稿、素材或页面"
          onFocus={() => list.current?.scrollTo(0, 0)}
          onChange={(e) => set(e.target.value)}
        />
        <div className="quick-results" key={term} ref={list}>
          {results.map(([name, kind, to, detail], i) => (
            <A key={to + i} to={to} className="line" onClick={close}>
              <span className="grow ellipsis" title={name}>
                {resultLabel(name, term, detail)}
              </span>
              <small>{kind}</small>
              <CornerDownLeft className="result-enter" size={16} />
              <ArrowRight className="result-go" size={16} />
            </A>
          ))}
          {!results.length && (
            <div className="empty" role="status">
              {t('没有匹配结果，请更换关键词。')}
            </div>
          )}
        </div>
      </div>
    </Modal>
  )
}
