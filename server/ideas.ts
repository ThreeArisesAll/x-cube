import { z } from 'zod'
import type { UserData } from './store.ts'
import { uid, fileAction, dataDir, requireThat } from './store.ts'
import { imagePath, privateDir } from './storage.ts'
import { dirname } from 'node:path'
import { readFileSync, writeFileSync, rmSync } from 'node:fs'
import { parseLink } from './ingest.ts'
import { ideaStages } from '../shared/ideas.ts'
import type { Idea, Media } from '../shared/ideas.ts'
import { groundedPitches, ownLines } from '../shared/extraction.ts'

export const assetIds = z
  .array(z.string().regex(/^[a-f0-9]{20}$/))
  .max(4)
  .refine((a) => new Set(a).size === a.length, '请勿重复添加同一张图片')
export function checkImages(u: UserData, images: string[]) {
  for (const id of images)
    requireThat(
      u.media?.some((m) => m.id === id),
      '图片不存在或不属于此工作区',
    )
}
const source = z
  .string()
  .trim()
  .max(1400)
  .url()
  .refine((s) => /^https?:\/\//i.test(s), '仅支持网页链接')
  .transform((raw) => {
    const p = parseLink(raw)
    return p ? 'https://x.com/' + p.handle + '/status/' + p.id : raw
  })
const ideaSchema = z.object({
  title: z.string().trim().min(1, '请填写标题').max(180),
  topic: z.string().trim().max(300).default(''),
  goal: z.enum(['bookmarks', 'replies', 'leads']).default('bookmarks'),
  angle: z.string().trim().max(600).default(''),
  reason: z.string().trim().max(1000).default(''),
  notes: z.string().trim().max(30000).default(''),
  links: z.array(source).max(12).default([]),
  images: assetIds.default([]),
  priority: z.enum(['高', '中', '低']).default('中'),
  kind: z.enum(['选题', '素材']).default('选题'),
  stage: z.enum(ideaStages).default('灵感'),
  due: z.number().int().positive().max(8640000000000000).nullable().optional(),
})
export function saveIdea(u: UserData, body: Record<string, unknown>, now: number) {
  const rows = (u.ideas ??= [])
  const prev = rows.find((i) => i.id === body.id)
  requireThat(!body.id || prev, '找不到这个选题或素材')
  requireThat(!prev || body.expected === prev.updated, '内容已变化，请刷新后再试')
  if (prev && (body.delete === true || (body.kind && body.kind !== prev.kind))) {
    requireThat(!rows.some((i) => i.evidence?.materialId === prev.id), '请保留已提炼选题的来源素材')
    requireThat(!prev.evidence || body.delete === true, '提炼的选题不能改为素材')
  }
  if (body.delete === true && prev) {
    requireThat(!u.drafts.some((d) => d.brief?.ideaId === prev.id), '请保留关联草稿的选题记录')
    u.ideas = rows.filter((i) => i !== prev)
    return true
  }
  const fields = ideaSchema.parse({ ...prev, ...body })
  checkImages(u, fields.images)
  const result: Idea = {
    ...fields,
    links: [...new Set(fields.links)],
    due: fields.due ?? undefined,
    id: prev?.id || uid(),
    created: prev?.created ?? now,
    updated: Math.max(now, (prev?.updated || 0) + 1),
  }
  if (prev) return Object.assign(prev, result)
  rows.unshift(result)
  return result
}
const materialRef = z.object({
  id: z.string(),
  expected: z.number().int(),
  speaker: z.string().trim().min(1).max(48).nullable(),
})
export const pitchesSchema = z
  .array(
    z.object({
      title: z.string().trim().min(1).max(180),
      quote: z.string().trim().min(4).max(180),
      angle: z.string().trim().min(1).max(600),
      check: z.string().trim().max(1000).default(''),
    }),
  )
  .max(6)

export function materialSource(u: UserData, input: unknown) {
  const { id, expected, speaker } = materialRef.parse(input)
  const material = u.ideas?.find((i) => i.id === id && i.kind === '素材')
  requireThat(material && material.updated === expected, '素材已变化，请重新打开')
  const lines = ownLines(material.notes, speaker)
  requireThat(lines.length, '找不到指定的原话')
  return { material, lines, speaker }
}

export function savePitches(u: UserData, body: Record<string, unknown>, now: number) {
  const { material, lines, speaker } = materialSource(u, body)
  const pitches = pitchesSchema.min(1).parse(body.pitches)
  requireThat(groundedPitches(lines, pitches).length === pitches.length, '引文有重复或与原话不符')
  return pitches.map(({ title, angle, quote, check }) => {
    requireThat(
      !u.ideas?.some(
        (i) =>
          i.evidence?.materialId === material.id &&
          i.evidence.quote === quote &&
          i.evidence.speaker === speaker,
      ),
      '这条原话已提炼过，请查看创作库',
    )
    const idea = saveIdea(
      u,
      {
        title,
        angle,
        goal: material.goal,
        topic: material.topic,
        notes: quote,
        reason: check,
        stage: '待研究',
        links: material.links,
        images: material.images,
      },
      now,
    )
    requireThat(idea !== true, '未保存选题')
    idea.evidence = {
      materialId: material.id,
      title: material.title,
      revision: material.updated,
      quote,
      speaker,
    }
    return idea
  })
}
export function addImage(u: UserData, body: Record<string, unknown>, now: number) {
  const { data, name } = z
    .object({ data: z.string().max(6_000_000), name: z.string().max(240) })
    .parse(body)
  const header = data.match(/^data:(image\/(?:jpeg|png));base64,/)
  requireThat(header, '请使用 PNG 或 JPEG 图片')
  const bytes = Buffer.from(data.slice(header[0].length), 'base64')
  requireThat(bytes.length > 10 && bytes.length <= 4 * 1024 * 1024, '每张图片大小需在 4 MB 以内')
  requireThat(
    header[1] === 'image/png'
      ? bytes.subarray(0, 8).toString('hex') === '89504e470d0a1a0a'
      : bytes.subarray(0, 3).toString('hex') === 'ffd8ff',
    '图片格式与内容不匹配',
  )
  const image: Media = { name, type: header[1] as Media['type'], at: now, id: uid() }
  const file = imagePath(dataDir, u.me.id, image)
  privateDir(dirname(file))
  writeFileSync(file, bytes, { flag: 'wx', mode: 0o600, flush: true })
  fileAction({ rollback: () => rmSync(file, { force: true }) })
  ;(u.media ??= []).unshift(image)
  return image
}
export function readImage(u: UserData, id: string) {
  const image = u.media?.find((m) => m.id === id)
  requireThat(image, '找不到图片')
  return { image, bytes: readFileSync(imagePath(dataDir, u.me.id, image)) }
}
export function removeImage(u: UserData, id: string) {
  checkImages(u, [id])
  requireThat(!u.ideas?.some((i) => i.images.includes(id)), '该图片仍被选题或素材引用')
  requireThat(!u.drafts.some((d) => d.parts?.some((p) => p.images.includes(id))), '该图片仍被稿件引用')
  const file = imagePath(
    dataDir,
    u.me.id,
    u.media!.find((m) => m.id === id)!,
  )
  fileAction({ commit: () => rmSync(file, { force: true }) })
  u.media = u.media!.filter((i) => i.id !== id)
  return true
}
