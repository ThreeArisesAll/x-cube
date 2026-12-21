import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { useLocation, Outlet } from 'react-router-dom'
import {
  Newspaper,
  UserRound,
  Trophy,
  Radar,
  Images,
  Wrench,
  PlugZap,
  Users,
  Gift,
  Coins,
  PanelLeftClose,
  PanelLeftOpen,
  SlidersHorizontal,
  ChevronDown,
  Check,
  Rows2,
  Rows4,
  Wallet,
  Eye,
  Settings,
  LogOut,
  Terminal,
  LayoutGrid,
  Database,
} from 'lucide-react'
import { A, lang, t, useApp, useLocal, integer } from '../core'
import { lastSnap, sum } from '../../shared/analytics'
import { same } from '../../shared/types'
import { Avatar, Modal } from './ui'
const nav = [
  ['今日简报', '/', Newspaper, ''],
  ['个人账号', '/account', UserRound, ''],
  ['榜单', '/rankings', Trophy, '找灵感'],
  ['范式雷达', '/radar', Radar, ''],
  ['提示词收集', '/prompts', Images, ''],
  ['运营工具', '/tools', Wrench, '工具'],
  ['MCP / CLI', '/mcp', PlugZap, ''],
  ['小组', '/groups', Users, '一起玩'],
  ['邀请有礼', '/referral', Gift, ''],
  ['创作者奖励', '/rewards', Coins, ''],
] as const
const themes = [
  ['dopamine', '多巴胺', ['#f5f3fd', '#fff', '#701fe6', '#e01a76']],
  ['pop', '波普', ['#fff6dd', '#fff', '#ffca00', '#d52b19']],
  ['forest', '护眼', ['#f1ead7', '#fcf7ef', '#345e32', '#ab4d26']],
  ['night', '夜幕', ['#0b0d17', '#1b2231', '#ac9afa', '#f077bc']],
  ['white', '极简白', ['#fff', '#fcfcfc', '#101318', '#f03500']],
] as const
function useDisplay() {
  const [theme, setTheme] = useLocal('theme', 'dopamine'),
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
export function Topbar({ guest = false }: { guest?: boolean }) {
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
  const balance = w && sum(w.ledger, (e) => e.points)
  const snap = w && lastSnap(w.people.find((p) => same(p.handle, w.me.handle)))
  const display = (
    <div className="menu-holder">
      <button
        className="top-trigger"
        aria-haspopup="menu"
        aria-label={t('显示设置')}
        aria-expanded={menu === 'display'}
        onClick={() => toggle('display')}
      >
        <SlidersHorizontal size={16} />
        <span className="not-phone">{t('显示设置')}</span>
        <ChevronDown size={14} className="not-phone" />
      </button>
      {menu === 'display' && (
        <div className="menu" role="menu" aria-label={t('显示设置')}>
          <small>{t('主题')}</small>
          {[themes[1], themes[0], ...themes.slice(2)].map(([id, name, palette]) => (
            <MenuRow selected={theme === id} key={id} onClick={() => setTheme(id)}>
              <span className="palette">
                {palette.map((color, i) => (
                  <i key={i} style={{ background: color }} />
                ))}
              </span>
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
      <A to="/" className="brand">
        <img src="/mark.svg" alt="" />
        <strong>{t('X创意工坊')}</strong>
      </A>
      <div className="top-actions">
        {guest ? (
          <>
            {!w && <A to="/tools">{t('运营工具')}</A>}
            {display}
            <A to="/account" className="btn primary sm">
              {t('直接使用')}
            </A>
          </>
        ) : (
          <>
            <A to="/wallet" title={'本地余额 ' + balance + ' 点'} className="top-trigger">
              <Coins size={14} className="accent" />
              <b>{balance}</b>
              <b className="accent not-phone">{t('点数')}</b>
            </A>
            {display}
            <div className="menu-holder">
              <button
                className="top-trigger"
                aria-label={t('账号菜单') + ' · ' + w.me.name}
                aria-haspopup="menu"
                aria-expanded={menu === 'account'}
                onClick={() => toggle('account')}
              >
                <Avatar name={w.me.name} src={w.me.avatar} />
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
                  {(
                    [
                      ['我的钱包', '/wallet', Wallet],
                      ['MCP / CLI', '/mcp', Terminal],
                      ['观察名单', '/watchlist', Eye],
                      ['设置', '/settings', Settings],
                    ] as const
                  ).map(([n, to, I]) => (
                    <A key={to} role="menuitem" className="menu-action" to={to}>
                      <I size={16} />
                      {t(n)}
                    </A>
                  ))}
                  <hr />
                  {w.me.browserOnly ? (
                    <A role="menuitem" className="menu-action" to="/login">
                      {t('切换或添加账号 →')}
                    </A>
                  ) : (
                    <button role="menuitem" className="menu-action" onClick={logout}>
                      <LogOut size={16} />
                      {t('退出登录')}
                    </button>
                  )}
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </header>
  )
}
export function Shell() {
  const { pathname } = useLocation(),
    path = pathname.replace(/^\/(?:zh-CN|zh-TW|en)/, '') || '/'
  const [collapsed, collapse] = useLocal('collapsed', false),
    [opened, show] = useState(false)
  const active = (href: string) =>
    href === '/'
      ? path === '/'
      : path === href || path.startsWith(href + '/') || (path === '/polyglot' && href === '/tools')
  useEffect(() => show(false), [pathname])
  const links = nav.map(([title, to, I, sep]) => (
    <div className="nav-entry" key={to}>
      {sep && (
        <div className="nav-sep">
          <span>{t(sep)}</span>
        </div>
      )}
      <A to={to} title={t(title)} className="nav-link" aria-current={active(to) ? 'page' : undefined}>
        <I size={16} />
        <span>{t(title)}</span>
      </A>
    </div>
  ))
  return (
    <div className={collapsed ? 'shell collapsed' : 'shell'}>
      <Topbar />
      <div className="frame">
        <aside className="rail">
          <nav aria-label={t('主导航')}>{links}</nav>
          <div className="rail-bottom">
            <A className="author line" to="/about" title={t('关于本机工作区')}>
              <Avatar name="创" size={27} src="/mark.svg" />
              <div>
                <b>{t('X创意工坊')}</b> <span>Local</span>
                <div>{t('更新动态 · 数据说明')} ↗</div>
              </div>
            </A>
            <button
              className="collapse line"
              aria-label={t(collapsed ? '展开侧栏' : '收起侧栏')}
              aria-expanded={!collapsed}
              onClick={() => collapse(!collapsed)}
            >
              {collapsed ? <PanelLeftOpen size={16} /> : <PanelLeftClose size={16} />}
              <span>{t('收起侧栏')}</span>
            </button>
          </div>
        </aside>
        <main id="main">
          <div className="page">
            <Outlet />
          </div>
        </main>
      </div>
      <nav className="tabbar">
        {[0, 2, 3, 1].map((n, i) => {
          const [, to, I] = nav[n]
          return (
            <A key={to} to={to} aria-current={active(to) ? 'page' : undefined}>
              <I size={20} />
              {t(['简报', '榜单', '雷达', '账号'][i])}
            </A>
          )
        })}
        <button onClick={() => show(true)}>
          <LayoutGrid size={20} />
          {t('全部')}
        </button>
      </nav>
      {opened && (
        <Modal title={t('全部')} close={() => show(false)}>
          <nav className="mobile-nav" onClick={() => show(false)}>
            {links}
            <A className="nav-link" to="/settings#data">
              <Database size={16} />
              {t('数据管理')}
            </A>
          </nav>
        </Modal>
      )}
    </div>
  )
}
