import { Appearance, useDisplay } from './Appearance'
import { Suspense, useEffect, useState } from 'react'
import { useLocation, Outlet } from 'react-router-dom'
import {
  Bell,
  SlidersHorizontal,
  ChevronsUpDown,
  Eye,
  Settings,
  LogOut,
  Menu,
  Search,
  Sun,
  Moon,
  LockKeyhole,
  UsersRound,
} from 'lucide-react'
import { A, lang, t, useApp, useLocal, integer, OnRoute } from '../core'
import { lastSnap } from '../../shared/analytics'
import { same } from '../../shared/types'
import { Avatar, Busy, HeadingSlot, Modal } from './ui'
import { MasterSwitch } from './CollectionSwitch'
import { QuickSearch, SectionNav } from './SectionNav'
import { currentDestination, type Section } from '../navigation'

function ProfileMenu({ close }: { close: () => void }) {
  const { w, logout } = useApp()
  const snap = lastSnap(w.people.find((p) => same(p.handle, w.me.handle)))
  return (
    <Modal title="工作区管理" close={close}>
      <div className="stack-sm profile-menu">
        <div className="line identity">
          <Avatar name={w.me.name} src={w.me.avatar} size={40} />
          <div className="grow">
            <b>{w.me.name}</b>
            <div className="small muted">{w.me.browserOnly ? t('仅保存在本机') : '@' + w.me.handle}</div>
            <small className="muted">
              {t('粉丝')} {integer(snap?.followers)} · {w.me.field}
            </small>
          </div>
        </div>
        <A className="menu-action" to="/watchlist">
          <Eye size={17} />
          {t('观察名单')}
        </A>
        <A className="menu-action" to="/settings#password">
          <LockKeyhole size={17} />
          {t('密码保护')}
        </A>
        <A className="menu-action" to="/login">
          <UsersRound size={17} />
          {t('切换或添加账号 →')}
        </A>
        {!w.me.browserOnly && (
          <button className="menu-action" onClick={logout}>
            <LogOut size={17} />
            {t('退出登录')}
          </button>
        )}
      </div>
    </Modal>
  )
}
function ProfileButton({ show, collapsed }: { show: () => void; collapsed: boolean }) {
  const { w } = useApp()
  const name = t('账号菜单') + ' · ' + w.me.name
  return (
    <button
      className="profile-button"
      title={name}
      aria-label={collapsed ? name : undefined}
      aria-description={t('账号菜单')}
      aria-haspopup="dialog"
      onClick={show}
    >
      <span aria-hidden="true">
        <Avatar name={w.me.name} src={w.me.avatar} size={32} />
      </span>
      <span className="ellipsis">{w.me.name}</span>
      <ChevronsUpDown size={16} />
    </button>
  )
}

function mastClass(id?: string) {
  if (id === 'write') return ' studio-mast'
  return ['rankings', 'ideas', 'radar', 'engage', 'brief', 'watchlist'].includes(id || '')
    ? ' discovery-mast'
    : ''
}

