import { videoAsset } from './footage.ts'
import { checkTrial } from './trials.ts'
import { locked } from '../shared/delivery.ts'
import { z } from 'zod'
import { same, slug } from '../shared/types.ts'
import type { Draft, Post } from '../shared/types.ts'
import { authorOf, deriveVoice, emptyCreator, ownExamples } from '../shared/creator.ts'
import { get, postsFor, requireThat } from './store.ts'
import type { UserData } from './store.ts'
import { assetIds, checkImages } from './ideas.ts'
import { bodyOf } from '../shared/thread.ts'
import { articleTitle, draftBlocks, moveAnnotations, type EditRecord } from '../shared/editorial.ts'
import { parseLink } from './ingest.ts'

export const draftText = z.string().trim().min(1, '内容不能为空').max(30000)
export const backgroundSchema = z.object({
  facts: z.string().trim().max(6000).default(''),
  privateNotes: z.string().trim().max(6000).default(''),
})
export const postId = z.string().regex(/^\d{5,23}$/)
export const briefSchema = z.object({
  ideaId: z
    .string()
    .regex(/^[a-f0-9]{20}$/)
    .optional(),
  goal: z.enum(['bookmarks', 'replies', 'leads']),
  topic: z.string().max(300).optional(),
  angle: z.string().max(600).optional(),
  reason: z.string().max(1000).optional(),
  trial: z
    .string()
    .regex(/^[a-f0-9]{20}$/)
    .optional(),
  arm: z.enum(['A', 'B']).optional(),
  experiment: z.string().trim().max(600).optional(),
  structure: z.string().max(150).optional(),
  formula: z.string().max(180).optional(),
  details: z.string().max(4000).optional(),
  references: z.array(postId).max(12).optional(),
})
const short = z.string().trim().max(1500).default('')
const profile = z.object({
  publicHandle: z.string().max(300).default(''),
  positioning: short,
  audience: short,
  pillars: short,
  tone: short,
  rules: short,
  avoid: short,
  habits: z
    .array(
      z.object({
        rule: z.string().trim().min(1).max(240),
        enabled: z.boolean(),
        sources: z.array(z.string().max(80)).max(6).default([]),
      }),
    )
    .max(24)
    .optional(),
  usePosts: z.boolean().default(true),
  examples: z.array(postId).max(6).default([]),
})
export function updateCreator(u: UserData, body: Record<string, unknown>, now: number) {
  const prev = u.creator || emptyCreator
  requireThat(body.version === prev.version, '档案已有新版本，请刷新后再编辑')
  const fields = profile.parse(body)
  const handle = slug(fields.publicHandle)
  requireThat(!fields.publicHandle.trim() || !!handle, '请填写有效的 X 用户名')
  const current = authorOf(u)
  const next = u.me.browserOnly ? handle : u.me.handle
  const reset = !same(current, next) || !fields.usePosts
  const examples = reset ? [] : Array.from(new Set(fields.examples))
  for (const id of examples) {
    const p = get<Post>('post', id)
    requireThat(p && ownExamples([p], next).length, '只能选择本账号可用的原创帖子')
  }
  const creator = {
    ...fields,
    habits: fields.habits ?? prev.habits,
    examples,
    publicHandle: u.me.browserOnly ? handle : '',
    version: prev.version + 1,
    learned: reset ? undefined : prev.learned,
  }
  if (body.learn === true && fields.usePosts) {
    const sample = ownExamples(
      next
        ? postsFor([next])
            .sort((a, b) => b.at - a.at)
            .slice(0, 500)
        : [],
      next,
      creator,
    )
    const evidence = deriveVoice(sample, u.drafts, now)
    requireThat(evidence.summary, '还没有足够的本人原创或改稿记录。请先保存档案，再导入样本。')
    creator.learned = evidence
  }
  if (!same(current, next)) {
    delete u.prefs.trackWorks
    delete u.prefs.trackReplies
  }
  u.creator = creator
  return creator
}
export function registerPost(u: UserData, draft: Draft, url: string, now: number) {
  const link = parseLink(url)
  requireThat(link, '请填写有效的 X 帖子链接')
  const author = authorOf(u)
  const post = get<Post>('post', link.id)
  if (same(link.handle, 'i')) {
    link.handle = post?.handle || author
    requireThat(link.handle, '链接不含用户名，请粘贴带有作者名的完整链接或先关联公开账号')
  }
  requireThat(!author || same(link.handle, author), '请输入本人已发布的 X 帖子链接')
  requireThat(!post || same(post.handle, link.handle), '帖子编号与已收录作者不符')
  requireThat(
    !u.drafts.some(
      (d) =>
        d !== draft &&
        (d.url?.endsWith('/' + link.id) ||
          d.publication?.sections?.includes(link.id) ||
          d.delivery?.ids.includes(link.id)),
    ),
    '这条帖子已关联其他草稿',
  )
  const canonical = 'https://x.com/' + link.handle + '/status/' + link.id
  if (
    !draft.publication ||
    !draft.url?.endsWith('/' + link.id) ||
    !same(draft.publication.handle, link.handle)
  ) {
    delete draft.review
    draft.publication = {
      handle: link.handle,
      registered: now,
      text: draft.text,
      firstSection: draft.parts && draft.parts.length > 1 ? draft.parts[0].text : undefined,
    }
    if (post && post.source !== 'X Search')
      draft.publication.observed = { text: post.text, at: post.fetched, source: post.source }
  }
  draft.url = canonical
  draft.status = '已发布'
  delete draft.scheduled
}
const edit = z
  .object({
    text: draftText,
    title: z.string().trim().max(160),
    sections: z.array(z.string().max(500)).max(49),
    status: z.enum(['草稿', '已发布', '归档']),
    url: z.string().max(500),
    scheduled: z.number().int().positive().max(8640000000000000).nullable(),
    review: z
      .object({
        note: z.string().trim().min(1, '请记录至少一条观察').max(2000),
        lesson: z.string().trim().max(500).optional(),
        leads: z.number().int().min(0).max(10000000).optional(),
      })
      .nullable(),
    ready: z.boolean(),
    parts: z
      .array(
        z.object({
          text: draftText,
          images: assetIds,
          video: z
            .string()
            .regex(/^[a-f0-9]{20}$/)
            .optional(),
        }),
      )
      .min(1)
      .max(50),
    quote: z.string().trim().max(500),
    selected: z.string().trim().max(500),
    brief: briefSchema,
  })
  .partial()
