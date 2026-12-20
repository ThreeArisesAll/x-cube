import { z } from 'zod'
import { DAY, checkRewards, dateKey, dayAt, slug, streak, same } from '../shared/types.ts'
import type { Draft, Group } from '../shared/types.ts'
import {
  get,
  put,
  remove,
  uid,
  save,
  user,
  alert,
  requireThat,
  createKey,
  revoke,
  recordChanges,
  transaction,
} from './store.ts'
import type { UserData } from './store.ts'
import { parseLink } from './ingest.ts'
const num = z.number().nonnegative().max(1e12)
const timestamp = z.number().int().positive().max(8640000000000000)
const prefs = z
  .object({
    goal: z.enum(['bookmarks', 'replies', 'leads']),
    healthGoal: z.string().max(32),
    email: z.union([z.string().email(), z.literal('')]),
    weekly: z.boolean(),
    daily: z.boolean(),
    news: z.boolean(),
    notifications: z.boolean(),
    template: z.string().max(2000),
    hideCard: z.boolean(),
    rankRegistration: z.boolean(),
    hidePromo: timestamp,
    hideShare: z.boolean(),
    visibility: z.object({
      at: timestamp,
      checks: z.record(z.string(), z.string().max(90)),
      note: z.string().max(500),
    }),
    revenue: z
      .object({
        active: z.boolean(),
        region: z.string().max(80),
        tier: z.string().max(50),
        verified: num,
        impressions: num,
        income: z.array(z.object({ date: z.iso.date(), amount: num, views: num })).max(160),
      })
      .partial(),
  })
  .partial()
