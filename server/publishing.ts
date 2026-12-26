import { postCharge, type Charge, type AccessState } from '../shared/spending.ts'
import { articleTitle } from '../shared/editorial.ts'
import { deliveryEstimate, publicationLog } from './spending.ts'
import { videoAsset } from './footage.ts'
import { uploadVideo } from './upload.ts'
import { renewableToken, grantExpiry } from './publishToken.ts'
import { timingSafeEqual } from 'node:crypto'
import { z } from 'zod'
import { same } from '../shared/types.ts'
import type { Draft } from '../shared/types.ts'
import type { Delivery } from '../shared/delivery.ts'
import { locked } from '../shared/delivery.ts'
import { asSections, threadIssues } from '../shared/thread.ts'
import { all, alert, db, requireThat, save, transaction, uid, user } from './store.ts'
import type { UserData } from './store.ts'
import { readImage } from './ideas.ts'
import { registerPost } from './drafts.ts'
import { parseLink } from './ingest.ts'

type Account = { handle: string; approval: string; expires?: number } & (
  { token: string; file?: never } | { file: string; token?: never }
)
type Sender = typeof fetch
const minute = 60000
export function publisherAccount(env: NodeJS.ProcessEnv): Account | undefined {
  const handle = env.WORKSHOP_X_HANDLE?.replace(/^@/, '')
  const token = env.WORKSHOP_X_TOKEN
  const approval = env.WORKSHOP_X_APPROVAL
  const file = env.WORKSHOP_X_OAUTH_FILE
  if (!handle || !/^\w{1,15}$/.test(handle) || !approval || approval.length < 8 || approval.length > 300)
    return
  if (file && !token) return { handle, file, approval }
  if (token && !file) {
    const expiry = env.WORKSHOP_X_EXPIRES_AT
    const expires = expiry ? Date.parse(expiry) : undefined
    if (expires !== undefined && (!Number.isFinite(expires) || expires <= 0)) return
    return { handle, token, approval, ...(expires ? { expires } : {}) }
  }
}
export const configured = publisherAccount(process.env)
// Other child processes (Grok, video tools, etc.) do not need publishing credentials.
delete process.env.WORKSHOP_X_OAUTH_FILE
delete process.env.WORKSHOP_X_TOKEN
delete process.env.WORKSHOP_X_APPROVAL
export const canPublish = (u: Pick<UserData, 'me'>, account = configured) =>
  !!account && !u.me.browserOnly && same(u.me.handle, account.handle)