type Overlay = 'nav' | 'profile' | 'display' | 'search' | null
export function Topbar({
  guest = false,
  section,
  heading,
}: {
  guest?: boolean
  section?: Section
  heading?: (node: HTMLDivElement | null) => void
}) {
  const app = useApp()
  const loc = useLocation()
  const [modal, open] = useState<Overlay>(null)
  const [small, collapse] = useLocal('collapsed', false)
  const display = useDisplay()
  const dark = display.theme === 'night'
  const page = currentDestination(section, loc)
  useEffect(() => {
    open(null)
  }, [loc])
  useEffect(() => {
    if (guest) return
    const search = (e: KeyboardEvent) => {
      if (e.isComposing || !(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== 'k') return
      e.preventDefault()
      if (!document.querySelector('dialog[open]')) open('search')
    }
    window.addEventListener('keydown', search)
    return () => window.removeEventListener('keydown', search)
  }, [guest])
  const close = () => open(null)
  const user = <ProfileButton show={() => open('profile')} collapsed={small && modal !== 'nav'} />
  const mode = t(dark ? '切换浅色' : '切换深色')
  return (
    <>
      <a className="skip" href="#main">
        {t('跳到正文')}
      </a>
      {!guest && (
        <aside className="sidebar" data-compact={small}>
          <SectionNav section={section} collapsed={small} collapse={() => collapse(!small)}>
            {user}
          </SectionNav>
        </aside>
      )}
      <header className={'mast' + (guest ? ' guest-mast' : mastClass(page?.id))}>
        <div className="mast-inner">
          <div className="mast-intro">
            {guest ? (
              <A to="/studio" className="brand">
                <img src="/mark.svg" alt="" width={34} height={34} />
                {t('X 工坊')}
              </A>
            ) : (
              <>
                <button
                  className="mast-trigger drawer-toggle"
                  aria-haspopup="dialog"
                  title={t('打开导航')}
                  aria-label={t('打开导航')}
                  onClick={() => open('nav')}
                >
                  <Menu size={20} />
                </button>
                <div className="mast-name" ref={heading}>
                  {page?.id === 'write' && (
                    <time>
                      {new Intl.DateTimeFormat(lang, {
                        month: 'long',
                        day: 'numeric',
                        weekday: 'long',
                      }).format(new Date())}
                    </time>
                  )}
                </div>
              </>
            )}
          </div>
          <div className="top-actions" role="group" aria-label={t('顶部工具')}>
            {!guest && (
              <>
                <button
                  className="mast-trigger"
                  title={t('搜索与跳转')}
                  aria-label={t('搜索与跳转') + ' ⌘ K'}
                  aria-keyshortcuts="Meta+K Control+K"
                  aria-haspopup="dialog"
                  onClick={() => open('search')}
                >
                  <Search size={18} />
                  <kbd aria-hidden="true">⌘ K</kbd>
                </button>
                <div className="mast-collection">
                  <MasterSwitch compact />
                </div>
              </>
            )}
            <button
              className="mast-trigger"
              onClick={() => display.setTheme(dark ? 'light' : 'night')}
              title={mode}
              aria-label={mode}
            >
              {dark ? <Sun size={18} /> : <Moon size={18} />}
            </button>
            {!guest && (
              <A
                className="mast-trigger reminders"
                to="/account?tab=alerts"
                title={t('提醒')}
                aria-label={t('提醒')}
                aria-description={app.w.alerts.filter((a) => !a.read).length + ' ' + t('条未读')}
              >
                <Bell size={18} />
                {app.w.alerts.some((a) => !a.read) && <i aria-hidden="true" />}
              </A>
            )}
            <button
              className="mast-trigger"
              title={t('显示设置')}
              aria-label={t('显示设置')}
              aria-haspopup="dialog"
              onClick={() => open('display')}
            >
              <SlidersHorizontal size={18} />
            </button>
            {guest && (
              <A className="mast-trigger" to="/settings" title={t('设置')} aria-label={t('设置')}>
                <Settings size={18} />
              </A>
            )}
          </div>
        </div>
      </header>
      {modal === 'nav' && (
        <Modal className="drawer" title="X 工坊" close={close}>
          <SectionNav section={section}>
            <MasterSwitch compact />
            {user}
          </SectionNav>
        </Modal>
      )}
      {modal === 'profile' && <ProfileMenu close={close} />}
      {modal === 'display' && (
        <Modal title="显示设置" close={close}>
          <Appearance />
        </Modal>
      )}
      {modal === 'search' && <QuickSearch close={close} />}
    </>
  )
}
export function Shell({ section, loading }: { section?: Section; loading: boolean }) {
  const [slot, heading] = useState<HTMLDivElement | null>(null)
  return (
    <div className="shell">
      <Topbar section={section} heading={heading} />
      <main id="main" tabIndex={-1}>
        <div className="page">
          <HeadingSlot.Provider value={slot}>
            <Suspense fallback={<Busy />}>
              {loading ? (
                <Busy />
              ) : (
                <>
                  <OnRoute />
                  <Outlet />
                </>
              )}
            </Suspense>
          </HeadingSlot.Provider>
        </div>
      </main>
    </div>
  )
}
