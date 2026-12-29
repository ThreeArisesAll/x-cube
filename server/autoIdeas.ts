import { Router } from 'express'
import { z } from 'zod'
import { authorOf } from '../shared/creator.ts'
import {
  channelKeys,
  dailyTime,
  defaultTopicPlan,
  localDay,
  type TopicBook,
  type TopicRun,
  type TopicStatus,
} from '../shared/autoIdeas.ts'
import {
  alert,
  db,
  get,
  listWorkspaceIds,
  put,
  requireThat,
  save,
  transaction,
  uid,
  user,
  type UserData,
} from './store.ts'
import { minute } from './schedule.ts'
import { collectTopicSources } from './topicSources.ts'
import {
  commitPicks,
  readProposals,
  topicModel,
  topicPrompt,
  verifyTopicSources,
  type Proposal,
} from './topicModel.ts'
import { collectionEnabled } from './feed/roster.ts'

const store = 'auto-ideas'
const revision = z.number().int().nonnegative()
const config = z.strictObject({
  version: revision,
  plan: z.strictObject({
    enabled: z.boolean(),
    time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
    limit: z.number().int().min(1).max(8),
    minimum: z.number().int().min(1).max(100),
    goal: z.enum(['auto', 'bookmarks', 'replies', 'leads']),
    channels: z
      .array(z.enum(channelKeys))
      .min(1)
      .max(channelKeys.length)
      .refine((xs) => new Set(xs).size === xs.length),
  }),
})
const lease = 12 * minute
const missing = '请先在创作者档案填写账号定位和目标读者'
const profileReady = (u: UserData) => !!(u.creator?.positioning?.trim() && u.creator.audience?.trim())
const providerFor = (u: UserData) => u.prefs.writer || 'grok'
export function topicBook(id: string): TopicBook {
  return get<TopicBook>(store, id) || { version: 0, plan: defaultTopicPlan(), runs: [] }
}
function running(book: TopicBook, now: number) {
  const latest = book.runs[0]
  return latest?.status === 'running' && now - latest.started < lease
}
function account(u: UserData) {
  return authorOf(u).toLowerCase()
}
export function topicStatus(id: string, now = Date.now()): TopicStatus {
  const u = user(id),
    book = topicBook(id),
    today = localDay(now)
  const already = book.runs.some((r) => r.day === today && r.status === 'complete')
  const changed = book.account !== undefined && book.account !== account(u)
  const missingProfile = !profileReady(u)
  const paused = !collectionEnabled()
  const due = dailyTime(now, book.plan.time)
  const next =
    book.plan.enabled && !missingProfile && !changed && !paused
      ? book.runs.some((r) => r.day === today) || running(book, now)
        ? dailyTime(now, book.plan.time, 1)
        : Math.max(now, due)
      : undefined
  return {
    ...book,
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    today,
    next,
    missingProfile,
    paused,
    accountChanged: changed,
    canRun: !already && !missingProfile && !changed && !running(book, now),
  }
}
export function setTopicPlan(id: string, input: unknown, now = Date.now()) {
  const { version, plan } = config.parse(input)
  return transaction(() => {
    const u = user(id),
      book = topicBook(id)
    requireThat(book.version === version, '选题设置已变化，请刷新后再保存')
    if (plan.enabled) requireThat(profileReady(u), missing)
    const last = book.runs[0]
    if (last?.status === 'running') {
      last.status = 'cancelled'
      last.finished = now
      last.message = '设置已变更，本次结果未写入'
    }
    book.plan = plan
    book.version++
    book.account = account(u)
    put(store, id, book)
    return topicStatus(id, now)
  })
}

