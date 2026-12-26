import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import { rmSync, writeFileSync } from 'node:fs'
import type { Scene } from '../shared/formats.ts'

export const sampleRate = 24000
export function phrases(scene: Scene) {
  const text = (scene.narration || [scene.title, ...scene.steps].join('。'))
    .replace(/[\[\]\u0000-\u001f]/g, ' ')
    .trim()
  const chunks: string[] = []
  for (const part of text.split(/(?<=[，。！？、；,.!?;])/u)) {
    const prev = chunks.at(-1)
    if (prev && Array.from(prev + part).length <= 22) chunks[chunks.length - 1] += part
    else chunks.push(...(part.match(/.{1,22}/gu) || []))
  }
  return chunks.map((s) => s.trim()).filter((s) => /[\p{L}\p{N}]/u.test(s))
}
export function narrate(scenes: Scene[], dir: string, fps: number) {
  const tmp = join(dir, 'phrase.wav')
  const file = join(dir, 'narration.pcm')
  const buffers: Buffer[] = []
  let elapsed = 0
  const bytesPerFrame = (sampleRate * 2) / fps
  const limit = 180 * fps
  try {
    const chapters = scenes.map((scene) => {
      const start = elapsed
      const captions = phrases(scene).map((text) => {
        const begin = elapsed
        execFileSync(
          '/usr/bin/say',
          [
            '-v',
            'Tingting',
            '-r',
            '168',
            '--file-format=WAVE',
            '--data-format=LEI16@24000',
            '-o',
            tmp,
            '-f',
            '-',
          ],
          {
            input: text,
            timeout: 15000,
            stdio: ['pipe', 'ignore', 'pipe'],
          },
        )
        const data = execFileSync(
          'ffmpeg',
          [
            '-v',
            'error',
            '-nostdin',
            '-i',
            tmp,
            '-ac',
            '1',
            '-ar',
            String(sampleRate),
            '-f',
            's16le',
            'pipe:1',
          ],
          { maxBuffer: 4 * 1024 * 1024, timeout: 15000 },
        )
        if (!data.length) throw Error()
        const frames = Math.ceil(data.length / bytesPerFrame) + 2
        buffers.push(data, Buffer.alloc(frames * bytesPerFrame - data.length))
        elapsed += frames
        if (elapsed > limit) throw Error()
        return { begin, text }
      })
      if (!captions.length) throw Error()
      const tail = Math.max(5, fps * 3 - (elapsed - start))
      buffers.push(Buffer.alloc(tail * bytesPerFrame))
      elapsed += tail
      return { start, frames: elapsed - start, captions }
    })
    writeFileSync(file, Buffer.concat(buffers), { mode: 0o600 })
    return { file, chapters, frames: elapsed }
  } catch {
    throw Error('本机口播未完成。请确认已安装普通话 Tingting 声音，口播总时长不超过 3 分钟。')
  } finally {
    rmSync(tmp, { force: true })
  }
}
