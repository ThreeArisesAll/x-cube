import { clipDir as dir, retained, attached } from './footage.ts'
import { mkdirSync, rmSync, existsSync, statSync } from 'node:fs'
import { promisify } from 'node:util'
import { writeFile } from 'node:fs/promises'
import { execFile, fork } from 'node:child_process'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { Router, raw } from 'express'
import { z } from 'zod'
import { all, user, uid, save, alert, requireThat, put, remove, transaction } from './store.ts'
import type { UserData } from './store.ts'
import { generate } from './grok.ts'
import type { Clip } from './animate.ts'
import { clipRatios, type Scene } from '../shared/formats.ts'
import type { VideoInfo } from '../shared/types.ts'
type Job = {
  uid: string
  id: string
  text: string
  title: string
  ratio: string
  scenes?: Scene[]
  narrated?: boolean
}
const scenes = z
  .array(
    z.object({
      title: z.string().trim().min(1).max(40),
      steps: z.array(z.string().trim().min(1).max(50)).min(2).max(6),
      narration: z.string().trim().min(1).max(160).optional(),
    }),
  )
  .min(2)
  .max(5)
const params = z.object({
  text: z.string().trim().min(1).max(600),
  ratio: z.enum(clipRatios),
  narrated: z.boolean().optional(),
  scenes: scenes.optional(),
})

