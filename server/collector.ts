import { canVerifyLinks } from './feed/references.ts'
import { trackObserved } from './feed/revisit.ts'
import { channels, defaultCeiling } from '../shared/collection.ts'
import type { CollectionRun, FeedState } from '../shared/collection.ts'
import { DAY, HOUR, same, dateKey, dayAt } from '../shared/types.ts'
import { baselines } from '../shared/analytics.ts'
import { acquire } from './sources.ts'
import { searchRevisits } from './pool.ts'
import { profileLinks, seedAuthor, feedPlan, collectionEnabled } from './feed/roster.ts'
import { sourceName } from './feed/parse.ts'
import type { Acquisition, Batch } from './sources.ts'
import {
  alert,
  all,
  get,
  ingestBatch,
  postsFor,
  put,
  requireThat,
  revision,
  save,
  transaction,
  uid,
  user,
} from './store.ts'
import type { UserData } from './store.ts'
import { grok } from './grok.ts'
import { draftPatterns } from './patterns.ts'
import { minute, stores, bookFor, keyOf, feedsFor, plan } from './schedule.ts'
import type { Book } from './schedule.ts'

const leaseTime = 6 * minute
function record(book: Book, id: string, r: CollectionRun) {
  const key = keyOf(r),
    feed = book.feeds[key] ?? { kind: r.kind, target: r.target, key, due: 0 }
  feed.last = r
  if (r.status === 'complete' || r.status === 'partial') feed.success = r.finished
  feed.due = Math.max(r.started + channels[r.kind].minutes * minute, (r.finished ?? r.started) + minute)
  if (r.kind === 'patterns') {
    const end = r.finished || r.started
    const morning = dayAt(dateKey(end)) + 7.5 * HOUR
    feed.due = morning > end ? morning : morning + DAY
  }
  feed.queued = false
  delete feed.days
  const advance = !book.blocked && !(book.cancelledRun === r.id && r.status === 'interrupted')
  const authors = book.baselines
  if (
    r.kind === 'history' &&
    authors?.remaining[0] &&
    same(authors.remaining[0], r.handles[0]) &&
    advance
  ) {
    const handle = authors.remaining.shift()!
    authors.added += r.added
    const counts = baselines(postsFor([handle]), r.finished || r.started)
    if (counts.has(handle.toLowerCase())) authors.qualified.push(handle)
    else authors.missing.push(handle)
    if (authors.remaining.length) feed.due = (r.finished || r.started) + minute
    else authors.finished = r.finished
  }
  const backlog = book.archive
  const timeline = book.timeline
  if (r.kind === 'timeline' && timeline?.remaining[0]?.from === r.from && same(timeline.handle, r.target)) {
    if (advance) {
      const period = timeline.remaining.shift()!
      timeline.added += r.added
      timeline.updated += r.updated
      if (r.status === 'complete' || r.status === 'partial') timeline.success++
      else timeline.missing.push(period)
      timeline.next = (r.finished || r.started) + minute
      if (!timeline.remaining.length) timeline.finished = r.finished
    }
    delete book.feeds[key]
  } else if (r.kind === 'archive' && backlog?.days[0] === r.target) {
    if (advance) {
      backlog.days.shift()
      backlog.added += r.added
      if (r.status === 'complete' || r.status === 'partial') backlog.success++
      else backlog.missing.push(r.target)
      backlog.next = (r.finished || r.started) + minute
      if (!backlog.days.length) backlog.finished = r.finished
    }
    delete book.feeds[key]
  } else if (feed.once) delete book.feeds[key]
  else book.feeds[key] = feed
  book.recent = [
    r,
    ...book.recent.filter(
      (x, i) =>
        x.id !== r.id &&
        (i < 39 ||
          x.started >= r.started - DAY ||
          (['hot', 'recent', 'archive'].includes(x.kind) && x.started >= r.started - 7 * DAY)),
    ),
  ]
  delete book.cancelledRun
  delete book.running
  put(stores, id, book)
}
function endWithoutBatch(
  id: string,
  r: CollectionRun,
  status: 'failed' | 'interrupted' | 'empty',
  detail: string,
  now: number,
) {
  const book = bookFor(id)
  if (r.id !== book.running?.id) return
  record(book, id, { ...r, status, finished: now, detail })
}
function startRun(job: Acquisition, reason: 'manual' | 'auto', now: number): CollectionRun {
  return {
    kind: job.kind,
    target: job.target,
    started: now,
    from: job.from,
    to: job.to,
    reason,
    id: uid(),
    status: 'running',
    added: 0,
    updated: 0,
    profiles: 0,
    rejected: 0,
    calls: 0,
    detail: '',
    postIds: [],
    handles: job.handles,
  }
}
export function commitRun(id: string, job: Acquisition, batch: Batch, run: CollectionRun, now: number) {
  requireThat(job.kind !== 'patterns', '写法提炼不能用于写入帖子')
  requireThat(Number.isInteger(batch.calls) && batch.calls > 0, '没有成功的 X Search 工具回执')
  requireThat(
    Number.isFinite(batch.used) && batch.used >= 0 && batch.used < 100 && Number.isFinite(batch.reset),
    '订阅周期信息无效',
  )
  return transaction(() => {
    const book = bookFor(id)
    if (book.running?.id !== run.id) throw Error('采集任务已不再有效。')
    const posts = batch.posts
    const incoming = new Set(posts.map((p) => p.handle?.toLowerCase()))
    const owners = (batch.people || []).map((p) => p.handle.toLowerCase())
    for (const p of posts)
      if (p.followers != null && !owners.includes(p.handle!.toLowerCase()))
        owners.push(p.handle!.toLowerCase())
    const empty = posts.length === 0 && !batch.people?.length
    const stats = empty
      ? { added: 0, updates: 0 }
      : ingestBatch(batch, batch.identities ? sourceName : 'X Search')
    if (posts.length && (batch.identities || feedPlan().enabled))
      trackObserved(
        posts.map((p) => p.id!),
        now,
      )
    for (const identity of batch.identities || []) {
      if (job.kind === 'overseas') continue
      const hot = job.kind === 'hot'
      seedAuthor(
        identity.handle,
        identity.id,
        identity.proof,
        hot ? '中文热门检索' : '公开原帖',
        hot ? 80 : 60,
        now,
      )
    }
    if (job.kind === 'author' || job.kind === 'timeline') {
      for (const post of posts) {
        if (post.id && post.handle && same(post.handle, job.target))
          seedAuthor(post.handle, null, post.id, '公开原帖', 60, now)
      }
    }
    let newCandidates = 0
    if (job.kind === 'reports') {
      requireThat(user(id).me.owner, '只有本机管理员可核查公开事件')
      const pending = (book.pending || []).filter((s) => s.at >= now - 30 * DAY)
      for (const item of batch.candidates || []) {
        const key = item.handle + '-' + item.kind + '-' + item.at
        if (
          !item.url ||
          pending.some((p) => p.url === item.url) ||
          get('reportDecision', item.url) ||
          get('signal', key)
        )
          continue
        pending.push(item)
        newCandidates++
      }
      book.pending = pending.sort((a, b) => b.at - a.at)
    }
    const partial =
      batch.rejected > 0 ||
      (job.kind === 'refresh' && posts.length < job.targets.length) ||
      (job.kind === 'profile' && owners.length < job.handles.length) ||
      (job.kind === 'discovery' && job.handles.some((h) => !incoming.has(h.toLowerCase())))
    const complete: CollectionRun = {
      ...run,
      finished: now,
      status: empty ? (batch.rejected ? 'failed' : 'empty') : partial ? 'partial' : 'complete',
      added: stats.added,
      updated: stats.updates,
      profiles: owners.length,
      rejected: batch.rejected,
      calls: batch.calls,
      detail: batch.detail,
      quota: batch.used,
      evidence: batch.evidence,
      postIds: posts.map((p) => p.id!),
      searchReadings:
        job.kind === 'hot' ? Object.fromEntries(posts.map((p) => [p.id!, p.fetched ?? now])) : undefined,
      handles: [...new Set([...run.handles, ...posts.map((p) => p.handle!)])],
    }
    if (job.kind === 'reports') {
      complete.candidates = newCandidates
      if (batch.candidates?.length) complete.status = partial ? 'partial' : 'complete'
    }
    book.used = batch.used
    book.reset = batch.reset
    record(book, id, complete)
    return complete
  })
}
export function hold(id: string, why: string, now: number, resumeAfter?: number) {
  transaction(() => {
    const book = bookFor(id)
    book.blocked = why
    book.resumeAfter = resumeAfter
    put(stores, id, book)
    const u = user(id)
    alert(u, {
      id: 'collector-' + now,
      at: now,
      title: '补充检索已暂停',
      text: why,
      href: '/settings#collection',
    })
    save(u)
  })
}