export function editDraft(
  u: UserData,
  key: string,
  body: Record<string, unknown>,
  now: number,
  kind: EditRecord['kind'] = 'manual',
) {
  const d = u.drafts.find((row) => row.id === key)
  requireThat(d, '找不到指定草稿')
  requireThat(
    body.expected === undefined || body.expected === d.updated,
    '稿件已在别处更新，请刷新后再操作',
  )
  requireThat(!locked(d.delivery), '请先取消发布排期或核对发送结果')
  if (d.delivery?.state === 'sent' && body.url)
    requireThat(
      parseLink(String(body.url))?.id === d.url?.split('/').at(-1),
      '已确认的发送回执不能更换链接',
    )
  if (body.delete === true) {
    requireThat(
      !u.drafts.some((row) => row.derivation?.sourceId === d.id),
      '请先处理由此稿派生的版本，保留来源记录',
    )
    u.drafts = u.drafts.filter((row) => row !== d)
    return
  }
  const change = edit.parse(body)
  const before = draftBlocks(d)
  const title = articleTitle(d)
  if (change.title !== undefined) {
    requireThat(title !== undefined, '只有 X 长文可以单独改标题')
    if (d.derivation?.format === 'X 长文') d.derivation.title = change.title
    else d.articleTitle = change.title
  }
  if (change.review !== undefined) {
    requireThat(d.status === '已发布' && d.url, '请先登记已发布链接')
    if (change.review === null) delete d.review
    else d.review = { ...change.review, at: now }
  }
  if (change.parts) {
    requireThat(title === undefined || change.parts.length === 1, 'X 长文不能拆成串推，请在一稿多用里另存')
    for (const part of change.parts) {
      checkImages(u, part.images)
      if (part.video) {
        requireThat(!part.images.length, '同一条帖子不可同时使用图片和视频')
        videoAsset(u, part.video)
      }
    }
    change.text = draftText.parse(bodyOf(change.parts))
    d.parts = change.parts
  }
  if (change.quote !== undefined) {
    const link = parseLink(change.quote)
    requireThat(!change.quote || link, '请填写有效的 X 引用链接')
    const post = link && get<Post>('post', link.id)
    if (link && post) {
      requireThat(same(post.handle, link.handle) || same(link.handle, 'i'), '引用作者与本地记录不符')
      link.handle = post.handle
    }
    d.quote = link ? 'https://x.com/' + link.handle + '/status/' + link.id : undefined
  }
  if (change.ready !== undefined) {
    requireThat(d.status === '草稿', '已发布或归档作品不可移回待发布')
    d.ready = change.ready
    if (!d.ready) {
      delete d.scheduled
      delete d.planned
    }
  }
  if ((change.text && d.text !== change.text) || title !== articleTitle(d)) {
    if (change.text && !change.parts && d.parts) {
      requireThat(d.parts.length === 1, '多段稿件请在串推编辑器内逐条修改，以保留配图')
      d.parts[0].text = change.text
    }
    d.firstText ??= d.versions?.at(-1) || d.text
    d.versions = [d.text, ...(d.versions || [])].slice(0, 12)
    d.edits = [{ kind, at: Math.max(d.updated + 1, now), title }, ...(d.edits || [])].slice(0, 12)
    d.text = change.text ?? d.text
  }
  if (change.parts || change.text || change.title !== undefined) {
    delete d.revisionUndo
    moveAnnotations(d, before)
  }
  if (change.brief) requireThat(d.brief?.ideaId === change.brief.ideaId, '不能替换原选题')
  if (change.brief)
    checkTrial(u, change.brief, change.brief.trial === d.brief?.trial && change.brief.arm === d.brief?.arm)
  if (change.brief) d.brief = { ...change.brief, profileVersion: d.brief?.profileVersion }
  if (change.selected !== undefined) {
    for (const other of u.drafts)
      if (other.group === d.group && other.selected && other.id !== d.id) {
        delete other.selected
        other.updated = Math.max(other.updated + 1, now)
      }
    d.selected = change.selected
  }
  if (change.status === '已发布' || change.url) registerPost(u, d, change.url || d.url || '', now)
  else if (change.status) d.status = change.status === '草稿' && d.url ? '已发布' : change.status
  if (change.sections) {
    const receipt = d.publication
    requireThat(receipt && d.url && d.status === '已发布', '请先登记串推首条')
    const root = parseLink(d.url)!.id
    const ids: string[] = []
    for (const raw of change.sections) {
      const link = parseLink(raw)
      requireThat(
        link && same(link.handle, receipt.handle) && link.id !== root && !ids.includes(link.id),
        '请按顺序填写同一作者不同段的完整链接',
      )
      const p = get<Post>('post', link.id)
      requireThat(
        !p ||
          (same(p.handle, receipt.handle) &&
            (!p.relation?.parent || p.relation.parent === (ids.at(-1) || root))),
        '收录的串推上下文不符',
      )
      requireThat(
        !u.drafts.some(
          (other) =>
            other !== d &&
            (other.url?.endsWith('/' + link.id) ||
              other.publication?.sections?.includes(link.id) ||
              other.delivery?.ids.includes(link.id)),
        ),
        '该段已关联其他作品',
      )
      ids.push(link.id)
    }
    requireThat(
      !d.delivery?.ids.length || d.delivery.ids.slice(1).every((id, i) => ids[i] === id),
      '自动发布的回执不可修改',
    )
    receipt.sections = ids
  }
  if (change.scheduled != null) {
    requireThat(d.status === '草稿' && change.scheduled > now, '请选择未来的草稿提醒时间')
    d.scheduled = change.scheduled
    d.planned = change.scheduled
    d.ready = true
  }
  if (change.scheduled === null || d.status !== '草稿') {
    delete d.scheduled
    delete d.planned
  }
  d.updated = Math.max(d.updated + 1, now)
  return d
}
