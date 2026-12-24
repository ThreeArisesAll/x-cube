import { z } from 'zod'
import { authorOf, type Brief } from '../shared/creator.ts'
import { original } from '../shared/analytics.ts'
import { criteria, trialReport, type Trial } from '../shared/trials.ts'
import { same, type Post } from '../shared/types.ts'
import { type UserData, get, requireThat, postsFor, uid } from './store.ts'

const label = z.string().trim().min(1).max(160)
export const trialFields = z.object({
  title: label,
  A: label,
  B: label,
  metric: z.enum(Object.keys(criteria) as [keyof typeof criteria, ...(keyof typeof criteria)[]]),
  minimum: z.number().int().min(3).max(500).default(5),
  target: z.number().min(0).max(1e9).default(0),
  factors: z.string().trim().max(1000).default(''),
})
export function checkTrial(u: UserData, brief: Brief, existing = false) {
  if (!brief.trial && !brief.arm) return
  const trial = u.trials?.find((t) => t.id === brief.trial)
  requireThat(
    brief.arm && trial && same(trial.author, authorOf(u)) && (existing || !trial.decision),
    '请选择当前账号进行中的实验和组别',
  )
}
export function trialAction(u: UserData, body: Record<string, unknown>, now: number) {
  const rows = (u.trials ??= [])
  const author = authorOf(u)
  requireThat(author, '请先关联本人账号')
  if (!body.id) {
    const fields = trialFields.parse(body)
    requireThat(fields.A !== fields.B, '实验组和对照组需要不同的写法')
    const t: Trial = { ...fields, id: uid(), author, created: now, updated: now, samples: {}, note: '' }
    rows.unshift(t)
    return t
  }
  const t = rows.find((t) => t.id === body.id && same(t.author, author))
  requireThat(t && t.updated === body.expected, '实验已变化，请刷新后操作')
  switch (body.action) {
    case 'delete':
      requireThat(!u.drafts.some((d) => d.brief?.trial === t.id), '实验已关联稿件，请保留记录')
      u.trials = rows.filter((item) => item !== t)
      return true
    case 'reopen':
      delete t.decision
      break
    case 'decide': {
      requireThat(!t.decision, '该实验已经结案')
      const { verdict, evidence } = trialReport({ ...u, posts: postsFor([author]) }, t, now)
      const adopted = body.adopted === true
      const lesson = z
        .string()
        .trim()
        .max(500)
        .parse(body.lesson || '')
      requireThat(!adopted || (verdict === '支持假设' && lesson), '仅支持目标且写明应用方法时才可纳入策略')
      t.decision = { at: now, adopted, lesson, verdict, evidence }
      break
    }
    case 'sample': {
      requireThat(!t.decision, '请先重新打开实验')
      const id = z
        .string()
        .regex(/^\d{5,23}$/)
        .parse(body.post)
      const post = get<Post>('post', id)
      const arm = z.enum(['A', 'B', 'skip']).parse(body.arm)
      requireThat(
        arm === 'skip' || (post && same(author, post.handle) && original(post)),
        '仅限本人已收录的原创或引用',
      )
      t.samples[id] = arm
      break
    }
    case 'note':
      t.note = z.string().trim().max(2000).parse(body.note)
      break
    default:
      throw Error('未知实验操作')
  }
  t.updated = Math.max(t.updated + 1, now)
  return t
}
