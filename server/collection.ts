import {
  collectionEnabled,
  configuredFeed,
  requireCollection,
  feedPlan,
  trackedTimes,
} from './feed/roster.ts'
import { rollingPosts } from './liveBoard.ts'
import { inboxFor } from './inbox.ts'
import { channels, defaultCeiling } from '../shared/collection.ts'
import type { CollectionStatus, Feed } from '../shared/collection.ts'
import { DAY, same, dateKey, dayAt, slug } from '../shared/types.ts'
import { measuredSurge } from '../shared/analytics.ts'
import { authorPool } from './pool.ts'
import { db, get, ingestBatch, put, requireThat, revision, save, transaction, user } from './store.ts'
import { minute, stores, bookFor, keyOf, handleList, feedsFor, type Book } from './schedule.ts'

function cancelQueued(book: Book) {
  for (const [key, feed] of Object.entries(book.feeds)) {
    if (!feed.queued) continue
    if (feed.once) delete book.feeds[key]
    else {
      feed.queued = false
      delete feed.days
    }
  }
  if (book.running) book.cancelledRun = book.running.id
}

export function setCollectionEnabled(id: string, enabled: boolean) {
  transaction(() => {
    requireThat(user(id).me.owner, '只有本机管理员可以更改采集总开关')
    if (enabled === collectionEnabled()) return
    put('meta', 'collection-enabled', enabled)
    if (enabled) return
    const books = db.prepare('SELECT id FROM docs WHERE collection=?').all(stores)
    for (const row of books) {
      const workspace = String(row.id)
      const book = bookFor(workspace)
      if (!book.running && !Object.values(book.feeds).some((f) => f.queued)) continue
      cancelQueued(book)
      put(stores, workspace, book)
    }
  })
}

