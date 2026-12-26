import { z } from 'zod'
import { locked } from '../shared/delivery.ts'
import { asSections } from '../shared/thread.ts'
import {
  anchored,
  articleTitle,
  pendingComments,
  revisionTargets,
  type Anchor,
  type RevisionPreview,
} from '../shared/editorial.ts'
import type { Draft } from '../shared/types.ts'
import { backgroundSchema, editDraft } from './drafts.ts'
import { assetIds } from './ideas.ts'
import { requireThat, uid, type UserData } from './store.ts'

const anchor = z.object({
  part: z.number().int().min(-1).max(49),
  start: z.number().int().min(0).max(30000),
  quote: z
    .string()
    .min(1)
    .max(1200)
    .refine((s) => !!s.trim()),
})
const message = z.string().trim().min(1).max(1000)
const question = z.object({ anchor: anchor.optional(), text: message })
const changes = z.object({
  edits: z.array(z.object({ target: z.number().int().nonnegative(), text: z.string().max(30000) })).max(51),
  replies: z
    .array(z.object({ id: z.string(), reply: message, resolved: z.boolean() }))
    .min(1)
    .max(40),
})
const ref = z.object({ id: z.string(), expected: z.number().int() })
const action = z.discriminatedUnion('op', [
  z.object({
    op: z.literal('save'),
    background: backgroundSchema,
    sections: z.array(z.string().trim().min(1).max(30000)).min(1).max(50),
    title: z.string().trim().max(160).optional(),
    images: assetIds.optional(),
  }),
  z.object({ op: z.literal('add'), ...question.shape }),
  z.object({ op: z.literal('questions'), questions: z.array(question).min(1).max(8) }),
  z.object({ op: z.literal('reply'), comment: z.string(), text: message }),
  z.object({ op: z.literal('resolve'), comment: z.string(), resolved: z.boolean() }),
  z.object({ op: z.literal('attach'), comment: z.string(), anchor }),
  z.object({ op: z.literal('remove'), comment: z.string() }),
  z.object({ op: z.literal('apply'), revision: changes }),
  z.object({ op: z.literal('undo') }),
])
export function currentDraft(u: UserData, input: unknown, readOnly = false) {
  const { id, expected } = ref.parse(input)
  const d = u.drafts.find((row) => row.id === id)
  requireThat(d && d.updated === expected, '稿件已在别处更新，请刷新后再操作')
  if (!readOnly) {
    requireThat(d.status === '草稿', '仅可批注草稿')
    requireThat(!locked(d.delivery), '请先取消发布排期或核对发送结果')
  }
  return d
}
const links = (text: string): string[] =>
  text.match(/https?:\/\/[^\s，。！？）)\]]+|!\[[^\]]*\]\([^)]+\)/gu) || []
export function previewRevision(d: Draft, input: unknown): RevisionPreview {
  const revision = changes.parse(input)
  const pending = pendingComments(d)
  const targets = revisionTargets(d)
  const ids = new Set(revision.replies.map((r) => r.id))
  requireThat(
    pending.length === revision.replies.length &&
      ids.size === pending.length &&
      pending.every((c) => ids.has(c.id)),
    '没有逐条回复待处理批注，原稿已保留',
  )
  const sections = asSections(d).map((p) => p.text)
  let title = articleTitle(d)
  const seen = new Set<number>()
  for (const { target, text } of [...revision.edits].sort((a, b) => b.target - a.target)) {
    const span = targets[target]
    requireThat(span && !seen.has(target), '改动位置不匹配，原稿已保留')
    seen.add(target)
    const { part, start, quote } = span
    const old = part === -1 ? title! : sections[part]
    const result = old.slice(0, start) + text + old.slice(start + quote.length)
    requireThat(
      result.trim().length > 0 && result.length <= (part === -1 ? 160 : 30000),
      '标题或正文为空或过长，原稿已保留',
    )
    if (part === -1) title = result
    else sections[part] = result
  }
  const original = asSections(d)
  for (const [i, part] of sections.entries()) {
    sections[i] = part.trim()
    const preserved = links(part)
    requireThat(
      links(original[i].text).every((s) => preserved.includes(s)),
      '改稿遗漏链接或媒体，原稿已保留',
    )
  }
  requireThat(sections.join('\n\n').length <= 30000, '改稿后长度超过 30,000 字')
  return { revision, sections, title: title?.trim() }
}
function checkAnchor(d: Draft, a?: Anchor) {
  requireThat(!a || anchored(d, a), '选中的原文已经改变，请重新选择')
}

