import { useCallback, useMemo, useSyncExternalStore, type SetStateAction } from 'react'
import { editorKey, type EditorChange, type EditorEntry, type EditorResult } from '../shared/editors'
import { checkSession, dismissNotice, notify, useApp } from './core'

const retryNotice = '工作区尚未保存，正在重试。请勿清除浏览器数据。'
const sessions = new Map<string, EditorSession>()
const tab = crypto.randomUUID()
type Pending = { key: string; raw: string; version: number; slot: string }

async function access<T>(owner: string, change?: EditorChange) {
  const response = await fetch('/api/editors', {
    headers: { 'X-Workspace': owner, 'Content-Type': 'application/json' },
    method: change ? 'POST' : 'GET',
    body: change ? JSON.stringify(change) : undefined,
    keepalive: !!change && change.raw.length < 12000,
  })
  checkSession(response.status)
  if (!response.ok) throw Error('工作区保存失败，请检查本机服务和当前账号。')
  return (await response.json()) as T
}
function clear(slot: string, original: string) {
  if (localStorage.getItem(slot) === original) localStorage.removeItem(slot)
}
function confirmed(result: EditorResult, change: EditorChange) {
  return [result.entry, result.copy].some((item) => item?.key === change.key && item.raw === change.raw)
}
function retryPending() {
  for (const session of sessions.values()) session.flush()
}
window.addEventListener('online', retryPending)
window.addEventListener('pagehide', retryPending)
document.addEventListener('visibilitychange', retryPending)

