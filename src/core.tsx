import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import type { LinkProps } from 'react-router-dom'
import type { Workshop, Post } from '../shared/types.ts'
import { appName, DAY, HOUR, dateKey } from '../shared/types.ts'
let activeWorkspace = ''
export function setWorkspace(id: string) {
  activeWorkspace = id
}
export function sessionChanged() {
  try {
    localStorage.setItem('xw.sessionChanged', crypto.randomUUID())
  } catch {}
}
export function checkSession(status: number) {
  if ((status === 401 || status === 409) && activeWorkspace) {
    setWorkspace('')
    location.reload()
  }
}
export async function request<T = unknown>(path: string, body?: unknown): Promise<T> {
  const headers: Record<string, string> = {}
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  if (activeWorkspace && path !== 'connect' && path !== 'state') headers['X-Workspace'] = activeWorkspace
  const response = await fetch('/api/' + path, {
    method: body === undefined ? 'GET' : 'POST',
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const value = await response.json().catch(() => ({ error: '无法读取服务响应，请检查本机服务。' }))
  if (path !== 'session') checkSession(response.status)
  if (!response.ok) throw new Error(value.error || '请求未完成')
  return value
}
type ContextValue = {
  w: Workshop
  reload: () => Promise<void>
  act: <T = unknown>(op: string, body?: object, success?: string) => Promise<T | undefined>
  toast: (s: string) => void
  logout: () => void
}
export const AppContext = createContext<ContextValue>(null!)
export const useApp = () => useContext(AppContext)
export function notify(s: string) {
  window.dispatchEvent(new CustomEvent('notice', { detail: t(s) }))
}
export function dismissNotice(s: string) {
  window.dispatchEvent(new CustomEvent('dismiss-notice', { detail: t(s) }))
}
export function Notices() {
  const [msg, set] = useState(''),
    timer = useRef(0)
  useEffect(() => {
    const show = (e: Event) => {
      set((e as CustomEvent).detail)
      clearTimeout(timer.current)
      timer.current = window.setTimeout(() => set(''), 3900)
    }
    const dismiss = (e: Event) => set((current) => (current === (e as CustomEvent).detail ? '' : current))
    window.addEventListener('dismiss-notice', dismiss)
    window.addEventListener('notice', show)
    return () => {
      window.removeEventListener('dismiss-notice', dismiss)
      window.removeEventListener('notice', show)
      clearTimeout(timer.current)
    }
  }, [])
  return (
    <div className="notices" role="status" aria-live="polite">
      {msg && <button onClick={() => set('')}>{msg}</button>}
    </div>
  )
}
export function useJob() {
  const [busy, pending] = useState(false),
    [error, setError] = useState('')
  const run = useCallback(async <T,>(fn: () => Promise<T>) => {
    pending(true)
    setError('')
    try {
      return await fn()
    } catch (e) {
      setError((e as Error).message)
      notify((e as Error).message)
    } finally {
      pending(false)
    }
  }, [])
  return { busy, error, run }
}
export function useLocal<T>(key: string, initial: T) {
  const [value, set] = useState<T>(() => {
    try {
      const value = localStorage.getItem('xw.' + key)
      return value === null ? initial : JSON.parse(value)
    } catch {
      return initial
    }
  })
  useEffect(() => {
    try {
      localStorage.setItem('xw.' + key, JSON.stringify(value))
    } catch {
      notify('本机存储已满，当前改动尚未保存。')
    }
  }, [key, value])
  return [value, set] as const
}
export const locale = location.pathname.split('/')[1] || 'zh-CN'
export const lang = ['en', 'zh-TW'].includes(locale) ? locale : 'zh-CN'
let convert: (s: string) => string = (s) => s
let en: Record<string, string> = {}
export async function initLanguage() {
  if (lang === 'zh-TW') convert = (await import('opencc-js/cn2t')).Converter({ from: 'cn', to: 'tw' })
  if (lang === 'en') en = (await import('./english.ts')).default
  document.documentElement.lang = lang
}
export const t = (s: string) =>
  lang === 'en' ? (Object.hasOwn(en, s) ? en[s] : s) : lang === 'zh-TW' ? convert(s) : s
export function message(key: string, ...values: (string | number)[]) {
  return t(key).replace(/\{(\d+)\}/g, (_, index) => String(values[Number(index)] ?? ''))
}
export const local = (path: string) =>
  path.startsWith('/') && !path.startsWith('/textcard/') && !path.startsWith('/api/')
    ? '/' + lang + (path === '/' ? '' : path.startsWith('/?') ? path.slice(1) : path)
    : path
export function A({ to, children, ...p }: Omit<LinkProps, 'to'> & { to: string }) {
  return (
    <Link to={local(to)} {...p}>
      {typeof children === 'string' ? t(children) : children}
    </Link>
  )
}
export const useGo = () => {
  const nav = useNavigate()
  return (path: string) => nav(local(path))
}
export function useQuery() {
  const [q, setQuery] = useSearchParams()
  function patch(data: Record<string, string | null | undefined>, replace = false) {
    const next = new URLSearchParams(q)
    for (const [k, v] of Object.entries(data))
      if (!v) next.delete(k)
      else next.set(k, v)
    setQuery(next, { replace, preventScrollReset: true })
  }
  return [q, patch] as const
}
export function OnRoute() {
  const loc = useLocation()
  const tab = /\/(studio|account)\/?$/.test(loc.pathname)
    ? new URLSearchParams(loc.search).get('tab')
    : null
  useEffect(() => {
    if (!loc.hash) {
      window.scrollTo(0, 0)
      return
    }
    let tries = 0
    let targetId
    try {
      targetId = decodeURIComponent(loc.hash.slice(1))
    } catch {
      return
    }
    const anchor = targetId
    const jump = () => {
      const target = document.getElementById(anchor)
      if (target) target.scrollIntoView({ block: 'start' })
      else if (tries++ < 20) timer = window.setTimeout(jump, 100)
    }
    let timer = window.setTimeout(jump, 50)
    return () => clearTimeout(timer)
  }, [loc.pathname, loc.hash, tab])
  return null
}
export const fmt = (n?: number | null) =>
  n == null || !Number.isFinite(n)
    ? '—'
    : lang === 'en'
      ? new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 }).format(n)
      : n >= 1e8
        ? +(n / 1e8).toFixed(1) + '亿'
        : n >= 1e4
          ? +(n / 1e4).toFixed(n >= 1e5 ? 0 : 1) + '万'
          : n.toLocaleString('zh-CN', { maximumFractionDigits: 1, useGrouping: false })