type Ticket = { book: TopicBook; run: TopicRun; u: UserData }
function claim(id: string, now: number, manual: boolean, expected?: number): Ticket | undefined {
  return transaction(() => {
    const book = topicBook(id),
      u = user(id)
    const day = localDay(now)
    const latest = book.runs[0]
    if (running(book, now)) return
    if (latest?.status === 'running') {
      latest.status = 'interrupted'
      latest.message = '上次执行未正常结束，未自动重复请求'
      latest.finished = now
      put(store, id, book)
    }
    if (manual) {
      requireThat(expected === book.version, '选题设置已变化，请刷新后再保存')
      requireThat(profileReady(u), missing)
      requireThat(
        book.account === undefined || book.account === account(u),
        '关联账号已变更，请核对并保存选题设置',
      )
    } else if (
      !book.plan.enabled ||
      !collectionEnabled() ||
      !profileReady(u) ||
      book.account !== account(u) ||
      now < dailyTime(now, book.plan.time)
    )
      return
    if (book.runs.some((r) => r.day === day && (!manual || r.status === 'complete'))) return
    const run: TopicRun = {
      id: uid(),
      day,
      manual,
      started: now,
      status: 'running',
      profileVersion: u.creator!.version,
      provider: providerFor(u),
      counts: {},
      unavailable: [],
      evaluated: 0,
      duplicates: 0,
      below: 0,
      saved: [],
    }
    book.runs = [run, ...book.runs].slice(0, 30)
    put(store, id, book)
    return { book, run, u }
  })
}
type Dependencies = {
  clock?: () => number
  collect?: typeof collectTopicSources
  model?: typeof topicModel
}
function valid(ticket: Ticket, book: TopicBook, now: number, u: UserData) {
  const { run } = ticket
  return (
    book.version === ticket.book.version &&
    book.runs[0]?.id === run.id &&
    running(book, now) &&
    (run.manual || (book.plan.enabled && collectionEnabled())) &&
    account(u) === account(ticket.u) &&
    u.creator?.version === run.profileVersion &&
    providerFor(u) === run.provider
  )
}
function record(id: string, book: TopicBook, run: TopicRun, now: number) {
  run.finished = now
  book.runs[0] = run
  put(store, id, book)
}
async function perform(ticket: Ticket, deps: Dependencies) {
  const {
    run,
    u,
    book: { plan },
  } = ticket
  const id = u.me.id,
    clock = deps.clock || Date.now
  let failure = '收集选题依据失败，请检查本机数据'
  try {
    const batch = await (deps.collect || collectTopicSources)(u, plan, run.started)
    run.counts = batch.counts
    run.unavailable = batch.unavailable
    run.stale = batch.stale
    let picks: Proposal[] = []
    const current = user(id)
    if (batch.leads.length && valid(ticket, topicBook(id), clock(), current)) {
      failure = '选题依据已变更，未发送本轮资料'
      verifyTopicSources(current, batch.leads, clock())
      const prompt = topicPrompt(u.creator!, plan, batch, run.day)
      failure =
        run.provider === 'codex'
          ? 'Codex 未完成选题，请检查本机登录和订阅额度'
          : 'SuperGrok 未完成选题，请检查订阅保护和额度'
      const raw = await (deps.model || topicModel)(prompt, run.provider, u)
      failure = 'AI 返回格式或来源无效，本次未写入'
      const result = readProposals(raw, batch, plan)
      picks = result.picks
      run.excluded = result.excluded
    }
    failure = '保存前核对失败，本次未写入'
    transaction(() => {
      const book = topicBook(id),
        latest = user(id),
        now = clock()
      if (book.runs[0]?.id !== run.id || book.runs[0].status !== 'running') return
      if (!valid(ticket, book, now, latest)) {
        run.status = 'cancelled'
        run.message = '账号、档案、服务或运行状态已变化，本次未写入'
      } else if (batch.unavailable.length === plan.channels.length) {
        run.status = 'failed'
        run.message = '收集选题依据失败，请检查本机数据'
      } else {
        commitPicks(latest, plan, run, batch, picks, now)
        run.status = run.saved.length ? 'complete' : 'empty'
        if (run.saved.length) {
          if (latest.alerts.length < 300)
            alert(latest, {
              id: 'topics-' + run.id,
              at: now,
              href: '/studio?tab=ideas&batch=' + run.id + '#library',
              title: '每日选题已入库',
              text: '新增 ' + run.saved.length + ' 条待研究选题，打开创作库查看依据和评分。',
              inAppOnly: true,
            })
          save(latest)
        } else run.message = !batch.leads.length ? '所选来源暂无可用的新材料' : '没有通过评分和去重的选题'
      }
      record(id, book, run, now)
    })
  } catch {
    transaction(() => {
      const book = topicBook(id)
      if (book.runs[0]?.id !== run.id || book.runs[0].status !== 'running') return
      record(id, book, { ...run, saved: [], status: 'failed', message: failure }, clock())
    })
  }
}
export function runTopics(
  id: string,
  options: { manual?: boolean; version?: number } = {},
  deps: Dependencies = {},
) {
  const ticket = claim(id, (deps.clock || Date.now)(), !!options.manual, options.version)
  return ticket ? perform(ticket, deps) : undefined
}
export function startTopics() {
  let working = false,
    closed = false
  const tick = async () => {
    if (working || closed || !db.isOpen) return
    working = true
    try {
      for (const id of listWorkspaceIds()) {
        if (closed) break
        try {
          const book = topicBook(id),
            now = Date.now()
          if (running(book, now)) continue
          if (
            book.runs[0]?.status !== 'running' &&
            (!book.plan.enabled ||
              now < dailyTime(now, book.plan.time) ||
              book.runs.some((r) => r.day === localDay(now)))
          )
            continue
          await runTopics(id)
        } catch {
          console.warn('自动选题暂不可用，请查看选题与素材。')
        }
      }
    } catch {
      console.warn('自动选题暂不可用，请检查工作区。')
    } finally {
      working = false
    }
  }
  const timer = setInterval(tick, minute)
  timer.unref()
  void tick()
  return () => {
    closed = true
    clearInterval(timer)
  }
}
export function topicRoutes() {
  const api = Router()
  api.use((req, res, next) => {
    requireThat(req.headers['x-workspace'] === res.locals.id, '请先刷新并核对当前工作区')
    next()
  })
  api.get('/', (_, res) => res.json(topicStatus(res.locals.id)))
  api.post('/', (req, res) => res.json(setTopicPlan(res.locals.id, req.body)))
  api.post('/run', (req, res) => {
    const { version } = z.strictObject({ version: revision }).parse(req.body)
    const id = res.locals.id
    const task = runTopics(id, { manual: true, version })
    requireThat(task, '今天已经入库或任务正在运行')
    void task.catch(() => console.warn('自动选题写入失败，请检查工作区。'))
    res.status(202).json(topicStatus(id))
  })
  return api
}
