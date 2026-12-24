import { rememberPage } from './pages.ts'
import { sumExclusions } from '../../shared/coverage.ts'

import { parseTimeline, resolveIdentity, ValidationIssue } from './parse.ts'
import type { Identity, Page } from './parse.ts'
import { FeedError, readPublic, postPath, timelinePath } from './http.ts'
import type { Scanned, Target } from './roster.ts'
import { DAY, HOUR } from '../../shared/types.ts'

function extend(first: Page, more: Page) {
  const seen = new Set(first.posts.map((p) => p.id))
  first.earlier.push(...more.earlier)
  first.accountPosts.push(...more.accountPosts)
  for (const post of more.posts) {
    if (!seen.has(post.id)) first.posts.push(post)
    else first.drop.duplicate++
  }
  if (!first.people.length) first.people = more.people
  first.peers.push(...more.peers)
  first.oldest = Math.min(first.oldest, more.oldest)
  first.latest = Math.max(first.latest, more.latest)
  first.rows += more.rows
  sumExclusions(first.drop, more.drop)
  first.invalid += more.invalid
  first.next = more.next
  first.hasChinese ||= more.hasChinese
}
export async function scanAuthor(
  target: Target,
  read = readPublic,
  signal?: AbortSignal,
  lookup?: (handle: string, signal?: AbortSignal) => Promise<string | undefined>,
): Promise<Scanned> {
  let calls = 0,
    pageCount = 0
  const gapFill = !!target.gapFill && target.priority < 1000
  const maxPages = gapFill ? 48 : 10
  let account: Identity | undefined, page: Page | undefined
  try {
    if (target.userId) account = { id: target.userId, handle: target.handle }
    else {
      const proof =
        target.proof || (target.priority >= 1000 ? await lookup?.(target.handle, signal) : undefined)
      if (!proof)
        return {
          target,
          calls,
          refused: true,
          error: '暂缺本人公开原帖。请粘贴原帖链接，或等补充检索取得可核对的作品。',
        }
      calls++
      account = resolveIdentity(await read(postPath(proof), signal), proof, target.handle)
    }
    calls++
    const now = Date.now(),
      from = now - DAY
    const continuation =
      target.cursor && target.scanned && now - target.scanned < (gapFill ? DAY : 2 * HOUR)
        ? target.cursor
        : undefined
    const sample = !!target.sample && !gapFill && !continuation && target.priority < 1000
    const options = {
      history: !sample || !!target.succeeded,
      tracked: target.priority >= 1000,
      active: !!target.active,
    }
    const since =
      !gapFill && !options.tracked && !target.dueIds?.length && target.volume === 0 && target.latest
        ? target.latest
        : undefined
    let alias: string | undefined
    let raw: unknown
    try {
      raw = await read(timelinePath(account.id, continuation, sample ? from : since), signal)
    } catch (e) {
      if (
        !options.tracked ||
        continuation ||
        signal?.aborted ||
        !(e instanceof FeedError) ||
        e.retryAt ||
        ![500, 502, 503, 504].includes(e.code)
      )
        throw e
      alias = account.handle
      calls++
      raw = await read(timelinePath(account.id, undefined, undefined, alias), signal)
    }
    const first = parseTimeline(raw, account, Date.now(), from, options)
    if (
      alias &&
      !first.changedName &&
      !first.people.length &&
      !first.accountPosts.length &&
      !first.posts.length &&
      !first.earlier.length
    )
      throw new ValidationIssue('备用时间线缺少与数字账号一致的记录')
    if (!continuation && !gapFill && target.userId && first.changedName) {
      const { handle, proof } = first.changedName
      calls++
      const found = resolveIdentity(await read(postPath(proof), signal), proof, handle)
      if (found.id !== target.userId) throw new ValidationIssue('原帖与时间线的数字账号不符')
      return {
        target,
        account,
        calls,
        changedName: first.changedName,
        error: '已核实公开用户名变更为 @' + found.handle,
      }
    }
    if (first.rows > 0 && first.invalid === first.rows) throw Error('未取得匹配的公开记录')
    if (sample) return { target, account, calls, page: first }
    rememberPage(account.id, continuation, first, Date.now())
    page = first
    const cursors = new Set<string>()
    let repeated = false
    pageCount = 1 + (continuation ? (target.pages ?? 0) : 0)
    if (continuation) {
      cursors.add(continuation)
    }
    const observed = new Set(first.observedIds)
    const overlap = () =>
      !continuation &&
      target.oldest &&
      target.newest &&
      target.newest >= from &&
      first.oldest <= target.newest
    const oldest = () => (overlap() ? Math.min(first.oldest, target.oldest!) : first.oldest)
    const shouldContinue = () =>
      first.next &&
      oldest() > from &&
      (((first.hasChinese || options.active || options.tracked || gapFill) &&
        Number.isFinite(first.oldest)) ||
        (first.drop.reposts > 0 && (options.tracked || gapFill)))
    const missing = new Set(target.dueIds)
    const markMeasured = (batch: Page) => {
      for (const p of batch.posts) if (p.views != null) missing.delete(p.id)
      for (const p of batch.accountPosts) if (p.views != null) missing.delete(p.id)
    }
    markMeasured(first)
    const needsMetrics = () => !continuation && !gapFill && missing.size > 0 && first.rows > 0
    const caughtUp = () =>
      !gapFill && !options.tracked && !!target.incomplete && !target.cursor && overlap()
    while (
      !repeated &&
      (needsMetrics() || (!caughtUp() && shouldContinue())) &&
      page.next &&
      pageCount < maxPages &&
      cursors.size < 3
    ) {
      if (cursors.has(page.next)) {
        repeated = true
        break
      }
      cursors.add(page.next)
      calls++
      if (page.hasChinese) options.active = true
      const next = parseTimeline(
        await read(timelinePath(account.id, page.next, undefined, alias), signal),
        account,
        Date.now(),
        from,
        options,
      )
      rememberPage(account.id, page.next, next, Date.now())
      pageCount++
      markMeasured(next)
      const advanced = next.observedIds.some((id) => !observed.has(id))
      for (const id of next.observedIds) observed.add(id)
      extend(page, next)
      if (!advanced || (page.next && cursors.has(page.next))) repeated = true
    }
    const incomplete = !!shouldContinue()
    const cursor =
      incomplete && !caughtUp() && !repeated && pageCount < maxPages && !cursors.has(page.next!)
        ? page.next
        : undefined
    const depth = {
      oldest: oldest(),
      newest: Math.max(page.latest, continuation ? target.newest || 0 : 0),
      pages: pageCount,
      cursor,
      incomplete,
      repeated,
    }
    return { target, account, page, calls, depth }
  } catch (e) {
    const upstream = e instanceof FeedError ? e : undefined
    const error = upstream
      ? upstream.message
      : e instanceof ValidationIssue
        ? e.message
        : e instanceof Error && e.message.startsWith('目录')
          ? e.message
          : e instanceof Error && e.name === 'TimeoutError'
            ? '公开时间线超时'
            : '未取得有效时间线'
    const depth = page
      ? {
          oldest: page.oldest,
          newest: Math.max(target.newest || 0, page.latest),
          pages: pageCount,
          cursor: pageCount < maxPages ? page.next : undefined,
          incomplete: true,
          repeated: false,
        }
      : undefined
    return {
      target,
      account,
      page,
      calls,
      depth,
      error,
      retryAt: upstream?.retryAt,
      refused: upstream?.code === 404 || (upstream?.code === 401 && !upstream.retryAt),
    }
  }
}