export const integer = (n?: number | null) => (n == null ? '—' : n.toLocaleString(lang))
export const sign = (n?: number | null) =>
  n == null ? '—' : (n > 0 ? '+' : n < 0 ? '−' : '±') + fmt(Math.abs(n))
export const times = (n?: number | null) =>
  n == null ? '—' : n >= 100 ? '100+' : n >= 10 ? Math.round(n).toString() : n.toFixed(1)
export const clock = (at: number) => new Date(at + 8 * HOUR).toISOString().slice(11, 16)
export const md = (at: number) => dateKey(at).slice(5)
export function dateName(at: number, weekday = true) {
  return new Intl.DateTimeFormat(lang, {
    timeZone: 'Asia/Shanghai',
    month: 'long',
    day: 'numeric',
    weekday: weekday ? 'short' : undefined,
  }).format(at)
}
export function relative(at: number, now = Date.now()) {
  const hours = Math.max(0, (now - at) / HOUR)
  if (hours < 1 / 60) return t('刚刚')
  const [n, unit] =
    hours >= 24
      ? [Math.floor(hours / 24), '天']
      : hours >= 1
        ? [Math.floor(hours), '小时']
        : [Math.floor(hours * 60), '分钟']
  return String(n) + t(String(unit) + '前')
}
export const studioLink = (p: Post, from = 'rank_row') => '/studio?ref=' + p.id + '&start=' + from
export const intent = (text = '', reply = '') =>
  'https://x.com/intent/post?' +
  new URLSearchParams({ ...(text ? { text } : {}), ...(reply ? { in_reply_to: reply } : {}) })
export const errText = (e: unknown) => (e as Error).message
export async function copy(text: string) {
  try {
    await navigator.clipboard.writeText(text)
    notify(t('已复制到剪贴板'))
    return true
  } catch {
    notify('请允许浏览器访问剪贴板。')
    return false
  }
}
export function download(data: Blob | string, name: string) {
  const a = document.createElement('a'),
    url = typeof data === 'string' ? data : URL.createObjectURL(data)
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  if (typeof data !== 'string') setTimeout(() => URL.revokeObjectURL(url), 20000)
}
export function useTitle(title: string) {
  useEffect(() => {
    document.title = title === appName ? t(appName) : t(title) + ' · ' + t(appName)
  }, [title])
}
export function NoData({ children }: { children: ReactNode }) {
  return (
    <div className="empty">
      {children}
      <A className="link" to="/settings#data">
        更新或导入数据
      </A>
    </div>
  )
}
export { appName, DAY, HOUR, dateKey }