export function claim(id: string, now = Date.now()) {
  return transaction(() => {
    if (!collectionEnabled()) return
    const book = bookFor(id),
      u = user(id)
    if (book.running) {
      if (now - book.running.started < leaseTime) return
      record(book, id, {
        ...book.running,
        status: 'interrupted',
        finished: now,
        detail: '上次任务中断，本轮未重复提交。',
      })
    }
    if (book.blocked) {
      if (!book.resumeAfter || now < book.resumeAfter) return
      delete book.blocked
      delete book.resumeAfter
      put(stores, id, book)
    }
    const priority = (feed: FeedState) =>
      feed.queued
        ? 0
        : feed.kind === 'archive' ||
            feed.kind === 'timeline' ||
            (feed.kind === 'history' && book.baselines?.remaining.length)
          ? 2
          : 1
    const candidates = feedsFor(u, book, now)
      .filter((f) => f.queued || (u.prefs.autoRefresh && f.due <= now))
      .sort((a, b) => priority(a) - priority(b) || a.due - b.due)
    if (!candidates.length) return
    const lease = get<{ id: string; until: number }>('meta', 'collectionLease')
    if (lease && lease.until > now) return
    for (const feed of candidates) {
      const pool = feed.kind === 'refresh' ? searchRevisits(now - 7 * DAY, feedPlan().enabled) : []
      const job = plan(u, book, feed, now, pool)
      if (canVerifyLinks(job.kind)) {
        const stream = feedPlan()
        job.verifyLinks =
          stream.enabled && (stream.cooldown || 0) <= now && (stream.detailsUntil || 0) <= now
      }
      if (job.kind === 'profile' && job.verifyLinks)
        job.profileLinks = profileLinks(job.handles, job.from, job.to)
      if (job.kind === 'patterns' && !job.patterns?.length) {
        book.feeds[feed.key] = { ...feed, queued: false, due: now + HOUR }
        put(stores, id, book)
        continue
      }
      if (
        (job.kind === 'refresh' && !job.targets.length) ||
        (job.kind === 'discovery' && !job.handles.length)
      ) {
        book.feeds[feed.key] = { ...feed, due: now + channels[feed.kind].minutes * minute, queued: false }
        put(stores, id, book)
        continue
      }
      const run = startRun(job, feed.queued ? 'manual' : 'auto', now)
      book.running = run
      book.feeds[feed.key] = { ...feed, queued: false }
      book.attempts = Object.fromEntries(
        Object.entries(book.attempts).filter(([, n]) => now - n < 2 * HOUR),
      )
      for (const p of job.targets) book.attempts[p.id] = now
      for (const h of job.handles) book.rotation[job.kind + ':' + h.toLowerCase()] = now
      put(stores, id, book)
      put('meta', 'collectionLease', { id: run.id, until: now + leaseTime })
      return { job, run, book, ceiling: u.prefs.collectionLimit ?? defaultCeiling }
    }
  })
}

