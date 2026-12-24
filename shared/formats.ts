import { splitText, postLength } from './thread.ts'
export const formats = ['短推', '串推', 'X 长文', '信息图', '图文卡片', '短片'] as const
export type Derivation = {
  sourceId: string
  revision: number
  format: (typeof formats)[number]
  title: string
  copy?: string
}
export function shortVersion(raw: string) {
  const text = raw.replace(/^#{1,6}\s+/gm, '').trim()
  if (postLength(text) <= 280) return text
  const lines = text
    .split(/\n+|(?<=[。！？!?])\s*/u)
    .map((v) => v.trim())
    .filter(Boolean)
  let body = ''
  for (const line of lines) {
    const next = [body, line].filter(Boolean).join('\n')
    if (postLength(next) > 280) break
    body = next
  }
  return body || splitText(text)[0] || ''
}
export function scenesOf(raw: string) {
  const phrases = raw
    .replace(/https?:\/\/\S+/g, '')
    .split(/[。！？，；\n]|[!?] +/u)
    .map((line) => line.replace(/^[#>\-*\s]+/, '').trim())
    .filter(Boolean)
  const pieces = phrases.flatMap((s) => s.match(/.{1,24}/gu) || [])
  if (pieces.length < 6) return ''
  const chunks = Math.min(5, Math.floor(pieces.length / 3))
  const width = Math.min(7, Math.floor(pieces.length / chunks))
  return Array.from({ length: chunks }, (_, i) => {
    const [title, ...steps] = pieces
      .slice(i * width, (i + 1) * width)
      .map((s) => s.replace(/[|｜,→]/g, ' '))
    return title + '｜' + steps.join('，')
  }).join('\n')
}
export function readScenes(lines: string) {
  const scenes = lines
    .split('\n')
    .filter((s) => s.trim())
    .map((s) => {
      const [title, ...rest] = s.trim().split(/[|｜]/)
      return {
        title: title.trim(),
        steps: rest
          .join(' ')
          .split(/[，,→]/)
          .map((s) => s.trim())
          .filter(Boolean),
      }
    })
  if (
    scenes.length < 2 ||
    scenes.length > 5 ||
    scenes.some(
      (s) =>
        !s.title ||
        s.title.length > 40 ||
        s.steps.length < 2 ||
        s.steps.length > 6 ||
        s.steps.some((v) => v.length > 50),
    )
  )
    throw Error('需要 2–5 行章节，每行输入标题（最多 40 字）和 2–6 个步骤（每步最多 50 字）。')
  return scenes
}
