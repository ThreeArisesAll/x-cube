import { addImage, removeImage, saveIdea } from './ideas.ts'
import { derive } from './versions.ts'
import { storeRates } from './spending.ts'
import { commentImport, saveReader } from './readers.ts'
import { trialAction, checkTrial } from './trials.ts'
import { importResults, recordDiscovered } from './tracking.ts'
import { conversation } from './engagement.ts'
import { z } from 'zod'
import { dateKey, slug, same } from '../shared/types.ts'
import type { Draft } from '../shared/types.ts'
import {
  get,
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
import { draftText, briefSchema, updateCreator, editDraft, postId } from './drafts.ts'
const num = z.number().nonnegative().max(1e12)
const timestamp = z.number().int().positive().max(8640000000000000)
const prefs = z
  .object({
    goal: z.enum(['bookmarks', 'replies', 'leads']),
    writer: z.enum(['grok', 'codex']),
    healthGoal: z.string().max(32),
    email: z.union([z.string().email(), z.literal('')]),
    weekly: z.boolean(),
    daily: z.boolean(),
    news: z.boolean(),
    notifications: z.boolean(),
    template: z.string().max(2000),
    hideCard: z.boolean(),
    trackWorks: z.boolean(),
    trackReplies: z.boolean(),
    rankRegistration: z.boolean(),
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

export function addDrafts(id: string, versions: string[], mode: string, source?: string, input?: unknown) {
  const u = user(id),
    now = Date.now(),
    group = uid()
  const brief = input ? { ...briefSchema.parse(input), profileVersion: u.creator?.version } : undefined
  if (brief) checkTrial(u, brief)
  const idea = u.ideas?.find((i) => i.id === brief?.ideaId)
  if (brief?.ideaId) requireThat(idea, '请先保存本工作区的选题')
  if (source !== undefined) postId.parse(source)
  const drafts: Draft[] = versions.map((s, i) => ({
    id: uid(),
    text: draftText.parse(s),
    parts: idea?.images.length ? [{ text: s.trim(), images: idea.images }] : undefined,
    planned: idea?.due,
    brief,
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
      case 'derive':
        result = derive(u, body, now)
        break
      case 'publish-rates':
        result = storeRates(u, body)
        break
      case 'reader':
        result = saveReader(u, body, now)
        break
      case 'comments-import':
        result = commentImport(u, body.csv, now)
        break
      case 'comments-clear':
        u.clips = []
        result = true
        break
      case 'trial':
        result = trialAction(u, body, now)
        break
      case 'results-import':
        result = importResults(u, body.csv, now)
        break
      case 'results-remove':
        requireThat(u.results?.[key], '找不到本次分析记录')
        delete u.results[key]
        break
      case 'discovered':
        result = recordDiscovered(u, key, now)
        break
      case 'conversation':
        result = conversation(u, key, body, now)
        break
      case 'idea':
        result = saveIdea(u, body, now)
        break
      case 'image':
        result = addImage(u, body, now)
        break
      case 'image-delete':
        result = removeImage(u, key)
        break
      case 'creator':
        result = updateCreator(u, body, now)
        break
      case 'draft':
        result = editDraft(u, key, body, now)
        break
      case 'key':
        result = createKey(
          id,
          z
            .string()
            .max(60)
            .parse(body.name || '本机工具'),
          z.enum(['standard', 'read', 'write']).default('standard').parse(body.right),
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