type Provider = {
  check: () => Promise<{ used_percent: number; reset: string }>
  collect: (job: Acquisition) => Promise<Batch>
  draft?: typeof draftPatterns
}
const live: Provider = { check: () => grok('check'), collect: acquire, draft: draftPatterns }
export async function collectNext(id: string, provider: Provider = live, clock = Date.now) {
  const claimed = claim(id, clock())
  if (!claimed) return
  const { job, run, book, ceiling } = claimed
  try {
    let level: number, reset: number
    try {
      const info = await provider.check()
      level = info.used_percent
      reset = Date.parse(info.reset)
      requireThat(
        Number.isFinite(level) && level >= 0 && level <= 100 && Number.isFinite(reset) && reset > clock(),
        '订阅周期信息无效',
      )
      const latest = bookFor(id)
      latest.used = level
      latest.reset = reset
      put(stores, id, latest)
    } catch (err) {
      const reason = (err as Error).message
      const knownReset =
        book.reset && book.reset > clock() && reason.includes('订阅额度不足') ? book.reset : undefined
      hold(id, '登录与订阅校验未通过，未发起付费调用。' + reason, clock(), knownReset)
      throw err
    }
    if (level >= ceiling) {
      const msg = 'SuperGrok 本周期已用 ' + level + '%，达到自动采集保护线 ' + ceiling + '%。'
      hold(id, msg, clock(), reset)
      throw Error(msg)
    }
    const current = user(id)
    const latest = bookFor(id)
    if (
      !collectionEnabled() ||
      latest.running?.id !== run.id ||
      latest.cancelledRun === run.id ||
      (run.reason === 'auto' && !current.prefs.autoRefresh) ||
      !feedsFor(current, latest).some((f) => f.key === keyOf(job))
    ) {
      endWithoutBatch(id, run, 'interrupted', '任务已取消，未发起检索。', clock())
      return
    }
    if (job.kind === 'patterns') {
      requireThat(provider.draft && job.patterns?.length, '该来源没有可提炼的公开样本')
      const copy = await provider.draft(job.patterns)
      return transaction(() => {
        const latest = bookFor(id)
        requireThat(latest.running?.id === run.id && copy.drafts.length, '本轮写法已失效')
        const postIds = copy.drafts.flatMap((d) => d.postIds)
        const complete: CollectionRun = {
          ...run,
          postIds,
          finished: clock(),
          status: copy.drafts.length === job.patterns!.length ? 'complete' : 'partial',
          patterns: copy.drafts.length,
          detail:
            '根据 ' +
            postIds.length +
            ' 条公开样本提炼 ' +
            copy.drafts.length +
            ' 组写法。只生成模板，不改动样本计数。',
          quota: copy.used,
        }
        latest.used = copy.used
        latest.reset = copy.reset
        put('meta', 'radar-copy', copy.drafts)
        const v = revision() + 1
        put('meta', 'revision', v)
        put('delta', String(v), { posts: [], people: [] })
        record(latest, id, complete)
        return complete
      })
    }
    const result = await provider.collect(job)
    return commitRun(id, job, result, run, clock())
  } catch (err) {
    const message = String((err as Error).message || '采集未完成').slice(0, 280)
    if (
      /订阅内额度证明|自动充值|预付余额|账务|订阅周期|订阅额度不足|无法读取账户用量|未取得有效的只读任务回执|额外扣费|非预期工具|执行环境不符合|未使用 grok.com|未确认使用 SuperGrok|未安装 grok|外部登录|未隔离/.test(
        message,
      ) &&
      !bookFor(id).blocked
    )
      hold(id, message, clock())
    transaction(() => endWithoutBatch(id, run, 'failed', message, clock()))
    return { ...run, status: 'failed', detail: message } as CollectionRun
  } finally {
    transaction(() => {
      if (get<{ id: string }>('meta', 'collectionLease')?.id === run.id)
        put('meta', 'collectionLease', { id: '', until: 0 })
    })
  }
}
export function startCollector() {
  let working = false,
    stopped = false
  async function tick() {
    if (working || stopped || !collectionEnabled()) return
    working = true
    try {
      for (const { me } of all<UserData>('user')) {
        if (stopped) break
        const result = await collectNext(me.id)
        if (result)
          console.info('公开采集', result.kind, result.status, '+' + result.added, '更新', result.updated)
      }
    } catch (e) {
      console.error('采集检查失败', (e as Error).message)
    } finally {
      working = false
    }
  }
  const timer = setInterval(tick, 10_000)
  timer.unref()
  void tick()
  return {
    tick,
    close: () => {
      stopped = true
      clearInterval(timer)
    },
  }
}
