import { z } from 'zod'
import { type Draft } from '../shared/types.ts'
import { formats, readScenes } from '../shared/formats.ts'
import { bodyOf, splitText, threadIssues, type Section } from '../shared/thread.ts'
import { requireThat, uid, type UserData } from './store.ts'
import { addImage } from './ideas.ts'
import { videoAsset } from './footage.ts'
const data = z.object({
  id: z.string(),
  expected: z.number(),
  format: z.enum(formats),
  title: z.string().trim().max(160),
  text: z.string().trim().min(1).max(30000),
  caption: z.string().trim().max(1000).optional(),
  images: z.array(z.string().max(6000000)).max(4).default([]),
  video: z.string().optional(),
})
export function derive(u: UserData, body: unknown, at: number) {
  const { id, expected, format, title, text, caption, images, video } = data.parse(body)
  const source = u.drafts.find((d) => d.id === id)
  requireThat(source && source.updated === expected, '来源稿件已更新，请重新打开')
  const visual = format === '信息图' || format === '图文卡片'
  requireThat(visual || format === 'X 长文' || !images.length, '该版本不接受图片')
  requireThat(!!video === (format === '短片'), '请选择已完成的视频')
  if (video) {
    const item = videoAsset(u, video)
    requireThat(!item.video.fromDraft || item.video.fromDraft === id, '短片与来源草稿不一致')
    const script = readScenes(text)
    requireThat(
      !item.video.script || item.video.script === JSON.stringify(script),
      '分镜已变化，请先渲染新短片',
    )
  }
  const story = format === 'X 长文'
  const pics = images.map(
    (data, i) => addImage(u, { data, name: (title || format) + '-' + (i + 1) + '.png' }, at).id,
  )
  if (visual) requireThat(pics.length > 0, '请先生成图片')
  const parts: Section[] =
    format === '串推'
      ? text
          .split(/\n\s*\n/)
          .flatMap((s) => splitText(s.trim()))
          .map((text) => ({ text, images: [] }))
      : [
          {
            text: visual || video ? caption || '' : text,
            images: pics,
            ...(video ? { video } : {}),
          },
        ]
  if (!story) {
    const issues = threadIssues(parts)
    requireThat(!issues.length, issues.join('，'))
  }
  const content = bodyOf(parts)
  requireThat(content.length <= 30000, '版本长度超过 30,000 字符')
  const d: Draft = {
    id: uid(),
    at,
    updated: at,
    group: uid(),
    mode: format + '版本',
    citations: source.citations,
    status: '草稿',
    text: content,
    parts,
    brief: source.brief
      ? { ...source.brief, trial: undefined, arm: undefined, experiment: undefined }
      : undefined,
    source: source.source,
    derivation: {
      sourceId: id,
      revision: expected,
      format,
      title,
      copy: visual || video ? text : undefined,
    },
  }
  u.drafts.unshift(d)
  return d
}
