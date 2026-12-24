import { original } from '../shared/analytics.ts'
import { clipped } from './readers.ts'
import { z } from 'zod'
import { authorOf } from '../shared/creator.ts'
import { same } from '../shared/types.ts'
import type { Post } from '../shared/types.ts'
import type { Conversation } from '../shared/engagement.ts'
import type { UserData } from './store.ts'
import { get, requireThat, alert } from './store.ts'
import { parseLink } from './ingest.ts'
const fields = z.object({
  state: z.enum(['待回复', '待跟进', '已回复', '忽略']),
  note: z.string().trim().max(800).default(''),
  outcome: z.string().trim().max(500).default(''),
  reply: z.string().trim().max(500).optional(),
  next: z.number().positive().int().max(8640000000000000).nullable().optional(),
})
export function conversation(u: UserData, key: string, body: Record<string, unknown>, now: number) {
  const p = get<Post>('post', key) || clipped(u, key)
  const author = authorOf(u)
  requireThat(p && !same(p.handle, author), '找不到可互动的原帖')
  const rows = (u.conversations ??= [])
  const prev = rows.find((row) => row.id === key)
  requireThat(body.expected === prev?.updated, '跟进记录已更新，请刷新后再操作')
  if (body.delete === true) {
    u.conversations = rows.filter((r) => r !== prev)
    return true
  }
  const data = fields.parse({ ...prev, ...body })
  const next = data.state === '待跟进' ? (data.next ?? undefined) : undefined
  requireThat(!next || next > now || prev?.next === next, '请设置未来的跟进时间')
  const link = data.reply && parseLink(data.reply)
  if (data.reply) {
    requireThat(link && link.id !== key && (!author || same(author, link.handle)), '请填写本人回复链接')
    const reply = get<Post>('post', link.id)
    requireThat(
      !reply ||
        (same(reply.handle, link.handle) &&
          reply.type === '回复' &&
          (!reply.relation?.parent || reply.relation.parent === key)),
      '收录的回复与目标不符',
    )
  }
  const repliedAt =
    data.state === '已回复' ? prev?.repliedAt || now : data.state === '待跟进' ? prev?.repliedAt : undefined
  let credit = prev?.credit
  if (body.credit === null || data.state === '忽略') credit = undefined
  else if (body.credit !== undefined) {
    const input = z.object({ url: z.string().max(500), stage: z.enum(['咨询', '成交']) }).parse(body.credit)
    const source = parseLink(input.url)
    const post = source && get<Post>('post', source.id)
    requireThat(
      author && post && original(post) && same(post.handle, author) && same(source!.handle, author),
      '请填写工作区已收录的本人原创或引用链接',
    )
    credit = { post: post.id, stage: input.stage }
  }
  const value: Conversation = {
    credit,
    repliedAt,
    ...data,
    id: key,
    handle: p.handle,
    next,
    reply: link ? 'https://x.com/' + link.handle + '/status/' + link.id : undefined,
    updated: Math.max(now, (prev?.updated || 0) + 1),
  }
  if (prev) Object.assign(prev, value)
  else rows.unshift(value)
  return value
}
export function remindContacts(u: UserData, at: number) {
  let changed = false
  for (const c of u.conversations || []) {
    if (c.state !== '待跟进' || !c.next || c.next > at) continue
    alert(u, {
      id: 'follow-' + c.id + '-' + c.next,
      at: c.next,
      title: '互动跟进',
      text: '@' + c.handle + ' · ' + (c.note.slice(0, 80) || '回看这次讨论'),
      href: '/studio?tab=engage&post=' + c.id,
      inAppOnly: true,
    })
    c.updated = Math.max(c.updated + 1, at)
    delete c.next
    changed = true
  }
  return changed
}