export function queueCollection(id: string, key?: string) {
  return transaction(() => {
    requireCollection()
    const u = user(id),
      book = bookFor(id)
    const feeds = feedsFor(u, book).filter((f) => !key || f.key === key)
    requireThat(feeds.length, '未找到指定的采集来源。')
    requireThat(!book.blocked, '补充检索已受保护暂停，请先重新核对订阅。')
    for (const feed of feeds) {
      if ((book.running && keyOf(book.running) === feed.key) || feed.queued) continue
      if (feed.last && Date.now() - (feed.last.finished || 0) < minute) continue
      book.feeds[feed.key] = { ...feed, queued: true }
    }
    put(stores, id, book)
  })
}
export function reviewReport(id: string, url: string, accept: boolean) {
  transaction(() => {
    const book = bookFor(id)
    requireThat(user(id).me.owner, '只有本机管理员可以核查记录')
    const row = book.pending?.find((p) => p.url === url)
    requireThat(row, '该条已处理或不存在')
    if (accept) ingestBatch({ posts: [], signals: [row] }, '人工核查')
    put('reportDecision', url, { at: Date.now(), accept })
    book.pending = book.pending?.filter((p) => p.url !== url)
    put(stores, id, book)
  })
}
export type SearchRequest = { query?: string; account?: string; watch?: boolean; days: number }
export function queueSearch(id: string, request: SearchRequest, now = Date.now()) {
  return transaction(() => {
    requireCollection()
    const u = user(id),
      book = bookFor(id)
    requireThat(!book.blocked, '采集已受保护暂停，请先在后台采集处重新校验。')
    const query = request.query?.trim(),
      handles = request.watch ? u.watched : request.account ? [slug(request.account)] : []
    requireThat(handles.length || query, request.watch ? '请先加入观察名单' : '请填写账号或检索条件')
    requireThat(!(query && handles.length), '请选择账号或话题中的一项')
    requireThat(
      handles.every((h) => /^\w{1,15}$/.test(h)),
      '请输入有效的 X 用户名',
    )
    const targets: Feed[] = query
      ? [{ kind: 'lookup', target: query }]
      : handles.map((target) => ({ kind: 'author', target }))
    const jobs = feedsFor(u, book)
    let queued = 0
    for (const task of targets) {
      const key = keyOf(task)
      const current = jobs.find((f) => f.key === key)
      if (current?.queued || (book.running && keyOf(book.running) === key)) continue
      if (book.recent.some((r) => keyOf(r) === key && now - (r.finished || 0) < minute)) continue
      book.feeds[key] = {
        ...(current ?? { ...task, key, due: now, once: true }),
        queued: true,
        days: request.days,
      }
      queued++
    }
    put(stores, id, book)
    return queued
  })
}
export function backfill(id: string, days: number | 'missing', now = Date.now()) {
  transaction(() => {
    const book = bookFor(id)
    if (!days) {
      if (book.archive) {
        book.archive.days = book.running?.kind === 'archive' ? [book.running.target] : []
        book.archive.finished = now
      }
    } else {
      requireCollection()
      requireThat(user(id).prefs.autoRefresh, '请先开启后台采集')
      requireThat(!book.blocked, '采集保护已暂停，请先重新校验')
      requireThat(!book.archive?.days.length, '已有回补任务在执行')
      if (days === 'missing') {
        const a = book.archive
        requireThat(a && a.missing.length, '没有待核查的日期')
        a.days = a.missing
        a.next = now
        a.missing = []
        delete a.finished
      } else {
        requireThat(Number.isInteger(days) && days >= 1 && days <= 30, '回补范围为 1 至 30 天')
        const dates = Array.from({ length: days }, (_, i) => dateKey(now - (i + 1) * DAY))
        book.archive = {
          days: dates,
          total: days,
          success: 0,
          added: 0,
          missing: [],
          started: now,
          next: now,
        }
      }
    }
    put(stores, id, book)
  })
}
export function fillTimeline(id: string, handle: string, days: number | 'missing', now = Date.now()) {
  transaction(() => {
    const u = user(id),
      book = bookFor(id)
    if (days === 0) {
      if (book.timeline) {
        book.timeline.remaining =
          book.running?.kind === 'timeline' ? book.timeline.remaining.slice(0, 1) : []
        book.timeline.finished = now
      }
    } else {
      const target = handleList(u).find((h) => same(h, slug(handle)))
      requireThat(target, '请选择本人或观察名单中的账号')
      requireCollection()
      requireThat(u.prefs.autoRefresh && !book.blocked, '请先开启后台采集')
      requireThat(!book.timeline?.remaining.length, '已有账号回补在执行')
      if (days === 'missing') {
        const last = book.timeline
        requireThat(last && same(last.handle, target) && last.missing.length, '当前账号没有待核查的时间段')
        last.remaining = last.missing
        last.missing = []
        last.next = now
        delete last.finished
      } else {
        requireThat(Number.isInteger(days) && days >= 1 && days <= 30, '回补范围为 1 至 30 天')
        const today = dayAt(dateKey(now))
        const periods = Array.from({ length: Math.ceil(days / 2) }, (_, index) => ({
          from: today - Math.min(days, (index + 1) * 2) * DAY,
          to: today - index * 2 * DAY - 1,
        }))
        book.timeline = {
          handle: target,
          days,
          remaining: periods,
          missing: [],
          total: periods.length,
          added: 0,
          updated: 0,
          success: 0,
          next: now,
          started: now,
        }
      }
    }
    put(stores, id, book)
  })
}
export function fillAuthors(id: string, count: number, now = Date.now()) {
  transaction(() => {
    const u = user(id),
      book = bookFor(id)
    const feed = feedsFor(u, book).find((f) => f.kind === 'history')!
    if (!count) {
      if (book.baselines) {
        book.baselines.remaining =
          book.running?.kind === 'history' ? book.baselines.remaining.slice(0, 1) : []
        book.baselines.finished = now
      }
      feed.due = now + channels.history.minutes * minute
    } else {
      requireCollection()
      requireThat(u.prefs.autoRefresh && !book.blocked, '请先恢复后台采集')
      requireThat(
        !book.baselines?.remaining.length && book.running?.kind !== 'history',
        '作者历史回补正在进行',
      )
      requireThat(Number.isInteger(count) && count >= 1 && count <= 30, '请选择 1 至 30 位作者')
      const { ranked, baselines: known } = authorPool(now),
        priority = handleList(u)
      const handles = [
        ...priority,
        ...ranked.filter((a) => !priority.some((h) => same(a.handle, h))).map((a) => a.handle),
      ]
      const remaining = handles
        .filter(
          (h) =>
            !known.has(h.toLowerCase()) && now - (book.rotation['history:' + h.toLowerCase()] || 0) > DAY,
        )
        .slice(0, count)
      requireThat(remaining.length, '暂无需要回补的新作者。已达基线或今天已检查的作者会跳过。')
      book.baselines = {
        remaining,
        total: remaining.length,
        added: 0,
        qualified: [],
        missing: [],
        started: now,
      }
      feed.due = now
    }
    book.feeds[feed.key] = feed
    put(stores, id, book)
  })
}
export function configure(
  id: string,
  changes: { enabled?: boolean; query?: string; limit?: number; balanced?: boolean },
) {
  transaction(() => {
    const u = user(id),
      book = bookFor(id)
    if (changes.enabled !== undefined) u.prefs.autoRefresh = changes.enabled
    if (changes.query !== undefined) u.prefs.query = changes.query.trim()
    if (changes.limit !== undefined) u.prefs.collectionLimit = changes.limit
    if (changes.balanced !== undefined) u.prefs.balancedCollection = changes.balanced
    if (changes.enabled === false) cancelQueued(book)
    if (changes.enabled === true) {
      requireCollection()
      delete book.blocked
      delete book.resumeAfter
    }
    const active = new Set(feedsFor(u, book).map((f) => f.key))
    for (const key of Object.keys(book.feeds))
      if (!active.has(key) && (!book.running || key !== keyOf(book.running))) delete book.feeds[key]
    save(u)
    put(stores, id, book)
  })
}
export function recordUsage(id: string, receipt: { used_percent: number; reset: string }) {
  transaction(() => {
    const book = bookFor(id)
    const end = Date.parse(receipt.reset)
    requireThat(
      Number.isFinite(receipt.used_percent) &&
        receipt.used_percent >= 0 &&
        receipt.used_percent < 100 &&
        end > Date.now(),
      '订阅周期信息无效',
    )
    book.reset = end
    book.used = receipt.used_percent
    if (book.blocked?.startsWith('登录与订阅校验未通过') && !book.resumeAfter) {
      book.blocked = '上次校验失败后补充检索已暂停。订阅用量已更新，恢复时会再次校验。'
    }
    put(stores, id, book)
  })
}
export function collectionHistory(id: string, now = Date.now()) {
  return bookFor(id).recent.filter((r) => r.started >= now - DAY)
}
let recentActivity: { version: number; authors: number; measured: number; fresh: number } | undefined
function observedWindow(now: number) {
  const version = revision()
  if (recentActivity?.version !== version) {
    const at = get<number>('meta', 'dataAt') || now
    const posts = rollingPosts(at - DAY)
    recentActivity = {
      version,
      fresh: posts.length,
      authors: new Set(posts.map((p) => p.handle.toLowerCase())).size,
      measured: posts.filter((p) => measuredSurge(p, at)).length,
    }
  }
  const { fresh, measured, authors } = recentActivity
  return { fresh, measured, authors }
}
export function statusFor(id: string, now = Date.now()): CollectionStatus {
  const u = user(id),
    book = bookFor(id)
  const logs = book.recent.filter((r) => r.started >= now - DAY)
  const stream = feedPlan()
  return {
    now,
    masterEnabled: collectionEnabled(),
    publicConfigured: configuredFeed().enabled,
    publicFeed: stream.enabled,
    publicCooldown: stream.cooldown,
    timelineUntil: stream.timelineUntil,
    detailsUntil: stream.detailsUntil,
    publicHeartbeat: stream.heartbeat,
    trackedTimes: trackedTimes([u.me.handle, ...u.watched]),
    inbox: inboxFor(id),
    pending: u.me.owner ? book.pending : undefined,
    timeline: book.timeline,
    archive: book.archive,
    baselines: book.baselines,
    enabled: !!u.prefs.autoRefresh,
    limit: u.prefs.collectionLimit ?? defaultCeiling,
    balanced: !!u.prefs.balancedCollection,
    queue: feedsFor(u, book, now),
    recent: book.recent.slice(0, 8),
    revision: revision(),
    running: book.running,
    paused: book.blocked,
    used: book.reset && book.reset > now ? book.used : undefined,
    reset: book.reset && book.reset > now ? book.reset : undefined,
    totals: {
      runs: logs.length,
      added: logs.reduce((s, r) => s + r.added, 0),
      updated: logs.reduce((s, r) => s + r.updated, 0),
      profiles: logs.reduce((s, r) => s + r.profiles, 0),
      errors: logs.filter((r) => ['failed', 'interrupted'].includes(r.status)).length,
      calls: logs.reduce((s, r) => s + r.calls, 0),
      ...observedWindow(now),
    },
  }
}
