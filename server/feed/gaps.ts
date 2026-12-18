import { db } from '../store.ts'
import { DAY, HOUR } from '../../shared/types.ts'
import type { Scanned, Target } from './roster.ts'

// A supplemental walk has its own cursor, retries and timing. It never takes an author's hourly slot.
db.exec(`CREATE TABLE IF NOT EXISTS feed_tails (
 handle TEXT PRIMARY KEY COLLATE NOCASE, userId TEXT NOT NULL, checked INTEGER, due INTEGER,
 cursor TEXT, pages INTEGER, failures INTEGER, reason TEXT, complete INTEGER, oldest INTEGER);
 CREATE INDEX IF NOT EXISTS tail_retry ON feed_tails(due);`)

export function saveTail(scan: Scanned, now: number) {
  const { target, depth, page, account } = scan
  if (account && depth && !depth.incomplete && Number.isFinite(depth.oldest) && !scan.error) {
    db.prepare(
      `UPDATE feed_tails SET cursor=NULL,complete=1,failures=0,reason=NULL,checked=?,oldest=?
     WHERE handle=? AND userId=? AND complete=0`,
    ).run(now, depth.oldest, account.handle, account.id)
    return
  }
  if (
    !account ||
    !page?.next ||
    !depth?.incomplete ||
    depth.repeated ||
    depth.cursor ||
    target.priority >= 1000 ||
    scan.error
  )
    return
  db.prepare(
    `INSERT INTO feed_tails(handle,userId,checked,due,cursor,pages,failures,complete,oldest)
 VALUES(?,?,?,?,?,?,0,0,?) ON CONFLICT(handle) DO UPDATE SET
 userId=excluded.userId,checked=excluded.checked,due=excluded.due,cursor=excluded.cursor,pages=excluded.pages,
 failures=0,reason=NULL,complete=0,oldest=excluded.oldest
 WHERE feed_tails.complete=1 OR feed_tails.userId<>excluded.userId`,
  ).run(
    account.handle,
    account.id,
    now,
    now,
    page.next,
    depth.pages,
    Number.isFinite(page.oldest) ? page.oldest : 0,
  )
}
export function gapCapacity(urgent: number) {
  // One segment can take four requests. Reserve the bulk of the window for live updates.
  return Math.min(6, Math.max(2, Math.floor((36 - urgent) / 4)))
}
export function gapJobs(now: number, scheduled: Target[], checks = 0) {
  const limit = gapCapacity(scheduled.length + checks)
  const rows = db
    .prepare(
      `SELECT a.*,g.cursor,g.checked scanned,g.pages FROM feed_windows w
 JOIN feed_authors a ON w.handle=a.handle
 LEFT JOIN feed_tails g ON g.handle=a.handle AND g.userId=a.userId AND g.complete=0
 WHERE w.incomplete=1 AND w.cursor IS NULL AND a.active=1 AND a.failures=0
 AND a.userId IS NOT NULL AND a.priority<1000 AND coalesce(g.due,w.scanned)<=?
 ORDER BY coalesce(g.due,w.scanned),a.volume DESC,a.handle LIMIT ?`,
    )
    .all(now, limit + scheduled.length) as unknown as Target[]
  const omitted = new Set(scheduled.map((t) => t.handle.toLowerCase()))
  return rows
    .filter((r) => !omitted.has(r.handle.toLowerCase()))
    .slice(0, limit)
    .map((t) => ({ ...t, gapFill: true }))
}

const save =
  db.prepare(`INSERT INTO feed_tails(handle,userId,checked,due,cursor,pages,failures,reason,complete,oldest)
 VALUES(?,?,?,?,?,?,?,?,?,?) ON CONFLICT(handle) DO UPDATE SET userId=excluded.userId,checked=excluded.checked,
 due=excluded.due,cursor=excluded.cursor,pages=excluded.pages,failures=excluded.failures,reason=excluded.reason,
 complete=excluded.complete,oldest=excluded.oldest`)
export function recordGap(result: Scanned, now: number) {
  const { target: t, depth, page } = result
  const old = db.prepare('SELECT failures FROM feed_tails WHERE handle=?').get(t.handle)
  const failures = result.error ? Number(old?.failures || 0) + 1 : 0
  const reached = !!(depth && page && !result.error && !depth.incomplete && Number.isFinite(depth.oldest))
  const cursor = page ? depth?.cursor : t.cursor
  const next = failures
    ? result.refused
      ? DAY
      : Math.min(6 * HOUR, 15 * 60000 * 2 ** Math.min(5, failures - 1))
    : cursor
      ? 60000
      : reached
        ? HOUR
        : 4 * HOUR
  save.run(
    t.handle,
    t.userId,
    now,
    Math.max(result.retryAt || 0, now + next),
    cursor ?? null,
    depth?.pages ?? t.pages ?? 0,
    failures,
    result.error ?? null,
    Number(reached),
    depth && Number.isFinite(depth.oldest) ? depth.oldest : 0,
  )
  if (reached)
    db.prepare(
      `UPDATE feed_windows SET oldest=CASE WHEN oldest>0 THEN min(oldest,?) ELSE ? END,
 incomplete=0,repeated=0 WHERE handle=? AND cursor IS NULL`,
    ).run(depth!.oldest, depth!.oldest, t.handle)
}
export function gapStats(now = Date.now()) {
  const totals = db
    .prepare(
      `SELECT count(*) checked,count(*) FILTER(WHERE w.incomplete=0) complete,
   count(*) FILTER(WHERE w.incomplete=1 AND g.failures>0) failed FROM feed_tails g JOIN feed_windows w ON w.handle=g.handle`,
    )
    .get()!
  const pending = db
    .prepare(
      `SELECT count(*) pending,count(*) FILTER(WHERE coalesce(g.due,w.scanned)<=?) due,
   max(0,?-coalesce(min(coalesce(g.due,w.scanned)),?)) lag FROM feed_windows w
   JOIN feed_authors a ON a.handle=w.handle LEFT JOIN feed_tails g ON g.handle=a.handle AND g.userId=a.userId AND g.complete=0
   WHERE w.incomplete=1 AND w.cursor IS NULL AND a.active=1 AND a.failures=0 AND a.userId IS NOT NULL AND a.priority<1000`,
    )
    .get(now, now, now)!
  return {
    checked: Number(totals.checked),
    complete: Number(totals.complete),
    failed: Number(totals.failed),
    pending: Number(pending.pending),
    due: Number(pending.due),
    lag: Number(pending.lag),
  }
}
