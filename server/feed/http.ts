import PQueue from 'p-queue'

export class FeedError extends Error {
  code: number
  retryAt?: number
  constructor(code: number, message: string, retryAt?: number) {
    super(message)
    this.code = code
    this.retryAt = retryAt
  }
}
export class StatusNotFound extends FeedError {
  constructor() {
    super(404, '未找到这条公开原帖（HTTP 404）')
  }
}

// Use the published v2 API. No browser session, forwarding, proxies or alternate hosts.
// All timeline, detail and search tasks share a window below half the public 1,000/minute limit.
const queue = new PQueue({ concurrency: 12, interval: 1000, intervalCap: 8, strict: true })
// Only offer unused concurrency once the queued work has actually been dispatched.
// These slots use the same sliding rate window as every other request.
export async function idleSlots() {
  await queue.onEmpty()
  if (activePause() || queue.size || !queue.pending) return 0
  return Math.max(0, Math.min(8, queue.concurrency - queue.pending))
}
// Allow more in-flight reads when responses are slow. The common sliding rate limit never changes.
export function setCatchUp(active: boolean) {
  queue.concurrency = active ? 24 : 12
}
type Pause = { code: number; at: number; until: number; route: 'status' | 'timeline'; retryAfter?: number }
let blocked: Pause | undefined
export function activePause(now = Date.now()) {
  return blocked && blocked.until > now ? blocked : undefined
}
export async function readPublic(path: string, signal?: AbortSignal): Promise<unknown> {
  if (!path.startsWith('/2/')) throw Error('未识别的公开数据路径')
  return queue.add(
    async () => {
      const hold = activePause()
      if (hold) throw new FeedError(hold.code, '公开数据服务暂停中（HTTP ' + hold.code + '）', hold.until)
      const timeout = AbortSignal.timeout(22_000)
      const res = await fetch('https://api.fxtwitter.com' + path, {
        headers: {
          accept: 'application/json',
          'user-agent': 'Local-Creator-Workshop/1.0 (public timeline reader)',
        },
        credentials: 'omit',
        redirect: 'error',
        signal: signal ? AbortSignal.any([timeout, signal]) : timeout,
      }).catch((e: unknown) => {
        if (signal?.aborted) throw e
        const code = (e as { cause?: { code?: string } })?.cause?.code
        if (timeout.aborted || code === 'UND_ERR_CONNECT_TIMEOUT' || code === 'ETIMEDOUT')
          throw new FeedError(0, '公开数据服务连接超时')
        if (code === 'ENOTFOUND' || code === 'EAI_AGAIN') throw new FeedError(0, '公开数据服务域名解析失败')
        throw new FeedError(0, '公开数据服务连接中断')
      })
      if (res.status === 204 && !res.headers.has('retry-after')) return { code: 204, results: [] }
      const data = await res.json().catch(() => null)
      const status = res.ok ? Number(data?.code ?? 502) : res.status
      if (
        status === 404 &&
        data?.code === 404 &&
        path.startsWith('/2/status/') &&
        !res.headers.has('retry-after')
      )
        throw new StatusNotFound()
      // The documented 401 payload for a single status means a private or unavailable post.
      // It says nothing about unrelated public items. A gateway challenge or Retry-After is different.
      if (
        status === 401 &&
        path.startsWith('/2/status/') &&
        data?.code === 401 &&
        !res.headers.has('retry-after') &&
        !res.headers.has('www-authenticate')
      ) {
        throw new FeedError(401, '原帖私密或不可用（HTTP 401）')
      }
      if (
        status === 429 ||
        status === 403 ||
        status === 401 ||
        status === 451 ||
        res.headers.has('retry-after')
      ) {
        const after = res.headers.get('retry-after')
        const pause = after
          ? /^\d+$/.test(after)
            ? Number(after) * 1000
            : Date.parse(after) - Date.now()
          : 0
        const at = Date.now()
        const until =
          at +
          Math.max(
            Number.isFinite(pause) ? pause : 0,
            status === 429 ? 5 * 60000 : [401, 403, 451].includes(status) ? 6 * 3600000 : 30000,
          )
        if (!blocked || until > blocked.until)
          blocked = {
            code: status,
            at,
            until,
            route: path.startsWith('/2/status/') ? 'status' : 'timeline',
            retryAfter: Number.isFinite(pause) && pause > 0 ? at + pause : undefined,
          }
        throw new FeedError(status, '公开数据服务暂停中（HTTP ' + status + '）', blocked.until)
      }
      if (status !== 200) throw new FeedError(status, '公开数据服务 HTTP ' + status)
      return data
    },
    { signal, priority: path.startsWith('/2/profile/') ? 1 : 0 },
  )
}
export function postPath(id: string) {
  if (!/^\d{16,20}$/.test(id)) throw Error('原帖编号格式不正确')
  return '/2/status/' + id
}
export function timelinePath(id: string, cursor?: string, since?: number) {
  if (!/^\d{1,20}$/.test(id)) throw Error('作者编号格式不正确')
  const params = new URLSearchParams({ count: '60', with_replies: '1' })
  if (cursor) params.set('cursor', cursor)
  else if (since) params.set('since', String(Math.floor(since / 1000)))
  return '/2/profile/id:' + id + '/statuses?' + params
}
