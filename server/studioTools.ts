import { z } from 'zod'
import { same, type Draft } from '../shared/types.ts'
import { authorOf } from '../shared/creator.ts'
import { attributed } from '../shared/attribution.ts'
import { readerReport, demandIdea } from '../shared/readers.ts'
import { planItems } from '../shared/planner.ts'
import { trialReport } from '../shared/trials.ts'
import { scorecard } from '../shared/feedback.ts'
import { unavailableReviews } from '../shared/knowledge.ts'
import { library } from './knowledge.ts'
import { writesStudio, studioAllowed, type KeyRight } from '../shared/interface.ts'
import { user, save, get, put, hash, transaction, requireThat, postsFor } from './store.ts'
import { trialFields, trialAction } from './trials.ts'
import { readerHistory } from './readers.ts'
import { draftChecks } from './writing.ts'
import { addDrafts } from './actions.ts'
import { saveIdea } from './ideas.ts'
import { draftText, postId } from './drafts.ts'
import { parseLink } from './ingest.ts'

const requestId = z
  .string()
  .regex(/^[\w.:-]{1,96}$/)
  .optional()
const limit = z.coerce.number().int().min(1).max(100).default(20)
const query = z.object({ q: z.string().max(250).optional(), limit })
const draftId = z.string().regex(/^[a-f0-9]{20}$/)
const ref = z.object({ id: draftId })
const goal = z.enum(['bookmarks', 'replies', 'leads']).default('bookmarks')
const material = z.object({
  text: z.string().trim().min(1).max(5000),
  title: z.string().trim().min(1).max(180).optional(),
  url: z.string().max(1400).optional(),
  links: z.array(z.string().max(1400)).max(12).optional(),
  kind: z.enum(['素材', '选题']).default('素材'),
  goal,
  requestId,
})
const draft = z.object({
  text: draftText,
  variants: z.array(draftText).max(2).optional(),
  goal,
  topic: z.string().max(300).optional(),
  ideaId: draftId.optional(),
  source: postId.optional(),
  references: z.array(postId).max(12).optional(),
  trial: draftId.optional(),
  arm: z.enum(['A', 'B']).optional(),
  requestId,
})
const experiment = trialFields.extend({ requestId })
export const studioInputs: Record<string, z.ZodObject> = {
  list_ideas: query,
  list_drafts: query,
  compare_drafts: ref,
  check_originality: ref,
  get_creator_profile: z.object({}),
  get_content_calendar: query,
  get_experiments: query,
  get_reader_demands: query,
  get_post_review: z.object({ id: z.union([draftId, postId]) }),
  save_material: material,
  create_draft: draft,
  create_experiment: experiment,
}
function create(uid: string, name: string, args: unknown) {
  const u = user(uid)
  if (name === 'create_draft') {
    const { text, source, variants, requestId: _, ...brief } = draft.parse(args)
    const rows = addDrafts(uid, [text, ...(variants || [])], 'Agent 草稿', source, brief)
    return { ids: rows.map((d) => d.id), status: '草稿' }
  }
  if (name === 'save_material') {
    const data = material.parse(args)
    const result = saveIdea(
      u,
      {
        kind: data.kind,
        goal: data.goal,
        title: data.title || data.text.slice(0, 100),
        notes: data.text,
        links: [...new Set([...(data.url ? [data.url] : []), ...(data.links || [])])],
      },
      Date.now(),
    )
    save(u)
    requireThat(result !== true, '未保存素材')
    return { id: result.id }
  }
  requireThat(name === 'create_experiment', '未知写入操作')
  const row = trialAction(u, experiment.parse(args), Date.now())
  save(u)
  requireThat(row !== true, '实验未建立')
  return { id: row.id }
}
export function studioTool(uid: string, right: KeyRight, name: string, input: unknown) {
  requireThat(Object.hasOwn(studioInputs, name) && studioAllowed(right, name), '密钥没有该创作权限')
  const args = studioInputs[name].strict().parse(input)
  if (writesStudio(name))
    return transaction(() => {
      const key = args.requestId ? uid + ':' + name + ':' + args.requestId : null
      const fingerprint = hash(JSON.stringify(args))
      const existing = key && get<{ fingerprint: string; result: object }>('tool-receipt', key)
      if (existing) {
        requireThat(existing.fingerprint === fingerprint, '请求编号已用于不同内容')
        return existing.result
      }
      const result = create(uid, name, args)
      if (key) put('tool-receipt', key, { fingerprint, result })
      return result
    })
  const u = user(uid),
    author = authorOf(u),
    now = Date.now()
  const { q, limit } = query.parse({ q: args.q, limit: args.limit })
  function filter<T>(rows: T[], text: (item: T) => string) {
    const matches = rows.filter((row) => !q || text(row).toLowerCase().includes(q.toLowerCase()))
    return { total: matches.length, items: matches.slice(0, limit) }
  }
  const trials = u.trials?.filter((x) => same(x.author, author)) || []
  switch (name) {
    case 'list_ideas':
      return filter(u.ideas || [], (i) => [i.title, i.kind, i.notes, i.topic].join(' '))
    case 'list_drafts':
      return filter(
        u.drafts
          .filter((d) => d.status === '草稿')
          .map((d) => ({
            id: d.id,
            group: d.group,
            text: d.text,
            updated: d.updated,
            topic: d.brief?.topic,
            selected: d.selected,
          })),
        (d) => d.text + ' ' + (d.topic || ''),
      )
    case 'get_creator_profile': {
      const adopted = trials.filter((t) => t.decision?.adopted)
      const excluded = unavailableReviews(adopted.length ? library(u, now) : [])
      return {
        author,
        profile: u.creator ?? null,
        strategies: adopted.filter((t) => !excluded.has('trial:' + t.id)).map((t) => t.decision?.lesson),
      }
    }
    case 'compare_drafts': {
      const row = u.drafts.find((d) => d.id === args.id)
      requireThat(row, '未找到本工作区的草稿')
      return {
        items: u.drafts
          .filter((d) => d.group === row.group)
          .map(({ id, text, selected, firstText, versions, status }) => ({
            id,
            text,
            selected,
            firstText,
            versions,
            status,
          })),
      }
    }
    case 'check_originality':
      return draftChecks(uid, String(args.id), 'original')
    case 'get_reader_demands': {
      const { demands } = readerReport(u, readerHistory(u, get<number>('meta', 'dataAt') || now))
      return filter(
        demands.map((d) => ({
          ...demandIdea(d),
          count: d.rows.length,
          authors: d.authors,
          pending: d.pending,
        })),
        (x) => x.title + ' ' + x.notes,
      )
    }
  }
  const posts = author ? postsFor([author]) : []
  if (name === 'get_content_calendar')
    return filter(
      planItems({ ...u, posts }, now).map(({ id, title, at, stage, draft }) => ({
        id,
        title,
        at,
        stage,
        delivery: draft?.delivery?.state,
      })),
      (d) => d.title + ' ' + d.stage,
    )
  if (name === 'get_experiments')
    return filter(
      trials.map((t) => ({ ...t, report: trialReport({ ...u, posts }, t, now) })),
      (t) => t.title,
    )
  if (name === 'get_post_review') {
    const d = u.drafts.find(
      (d) => d.status === '已发布' && (d.id === args.id || d.url?.endsWith('/' + args.id)),
    )
    const post = posts.find((p) => p.id === (d?.url ? parseLink(d.url)?.id : args.id))
    requireThat(d || post, '仅可查看本人作品')
    const row: Draft = d || {
      id: post!.id,
      url: post!.url,
      text: post!.text,
      at: post!.at,
      updated: post!.at,
      group: '',
      status: '已发布',
      mode: '站外发布',
    }
    const { milestones } = scorecard(row, posts, now)
    return {
      id: row.id,
      url: row.url,
      milestones,
      review: d?.review,
      attribution: post ? attributed(u, post.id) : undefined,
      personal: post ? u.results?.[post.id] : undefined,
    }
  }
  throw Error('未知创作工具')
}
