import { createContext, useContext, useState, useRef, useEffect, useCallback } from 'react'
import type { ReactNode } from 'react'
import type { CollectionStatus, FeedState } from '../shared/collection'
import { channels } from '../shared/collection'
import { request, useApp, notify, t, clock, md, dateKey } from './core'

type CollectionCommand =
  | 'master'
  | 'priority'
  | 'settings'
  | 'run'
  | 'backfill'
  | 'search'
  | 'baselines'
  | 'review'
  | 'timeline'
  | 'inbox'
type CollectionContextValue = {
  status?: CollectionStatus
  disconnected: boolean
  switching: boolean
  control: (cmd: CollectionCommand, body?: object) => Promise<void>
  refresh: () => Promise<void>
}
const CollectionContext = createContext<CollectionContextValue>(null!)
export const useCollection = () => useContext(CollectionContext)

export function CollectionProvider({ children, publicData }: { children: ReactNode; publicData: boolean }) {
  const { w, reload } = useApp()
  const [status, store] = useState<CollectionStatus>()
  const [switching, setSwitching] = useState(false)
  const [disconnected, fail] = useState(false)
  const version = useRef(w.revision),
    reading = useRef(false),
    lastNotification = useRef(w.alerts[0]?.id)
  version.current = w.revision
  const refresh = useCallback(async () => {
    if (reading.current || (!w.me.id && !publicData)) return
    reading.current = true
    try {
      if (w.me.id) {
        const next = await request<CollectionStatus>('collection')
        store((prev) => (!prev || next.now >= prev.now ? next : prev))
        if (next.revision !== version.current) await reload()
      } else {
        const next = await request<{ revision: number }>('public')
        if (next.revision !== version.current) await reload()
      }
      fail(false)
    } catch {
      fail(true)
    } finally {
      reading.current = false
    }
  }, [w.me.id, reload, publicData])
  useEffect(() => {
    if (!w.me.id && !publicData) return
    const poll = () => {
      if (document.visibilityState === 'visible') void refresh()
    }
    poll()
    const timer = setInterval(poll, 15000)
    const reminders = w.me.id
      ? setInterval(() => {
          if (document.visibilityState === 'visible' || w.prefs.notifications)
            void reload().catch(() => fail(true))
        }, 300000)
      : undefined
    document.addEventListener('visibilitychange', poll)
    window.addEventListener('focus', poll)
    return () => {
      clearInterval(timer)
      clearInterval(reminders)
      document.removeEventListener('visibilitychange', poll)
      window.removeEventListener('focus', poll)
    }
  }, [w.me.id, w.prefs.notifications, w.watched.length, reload, refresh, publicData])
  useEffect(() => {
    const a = w.alerts[0]
    if (
      a &&
      !a.inAppOnly &&
      !a.read &&
      a.id !== lastNotification.current &&
      w.prefs.notifications &&
      'Notification' in window &&
      Notification.permission === 'granted'
    )
      new Notification(a.title, { body: a.text })
    lastNotification.current = a?.id
  }, [w.alerts, w.prefs.notifications])
  const control = useCallback(
    async (cmd: CollectionCommand, body: object = {}) => {
      if (cmd === 'master') setSwitching(true)
      const result = await request<CollectionStatus & { queued?: number }>(
        'collection/' + cmd,
        body,
      ).finally(() => {
        if (cmd === 'master') setSwitching(false)
      })
      store((prev) => (!prev || result.now >= prev.now ? result : prev))
      fail(false)
      if (cmd === 'settings' || cmd === 'review') await reload()
      if (cmd === 'priority') notify('已安排检查公开时间线')
      if (cmd === 'search')
        notify(
          result.queued
            ? '已排队 ' + result.queued + ' 项，采集完成后自动更新'
            : '任务已在队列中或刚刚完成',
        )
      if (cmd === 'run')
        notify(
          result.running || result.queue.some((f) => f.queued)
            ? t('已加入采集队列')
            : t('刚刚已采集，请稍后再试'),
        )
    },
    [reload],
  )
  return (
    <CollectionContext.Provider value={{ status, disconnected, switching, refresh, control }}>
      {children}
    </CollectionContext.Provider>
  )
}

export function feedName(item: { kind: keyof typeof channels; target: string }) {
  if (item.kind === 'timeline') return t('分段回补') + ' @' + item.target
  return item.kind === 'lookup'
    ? t('话题检索') + ' · ' + item.target.slice(0, 24)
    : item.kind === 'archive'
      ? t('分日回补') + ' ' + item.target
      : item.kind === 'author'
        ? '@' + item.target
        : t(channels[item.kind].name)
}
export function jobTime(status: CollectionStatus, feed: FeedState) {
  if (status.running && status.running.kind === feed.kind && status.running.target === feed.target)
    return t('采集中')
  if (!status.masterEnabled) return t('已关闭')
  if (status.paused) return t('保护暂停')
  if (feed.queued) return t('已排队')
  if (!status.enabled) return t('已关闭')
  if (!feed.due || feed.due <= status.now) return t('等待执行')
  return (dateKey(feed.due) === dateKey(status.now) ? '' : md(feed.due) + ' ') + clock(feed.due)
}
