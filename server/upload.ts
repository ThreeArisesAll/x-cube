import { open } from 'node:fs/promises'
import { setTimeout as wait } from 'node:timers/promises'
import { z } from 'zod'
import { maxStatusReads, segmentBytes } from '../shared/spending.ts'
const video = z.object({
  data: z.object({
    id: z
      .string()
      .regex(/^\d{5,23}$/)
      .optional(),
    processing_info: z
      .object({
        state: z.enum(['pending', 'in_progress', 'failed', 'succeeded']),
        check_after_secs: z.number().int().nonnegative().optional(),
        progress_percent: z.number().min(0).max(100).optional(),
      })
      .optional(),
  }),
})
type Call = (path: string, body: unknown, step: string) => Promise<unknown>
export async function uploadVideo(
  path: string,
  size: number,
  call: Call,
  pause: (ms: number) => Promise<unknown> = wait,
) {
  const start = video.parse(
    await call(
      'media/upload/initialize',
      { media_category: 'tweet_video', media_type: 'video/mp4', total_bytes: size },
      '初始化视频上传',
    ),
  )
  const id = start.data.id
  if (!id) throw Error('missing media id')
  const file = await open(path, 'r')
  try {
    const n = Math.ceil(size / segmentBytes)
    const buffer = Buffer.alloc(Math.min(segmentBytes, size))
    for (let i = 0; i < n; i++) {
      const length = Math.min(buffer.length, size - i * segmentBytes)
      const { bytesRead } = await file.read(buffer, 0, length, i * segmentBytes)
      if (bytesRead !== length) throw Error('video changed')
      const response = await call(
        'media/upload/' + id + '/append',
        { media: buffer.toString('base64', 0, length), segment_index: i },
        '上传视频分片 ' + (i + 1) + ' / ' + n,
      )
      if (
        response &&
        typeof response === 'object' &&
        'errors' in response &&
        Array.isArray(response.errors) &&
        response.errors.length
      )
        throw Error('append failed')
    }
  } finally {
    await file.close()
  }
  let result = video.parse(await call('media/upload/' + id + '/finalize', {}, '提交视频处理')).data
  for (let i = 0; ; i++) {
    if (result.id && result.id !== id) throw Error('video mismatch')
    const info = result.processing_info
    if (!info && i === 0 && result.id === id) return id
    if (!info || info.state === 'failed') throw Error('processing failed')
    if (info.state === 'succeeded') return id
    const seconds = Math.max(1, info.check_after_secs ?? 2)
    if (seconds > 90 || i >= maxStatusReads) throw Error('processing timeout')
    await pause(seconds * 1000)
    result = video.parse(
      await call(
        'media/upload?command=STATUS&media_id=' + id,
        undefined,
        '查询视频处理进度' + (info.progress_percent == null ? '' : ' · ' + info.progress_percent + '%'),
      ),
    ).data
  }
}