const text = z.string().trim().min(1, '内容不能为空').max(30000)
const groupFields = z.object({
  name: z.string().trim().min(2).max(20),
  slogan: z.string().max(40).default(''),
  link: z
    .string()
    .max(500)
    .regex(
      /^(?:https:\/\/(?:(?:www\.)?x\.com\/i\/(?:lists|communities)|t\.me|discord\.gg)\/\S+)?$/,
      '请填写 X 列表、群组、Telegram 或 Discord 链接',
    )
    .default(''),
})
export function addDrafts(id: string, versions: string[], mode: string, source?: string) {
  const u = user(id),
    now = Date.now(),
    group = uid()
  const drafts: Draft[] = versions.map((s, i) => ({
    id: uid(),
    text: text.parse(s),
    group,
    mode: versions.length > 1 ? mode + ' · ' + (i + 1) : mode,
    source,
    at: now,
    updated: now,
    status: '草稿',
  }))
  u.drafts.unshift(...drafts)
  task(u, 'write')
  save(u)
  return drafts
}
function task(u: UserData, key: string) {
  const day = dateKey()
  u.tasks[day] ??= []
  if (!u.tasks[day].includes(key)) u.tasks[day].push(key)
}
function submission(u: UserData, b: Record<string, unknown>) {
  const item = z
    .object({
      url: z.string().url().max(1200),
      author: z.string().trim().min(1).max(80),
      date: z.iso.date(),
      disclosed: z.literal(true),
      original: z.literal(true),
    })
    .parse(b)
  const url = new URL(item.url)
  requireThat(
    url.protocol === 'https:' &&
      !url.username &&
      !url.password &&
      !/(^|\.)(x\.com|t\.co|twitter\.com|bit\.ly|tinyurl\.com|localhost)$/.test(url.hostname),
    '请提交 X 以外平台的完整 HTTPS 链接',
  )
  requireThat(
    dayAt(item.date) <= dayAt(dateKey()) && dayAt(item.date) > dayAt(dateKey()) - 30 * DAY,
    '只接受最近 30 天内发布的内容',
  )
  requireThat(!u.rewards.some((r) => r.url === item.url && r.status !== '已退回'), '你已提交过此链接')
  const kind = /youtube\.com|bilibili\.com|youtu\.be/.test(url.hostname)
    ? '视频'
    : /linkedin|threads|bsky\.app|mastodon|reddit|okjike|xiaohongshu/.test(url.hostname)
      ? '短内容'
      : '长文'
  u.rewards.unshift({
    id: uid(),
    url: item.url,
    date: item.date,
    author: item.author,
    kind,
    status: '待审核',
    at: Date.now(),
    points: 0,
  })
}
export function mutate(id: string, op: string, body: Record<string, unknown>) {
  const u = user(id),
    key = String(body.id || ''),
    now = Date.now()
  return transaction(() => {
    let result: unknown = null
    switch (op) {
      case 'prefs': {
        const patch = prefs.parse(body)
        if (patch.visibility) Object.assign(patch.visibility, { evidence: u.prefs.visibility?.evidence })
        if (
          patch.rankRegistration !== undefined &&
          patch.rankRegistration !== (u.prefs.rankRegistration ?? true)
        )
          recordChanges({ posts: [], people: [] })
        u.prefs = { ...u.prefs, ...patch }
        break
      }
      case 'profile':
        Object.assign(
          u.me,
          z
            .object({
              name: z.string().trim().min(1).max(60),
              field: z.string().max(50),
              bio: z.string().max(500),
            })
            .partial()
            .parse(body),
        )
        break
      case 'checkin': {
        const s = streak(u.checkins)
        requireThat(!s.done, '今天已经签过了')
        u.checkins.push(dateKey())
        u.ledger.unshift({
          at: now,
          reason: '连续签到 · 第 ' + (s.idx + 1) + ' 天',
          points: checkRewards[s.idx],
        })
        break
      }
      case 'task':
        task(
          u,
          z
            .string()
            .regex(/^(?:write|review|comment-\d{5,23})$/)
            .parse(body.key),
        )
        break
      case 'hide-signal': {
        requireThat(u.me.owner, '只有本机管理员可隐藏记录')
        requireThat(!!get('signal', key), '记录不存在')
        remove('signal', key)
        break
      }
      case 'alert':
        for (const a of u.alerts) if (key === a.id || key === 'all') a.read = true
        break
      case 'article-reminder': {
        const p = get<import('../shared/types.ts').Post>('post', key)
        requireThat(p && same(p.handle, u.me.handle) && p.form === '长文', '文章不存在')
        alert(u, {
          id: 'remind-' + key,
          at: now,
          href: '/account?tab=articles&article=' + key,
          title: '长文再推',
          text: '再看一下「' + (p.title || p.text).slice(0, 52) + '」，带上读者反馈与新的进展再次分享。',
        })
        break
      }
      case 'watch': {
        const h = slug(String(body.handle || ''))
        requireThat(/^\w{1,15}$/.test(h) && !same(h, u.me.handle), '请输入其他账号的有效 X 用户名')
        if (body.remove) u.watched = u.watched.filter((v) => !same(v, h))
        else if (!u.watched.some((v) => same(v, h))) u.watched.push(h)
        break
      }
      case 'draft': {
        const item = u.drafts.find((d) => d.id === key)
        requireThat(item, '找不到指定草稿')
        if (body.delete) u.drafts = u.drafts.filter((d) => d.id !== key)
        else {
          const change = z
            .object({
              text,
              status: z.enum(['草稿', '已发布', '归档']),
              url: z.string().max(500),
              scheduled: timestamp.nullable(),
            })
            .partial()
            .parse(body)
          if (change.status === '已发布' || change.url) {
            const link = parseLink(change.url || item.url || '')
            requireThat(link && same(link.handle, u.me.handle), '请输入本人已发布的 X 帖子链接')
            change.url = 'https://x.com/' + link.handle + '/status/' + link.id
          }
          if (change.text && change.text !== item.text)
            item.versions = [item.text, ...(item.versions || [])].slice(0, 12)
          Object.assign(item, change, { updated: now })
          if (change.scheduled === null) delete item.scheduled
        }
        break
      }
      case 'group-new': {
        const g = { ...groupFields.parse(body), id: uid(), leader: id, members: [id], created: now }
        put('group', g.id, g)
        result = g
        break
      }
      case 'group': {
        const g = get<Group>('group', key)
        requireThat(g, '小组不存在或已解散')
        if (body.action === 'join') {
          if (!g.members.includes(id)) g.members.push(id)
        } else if (body.action === 'leave') {
          requireThat(g.leader !== id, '组长请先转让或解散小组')
          g.members = g.members.filter((x) => x !== id)
        } else if (body.action === 'report') {
          put('report', uid(), { group: g.id, by: id, reason: text.parse(body.reason), at: now })
          break
        } else {
          requireThat(g.leader === id, '该操作仅限组长')
          if (body.action === 'dissolve') {
            remove('group', key)
            break
          } else if (body.action === 'remove')
            g.members = g.members.filter((x) => x !== body.member || x === id)
          else if (body.action === 'transfer') {
            requireThat(g.members.includes(String(body.member)), '成员不存在')
            g.leader = String(body.member)
          } else Object.assign(g, groupFields.parse(body))
        }
        put('group', key, g)
        break
      }
      case 'reward':
        submission(u, body)
        break
      case 'review': {
        requireThat(u.me.owner, '只有本机管理员能够审核')
        const target = user(String(body.user))
        requireThat(target, '没有这位作者')
        const entry = target.rewards.find((r) => r.id === key)
        requireThat(entry?.status === '待审核', '此稿件已处理')
        const ratio = z
          .union([z.literal(0), z.literal(0.5), z.literal(1), z.literal(1.5)])
          .parse(body.ratio)
        const used = target.ledger
          .filter(
            (x) => x.reason.startsWith('投稿奖励') && dateKey(x.at).slice(0, 7) === dateKey().slice(0, 7),
          )
          .reduce((s, x) => s + x.points, 0)
        entry.points = Math.min(
          Math.max(0, 2000 - used),
          ratio * (entry.kind === '视频' ? 1000 : entry.kind === '长文' ? 500 : 100),
        )
        entry.status = ratio ? '已通过' : '已退回'
        entry.feedback = z
          .string()
          .max(400)
          .parse(body.feedback ?? '')
        if (entry.points)
          target.ledger.unshift({ at: now, reason: '投稿奖励 · ' + entry.kind, points: entry.points })
        alert(target, {
          id: uid(),
          at: now,
          title: '投稿审核',
          text: '你的' + entry.kind + '投稿' + entry.status + '。' + (entry.feedback || ''),
          href: '/rewards#mine',
        })
        save(target)
        return null
      }
      case 'prompt': {
        if (body.remove) u.prompts = u.prompts.filter((p) => p.id !== key)
        else {
          const p = z
            .object({
              name: z.string().trim().min(1).max(90),
              category: z.string().max(20),
              author: z.string().max(64),
              images: z
                .array(
                  z
                    .string()
                    .regex(/^https:\/\/|^data:image\/(?:png|jpeg|webp);base64,/)
                    .max(2000000),
                )
                .max(6),
              text,
              url: z
                .string()
                .regex(/^(?:https:\/\/\S+)?$/)
                .optional(),
            })
            .parse(body)
          u.prompts.unshift({ ...p, likes: 0, id: uid() })
        }
        break
      }
      case 'key':
        result = createKey(
          id,
          z
            .string()
            .max(60)
            .parse(body.name || '本机工具'),
        )
        break
      case 'unshare': {
        const share = get<{ handle: string; code: string }>('share', key)
        requireThat(share?.handle === u.me.handle && share.code === u.me.code, '分享链接不存在或无权撤销')
        remove('share', key)
        result = true
        break
      }
      case 'revoke':
        revoke(id, key)
        break
      default:
        throw new Error('未知操作')
    }
    save(u)
    return result
  })
}
