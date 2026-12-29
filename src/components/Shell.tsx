import { Suspense, useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { useLocation, Outlet } from 'react-router-dom'
import {
  ArrowRight,
  Bell,
  SlidersHorizontal,
  ChevronDown,
  Check,
  Rows2,
  Rows4,
  Eye,
  Settings,
  LogOut,
} from 'lucide-react'
import { A, lang, t, useApp, useLocal, integer, OnRoute } from '../core'
import { lastSnap } from '../../shared/analytics'
import { same } from '../../shared/types'
import { Avatar, Busy } from './ui'
import { MasterSwitch } from './CollectionSwitch'
import { Finder, SectionNav } from './SectionNav'
import type { Section } from '../navigation'

const themes = [
  ['light', '琉璃合稿', '#5930b8'],
  ['slate', '雾蓝', '#455e83'],
  ['forest', '护眼', '#476545'],
  ['white', '极简白', '#27292b'],
  ['night', '夜幕', '#23183b'],
] as const
function useDisplay() {
  const [selection, setTheme] = useLocal('theme', 'light'),
    theme = themes.find(([id]) => id === selection)?.[0] ?? 'light',
    [density, setDensity] = useLocal('density', 'comfort')
  useEffect(() => {
    const root = document.documentElement
    root.dataset.theme = theme
    root.dataset.density = density
  }, [theme, density])
  return { theme, setTheme, density, setDensity }
}
function MenuRow({
  children,
  onClick,
  selected,
}: {
  children: ReactNode
  onClick: () => void
  selected: boolean
}) {
  return (
    <button className="menu-row" role="menuitemradio" aria-checked={selected} onClick={onClick}>
      {selected ? <Check size={15} /> : <span />}
      {children}
    </button>
  )
}
export function Topbar({ guest = false, section }: { guest?: boolean; section?: Section }) {
  const { w, logout } = useApp() || {}
  const { theme, setTheme, density, setDensity } = useDisplay()
  const [menu, set] = useState(''),
    loc = useLocation()
  useEffect(() => {
    set('')
  }, [loc])
  useEffect(() => {
    const close = (e: PointerEvent) => {
      if (!(e.target as Element).closest('.menu-holder')) set('')
    }
    const esc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') set('')
    }
    document.addEventListener('pointerdown', close)
    document.addEventListener('keydown', esc)
    return () => {
      document.removeEventListener('pointerdown', close)
      document.removeEventListener('keydown', esc)
    }
  }, [])
  const toggle = (name: string) => set(menu === name ? '' : name)
  const snap = w && lastSnap(w.people.find((p) => same(p.handle, w.me.handle)))
  const display = (
    <div className="menu-holder">
      <button
        className="top-trigger"
        aria-haspopup="menu"
        aria-label={t('显示设置')}
        title={t('显示设置')}
        aria-expanded={menu === 'display'}
        onClick={() => toggle('display')}
      >
        <SlidersHorizontal size={18} />
      </button>
      {menu === 'display' && (
        <div className="menu" role="menu" aria-label={t('显示设置')}>
          <small>{t('主题')}</small>
          {themes.map(([id, name, color]) => (
            <MenuRow selected={theme === id} key={id} onClick={() => setTheme(id)}>
              <span className="palette" style={{ backgroundColor: color }} />
              {t(name)}
            </MenuRow>
          ))}
          <hr />
          <small>{t('密度')}</small>
          {(
            [
              ['compact', '紧凑', '一屏看更多条目', Rows4],
              ['comfort', '舒适', '间距更松、正文多一行', Rows2],
            ] as const
          ).map(([id, name, help, I]) => (
            <MenuRow selected={density === id} key={id} onClick={() => setDensity(id)}>
              <I size={16} />
              <span>
                {t(name)}
                <small>{t(help)}</small>
              </span>
            </MenuRow>
          ))}
          <hr />
          <small>{t('语言')}</small>
          {Object.entries({ 'zh-CN': '简体中文', 'zh-TW': '繁體中文', en: 'English' }).map(
            ([code, name]) => (
              <MenuRow
                key={code}
                selected={lang === code}
                onClick={() => {
                  location.href =
                    '/' + code + loc.pathname.replace(/^\/(?:zh-CN|zh-TW|en)/, '') + loc.search + loc.hash
                }}
              >
                <span className="lang-option">{name}</span>
              </MenuRow>
            ),
          )}
        </div>
      )}
    </div>
  )
  return (
    <header className="top">
      <a className="skip" href="#main">
        {t('跳到正文')}
      </a>
      <A to="/studio" className="brand" aria-label={t('首页')}>
        <img src="/mark.svg" alt="" />
        <span>{t('X 工坊')}</span>
      </A>
      {!guest && <SectionNav section={section} />}
      <div className="top-actions" role="group" aria-label={t('顶部工具')}>
        {!guest && (
          <>
            <Finder section={section} />
            <A
              to="/account?tab=alerts"
              className="top-trigger reminders"
              title={t('提醒')}
              aria-label={t('提醒')}
            >
              <Bell size={18} />
              {w.alerts.some((alert) => !alert.read) && <i />}
            </A>
          </>
        )}
        {display}
        {guest && (
          <A to="/settings" className="top-trigger" title={t('设置')} aria-label={t('设置')}>
            <Settings size={18} />
          </A>
        )}
        {!guest && (
          <div className="menu-holder">
            <button
              className="top-trigger"
              aria-label={t('账号菜单') + ' · ' + w.me.name}
              aria-haspopup="menu"
              aria-expanded={menu === 'account'}
              onClick={() => toggle('account')}
            >
              <Avatar name={w.me.name} src={w.me.avatar} />
              <span className="workspace-name ellipsis">{w.me.name}</span>
              <ChevronDown className="not-phone" size={14} />
            </button>
            {menu === 'account' && (
              <div role="menu" className="menu account-menu">
                <div className="line identity">
                  <Avatar name={w.me.name} src={w.me.avatar} size={36} />
                  <div>
                    <b>{w.me.name}</b>
                    <div className="small muted">
                      {w.me.browserOnly ? t('仅保存在本机') : '@' + w.me.handle}
                    </div>
                    <small>
                      {t('粉丝')} {integer(snap?.followers)} · {w.me.field}
                    </small>
                  </div>
                </div>
                <hr />
                <A role="menuitem" className="menu-action" to="/settings">
                  <Settings size={16} />
                  {t('设置')}
                </A>
                <div className="between account-switch">
                  <A to="/settings#collection" className="link">
                    {t('采集设置')}
                  </A>
                  <MasterSwitch compact />
                </div>
                <A role="menuitem" className="menu-action" to="/watchlist">
                  <Eye size={16} />
                  {t('观察名单')}
                </A>
                <hr />
                <A role="menuitem" className="menu-action" to="/settings#password">
                  {t('密码保护')}
                </A>
                <A role="menuitem" className="menu-action" to="/login">
                  {t('切换或添加账号')} <ArrowRight aria-hidden="true" size={15} />
                </A>
                {!w.me.browserOnly && (
                  <button role="menuitem" className="menu-action" onClick={logout}>
                    <LogOut size={16} />
                    {t('退出登录')}
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </header>
  )
}

export function Shell({ section, loading }: { section?: Section; loading: boolean }) {
  return (
    <div className="shell">
      <Topbar section={section} />
      <main id="main">
        <div className="page">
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
        </div>
      </main>
    </div>
  )
}
