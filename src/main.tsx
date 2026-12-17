import { t } from './core'
import { useState, useEffect, lazy, Suspense, useCallback, useRef } from 'react'
import { applySync, type SyncPacket } from '../shared/sync'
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
function Login({ login }: { login: () => Promise<void> }) {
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
      await login()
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
function App() {
  const loc = useLocation()
  const isLogin = loc.pathname.endsWith('/login')
  const invite = loc.pathname.match(/^\/(i|g)\/([a-z0-9]+)$/i)

  const [w, set] = useState<Workshop>(),
    [error, fail] = useState('')
  const current = useRef<Workshop | undefined>(undefined),
    serial = useRef(0),
    applied = useRef(0)
  const reload = useCallback(async (reset = false) => {
    const base = reset ? undefined : current.current
    const ticket = ++serial.current
    const next = base
      ? applySync(base, await request<SyncPacket>('sync?since=' + base.revision))
      : await request<Workshop>('state')
    if (ticket < applied.current) return
    applied.current = ticket
    current.current = next
    setWorkspace(next.me.id)
    set(next)
  }, [])
  useEffect(() => {
    request<{ loggedIn: boolean }>('connect', {})
      .then(({ loggedIn }) => {
        if (loggedIn) return reload()
        return request<Workshop>('public').then(set)
      })
      .catch((e) => fail(errText(e)))
  }, [reload])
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
  if (isLogin) return <Login login={() => reload(true)} />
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
        reload: user ? reload : async () => set(await request<Workshop>('public')),
        act,
        toast: notify,
        logout,
      }}
    >
      <CollectionProvider>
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
              <Route path="rankings/daily" element={<Rankings />} />
              <Route path="rankings/daily/accounts" element={<Rankings />} />
              <Route path="rankings/daily/articles" element={<Rankings />} />
              <Route path="insight/:id" element={<Details />} />
              <Route path="u/:handle" element={<Details />} />
              <Route path="rankings/accounts/:handle" element={<Details />} />
              <Route path="rankings/articles/:id" element={<Details />} />
              <Route path="account" element={<Account />} />
              <Route path="radar" element={<Radar />} />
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