export function accessState(u: Pick<UserData, 'me'>, account = configured): AccessState {
  if (!account || !canPublish(u, account)) return { state: 'none' }
  if (!account.file) return { state: 'manual', expires: account.expires }
  try {
    return { state: 'renewable', expires: grantExpiry(account.file) }
  } catch {
    return { state: 'invalid' }
  }
}
const command = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('queue'),
    expected: z.number(),
    due: z.number().int().optional(),
    approval: z.string().max(300),
    confirm: z.literal(true),
  }),
  z.object({ action: z.literal('cancel'), expected: z.number() }),
  z.object({
    action: z.literal('resolve'),
    expected: z.number(),
    url: z.string().max(500).optional(),
    notPosted: z.boolean().optional(),
  }),
])
export function publicationCommand(
  id: string,
  key: string,
  raw: unknown,
  account = configured,
  now = Date.now(),
) {
  const input = command.parse(raw)
  return transaction(() => {
    const u = user(id),
      d = u.drafts.find((row) => row.id === key)
    requireThat(d && d.status === '草稿' && !d.url, '只能操作未发布的草稿')
    requireThat(input.expected === d.updated, '稿件已更新，请刷新并核对内容')
    const job = d.delivery
    if (input.action === 'cancel') {
      requireThat(job?.state === 'queued', '只能取消尚未执行的排期')
      publicationLog(u, d, '用户取消排期', now)
      delete d.delivery
      delete d.planned
    } else if (input.action === 'resolve') {
      requireThat(job && (job.state === 'uncertain' || job.state === 'partial'), '没有需要核实的任务')
      if (input.notPosted === true) {
        requireThat(!job.ids.length && !input.url, '已有已发送记录，请登记首条链接')
        job.state = 'rejected'
        job.message = '已人工确认未发出。再次发布需要重新确认。'
      } else {
        const url = input.url || ''
        requireThat(!job.ids.length || parseLink(url)?.id === job.ids[0], '请登记已发出的第一条链接')
        registerPost(u, d, url, now)
        job.state = 'sent'
        job.message = '已人工核对并登记。请在 X 核对整串完整性。'
      }
      job.changed = now
      publicationLog(u, d, job.message, now)
      delete d.planned
    } else {
      requireThat(articleTitle(d) === undefined, '长文请复制到 X 文章编辑器确认发布')
      requireThat(account && canPublish(u, account), '当前工作区没有配置发布权限')
      const a = Buffer.from(account.approval),
        b = Buffer.from(input.approval)
      requireThat(a.length === b.length && timingSafeEqual(a, b), '本机发布确认码不正确')
      requireThat(!job || job.state === 'rejected', '该稿件已排期或待核实')
      const due = input.due ?? now
      requireThat(due >= now && due <= now + 90 * 24 * 60 * minute, '排期需在未来 90 天内')
      const issues = threadIssues(asSections(d))
      requireThat(!issues.length, issues.join('，'))
      requireThat(
        !u.drafts.some((other) => other.id !== key && other.text === d.text && locked(other.delivery)),
        '已有相同内容的待发布稿件',
      )
      requireThat(!account.expires || due < account.expires, '预定时间晚于授权有效期，请更换凭据')
      const estimate = deliveryEstimate(u, d, due, true)
      d.delivery = {
        estimate: estimate.cost,
        unpriced: estimate.unknown,
        id: uid(),
        handle: u.me.handle,
        due,
        state: 'queued',
        attempts: 0,
        changed: now,
        ids: [],
        message: '已确认，等待发送。',
      }
      publicationLog(u, d, '确认排期', now)
      d.ready = true
      d.planned = due
      delete d.scheduled
    }
    d.updated = Math.max(now, d.updated + 1)
    save(u)
    return d.delivery ?? null
  })
}

