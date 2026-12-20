import type { Page } from './parse.ts'
import { DAY, HOUR } from '../../shared/types.ts'
// Remember the exact page that delivered each original, not an inferred cursor.
// Only use cursors from this process and the same account and timeline route.
type SeenPage = { userId: string; cursor?: string; ids: string[]; at: number }
const pages = new Map<string, SeenPage>()
let sweepAt = 0
export function rememberPage(userId: string, cursor: string | undefined, page: Page, now: number) {
  if (sweepAt <= now) {
    for (const [id, record] of pages) if (record.at <= now - DAY) pages.delete(id)
    sweepAt = now + HOUR
  }
  const ids = [...page.posts, ...page.earlier, ...page.accountPosts]
    .filter((p) => p.at > now - 7 * DAY && p.type !== '回复' && p.views != null)
    .map((p) => p.id)
  if (ids.length < 3) return
  const record = { userId, cursor, ids, at: now }
  for (const id of ids) pages.set(id, record)
}
export function knownPage(id: string, userId: string, at: number) {
  const page = pages.get(id)
  return page && page.userId === userId && page.at > at - DAY && page.at <= at ? page : undefined
}
