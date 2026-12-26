import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { z } from 'zod'
import { requireThat } from './store.ts'

const script = fileURLToPath(new URL('../scripts/transcribe.py', import.meta.url))
const python =
  process.env.WORKSHOP_WHISPER_PYTHON ||
  fileURLToPath(new URL('../.local/transcription/bin/python', import.meta.url))
export const hasTranscriber = existsSync(python)
const model = process.env.WORKSHOP_WHISPER_MODEL || 'small'
const unavailable = '请先安装本地转写环境并准备 Whisper 模型，详见 README。未上传音频。'

export function audioFormat(data: Buffer) {
  const first = data.toString('latin1', 0, 4)
  if (first === 'RIFF' && data.toString('latin1', 8, 12) === 'WAVE') return 'wav'
  if (first === 'OggS') return 'ogg'
  if (first === 'fLaC') return 'flac'
  if (data.toString('latin1', 4, 8) === 'ftyp') return 'mov'
  if (data.toString('hex', 0, 4) === '1a45dfa3') return 'matroska'
  if (first.startsWith('ID3') || (data[0] === 255 && (data[1] & 0xe0) === 0xe0)) return 'mp3'
  throw Error('无法识别音频格式，请使用 WAV、MP3、M4A、FLAC、OGG 或 WebM。')
}
let running = false
export async function transcribe(data: Buffer, lang: unknown, signal: AbortSignal) {
  requireThat(
    Buffer.isBuffer(data) && data.length > 12 && data.length <= 64 * 1024 * 1024,
    '请选择 64 MB 以内的录音',
  )
  const format = audioFormat(data)
  const language = z.enum(['zh', 'en', 'auto']).default('zh').parse(lang)
  requireThat(hasTranscriber, unavailable)
  requireThat(!running, '正在处理另一份录音，请稍后再试。')
  running = true
  try {
    return await new Promise<string>((resolve, reject) => {
      const { HOME, PATH, HF_HOME, HF_HUB_CACHE } = process.env
      const worker = execFile(
        python,
        ['-I', script, model, format, language],
        {
          env: {
            HOME,
            PATH,
            HF_HOME,
            HF_HUB_CACHE,
            HF_HUB_OFFLINE: '1',
            HF_HUB_DISABLE_TELEMETRY: '1',
            LANG: 'en_US.UTF-8',
          },
          timeout: 900000,
          signal,
          maxBuffer: 1024 * 1024,
          encoding: 'utf8',
        },
        (err, out) => {
          if (err)
            return reject(
              Error(
                err.code === 2
                  ? '无法解码录音，请检查音轨或转换格式。'
                  : err.code === 3
                    ? '录音超过 30 分钟，请分段后再试。'
                    : err.killed
                      ? '转写中止或超时，请缩短录音。'
                      : unavailable,
              ),
            )
          const text = out.trim()
          if (!text) return reject(Error('没有识别到语音，请检查录音内容。'))
          if (text.length > 30000) return reject(Error('转写超过 30,000 字，请分段后再试。'))
          resolve(text)
        },
      )
      worker.stdin?.on('error', () => {})
      worker.stdin?.end(data)
    })
  } finally {
    running = false
  }
}