const queue: Job[] = []
let running = false
function update(job: Job, patch: Partial<VideoInfo>) {
  const u = user(job.uid),
    entry = u.videos.find((v) => v.id === job.id)
  if (!entry) return
  Object.assign(entry, patch)
  if (patch.state === 'done')
    alert(u, {
      id: 'video-' + entry.id,
      href: '/tools/statechart-video',
      title: '短片已生成',
      text: entry.title + ' · 24 小时内可下载',
      at: Date.now(),
    })
  save(u)
}
async function build(job: Job) {
  update(job, { state: 'rendering', progress: 1 })
  const chapters = job.scenes || scenes.parse(await generate({ op: 'diagram', text: job.text }))
  const clip: Clip = {
    title: job.title,
    dir: dir(job.uid, job.id),
    ratio: job.ratio,
    scenes: chapters,
    narrated: job.narrated,
  }
  mkdirSync(clip.dir, { recursive: true })
  update(job, { chapters: chapters.map((s) => s.title), progress: 5 })
  await new Promise<void>((resolve, reject) => {
    const worker = fork(fileURLToPath(new URL('./animate.ts', import.meta.url)), [], {
      silent: true,
      execArgv: [],
      timeout: 600000,
    })
    let error = ''
    worker.stderr?.on('data', (s) => {
      error = (error + s).slice(-380)
    })
    worker.on('message', (p) => {
      if (typeof p === 'number') update(job, { progress: 5 + Math.round(p * 0.93) })
      else if (p && typeof p === 'object' && 'chapterStarts' in p && Array.isArray(p.chapterStarts))
        update(job, { chapterStarts: p.chapterStarts })
    })
    worker.once('error', reject)
    worker.once('exit', (code) => {
      if (code !== 0 || !existsSync(join(clip.dir, 'video.mp4')))
        reject(new Error(error || '编码中断，请检查 FFmpeg。'))
      else resolve()
    })
    worker.send(clip)
  })
  update(job, {
    state: 'done',
    progress: 100,
    bytes: statSync(join(dir(job.uid, job.id), 'video.mp4')).size,
  })
}
async function processQueue() {
  if (running) return
  running = true
  while (queue.length) {
    const job = queue.shift()!
    try {
      await build(job)
    } catch (err) {
      update(job, { state: 'failed', error: (err as Error).message.slice(0, 280) })
      rmSync(dir(job.uid, job.id), { recursive: true, force: true })
    } finally {
      remove('video-job', job.uid + ':' + job.id)
    }
  }
  running = false
}
export function prune() {
  for (const u of all<UserData>('user')) {
    const expired = u.videos.filter((v) => !retained(v, u))
    if (!expired.length) continue
    for (const v of expired) {
      rmSync(dir(u.me.id, v.id), { recursive: true, force: true })
      remove('video-job', u.me.id + ':' + v.id)
    }
    u.videos = u.videos.filter((v) => retained(v, u))
    save(u)
  }
}
export function videoRoutes() {
  const router = Router()
  prune()
  setInterval(prune, 3600000).unref()
  for (const job of all<Job>('video-job')) {
    const v = user(job.uid)?.videos.find((v) => v.id === job.id)
    if (v?.state === 'queued') queue.push(job)
    else if (v?.state === 'rendering') {
      update(job, { state: 'failed', error: '上次本机服务中断，未重复提交。' })
      remove('video-job', job.uid + ':' + job.id)
    }
  }
  void processQueue()
  router.post('/import', raw({ type: 'video/mp4', limit: '128mb' }), async (req, res) => {
    const bytes = req.body
    const u = user(res.locals.id)
    requireThat(req.headers['x-workspace'] === u.me.id, '请先核对工作区')
    requireThat(
      Buffer.isBuffer(bytes) && bytes.length > 32 && bytes.toString('ascii', 4, 8) === 'ftyp',
      '请选择有效的 MP4 文件',
    )
    const id = uid()
    const video: VideoInfo = {
      id,
      title: '导入短片 ' + new Date().toLocaleString('zh-CN'),
      state: 'done',
      at: Date.now(),
      imported: true,
      progress: 100,
      ratio: 'MP4',
      bytes: bytes.length,
      chapters: [],
    }
    mkdirSync(dir(u.me.id, id), { recursive: true, mode: 0o700 })
    try {
      const file = join(dir(u.me.id, id), 'video.mp4')
      await writeFile(file, bytes, { flag: 'wx', mode: 0o600 })
      const probe = await promisify(execFile)(
        'ffprobe',
        [
          '-v',
          'error',
          '-protocol_whitelist',
          'file',
          '-f',
          'mov',
          '-select_streams',
          'v:0',
          '-show_entries',
          'stream=codec_type,width,height',
          '-of',
          'json',
          file,
        ],
        { timeout: 15000, maxBuffer: 65536 },
      ).catch(() => null)
      const stream = probe && JSON.parse(probe.stdout).streams?.[0]
      requireThat(
        stream?.codec_type === 'video' && stream.width > 0 && stream.height > 0,
        '无法确认 MP4 视频轨道，请检查文件和本机 ffprobe',
      )
      const current = user(res.locals.id)
      current.videos.unshift(video)
      save(current)
    } catch (e) {
      rmSync(dir(u.me.id, id), { recursive: true, force: true })
      throw e
    }
    res.json(video)
  })
  router.post('/remove', (req, res) => {
    const u = user(res.locals.id)
    const video = u.videos.find((v) => v.id === req.body.id)
    requireThat(
      video && video.state === 'done' && !attached(u.drafts, video.id),
      '请先解除视频与草稿的关联',
    )
    u.videos = u.videos.filter((v) => v !== video)
    save(u)
    rmSync(dir(u.me.id, video.id), { recursive: true, force: true })
    res.json({ ok: true })
  })
  router.post('/preview', async (req, res) => {
    const {
      text,
      ratio,
      scenes: chapters,
      index,
      narrated,
    } = params.extend({ scenes, index: z.number().int().nonnegative() }).parse(req.body)
    requireThat(index < chapters.length, '找不到这个分镜')
    const { animator } = await import('./animate.ts')
    const { draw } = animator({ title: text, dir: '', ratio, scenes: chapters, narrated })
    res.json({ image: draw(index, 1, true).toDataURL('image/png') })
  })
  router.post('/', (req, res) => {
    const { text, ratio, scenes, narrated } = params.parse(req.body),
      id = uid(),
      u = user(res.locals.id)
    requireThat(
      !u.videos.some((v) => v.state === 'queued' || v.state === 'rendering'),
      '有一条短片正在生成，请先等待它完成。',
    )
    const title = text.split(/[\n，。；]/)[0].slice(0, 20) || '状态图'
    requireThat(!narrated || (scenes && existsSync('/usr/bin/say')), '本机口播需要 macOS 和完整分镜。')
    const job = { uid: u.me.id, id, text, ratio, title, scenes, narrated }
    const fromDraft = z.string().optional().parse(req.body.fromDraft)
    if (fromDraft)
      requireThat(
        u.drafts.some((d) => d.id === fromDraft),
        '来源草稿不存在',
      )

    u.videos.unshift({
      id,
      title,
      ratio,
      narrated,
      state: 'queued',
      progress: 0,
      at: Date.now(),
      chapters: [],
      fromDraft,
      script: fromDraft && scenes ? JSON.stringify(scenes) : undefined,
    })
    transaction(() => {
      put('video-job', u.me.id + ':' + id, job)
      save(u)
    })
    queue.push(job)
    void processQueue()
    res.status(202).json({ id })
  })
  router.get('/', (_req, res) => {
    const u = user(res.locals.id)
    res.json(u.videos.filter((v) => retained(v, u)))
  })
  router.get('/:id/:file', (req, res) => {
    const { id, file } = req.params
    const u = user(res.locals.id)
    const item = u.videos.find((v) => v.id === id)
    requireThat(
      item &&
        retained(item, u) &&
        item.state === 'done' &&
        (!item.imported || file === 'video.mp4') &&
        /^(?:[1-5]\.png|video\.mp4)$/.test(file),
      '短片不存在、尚未生成或已到期',
    )
    const root = dir(u.me.id, item.id)
    requireThat(existsSync(join(root, file)), '文件不存在')
    if (req.query.download) res.download(file, item.title + '-' + file, { root })
    else res.sendFile(file, { root })
  })
  return router
}
