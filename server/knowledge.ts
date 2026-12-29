import { Router } from 'express'
import { captureTargets } from './capture.ts'
import { z } from 'zod'
import { dateKey } from '../shared/types.ts'
import {
  flagOpposingClaims,
  knowledgeContext,
  layers,
  maxContext,
  maxSelections,
  needsRevisionReason,
  ready,
  refOf,
  roles,
  statuses,
  type Entry,
  type KnowledgeItem,
} from '../shared/knowledge.ts'
import type { Goal } from '../shared/creator.ts'
import { get, put, requireThat, transaction, user, uid, workspaceDb, type UserData } from './store.ts'
import { knowledgeSources } from './knowledgeSources.ts'

const entryId = z.string().regex(/^(?:(?:idea|measure|draft|pick|edit|review|trial):)?[a-f0-9]{20}$/)
const reference = z.strictObject({ id: entryId, version: z.number().int().positive() })
const refs = z
  .array(reference)
  .max(maxSelections)
  .refine((list) => new Set(list.map((r) => r.id)).size === list.length, '不能重复引用')
const date = z.union([z.literal(''), z.iso.date()])
const fields = z.object({
  layer: z.enum(Object.keys(layers) as (keyof typeof layers)[]),
  title: z.string().trim().min(1, '请填写标题').max(300),
  body: z.string().trim().max(8000),
  question: z.string().trim().max(4000).optional(),
  scope: z.string().trim().max(1000),
  limits: z.string().trim().max(1500),
  role: z.enum(roles),
  by: z.string().trim().max(200),
  date,
  until: date,
  links: z
    .array(
      z
        .url({ protocol: /^https?$/ })
        .max(1400)
        .refine(
          (s) => URL.canParse(s) && !new URL(s).username && !new URL(s).password,
          '请删除链接中的登录信息',
        ),
    )
    .max(12),
  topic: z.string().trim().max(300),
  goal: z.enum(['bookmarks', 'replies', 'leads']).optional(),
  evidence: refs,
})
const change = z.strictObject({
  id: entryId.optional(),
  excerptOf: z
    .string()
    .regex(/^idea:[a-f0-9]{20}$/)
    .optional(),
  expected: z.number().int().nonnegative(),
  stamp: z.string().max(64).optional(),
  fields: fields.optional(),
  status: z.enum(Object.keys(statuses) as (keyof typeof statuses)[]),
  reason: z.string().trim().max(500).default(''),
})

function saved(owner: string): Entry[] {
  return workspaceDb(owner)
    .prepare("SELECT value FROM docs WHERE collection='knowledge-entry'")
    .all()
    .map((row) => JSON.parse(String(row.value)))
}

export function library(u: UserData, now = Date.now()): KnowledgeItem[] {
  const sources = new Map(knowledgeSources(u, now).map((s) => [s.id, s]))
  const records = new Map<string, Entry>(sources)
  for (const entry of saved(u.me.id)) records.set(entry.id, entry)
  const items = new Map<string, KnowledgeItem>()
  for (const entry of records.values()) {
    const sourceId = entry.trace?.sourceId
    const source = sources.get(sourceId || entry.id)
    const warnings: string[] = []
    if (entry.until && entry.until < dateKey(now)) warnings.push('已过有效期')
    const blocked = entry.trace && !source ? '来源已移除或不再适用' : source?.problem
    if (blocked) warnings.push(blocked)
    const changed = source && entry.trace?.stamp !== source.trace.stamp
    if (changed) warnings.push('来源已更新，请核对')
    items.set(entry.id, {
      ...entry,
      warnings,
      blocked,
      latest: changed ? { ...source.trace, sourceId } : undefined,
    })
  }
  for (const entry of items.values())
    if (
      entry.evidence.some((ref) => {
        const target = items.get(ref.id)
        return !target || !ready(target) || target.version !== ref.version
      })
    )
      entry.warnings.push('关联素材已变化，请重新核对')
  const result = [...items.values()].sort((a, b) => b.updated - a.updated || a.id.localeCompare(b.id))
  flagOpposingClaims(result)
  return result
}