export function editAnnotations(u: UserData, input: unknown, now: number) {
  const d = currentDraft(u, input)
  const change = action.parse(input)
  const annotations = (d.annotations ??= [])
  if (change.op === 'apply' || change.op === 'undo') {
    const preview = change.op === 'apply' ? previewRevision(d, change.revision) : undefined
    const previous = d.revisionUndo
    const result = preview || previous
    requireThat(result, '没有可撤回的改稿')
    const undo = {
      sections: asSections(d).map((s) => s.text),
      title: articleTitle(d),
      annotations: structuredClone(annotations),
    }
    const next = d.parts
      ? { parts: d.parts.map((p, i) => ({ ...p, text: result.sections[i] })) }
      : { text: result.sections[0] }
    editDraft(
      u,
      d.id,
      { ...next, title: result.title, expected: d.updated },
      now,
      preview ? 'assisted' : 'undo',
    )
    if (preview) {
      for (const reply of preview.revision.replies) {
        const c = annotations.find((c) => c.id === reply.id)!
        c.messages.push({ by: 'ai', text: reply.reply, at: now })
        c.resolved = reply.resolved
      }
      d.revisionUndo = undo
    } else {
      d.annotations = previous!.annotations
    }
    return d
  }
  if (change.op === 'save') {
    const { sections, title } = change
    const parts = asSections(d)
    requireThat(
      parts.length === sections.length && (title === undefined) === (articleTitle(d) === undefined),
      '稿件结构已变化，请重新打开',
    )
    d.background = change.background.facts || change.background.privateNotes ? change.background : undefined
    if (change.images && change.images.join() !== parts[0].images.join()) {
      requireThat(title !== undefined && parts.length === 1 && !parts[0].video, '请在串推编辑器中调整媒体')
      return editDraft(
        u,
        d.id,
        { expected: d.updated, title, parts: [{ text: sections[0], images: change.images }] },
        now,
      )
    }
    if (title !== articleTitle(d) || parts.some((p, i) => p.text !== sections[i])) {
      const next = d.parts
        ? { parts: parts.map((p, i) => ({ ...p, text: sections[i] })) }
        : { text: sections[0] }
      return editDraft(u, d.id, { ...next, title, expected: d.updated }, now)
    }
  } else {
    delete d.revisionUndo
    if (change.op === 'add' || change.op === 'questions') {
      const items = change.op === 'add' ? [change] : change.questions
      requireThat(annotations.length + items.length <= 40, '每稿最多 40 条批注，请先清理旧批注')
      for (const item of items) {
        checkAnchor(d, item.anchor)
        requireThat(
          !annotations.some(
            (c) =>
              !c.resolved &&
              c.messages[0].text === item.text &&
              c.anchor?.start === item.anchor?.start &&
              c.anchor?.part === item.anchor?.part,
          ),
          '已有相同批注',
        )
        annotations.push({
          id: uid(),
          anchor: item.anchor,
          resolved: false,
          messages: [{ by: change.op === 'add' ? 'me' : 'ai', text: item.text, at: now }],
        })
      }
    } else {
      const c = annotations.find((c) => c.id === change.comment)
      requireThat(c, '找不到这条批注')
      if (change.op === 'reply') {
        requireThat(c.messages.length < 20, '该批注已有 20 条消息，请新建批注')
        c.messages.push({ by: 'me', text: change.text, at: now })
        c.resolved = false
      } else if (change.op === 'resolve') {
        c.resolved = change.resolved
      } else if (change.op === 'attach') {
        checkAnchor(d, change.anchor)
        c.anchor = change.anchor
        c.resolved = false
      } else d.annotations = annotations.filter((a) => a !== c)
    }
  }
  d.updated = Math.max(now, d.updated + 1)
  return d
}
