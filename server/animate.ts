import { createCanvas } from '@napi-rs/canvas'
import rough from 'roughjs'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { writeFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { appName } from '../shared/types.ts'
import { narrate, sampleRate } from './narration.ts'
import type { Scene } from '../shared/formats.ts'
export type Clip = { title: string; scenes: Scene[]; ratio: string; dir: string; narrated?: boolean }
const ink = '#243143',
  colors = ['#fcbb39', '#77b6f7', '#f08263', '#5bc5a6', '#cc92e1', '#f1a381']
const clamp = (v: number) => Math.min(1, Math.max(0, v))
const ease = (v: number) => 1 - Math.pow(1 - clamp(v), 3)
export function animator(job: Clip) {
  const { ratio, title, scenes } = job
  const wide = ratio === '16:9'
  const scale = wide || ratio === '9:16' ? 1.25 : 1
  const width = wide ? 1536 : 864,
    height = ratio === '9:16' ? 1536 : ratio === '1:1' || wide ? 864 : 1152
  const canvas = createCanvas(width * scale, height * scale),
    ctx = canvas.getContext('2d'),
    rc = rough.canvas(canvas as unknown as HTMLCanvasElement)
  const base = createCanvas(width, height),
    b = base.getContext('2d')
  b.fillStyle = '#fff8e9'
  b.fillRect(0, 0, width, height)
  let seed = 12522
  for (let i = 0; i < (width * height) / 21; i++) {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
    b.fillStyle = i % 3 === 0 ? '#a6723424' : '#ffedbd8c'
    b.fillRect(seed % width, Math.floor(seed / width) % height, 1.4, 1.4)
  }
  for (let y = 18; y < height; y += 29)
    for (let x = 17; x < width; x += 29) {
      b.fillStyle = '#76583328'
      b.fillRect(x, y, 1.6, 1.6)
    }
  ctx.scale(scale, scale)
  function draw(index: number, progress: number, poster = false, caption = '') {
    const scene = scenes[index],
      steps = scene.steps,
      n = steps.length,
      pen = colors[(index + 2) % 6]
    const time = progress * 20,
      head = wide ? 110 : height > 900 ? 230 : 182,
      bottom = height - (job.narrated ? 172 : 110),
      interval = (bottom - head) / n,
      boxH = Math.min(interval * 0.65, 130)
    const paint = (
      text: string,
      x: number,
      y: number,
      size: number,
      max: number,
      color = ink,
      align: CanvasTextAlign = 'center',
    ) => {
      ctx.fillStyle = color
      ctx.font = 'bold ' + size + 'px "Chalkboard SE", "Heiti SC", "Songti SC", sans-serif'
      ctx.textAlign = align
      ctx.textBaseline = 'middle'
      ctx.fillText(text, x, y, max)
    }
    const line = (x: number, y: number, xx: number, yy: number, stroke = ink, weight = 3, k = 12) =>
      rc.line(x, y, xx, yy, { seed: k, stroke, strokeWidth: weight, roughness: 1.25 })
    const circle = (x: number, y: number, d: number, fill: string, k = 10) =>
      rc.circle(x, y, d, {
        fill,
        seed: k,
        fillStyle: 'solid',
        stroke: ink,
        strokeWidth: 2.5,
        roughness: 1.32,
      })
    function star(x: number, y: number, r: number, color: string, rot: number) {
      ctx.save()
      ctx.translate(x, y)
      ctx.rotate(rot)
      const points = Array.from({ length: 10 }, (_, i): [number, number] => [
        Math.cos(((i - 2.5) * Math.PI) / 5) * r * (i % 2 ? 0.46 : 1),
        Math.sin(((i - 2.5) * Math.PI) / 5) * r * (i % 2 ? 0.46 : 1),
      ])
      rc.polygon(points, {
        fill: color,
        stroke: ink,
        strokeWidth: 2.4,
        roughness: 1.3,
        seed: 16,
        fillStyle: 'solid',
      })
      ctx.restore()
    }
    ctx.drawImage(base, 0, 0)
    ctx.save()
    ctx.translate(0, (1 - ease(progress * 16)) * 26)
    ctx.globalAlpha = poster ? 1 : clamp(progress * 22 + 0.14)
    paint(
      'CHAPTER   /   ' +
        String(index + 1).padStart(2, '0') +
        '   OF   ' +
        String(scenes.length).padStart(2, '0'),
      54,
      53,
      21,
      402,
      ink,
      'left',
    )
    paint(title.slice(0, 19), width - 57, 54, 22, wide ? 750 : 345, ink, 'right')
    line(52, 85, width - 58, 85, ink, 2)
    const hy = wide ? 405 : height > 900 ? 156 : 139
    const center = wide ? 334 : 432
    rc.rectangle(center - 226, hy + 12, 452, 28, {
      fill: pen,
      fillStyle: 'zigzag',
      stroke: 'transparent',
      hachureGap: 5,
      fillWeight: 3,
      roughness: 1,
      seed: 8,
    })
    paint(scene.title, center, hy, wide ? 62 : 54, wide ? 540 : 674)
    star(73, wide ? hy - 123 : hy - 2, 24, colors[index % 6], time * 0.15)
    star(wide ? 575 : 790, wide ? hy + 110 : hy - 1, 18, colors[3], -time * 0.16)
    if (wide) paint(String(index + 1).padStart(2, '0'), center, hy - 130, 88, 125, pen)
    ctx.restore()
    const overall = poster ? n : Math.min(n, Math.max(0, ((progress - 0.055) * n) / 0.83))
    const xy = (i: number) => [width - 432 + (i % 2 === 0 ? -55 : 55), head + interval * (i + 0.5)]
    for (let i = 0; i < n; i++) {
      const [x, y] = xy(i),
        pct = poster ? 1 : ease((overall - i) * 1.9)
      if (pct === 0) continue
      if (i) {
        const [a, b] = xy(i - 1),
          start = b + boxH * 0.5 + 5,
          end = y - boxH * 0.5 - 9,
          drawY = start + (end - start) * pct,
          drawX = a + (x - a) * pct
        line(a, start, drawX, drawY, ink, 3, i * 9)
        if (pct > 0.8) {
          line(drawX, drawY, drawX - (i % 2 ? 22 : -22), drawY + 2)
          line(drawX, drawY, drawX - (i % 2 ? 6 : -6), drawY - 17)
        }
      }
      const factor =
        0.88 + 0.12 * pct + (poster ? 0 : Math.sin(Math.PI * clamp((overall - i) * 1.5)) * 0.042)
      ctx.save()
      ctx.globalAlpha = pct
      ctx.translate(x, y)
      ctx.scale(factor, factor)
      ctx.rotate(i % 2 ? 0.018 : -0.014)
      const w = 515,
        left = -w / 2,
        top = -boxH / 2,
        col = colors[(i + index) % 6]
      rc.rectangle(left, top, w, boxH, {
        fill: col + '4d',
        fillStyle: 'solid',
        stroke: 'transparent',
        seed: i + 31,
      })
      rc.rectangle(left, top, w, boxH, {
        fill: col + '84',
        fillStyle: 'hachure',
        hachureGap: 6,
        fillWeight: 2.7,
        hachureAngle: -37 + i * 20,
        seed: i + 15,
        stroke: ink,
        strokeWidth: 3,
        roughness: 1.15,
      })
      circle(left + 40, 0, Math.min(54, boxH * 0.8), col, i + 8)
      paint(String(i + 1), left + 40, 0, 26, 40)
      paint(steps[i], 35, 0, Math.min(37, boxH * 0.48), 388)
      ctx.restore()
      const sx = width - 864 + (i % 2 ? 125 : 743),
        sy = y + 6 * Math.sin(time * 1.8 + i)
      ctx.save()
      ctx.globalAlpha = pct
      ctx.translate(sx, sy)
      ctx.rotate(0.12 * Math.sin(i + time * 0.9))
      if (i % 3 === 0) {
        circle(0, 0, 74, col)
        circle(-13, -6, 5, ink)
        circle(13, -6, 5, ink)
        rc.arc(0, 1, 34, 31, 0.3, 2.8, false, { stroke: ink, strokeWidth: 3, seed: i + 11 })
        for (let j = 0; j < 6; j++) {
          const a = (j * Math.PI) / 3
          line(Math.cos(a) * 44, Math.sin(a) * 44, Math.cos(a) * 55, Math.sin(a) * 55, ink, 2, j + 1)
        }
      } else if (i % 3 === 1) {
        rc.rectangle(-36, -29, 72, 57, {
          fill: col,
          seed: 19,
          fillStyle: 'solid',
          stroke: ink,
          strokeWidth: 3,
        })
        line(-19, 1, -3, 15)
        line(-3, 15, 23, -15)
        star(38, -36, 16, colors[0], time * 0.31)
      } else {
        star(0, 0, 40, col, time * 0.25)
        star(-36, 26, 13, colors[3], -time * 0.2)
      }
      ctx.restore()
    }
    const foot = height - 61
    if (caption) {
      ctx.fillStyle = ink
      ctx.fillRect(50, foot - 90, width - 100, 58)
      paint(caption, width / 2, foot - 60, wide ? 35 : 31, width - 138, '#fff8e9')
    }
    paint(appName + '   /   状态图', 55, foot, 21, 297, ink, 'left')
    for (let i = 0; i < scenes.length; i++) {
      const w = 328 / scenes.length
      const left = width - 389
      line(left + w * i, foot, left + w * (i + 1) - 12, foot, '#dfd6c6', 6)
      const pct = i < index ? 1 : i === index ? progress : 0
      if (pct) line(left + w * i, foot, left + w * i + (w - 12) * pct, foot, colors[(i + 2) % 6], 6)
    }
    if (!poster && progress > 0.982 && index < scenes.length - 1) {
      ctx.fillStyle = '#fff8e9'
      ctx.globalAlpha = clamp((progress - 0.982) / 0.018)
      ctx.fillRect(0, 0, width, height)
      ctx.globalAlpha = 1
    }
    return canvas
  }
  return { width: canvas.width, height: canvas.height, draw }
}
export async function encode(job: Clip) {
  const { draw, width, height } = animator(job),
    fps = 15,
    audio = job.narrated ? narrate(job.scenes, job.dir, fps) : undefined,
    frames = audio?.frames ?? fps * 60
  const chapters =
    audio?.chapters ||
    job.scenes.map((_, i) => ({
      start: Math.ceil((i * frames) / job.scenes.length),
      frames: frames / job.scenes.length,
      captions: [],
    }))
  process.send?.({ chapterStarts: chapters.map((c) => c.start / fps) })
  const ff = spawn(
    'ffmpeg',
    [
      '-hide_banner',
      '-loglevel',
      'error',
      '-nostdin',
      '-f',
      'rawvideo',
      '-pixel_format',
      'rgba',
      '-video_size',
      width + 'x' + height,
      '-framerate',
      String(fps),
      '-i',
      'pipe:0',
      ...(audio
        ? [
            '-f',
            's16le',
            '-ar',
            String(sampleRate),
            '-ac',
            '1',
            '-i',
            audio.file,
            '-c:a',
            'aac',
            '-b:a',
            '128k',
          ]
        : ['-an']),
      '-c:v',
      'libx264',
      '-threads',
      '3',
      '-preset',
      'veryfast',
      '-crf',
      '18',
      '-pix_fmt',
      'yuv420p',
      '-movflags',
      '+faststart',
      '-y',
      join(job.dir, 'video.mp4'),
    ],
    { stdio: ['pipe', 'ignore', 'pipe'] },
  )
  let message = ''
  ff.stderr.on('data', (s) => {
    message += s.toString().slice(-450)
  })
  ff.stdin.on('error', () => {})
  const done = once(ff, 'close')
  try {
    for (let i = 0; i < job.scenes.length; i++)
      writeFileSync(join(job.dir, i + 1 + '.png'), draw(i, 1, true).toBuffer('image/png'))
    for (let i = 0; i < frames; i++) {
      const index = chapters.findLastIndex((c) => c.start <= i)
      const chapter = chapters[index]
      const caption = chapter.captions.findLast((c) => c.begin <= i)
      const canvas = draw(index, (i - chapter.start) / chapter.frames, false, caption?.text)
      if (ff.exitCode != null || ff.stdin.destroyed) throw Error(message || '编码器已停止')
      const frame = Buffer.from(canvas.data())
      if (!ff.stdin.write(frame)) await once(ff.stdin, 'drain')
      if (!(i % 15)) process.send?.(Math.floor((i / frames) * 100))
    }
    ff.stdin.end()
    const [code] = await done
    if (code !== 0) throw Error(message || 'MP4 编码失败')
  } catch (e) {
    ff.kill()
    throw e
  } finally {
    if (audio) rmSync(audio.file, { force: true })
  }
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  process.once('message', async (job: Clip) => {
    try {
      await encode(job)
      process.exit(0)
    } catch (err) {
      console.error((err as Error).message)
      process.exit(1)
    }
  })
}
