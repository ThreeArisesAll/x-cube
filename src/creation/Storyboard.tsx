import { useEffect, useRef, useState } from 'react'
import { t, request } from '../core'
import { Button } from '../components/ui'
import type { Scene } from '../../shared/formats'
import type { VideoInfo } from '../../shared/types'

export function Storyboard({
  scenes,
  title,
  ratio,
  narrated,
}: {
  scenes: Scene[]
  title: string
  ratio: string
  narrated: boolean
}) {
  const [position, pick] = useState(0)
  const [image, show] = useState('')
  const [error, warn] = useState('')
  const index = Math.min(position, scenes.length - 1)
  useEffect(() => {
    let live = true
    warn('')
    show('')
    const timer = setTimeout(async () => {
      try {
        const preview = await request<{ image: string }>('videos/preview', {
          scenes,
          text: title || scenes[0].title,
          ratio,
          index,
          narrated,
        })
        if (live) show(preview.image)
      } catch (e) {
        if (live) warn((e as Error).message)
      }
    }, 400)
    return () => {
      live = false
      clearTimeout(timer)
    }
  }, [scenes, title, ratio, index, narrated])
  const scene = scenes[index]
  return (
    <div className="stack-sm">
      <div className="actions">
        {scenes.map((s, i) => (
          <Button
            key={i}
            size="sm"
            aria-pressed={i === index}
            tone={i === index ? 'primary' : ''}
            onClick={() => pick(i)}
          >
            {i + 1} · {s.title}
          </Button>
        ))}
      </div>
      {image ? (
        <img className="storyboard-frame" alt={scene.title} src={image} />
      ) : (
        <span className={error ? 'bad' : 'muted'}>{error || t('正在绘制分镜…')}</span>
      )}
      {narrated && (
        <p className="small muted">
          {t('口播')} · {scene.narration || [scene.title, ...scene.steps].join('。')}
        </p>
      )}
      {image && (
        <a className="link small" href={image} download={'scene-' + (index + 1) + '.png'}>
          {t('下载本章画面')}
        </a>
      )}
    </div>
  )
}

export function ChapterPlayer({ video }: { video: VideoInfo }) {
  const ref = useRef<HTMLVideoElement>(null)
  return (
    <div className="stack-sm">
      <video
        controls
        className="full"
        style={{ maxHeight: 420 }}
        playsInline
        ref={ref}
        preload="metadata"
        src={'/api/videos/' + video.id + '/video.mp4'}
      />
      {video.chapterStarts && (
        <div className="actions">
          {video.chapters.map((label, i) => (
            <Button
              size="sm"
              key={i}
              onClick={() => {
                if (ref.current) ref.current.currentTime = video.chapterStarts![i]
              }}
            >
              {Math.floor(video.chapterStarts![i])}s · {label}
            </Button>
          ))}
        </div>
      )}
    </div>
  )
}
