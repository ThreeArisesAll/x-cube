import { loadEditors } from './editorState'
import { isToday, mergedDestination } from './navigation'
import { dailyRoute } from '../shared/dailyLink'
import { useState, useEffect, lazy, Suspense, useCallback, useRef } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom'
import type { Workshop } from '../shared/types'
import {
  AppContext,
  sessionChanged,
  t,
  setWorkspace,
  request,
  notify,
  Notices,
  initLanguage,
  errText,
  local,
} from './core'
import { Shell } from './components/Shell'
import { Login } from './components/WorkspacePassword'
import { Box, Button, Busy } from './components/ui'
import './styles/base.css'
import './styles/shell.css'
import './components/collection.css'
import { CollectionProvider } from './collection'
const Studio = lazy(() => import('./pages/Studio'))
const Rankings = lazy(() => import('./pages/Rankings'))
const Details = lazy(() => import('./pages/Details'))
const Account = lazy(() => import('./pages/Account'))
const Radar = lazy(() => import('./pages/Radar'))
const Tools = lazy(() => import('./tools/Tools'))
const TextEditor = lazy(() => import('./tools/TextEditor'))
const TemplateWall = lazy(() => import('./tools/TemplateWall'))
const Polyglot = lazy(() => import('./pages/Polyglot'))
const Settings = lazy(() => import('./pages/Settings'))
const Docs = lazy(() => import('./pages/Docs'))
function pageRequest(pathname: string, search: string) {
  const part = pathname.replace(/^\/(?:zh-CN|zh-TW|en)(?:\/|$)/, '').replace(/\/$/, '')
  const q = new URLSearchParams(search)
  const creator = part.match(/^(?:u|rankings\/accounts)\/(\w{1,15})$/)
  if (creator) return 'creator/' + creator[1]
  const entry = part.match(/^insight\/(\d{5,23})$/)
  if (entry) return 'entry/' + entry[1]
  const daily = dailyRoute(part, search)
  if (daily) return 'daily-board/' + daily.kind + '?filter=' + encodeURIComponent(daily.filter)
  if (part === 'account' && q.get('tab') === 'alerts') return 'personal'
  if (part === 'account' && q.get('tab') === 'brief') return 'research/brief'
  if (part === 'drafts') return 'writing-view'
  if (part === 'studio') {
    const tab = q.get('tab')
    if (tab === 'tools') return 'personal'
    if (isToday(search)) {
      const filter = new URLSearchParams({ tab: 'ideas' })
      if (q.get('goal')) filter.set('goal', q.get('goal')!)
      return 'writing-view?filter=' + encodeURIComponent(filter.toString())
    }
    const filter =
      tab === 'board' || tab === 'calendar' ? 'tab=board' : tab === 'knowledge' ? 'tab=knowledge' : search
    return 'writing-view?filter=' + encodeURIComponent(filter)
  }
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
  return 'personal'
}
function App() {
  const loc = useLocation()
  const { pathname } = loc
  const destination = mergedDestination(loc)
  if (destination) return <Navigate to={local(destination)} state={loc.state} replace />
  if (/^\/(?:(?:zh-CN|zh-TW|en)\/?)?$/.test(pathname)) return <Navigate to={local('/studio')} replace />
  return <Workspace />
}
function Workspace() {
  const loc = useLocation()
  const [access, connected] = useState<{ loggedIn: boolean; locked: boolean; setupRequired: boolean }>()
  const route = pageRequest(loc.pathname, loc.search)
  const isLogin = loc.pathname.endsWith('/login')
  const scope = useRef(route)
  const loaded = useRef('')
  scope.current = route

  const [w, set] = useState<Workshop>(),
    [error, fail] = useState('')
  const serial = useRef(0),
    applied = useRef(0)
  const reload = useCallback(async () => {
    const ticket = ++serial.current
    const page = scope.current
    const next = await request<Workshop>(page)
    if (ticket < applied.current || page !== scope.current) return
    await loadEditors(next.me.id)
    if (ticket < applied.current || page !== scope.current) return
    loaded.current = page
    applied.current = ticket
    setWorkspace(next.me.id)
    set(next)
  }, [])
  useEffect(() => {
    let active = true
    const connect = () =>
      request<{ loggedIn: boolean; locked: boolean; setupRequired: boolean }>('connect', { open: !isLogin })
    // Serialize first use in concurrent tabs so both receive the same local session.
    const ready = isLogin ? connect() : navigator.locks.request('workshop-open', connect)
    ready
      .then((result) => {
        if (active) connected(result)
      })
      .catch((e) => {
        if (active) fail(errText(e))
      })
    return () => {
      active = false
    }
  }, [isLogin])
  useEffect(() => {
    if (isLogin || !access?.loggedIn || route === loaded.current) return
    const timer = setTimeout(
      () => void reload().catch((e) => fail(errText(e))),
      route.includes('live-board') && loc.search.includes('q=') ? 160 : 0,
    )
    return () => clearTimeout(timer)
  }, [route, reload, access, isLogin])
  useEffect(() => {
    const sync = (e: StorageEvent) => {
      if (e.key === 'xw.sessionChanged') location.reload()
    }
    const resumed = (event: PageTransitionEvent) => {
      if (event.persisted) location.reload()
    }
    window.addEventListener('pageshow', resumed)
    window.addEventListener('storage', sync)
    return () => {
      window.removeEventListener('pageshow', resumed)
      window.removeEventListener('storage', sync)
    }
  }, [])
  const user = w?.me.id
  async function act<T = unknown>(op: string, body: object = {}, success?: string) {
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
    try {
      await request('session', { action: 'logout' })
      sessionChanged()
      location.replace(local('/login'))
    } catch {
      notify('退出失败，请检查本机服务后重试。')
    }
  }
  if (error)
    return (
      <div className="empty">
        {t(error)}
        <Button onClick={() => location.reload()}>{t('重新加载')}</Button>
      </div>
    )
  if (!access) return <Busy />
  if (isLogin) return <Login setupRequired={access.setupRequired} locked={access.locked} />
  if (!access.loggedIn) {
    const next = loc.pathname.replace(/^\/(?:zh-CN|zh-TW|en)\//, '/') + loc.search + loc.hash
    return <Navigate to={local('/login?next=' + encodeURIComponent(next))} replace />
  }
  if (!w) return <Busy />
  const pending =
    loaded.current.split('?')[0] !== route.split('?')[0] ||
    (/^(?:writing|topic)-view/.test(route) && loaded.current !== route)
  if (!user) return <Busy />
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
      <CollectionProvider>
        <Suspense fallback={<Busy />}>
          <Routes>
            <Route path="/textcard/editor/" element={<TextEditor />} />
            <Route path="/textcard/templates/:slug?" element={<TemplateWall />} />
            <Route path="/:lang">
              <Route element={<Shell section="studio" loading={pending} />}>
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
                <Route path="radar" element={<Radar loading={loaded.current !== route} />} />
                <Route path="radar/topics/:id" element={<Radar />} />
                <Route path="tools/:id" element={<Tools />} />
                <Route path="polyglot" element={<Polyglot />} />
              </Route>
              <Route element={<Shell section="account" loading={pending} />}>
                <Route path="account" element={<Account />} />
                <Route path="watchlist" element={<Settings />} />
              </Route>
              <Route element={<Shell loading={pending} />}>
                <Route path="settings" element={<Settings />} />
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
                        <a className="link" href={local('/studio')}>
                          {t('回到写作台')}
                        </a>
                      </div>
                    </Box>
                  }
                />
              </Route>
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