type Claim = { id: string; key: string; receipt: string }
export function claimPublication(account: Account, now: number): Claim | undefined {
  return transaction(() => {
    for (const u of all<UserData>('user')) {
      for (const d of u.drafts) {
        const job = d.delivery
        if (
          !job ||
          job.state !== 'queued' ||
          job.due > now ||
          d.status !== '草稿' ||
          d.url ||
          !same(account.handle, job.handle) ||
          !canPublish(u, account)
        )
          continue
        job.changed = now
        d.updated = Math.max(d.updated + 1, now)
        if (now - job.due > 15 * minute) {
          job.state = 'rejected'
          job.message = '已错过预定时间 15 分钟以上，请重新确认。'
          delete d.planned
          notify(u, d, job)
          save(u)
          continue
        }
        try {
          requireThat(!account.expires || now < account.expires, '发布授权已过期，请更换凭据并重新确认。')
          const quote = deliveryEstimate(u, d, now)
          requireThat(
            job.estimate == null || (quote.cost <= job.estimate && (!quote.unknown || job.unpriced)),
            '预计费用已变化，请重新确认。',
          )
        } catch (e) {
          job.state = 'rejected'
          job.message = (e as Error).message
          delete d.planned
          notify(u, d, job)
          save(u)
          continue
        }
        job.state = 'running'
        job.attempts++
        publicationLog(u, d, '开始第 ' + job.attempts + ' 次执行', now)
        job.message = '核验账号和发送内容中。'
        save(u)
        return { id: u.me.id, key: d.id, receipt: job.id }
      }
    }
  })
}
function commit(claim: Claim, change: (u: UserData, d: Draft, job: Delivery) => void) {
  transaction(() => {
    const u = user(claim.id),
      d = u.drafts.find((r) => r.id === claim.key),
      job = d?.delivery
    requireThat(d && job && job.id === claim.receipt && job.state === 'running', '发送状态已变化，已中止')
    change(u, d, job)
    job.changed = Date.now()
    d.updated = Math.max(d.updated + 1, job.changed)
    save(u)
  })
}
const identifier = z.string().regex(/^\d{5,23}$/)
const sent = z.object({ data: z.object({ id: identifier }) })
const media = sent.extend({
  data: sent.shape.data.extend({ processing_info: z.object({ state: z.string() }).optional() }),
})
// Never replay a POST on timeout, ambiguous status, partial success or lost receipt.
export async function dispatch(claim: Claim, account: Account, send: Sender = fetch) {
  const u = user(claim.id)
  const d = u.drafts.find((r) => r.id === claim.key)
  const job = d?.delivery
  requireThat(
    d && job && job.id === claim.receipt && job.state === 'running' && same(job.handle, account.handle),
    '任务与发布账号不匹配',
  )
  let access = account.token
  let uncertain = false,
    retry = 0,
    message = '未能核验 X 账号或上传配图，请检查凭据和连接。'
  const call = async (path: string, body?: unknown, step = '上传图片', charge: Charge = 'media') => {
    try {
      commit(claim, (user, draft, state) => {
        requireThat(!account.expires || Date.now() < account.expires, '发布授权已过期')
        publicationLog(user, draft, step, Date.now(), charge)
        state.message = step
      })
    } catch (e) {
      uncertain = false
      message = (e as Error).message
      throw e
    }
    if (path === 'tweets') uncertain = true
    const response = await send('https://api.x.com/2/' + path, {
      method: body ? 'POST' : 'GET',
      headers: {
        Authorization: 'Bearer ' + access,
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      redirect: 'error',
      signal: AbortSignal.timeout(30000),
    })
    commit(claim, (u, d) => publicationLog(u, d, step + ' · HTTP ' + response.status))
    if (!response.ok) {
      if (response.status >= 400 && response.status < 500 && response.status !== 408) uncertain = false
      if (response.status === 429) {
        const reset = Number(response.headers.get('x-rate-limit-reset')) * 1000
        const wait = Number(response.headers.get('retry-after')) * 1000
        retry = Math.max(Date.now() + minute, reset || 0, Date.now() + (wait || 0))
      }
      message = 'X API 返回 HTTP ' + response.status + '，请检查授权、余额和内容。'
      throw Error('upstream')
    }
    if (response.status === 204) return
    const raw = await response.text()
    if (!raw && path.endsWith('/append')) return
    return JSON.parse(raw)
  }
  try {
    if (account.file) {
      message = '未能读取或续期 X 授权，未发送。请核对私有文件和授权状态。'
      access = await renewableToken(account.file, send)
      commit(claim, (u, d) => publicationLog(u, d, '已读取授权或完成续期'))
    }
    requireThat(access, '没有可用的 X 授权')
    message = '未能核验 X 账号或上传配图，请检查凭据和连接。'
    const me = await call('users/me', undefined, '核验账号', 'identity')
    if (typeof me?.data?.username !== 'string' || !same(me.data.username, account.handle)) {
      message = 'X 授权账号与排期账号不符，未发送。'
      throw Error('identity')
    }
    const parts = asSections(d)
    let parent = ''
    for (const [i, part] of parts.entries()) {
      const ids: string[] = []
      if (part.video) {
        message = '视频上传或处理未完成，请核对格式、授权与账号限制。'
        const file = videoAsset(u, part.video)
        ids.push(await uploadVideo(file.path, file.size, call))
        message = '未完成发送，请核对接口回执。'
      }
      for (const key of part.images) {
        const { bytes } = readImage(u, key)
        const { data } = media.parse(
          await call('media/upload', { media: bytes.toString('base64'), media_category: 'tweet_image' }),
        )
        if (data.processing_info && data.processing_info.state !== 'succeeded') {
          message = '配图尚未处理完成，已停止发送。'
          throw Error('media')
        }
        ids.push(data.id)
      }
      const payload = {
        text: part.text,
        ...(parent
          ? { reply: { in_reply_to_tweet_id: parent } }
          : d.quote
            ? { quote_tweet_id: parseLink(d.quote)?.id }
            : {}),
        ...(ids.length ? { media: { media_ids: ids } } : {}),
      }
      // Check the durable claim immediately before each irreversible operation.
      const response = sent.parse(
        await call(
          'tweets',
          payload,
          '发布第 ' + (i + 1) + ' 条',
          postCharge(part.text, !i ? d.quote : undefined),
        ),
      )
      parent = response.data.id
      commit(claim, (u, d, state) => {
        state.ids.push(parent)
        publicationLog(u, d, '收到回执 ' + parent)
      })
      uncertain = false
    }
    commit(claim, (current, row, state) => {
      registerPost(current, row, 'https://x.com/' + state.handle + '/status/' + state.ids[0], Date.now())
      delete row.planned
      state.state = 'sent'
      state.message = '已收到 ' + state.ids.length + ' 条发送回执。'
      notify(current, row, state)
    })
  } catch {
    commit(claim, (current, row, state) => {
      if (
        !uncertain &&
        !state.ids.length &&
        retry > Date.now() &&
        retry <= Date.now() + 60 * minute &&
        state.attempts < 3
      ) {
        state.state = 'queued'
        state.message = '接口限流，按重试时间延后。'
        publicationLog(current, row, state.message)
        state.due = retry
        row.planned = retry
        return
      }
      delete row.planned
      state.state = state.ids.length ? 'partial' : uncertain ? 'uncertain' : 'rejected'
      state.message =
        uncertain || state.ids.length ? '发送未全部确认。为避免重复发送，请先在 X 核实。' : message
      notify(current, row, state)
    })
  }
}
function notify(u: UserData, d: Draft, job: Delivery) {
  publicationLog(u, d, job.message)
  alert(u, {
    id: 'publish-' + job.id,
    title: '发布结果',
    at: Date.now(),
    href: '/drafts?draft=' + d.id,
    text: job.message,
    inAppOnly: true,
  })
}
export function recoverPublications(now: number) {
  transaction(() => {
    for (const u of all<UserData>('user')) {
      for (const d of u.drafts) {
        const job = d.delivery
        if (job?.state === 'queued' && now - job.due > 15 * minute) {
          job.state = 'rejected'
          job.changed = now
          job.message = '服务恢复时已错过排期，请重新确认。'
          delete d.planned
          d.updated = Math.max(d.updated + 1, now)
          notify(u, d, job)
          save(u)
          continue
        }
        if (job?.state !== 'running' || now - job.changed < 5 * minute) continue
        job.state = job.ids.length ? 'partial' : 'uncertain'
        job.message = '上次发送中断，未自动重发。请在 X 核对。'
        job.changed = now
        d.updated = Math.max(now, d.updated + 1)
        notify(u, d, job)
        save(u)
      }
    }
  })
}
export function notifyExpiry(account: Account, now: number) {
  for (const u of all<UserData>('user')) {
    if (!canPublish(u, account)) continue
    const { state, expires } = accessState(u, account)
    if (state !== 'invalid' && (state !== 'manual' || !expires || expires > now + 24 * 60 * minute))
      continue
    const id = 'grant-' + (expires ?? 'unreadable')
    if (u.alerts.some((a) => a.id === id)) continue
    alert(u, {
      id,
      at: now,
      title: '检查发布授权',
      href: '/studio?tab=ops',
      inAppOnly: true,
      text:
        state === 'invalid'
          ? '授权文件不可用，请在发布管理中核对。'
          : '固定令牌将在一天内到期或已经过期，请核对发布授权。',
    })
    save(u)
  }
}
export function startPublisher() {
  let busy = false,
    checked = 0
  const tick = async () => {
    if (busy || !db.isOpen) return
    busy = true
    try {
      recoverPublications(Date.now())
      if (!configured) return
      if (Date.now() - checked > 60 * minute) {
        checked = Date.now()
        notifyExpiry(configured, checked)
      }
      const claim = claimPublication(configured, Date.now())
      if (claim) await dispatch(claim, configured)
    } catch {
      console.warn('发布任务状态待核对，请查看草稿箱。')
    } finally {
      busy = false
    }
  }
  const timer = setInterval(tick, configured ? 10000 : 60000)
  timer.unref()
  void tick()
  return () => clearInterval(timer)
}
