import { z } from 'zod'
import { authorOf, goalFor } from '../shared/creator.ts'
import { same } from '../shared/types.ts'
import { locked } from '../shared/delivery.ts'
import { original } from '../shared/analytics.ts'
import { relatedWords } from '../shared/radar.ts'
import { user, save, transaction, put, hash, get, requireThat, postsFor } from './store.ts'
import { addImage, saveIdea } from './ideas.ts'
import { editDraft } from './drafts.ts'
import { addDrafts } from './actions.ts'
import { parseLink } from './ingest.ts'
import { syncWatchlist } from './feed/roster.ts'

export function captureTargets(id: string, query: string) {
  const u = user(id),
    author = authorOf(u)
  const words = relatedWords(query.slice(0, 500))
  const posts = author ? postsFor([author]).filter((p) => original(p) && !p.unavailableAt) : []
  const examples = posts
    .map((p) => ({
      text: p.text.slice(0, 130),
      url: p.url,
      at: p.at,
      hits: words.filter((word) => p.text.toLowerCase().includes(word)).length,
    }))
    .filter((p) => !words.length || p.hits)
    .sort((a, b) => b.hits - a.hits || b.at - a.at)
    .slice(0, 6)
  const drafts = u.drafts
    .filter((d) => d.status === '草稿' && !locked(d.delivery) && (!d.parts || d.parts.length === 1))
    .sort((a, b) => b.updated - a.updated)
    .map((d) => ({ id: d.id, updated: d.updated, title: d.text.slice(0, 80) }))
  return { name: u.me.name, author, drafts, examples }
}
const schema = z
  .object({
    requestId: z.string().regex(/^[\w-]{8,80}$/),
    mode: z.enum(['idea', 'material', 'append', 'draft', 'watch', 'evidence', 'write']),
    text: z.string().trim().max(30000),
    title: z.string().trim().max(180),
    links: z
      .array(
        z
          .string()
          .url()
          .max(1400)
          .refine((raw) => /^https?:\/\//i.test(raw) && !new URL(raw).username && !new URL(raw).password),
      )
      .max(12),
    image: z.string().max(6_000_000).optional(),
    draft: z.string().optional(),
    expected: z.number().int().optional(),
  })
  .strict()
export function capture(id: string, input: unknown) {
  const data = schema.parse(input)
  const stamp = Date.now()
  const receipt = id + ':capture:' + data.requestId
  const fingerprint = hash(JSON.stringify(data))
  const { mode, text, links } = data
  const link = parseLink(links[0] || '')
  const result = transaction(() => {
    const row = get<{ fingerprint: string; path: string }>('tool-receipt', receipt)
    if (row) {
      requireThat(row.fingerprint === fingerprint, '该请求已处理，请刷新后重试')
      return row.path
    }
    const u = user(id)
    let path = '/studio?tab=ideas'
    if (mode === 'watch') {
      requireThat(
        link && !same(link.handle, 'i') && !same(link.handle, authorOf(u)),
        '需要其他作者的完整帖子链接',
      )
      if (!u.watched.some((h) => same(h, link.handle))) u.watched.push(link.handle)
      path = '/watchlist'
      save(u)
    } else {
      requireThat(text || data.image, '请选择正文或图片')
      const images = data.image
        ? [
            addImage(
              u,
              {
                name:
                  (data.title || '网页收藏').slice(0, 128) +
                  (data.image.startsWith('data:image/png;') ? '.png' : '.jpg'),
                data: data.image,
              },
              stamp,
            ).id,
          ]
        : []
      const content = text || data.title || '网页图片'
      const item = saveIdea(
        u,
        {
          title: data.title || content.slice(0, 100),
          notes: content.slice(0, 5000),
          reason: mode === 'evidence' ? '来自网页的参考证据，发布前请核对原始出处。' : '',
          links,
          kind: mode === 'idea' || mode === 'write' ? '选题' : '素材',
          images,
          goal: goalFor(u.prefs.goal),
        },
        stamp,
      )
      requireThat(item !== true, '素材未保存')
      if (mode === 'append') {
        const d = u.drafts.find((d) => d.id === data.draft)
        requireThat(
          d && d.status === '草稿' && data.expected === d.updated && (!d.parts || d.parts.length === 1),
          '草稿已变化，请重新加载',
        )
        const body = [
          d.text,
          content,
          ...links.filter((s) => !content.includes(s) && !d.text.includes(s)),
        ].join('\n\n')
        editDraft(
          u,
          d.id,
          {
            expected: data.expected,
            parts: [
              {
                video: d.parts?.[0]?.video,
                text: body,
                images: [...(d.parts?.[0].images || []), ...images],
              },
            ],
          },
          stamp,
          'import',
        )
        path = '/drafts?draft=' + d.id
      }
      save(u)
      if (mode === 'draft') {
        const [d] = addDrafts(id, [content], '网页摘录', link?.id, {
          ideaId: item.id,
          goal: item.goal,
          topic: item.title,
          references: links.flatMap((raw) => parseLink(raw)?.id ?? []),
        })
        path = '/drafts?draft=' + d.id
      } else if (mode === 'write') {
        path = '/studio?idea=' + item.id
      } else if (mode !== 'append')
        requireThat(content.length <= 5000, '素材正文最多 5,000 字，请精简或存为草稿')
    }
    put('tool-receipt', receipt, { fingerprint, path })
    return path
  })
  if (mode === 'watch') syncWatchlist(link)
  return { path: result }
}