function entryKey(owner: string, id: string) {
  return owner + ':' + id
}
export function history(owner: string, id: string): Entry[] {
  const key = entryKey(owner, entryId.parse(id))
  const latest = get<Entry>('knowledge-entry', key)
  if (!latest) return []
  const versions = workspaceDb(owner)
    .prepare(
      "SELECT value FROM docs WHERE collection='knowledge-revision' AND id GLOB ? ORDER BY rowid DESC",
    )
    .all(key + ':*')
  return [latest, ...versions.map((r) => JSON.parse(String(r.value)) as Entry)]
}
export function saveKnowledge(owner: string, payload: unknown, now = Date.now()) {
  const cmd = change.parse(payload)
  return transaction(() => {
    const u = user(owner)
    const items = library(u, now)
    const prev = items.find((i) => i.id === cmd.id)
    requireThat(
      (!cmd.id && !cmd.expected) || (prev && prev.version === cmd.expected),
      '知识记录已变化，请刷新后再试',
    )
    const id = cmd.id || uid()
    const key = entryKey(owner, id)
    const old = get<Entry>('knowledge-entry', key)
    const original = cmd.excerptOf && items.find((i) => i.id === cmd.excerptOf)
    if (cmd.excerptOf)
      requireThat(
        !cmd.id && original && original.trace && cmd.fields?.layer === 'material',
        '找不到原始选题或素材',
      )
    const trace =
      original && original.trace
        ? { ...(original.latest || original.trace), sourceId: original.id }
        : prev?.latest || prev?.trace
    const inactive =
      cmd.status === 'archived' || cmd.status === 'paused' || (cmd.status === 'pending' && !cmd.fields)
    requireThat((inactive ? prev?.trace?.stamp : trace?.stamp) === cmd.stamp, '来源已变化，请重新核对')
    const value = cmd.fields || (prev && fields.parse(prev))
    requireThat(value && (!prev || value.layer === prev.layer), '请在原分类下更新')
    requireThat(
      value.body || (cmd.status !== 'active' && value.layer === 'insight' && value.question),
      '请填写内容',
    )
    requireThat(!value.question || value.layer === 'insight', '待回答的问题只能保存在认知库')
    if (cmd.excerptOf) {
      requireThat(original && !original.blocked && original.status !== 'archived', '来源已移除或不再适用')
      requireThat(
        !items.some(
          (i) => i.trace?.sourceId === cmd.excerptOf && i.body === value.body && i.status !== 'archived',
        ),
        '这段原文已经另存，请查看同源摘录',
      )
    }
    if (trace?.sourceId && !inactive)
      requireThat(trace.quote.includes(value.body), '请选取原文中连续的一段文字')
    requireThat(!inactive || (prev && !cmd.fields), '请先保存编辑内容')
    requireThat(!value.evidence.length || value.layer !== 'material', '素材不能循环引用')
    if (trace?.trial || prev?.id.startsWith('review:'))
      requireThat(value.goal === prev?.goal, '请保留原始复盘目标')
    requireThat(!value.until || !value.date || value.until >= value.date, '有效期不能早于来源日期')
    if (!inactive) {
      for (const ref of value.evidence) {
        const target = items.find((i) => i.id === ref.id)
        requireThat(
          target?.layer === 'material' && target.version === ref.version && ready(target),
          '引用的素材已变化，请重新选择',
        )
      }
    }
    if (prev && !inactive && needsRevisionReason(prev, value)) {
      requireThat(
        cmd.fields && cmd.reason,
        prev.latest ? '来源已变化，请说明复核结果' : '请记录判断变化的原因',
      )
    }
    if (cmd.status === 'active') {
      requireThat(!value.until || value.until >= dateKey(now), '请核对有效期')
      requireThat(!prev?.blocked, prev?.blocked || '来源不再适用')
    }
    const row: Entry = {
      ...value,
      links: [...new Set(value.links)],
      id,
      version: cmd.expected + 1,
      status: cmd.status,
      reason: cmd.reason,
      updated: now,
      trace: inactive ? prev!.trace : trace,
    }
    if (old) put('knowledge-revision', key + ':' + old.version, old)
    put('knowledge-entry', key, row)
    return row
  })
}

export function resolveKnowledge(u: UserData, selection: unknown, goal?: Goal) {
  const chosen = refs.default([]).parse(selection)
  if (!chosen.length) return { citations: undefined, context: undefined }
  const index = new Map(library(u).map((i) => [i.id, i]))
  const items = chosen.map((ref) => {
    const item = index.get(ref.id)
    requireThat(
      item && item.version === ref.version && ready(item),
      '知识记录已变化、已过期或未确认，请重新选择',
    )
    requireThat(!item.goal || item.goal === goal, '知识记录与本次创作目标不符')
    return item
  })
  const context = knowledgeContext(items)
  requireThat(context.length <= maxContext, '所选知识内容过长，请减少条目或精简摘录')
  return { citations: items.map(refOf), context }
}

export function knowledgeRoutes() {
  const api = Router()
  api.use((req, res, next) => {
    requireThat(req.headers['x-workspace'] === res.locals.id, '请先刷新并核对当前工作区')
    next()
  })
  api.get('/', (_, res) => res.json(library(user(res.locals.id))))
  api.get('/:key/related', (req, res) => {
    const owner = res.locals.id
    const item = library(user(owner)).find((i) => i.id === req.params.key)
    requireThat(item, '知识记录不存在')
    res.json(
      captureTargets(owner, [item.topic, item.title].join(' ')).examples.filter(
        (x) => x.hits && !item.links.includes(x.url),
      ),
    )
  })
  api.get('/:key', (req, res) => res.json(history(res.locals.id, req.params.key)))
  api.post('/', (req, res) => res.json(saveKnowledge(res.locals.id, req.body)))
  return api
}