class EditorSession {
  id: string
  ready: Promise<void>
  entries = new Map<string, EditorEntry>()
  pending = new Map<string, Pending>()
  changes = 0
  listeners = new Set<() => void>()
  saving = false
  failed = false
  delay = 0
  constructor(id: string) {
    this.id = id
    this.ready = this.load()
  }
  subscribe = (fn: () => void) => {
    this.listeners.add(fn)
    return () => {
      this.listeners.delete(fn)
    }
  }
  changed() {
    this.changes++
    this.listeners.forEach((fn) => fn())
  }
  async load() {
    for (const entry of await access<EditorEntry[]>(this.id)) this.entries.set(entry.key, entry)
    let skipped = 0,
      copies = 0
    try {
      for (const slot of Object.keys(localStorage)) {
        if (!slot.startsWith('xw.')) continue
        const key = slot.slice(3)
        const retry = slot.startsWith('xw.pending.' + this.id + '.')
        if (!retry && !editorKey(key, this.id)) continue
        const original = localStorage.getItem(slot)
        if (original === null) continue
        try {
          const change: EditorChange = retry
            ? JSON.parse(original)
            : { key, raw: original, version: 'browser' }
          if (!editorKey(change.key, this.id)) continue
          const result = await access<EditorResult>(this.id, {
            key: change.key,
            raw: change.raw,
            version: change.version,
          })
          if (!confirmed(result, change)) throw Error()
          if (result.entry) this.entries.set(change.key, result.entry)
          if (result.entry?.raw !== change.raw) copies++
          clear(slot, original)
        } catch {
          skipped++
        }
      }
    } catch {
      notify('浏览器暂存不可用，编辑内容将直接保存到工作区。')
    }
    if (skipped) throw Error('部分创作数据尚未迁移，浏览器原件已保留。请检查本机服务后重新加载。')
    if (copies) notify('工作区已有其他版本，浏览器副本可在设置中查看。')
  }
  record(entry: Pending) {
    try {
      localStorage.setItem(entry.slot, JSON.stringify(entry))
    } catch {
      notify('浏览器暂存失败，请在工作区保存完成前保持页面打开。')
    }
  }
  write(key: string, raw: string) {
    const current = this.entries.get(key)
    if (current?.raw === raw) return
    const version = current?.version || 0
    const entry = { key, raw, version, slot: 'xw.pending.' + this.id + '.' + tab + '.' + key }
    this.entries.delete(key)
    this.entries.set(key, { key, raw, version })
    this.pending.set(key, entry)
    this.record(entry)
    this.changed()
    clearTimeout(this.delay)
    this.delay = window.setTimeout(() => this.flush(), 180)
  }
  async flush() {
    if (this.saving || !this.pending.size) return
    this.saving = true
    const retrying = this.failed
    try {
      while (this.pending.size) {
        const item = this.pending.values().next().value!
        const { key, raw, version } = item
        const result = await access<EditorResult>(this.id, { key, raw, version })
        if (!confirmed(result, item) || !result.entry) throw Error()
        const latest = this.pending.get(key)!
        const conflict = result.entry.raw !== raw
        if (latest === item) {
          this.pending.delete(key)
          this.entries.set(key, result.entry)
          if (conflict) notify('检测到其他版本，你的修改已存为副本，可在设置中恢复。')
          try {
            clear(item.slot, JSON.stringify(item))
          } catch {}
        } else if (!conflict) {
          latest.version = result.entry.version
          this.entries.set(key, { key, raw: latest.raw, version: latest.version })
          this.record(latest)
        }
        this.failed = false
        this.changed()
      }
      if (retrying) dismissNotice(retryNotice)
    } catch {
      if (!this.failed) notify(retryNotice)
      this.failed = true
      this.changed()
      clearTimeout(this.delay)
      this.delay = window.setTimeout(() => this.flush(), 3000)
    } finally {
      this.saving = false
    }
  }
}
export async function loadEditors(id: string) {
  if (!id) return
  let session = sessions.get(id)
  if (!session) {
    session = new EditorSession(id)
    sessions.set(id, session)
  }
  try {
    await session.ready
  } catch (e) {
    sessions.delete(id)
    throw e
  }
}
function useSession() {
  return sessions.get(useApp().w.me.id)!
}
export function useManuscriptStatus(key: string) {
  const session = useSession()
  return useSyncExternalStore(session.subscribe, () => {
    if (session.pending.has(key)) return session.failed ? '待重试' : '正在暂存…'
    const entry = session.entries.get(key)
    return entry && entry.raw !== 'null' && entry.raw !== '""' ? '编辑记录已暂存' : ''
  })
}
export function useSaveStatus() {
  const session = useSession()
  return useSyncExternalStore(session.subscribe, () =>
    session.failed ? '待重试' : session.pending.size ? '正在保存…' : '已保存到工作区',
  )
}
export function useWorkspace<T>(key: string, initial: T) {
  const session = useSession()
  const fallback = useMemo(() => initial, [session, key])
  const raw = useSyncExternalStore(session.subscribe, () => session.entries.get(key)?.raw)
  const value = useMemo<T>(() => (raw === undefined ? fallback : JSON.parse(raw)), [raw, fallback])
  const set = useCallback(
    (action: SetStateAction<T>) => {
      const previous = session.entries.get(key)?.raw
      const current = previous === undefined ? fallback : JSON.parse(previous)
      const next = typeof action === 'function' ? (action as (v: T) => T)(current) : action
      session.write(key, JSON.stringify(next))
    },
    [session, key, fallback],
  )
  return [value, set] as const
}

export function useUnfinished() {
  const session = useSession()
  const version = useSyncExternalStore(session.subscribe, () => session.changes)
  return useMemo(
    () =>
      Array.from(session.entries.values())
        .reverse()
        .flatMap(({ key, raw }) => {
          if (
            !key.startsWith('studio.' + session.id + '.') ||
            /\.(length|structure|details|brief|attachments|revision|origin)$/.test(key)
          )
            return []
          const value = JSON.parse(raw)
          if (typeof value !== 'string' || !value.trim()) return []
          const origin = JSON.parse(session.entries.get(key + '.origin')?.raw || '""')
          const to =
            typeof origin === 'string' && origin.startsWith('?') ? '/studio' + origin : '/studio?tab=write'
          return [{ key, to, text: value, state: { workspace: session.id, resume: key } }]
        }),
    [session, version],
  )
}
