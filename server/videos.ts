import { mkdirSync, rmSync, existsSync } from 'node:fs'
import { fork } from 'node:child_process'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { Router } from 'express'
import { z } from 'zod'
import { all, user, uid, save, alert, dataDir, requireThat, put, remove } from './store.ts'
import type { UserData } from './store.ts'
import { generate } from './grok.ts'
import type { Clip, Scene } from './animate.ts'
import type { VideoInfo } from '../shared/types.ts'
import { DAY } from '../shared/types.ts'
type Job = { uid: string; id: string; text: string; title: string; ratio: string; scenes?: Scene[] }
const scenes = z
  .array(
    z.object({
      title: z.string().trim().min(1).max(40),
      steps: z.array(z.string().trim().min(1).max(50)).min(2).max(6),
    }),
  )
  .min(2)
  .max(5)
const params = z.object({
  text: z.string().trim().min(1).max(600),
  ratio: z.enum(['3:4', '9:16', '1:1']),
  scenes: scenes.optional(),
})
const dir = (id: string) => join(dataDir, 'videos', id)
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
  const clip: Clip = { title: job.title, dir: dir(job.id), ratio: job.ratio, scenes: chapters }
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
    })
    worker.once('error', reject)
    worker.once('exit', (code) => {
      if (code !== 0 || !existsSync(join(clip.dir, 'video.mp4')))
        reject(new Error(error || '编码中断，请检查 FFmpeg。'))
      else resolve()
    })
    worker.send(clip)
  })
  update(job, { state: 'done', progress: 100 })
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
      rmSync(dir(job.id), { recursive: true, force: true })
    } finally {
      remove('video-job', job.id)
    }
  }
  running = false
}
export function prune() {
  for (const u of all<UserData>('user')) {
    const expired = u.videos.filter((v) => Date.now() - v.at >= DAY)
    if (!expired.length) continue
    for (const v of expired) {
      rmSync(dir(v.id), { recursive: true, force: true })
      remove('video-job', v.id)
    }
    u.videos = u.videos.filter((v) => Date.now() - v.at < DAY)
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
      remove('video-job', job.id)
    }
  }
  void processQueue()
  router.post('/', (req, res) => {
    const { text, ratio, scenes } = params.parse(req.body),
      id = uid(),
      u = user(res.locals.id)
    requireThat(
      !u.videos.some((v) => v.state === 'queued' || v.state === 'rendering'),
      '有一条短片正在生成，请先等待它完成。',
    )
    const title = text.split(/[\n，。；]/)[0].slice(0, 20) || '状态图'
    const job = { uid: u.me.id, id, text, ratio, title, scenes }
    put('video-job', id, job)
    u.videos.unshift({ id, title, ratio, state: 'queued', progress: 0, at: Date.now(), chapters: [] })
    save(u)
    queue.push(job)
    void processQueue()
    res.status(202).json({ id })
  })
  router.get('/', (_req, res) =>
    res.json(user(res.locals.id).videos.filter((v) => Date.now() - v.at < DAY)),
  )
  router.get('/:id/:file', (req, res) => {
    const { id, file } = req.params
    const item = user(res.locals.id).videos.find((v) => v.id === id)
    requireThat(
      item &&
        Date.now() - item.at < DAY &&
        item.state === 'done' &&
        /^(?:[1-5]\.png|video\.mp4)$/.test(file),
      '短片不存在、尚未生成或已到期',
    )
    const path = join(dir(item.id), file)
    requireThat(existsSync(path), '文件不存在')
    if (req.query.download) res.download(path, item.title + '-' + file)
    else res.sendFile(path)
  })
  return router
}
