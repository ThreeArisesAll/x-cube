import { dailyRoute } from '../shared/dailyLink'
import { t } from './core'
import { useState, useEffect, lazy, Suspense, useCallback, useRef } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom'
import type { Workshop } from '../shared/types'
import {
  AppContext,
  loginForCurrent,
  setWorkspace,
  request,
  notify,
  Notices,
  lang,
  OnRoute,
  initLanguage,
  errText,
  useJob,
  local,
} from './core'
import { Shell, Topbar } from './components/Shell'
import { Box, Button, Busy, Header } from './components/ui'
import './styles/base.css'
import './styles/shell.css'
import './components/collection.css'
import Home from './pages/Home'
import { CollectionProvider } from './collection'
import { Guest, Shared, InviteNote } from './pages/Public'
const Studio = lazy(() => import('./pages/Studio'))
const Rankings = lazy(() => import('./pages/Rankings'))
const Details = lazy(() => import('./pages/Details'))
const Account = lazy(() => import('./pages/Account'))
const Radar = lazy(() => import('./pages/Radar'))
const Prompts = lazy(() => import('./pages/Prompts'))
const Tools = lazy(() => import('./tools/Tools'))
const TextEditor = lazy(() => import('./tools/TextEditor'))
const TemplateWall = lazy(() => import('./tools/TemplateWall'))
const Mcp = lazy(() => import('./pages/Mcp'))
const Polyglot = lazy(() => import('./pages/Polyglot'))
const Groups = lazy(() => import('./pages/Groups'))
const Community = lazy(() => import('./pages/Community'))
const Settings = lazy(() => import('./pages/Settings'))
const Docs = lazy(() => import('./pages/Docs'))
function Login() {
  const [handles, set] = useState<{ name: string; handle: string }[]>([]),
    [handle, choose] = useState(''),
    [name, rename] = useState('')
  const { busy, error, run } = useJob()
  const loc = useLocation(),
    params = new URLSearchParams(loc.search)
  const code = params.get('invite') || params.get('group') || ''
  useEffect(() => {
    request<typeof handles>('profiles').then(set)
  }, [])
  function enter(h: string) {
    run(async () => {
      await request('session', {
        handle: h,
        name,
        invite: params.get('invite'),
        group: params.get('group'),
      })
      localStorage.setItem('xw.sessionChanged', String(Date.now()))
      location.replace(
        local(
          params.has('group')
            ? '/groups/' + params.get('group')!
            : params.get('next')?.match(/^\/[a-z]/)
              ? params.get('next')!
              : '/',
        ),
      )
    })
  }
  return (
    <>
      <Topbar guest />
      <div className="page" style={{ padding: '52px 16px', maxWidth: 550 }}>
        <Header title={t('X创意工坊')} sub={t('从热帖找灵感，补上自己的实测，回来看表现。')} />
        <Box title={t('打开本地工作区')}>
          <form
            className="stack"
            onSubmit={(e) => {
              e.preventDefault()
              enter(handle)
            }}
          >
            {code && <InviteNote code={code} />}
            {handles.map((h) => (
              <Button disabled={busy} key={h.handle} onClick={() => enter(h.handle)}>
                {h.name} · @{h.handle}
              </Button>
            ))}
            <label className="field">
              {t('X 用户名')}
              <input
                value={handle}
                onChange={(e) => choose(e.target.value)}
                placeholder={t('@用户名')}
                required
              />
            </label>
            <label className="field">
              {t('显示名称（选填）')}
              <input value={name} onChange={(e) => rename(e.target.value)} />
            </label>
            <Button type="submit" tone="primary" busy={busy}>
              {t('进入工作区')}
            </Button>
            {error && <p className="bad">{error}</p>}
            <p className="small muted">
              {t('仅本机使用，不会收集 X 密码或登录凭证。用户名用于整理公开数据，不验证身份。')}
            </p>
          </form>
        </Box>
      </div>
    </>
  )
}
function pageRequest(pathname: string, search: string) {
  const part = pathname.replace(/^\/(?:zh-CN|zh-TW|en)(?:\/|$)/, '').replace(/\/$/, '')
  const q = new URLSearchParams(search)
  const creator = part.match(/^(?:u|rankings\/accounts)\/(\w{1,15})$/)
  if (creator) return 'creator/' + creator[1]
  const entry = part.match(/^insight\/(\d{5,23})$/)
  if (entry) return 'entry/' + entry[1]
  const daily = dailyRoute(part, search)
  if (daily) return 'daily-board/' + daily.kind + '?filter=' + encodeURIComponent(daily.filter)
  if (part === '') return 'research/brief'
  if (part === 'drafts') return 'writing-view'
  if (part === 'studio') return 'writing-view?filter=' + encodeURIComponent(search)
  if (part.startsWith('radar/topics/')) {
    const topic = part.slice('radar/topics/'.length)
    try {
      q.set('name', decodeURIComponent(topic))
    } catch {
      q.set('name', topic)
    }
    return 'topic-view?filter=' + encodeURIComponent(q.toString())
  }
  if (part === 'radar') {
    const span = q.get('window')
    const sort = q.get('sort') || 'authors'
    const page = Number(q.get('page'))
    return (
      'research/radar?' +
      new URLSearchParams({
        days: span === '24h' ? '1' : span === '72h' ? '3' : '7',
        sort: ['posts', 'growth', 'latest'].includes(sort) ? sort : 'authors',
        page: String(Number.isSafeInteger(page) && page > 0 ? page : 1),
      })
    )
  }
  if (part === 'account' && q.get('tab') === 'articles') return 'article-view'
  if (
    (part === 'account' && q.get('tab') === 'cards') ||
    part === 'tools/account-duel' ||
    part === 'tools/my-cards'
  )
    return 'cards'
  if (part.startsWith('tools/account-')) return 'my-posts'
  if (part === 'account' && q.get('tab') === 'posts') {
    const post = q.get('post') || ''
    return /^\d{5,23}$/.test(post) ? 'my-posts?post=' + post : 'my-posts'
  }
  if (part === 'account') return 'research/account'
  if (part === 'rankings') return 'live-board?filter=' + encodeURIComponent(search)
  if (part === 'rankings/signals') return 'signals'
  if (part === 'rankings/accounts') return 'live-accounts?filter=' + encodeURIComponent(search)
  if (/^rankings\/articles(?:\/\d+)?$/.test(part)) return 'article-view'
  if (part === 'settings' || part === 'watchlist') return 'collection-view'
  if (part === 'mcp') return 'collection-view'
  if (/^groups\/[a-z0-9]{20}$/i.test(part)) return 'personal?group=' + part.split('/')[1]
  return 'personal'
}
function App() {
  const loc = useLocation()
  const [signedIn, setSignedIn] = useState<boolean>()
  const screen = pageRequest(loc.pathname, loc.search)
  const route =
    signedIn === false
      ? /^(?:live-board|live-accounts|article-view|entry|creator|daily-board)(?:[/?]|$)/.test(screen)
        ? 'public/' + screen
        : 'public'
      : screen
  const scope = useRef(route)
  const loaded = useRef('')
  scope.current = route
  const isLogin = loc.pathname.endsWith('/login')
  const invite = loc.pathname.match(/^\/(i|g)\/([a-z0-9]+)$/i)

  const [w, set] = useState<Workshop>(),
    [error, fail] = useState('')
  const serial = useRef(0),
    applied = useRef(0)
  const reload = useCallback(async () => {
    const ticket = ++serial.current
    const page = scope.current
    const next = await request<Workshop>(page)
    if (ticket < applied.current || page !== scope.current) return
    loaded.current = page
    applied.current = ticket
    setWorkspace(next.me.id)
    set(next)
  }, [])
  useEffect(() => {
    request<{ loggedIn: boolean }>('connect', {})
      .then(({ loggedIn }) => setSignedIn(loggedIn))
      .catch((e) => fail(errText(e)))
  }, [])
  useEffect(() => {
    if (signedIn === undefined || route === loaded.current) return
    const timer = setTimeout(
      () => void reload().catch((e) => fail(errText(e))),
      route.includes('live-board') && loc.search.includes('q=') ? 160 : 0,
    )
    return () => clearTimeout(timer)
  }, [route, reload, signedIn])
  useEffect(() => {
    const sync = (e: StorageEvent) => {
      if (e.key === 'xw.sessionChanged') location.reload()
    }
    window.addEventListener('storage', sync)
    return () => window.removeEventListener('storage', sync)
  }, [])
  const user = w?.me.id
  async function act<T = unknown>(op: string, body: object = {}, success?: string) {
    if (!user) {
      location.href = loginForCurrent()
      return
    }
    try {
      const { result } = await request<{ result: T }>('action/' + op, body)
      await reload()
      if (success) notify(success)
      return result
    } catch (e) {
      notify(errText(e))
      return undefined
    }
  }
  async function logout() {
    await request('session', { action: 'logout' })
    localStorage.setItem('xw.sessionChanged', String(Date.now()))
    location.href = '/' + lang
  }
  if (error)
    return (
      <div className="empty">
        {error}
        <Button onClick={() => location.reload()}>{t('重新加载')}</Button>
      </div>
    )
  if (!w) return <Busy />
  if (
    loaded.current.split('?')[0] !== route.split('?')[0] ||
    (/^(?:writing|topic)-view/.test(route) && loaded.current !== route)
  )
    return <Busy />
  if (/^\/s\//.test(loc.pathname))
    return (
      <Routes>
        <Route path="/s/:id" element={<Shared />} />
      </Routes>
    )
  if (invite)
    return (
      <Navigate
        to={
          invite[1] === 'g' && user
            ? local('/groups/' + invite[2])
            : local('/login?' + (invite[1] === 'g' ? 'group' : 'invite') + '=' + invite[2])
        }
        replace
      />
    )
  if (isLogin) return <Login />
  if (!user) {
    if (loc.pathname === '/' || /^\/(zh-CN|zh-TW|en)\/?$/.test(loc.pathname)) return <Guest />
    const part = loc.pathname.replace(/^\/(?:zh-CN|zh-TW|en)/, '')
    const isPublic =
      /^\/(?:about|guides|methodology|privacy|terms|ads|changelog|textcard|polyglot|insight|u|rankings|prompts)(?:\/|$)/.test(
        part,
      ) || /^\/tools(?:\/textcard)?\/?$/.test(part)
    if (!isPublic || part.startsWith('/rankings/signals'))
      return <Navigate replace to={loginForCurrent()} />
  }
  return (
    <AppContext.Provider
      value={{
        w,
        reload,
        act,
        toast: notify,
        logout,
      }}
    >
      <CollectionProvider publicData={route.startsWith('public/')}>
        <OnRoute />
        <Suspense fallback={<Busy />}>
          <Routes>
            <Route path="/" element={<Navigate to="/zh-CN" replace />} />
            <Route path="/textcard/editor/" element={<TextEditor />} />
            <Route path="/textcard/templates/:slug?" element={<TemplateWall />} />
            <Route path="/:lang" element={<Shell />}>
              <Route index element={<Home />} />

              <Route path="studio" element={<Studio />} />
              <Route path="drafts" element={<Studio />} />
              <Route path="rankings" element={<Rankings />} />
              <Route path="rankings/articles" element={<Rankings />} />
              <Route path="rankings/accounts" element={<Rankings />} />
              <Route path="rankings/signals" element={<Rankings />} />
              <Route path="rankings/daily/:date?" element={<Rankings />} />
              <Route path="rankings/daily/accounts/:date?" element={<Rankings />} />
              <Route path="rankings/daily/articles/:date?" element={<Rankings />} />
              <Route path="insight/:id" element={<Details />} />
              <Route path="u/:handle" element={<Details />} />
              <Route path="rankings/accounts/:handle" element={<Details />} />
              <Route path="rankings/articles/:id" element={<Details />} />
              <Route path="account" element={<Account />} />
              <Route path="radar" element={<Radar loading={loaded.current !== route} />} />
              <Route path="radar/topics/:id" element={<Radar />} />
              <Route path="prompts" element={<Prompts />} />
              <Route path="tools" element={<Tools />} />
              <Route path="tools/:id" element={<Tools />} />
              <Route path="mcp" element={<Mcp />} />
              <Route path="polyglot" element={<Polyglot />} />
              <Route path="groups" element={<Groups />} />
              <Route path="groups/new" element={<Groups />} />
              <Route path="groups/:id" element={<Groups />} />
              <Route path="wallet" element={<Community />} />
              <Route path="rewards" element={<Community />} />
              <Route path="referral" element={<Community />} />
              <Route path="settings" element={<Settings />} />
              <Route path="watchlist" element={<Settings />} />
              <Route path="about" element={<Docs />} />
              <Route path="ads" element={<Docs />} />
              <Route path="guides" element={<Docs />} />
              <Route path="guides/:slug" element={<Docs />} />
              <Route path="methodology" element={<Docs />} />
              <Route path="methodology/:topic" element={<Docs />} />
              <Route path="changelog" element={<Docs />} />
              <Route path="terms" element={<Docs />} />
              <Route path="privacy" element={<Docs />} />
              <Route
                path="*"
                element={
                  <Box>
                    <div className="empty">
                      {t('这里没有对应的页面。')}
                      <a className="link" href={'/' + lang}>
                        {t('回到今日简报')}
                      </a>
                    </div>
                  </Box>
                }
              />
            </Route>
          </Routes>
        </Suspense>
      </CollectionProvider>
    </AppContext.Provider>
  )
}
await initLanguage()
const root = import.meta.hot?.data.root ?? createRoot(document.getElementById('root')!)
if (import.meta.hot) import.meta.hot.data.root = root
root.render(
  <BrowserRouter>
    <App />
    <Notices />
  </BrowserRouter>,
)
