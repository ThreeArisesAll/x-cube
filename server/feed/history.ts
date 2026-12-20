import { DAY } from '../../shared/types.ts'
import type { Post } from '../../shared/types.ts'
import { db, get, ingestBatch, transaction } from '../store.ts'
import { parseTimeline, sourceName } from './parse.ts'
import { FeedError, readPublic, timelinePath } from './http.ts'
import { rememberPage } from './pages.ts'
import { trackObserved } from './revisit.ts'
import type { Scanned } from './roster.ts'

// Only use public cursors returned by a successful author sweep. At most eight older pages per author.
db.exec(`CREATE TABLE IF NOT EXISTS feed_history(
 handle TEXT PRIMARY KEY COLLATE NOCASE, userId TEXT, cursor TEXT, oldest INTEGER, due INTEGER,
 pages INTEGER DEFAULT 0, added INTEGER DEFAULT 0, failures INTEGER DEFAULT 0, reason TEXT);
 CREATE INDEX IF NOT EXISTS history_time ON feed_history(due) WHERE due>0;`)
const enqueue = db.prepare(`INSERT INTO feed_history(handle,userId,cursor,oldest,due)
 VALUES(?,?,?,?,?) ON CONFLICT(handle) DO UPDATE SET
 cursor=excluded.cursor,oldest=excluded.oldest
 WHERE feed_history.pages=0 AND feed_history.due>0 AND feed_history.userId=excluded.userId
 AND feed_history.oldest>excluded.oldest`)
const baselineQuery = (handle: '?' | 'feed_history.handle') =>
  `SELECT 1 FROM docs INDEXED BY post_author WHERE collection='post' AND lower(json_extract(value,'$.handle'))=lower(${handle})
 AND json_extract(value,'$.type') IN ('原创','引用') AND json_extract(value,'$.at') BETWEEN ? AND ?
 AND json_extract(value,'$.views') IS NOT NULL LIMIT 1 OFFSET 9`
const hasBaseline = db.prepare(baselineQuery('?'))
const completed = 'SET due=0,cursor=NULL,failures=0,reason=NULL'
const settled = db.prepare(
  `UPDATE feed_history ${completed} WHERE due>0 AND EXISTS (${baselineQuery('feed_history.handle')})`,
)
// Ordinary timeline reads and the moving 24-hour boundary can finish this job without a history request.
export function settleHistory(now: number) {
  return settled.run(now - 30 * DAY, now - DAY).changes
}
function enough(handle: string, now: number) {
  return !!hasBaseline.get(handle, now - 30 * DAY, now - DAY)
}
export function queueEarlier(result: Scanned, now: number) {
  const { account, page, depth } = result
  if (
    !account ||
    !page?.hasChinese ||
    !page.next ||
    !depth ||
    depth.incomplete ||
    depth.repeated ||
    result.error
  )
    return
  if (!Number.isFinite(page.oldest) || page.oldest <= now - 30 * DAY || enough(account.handle, now)) return
  enqueue.run(account.handle, account.id, page.next, page.oldest, now)
}
type Task = { handle: string; userId: string; cursor: string; pages: number; failures: number }
const done = db.prepare(`UPDATE feed_history ${completed} WHERE handle=?`)
export function earlierJobs(now: number, limit = 3, dueBy = now) {
  const pending = db.prepare(`SELECT h.handle,h.userId,h.cursor,h.pages,h.failures FROM feed_history h
 JOIN feed_authors a ON a.handle=h.handle AND a.userId=h.userId
 WHERE h.due>0 AND h.due<=? AND a.active=1 AND a.failures=0
 ORDER BY (a.priority>=1000) DESC,h.due,a.priority DESC LIMIT 24`)

  const result: Task[] = []
  for (const task of pending.all(dueBy) as unknown as Task[]) {
    if (enough(task.handle, now)) done.run(task.handle)
    else result.push(task)
    if (result.length === limit) break
  }
  return result
}
const advance = db.prepare(`UPDATE feed_history SET cursor=?,oldest=?,due=?,pages=pages+1,added=added+?,
 failures=0,reason=NULL WHERE handle=?`)
const failure = db.prepare('UPDATE feed_history SET due=?,failures=failures+1,reason=? WHERE handle=?')
export async function readEarlier(jobs: Task[], signal: AbortSignal, read = readPublic) {
  let pause = 0
  await Promise.all(
    jobs.map(async (job) => {
      let data
      try {
        const raw = await read(timelinePath(job.userId, job.cursor), signal)
        data = parseTimeline(raw, { id: job.userId, handle: job.handle }, Date.now(), undefined, {
          history: true,
          active: true,
        })
        if (data.rows && data.invalid === data.rows) throw Error('未取得公开记录')
      } catch (error) {
        if (signal.aborted) return
        const upstream = error instanceof FeedError ? error : undefined
        pause = Math.max(pause, upstream?.retryAt || 0)
        const retry =
          job.failures >= 2 || upstream?.code === 404 ? 0 : Math.max(pause, Date.now() + 15 * 60000)
        failure.run(retry, upstream?.message || '历史页未通过校验', job.handle)
        return
      }
      if (signal.aborted) return
      const now = Date.now()
      rememberPage(job.userId, job.cursor, data, now)
      transaction(() => {
        const missing = data.earlier.filter((p) => !get<Post>('post', p.id))
        if (missing.length) {
          ingestBatch({ posts: missing }, sourceName)
          trackObserved(
            missing.filter((p) => p.at > now - 7 * DAY).map((p) => p.id),
            now,
          )
        }
        const more =
          data.next &&
          data.next !== job.cursor &&
          data.rows > 0 &&
          job.pages + 1 < 8 &&
          Number.isFinite(data.oldest) &&
          data.oldest > now - 30 * DAY &&
          !enough(job.handle, now)
        advance.run(
          more ? data.next! : null,
          Number.isFinite(data.oldest) ? data.oldest : 0,
          more ? now + 60000 : 0,
          missing.length,
          job.handle,
        )
      })
    }),
  )
  return pause
}
export function historyStatus() {
  return db
    .prepare(
      `SELECT count(*) total,count(*) FILTER (WHERE due>0) waiting,
 total(pages) pages,total(added) added,count(*) FILTER (WHERE failures>0) failed FROM feed_history`,
    )
    .get() as { total: number; waiting: number; pages: number; added: number; failed: number }
}
