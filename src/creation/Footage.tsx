import { ArrowRight } from 'lucide-react'
import { useApp, t, useJob, A } from '../core'
import type { VideoInfo } from '../../shared/types'
import { Button } from '../components/ui'
export function PreviewVideo({ id }: { id: string }) {
  return (
    <video
      className="full"
      style={{ maxHeight: 320 }}
      playsInline
      controls
      preload="metadata"
      src={'/api/videos/' + id + '/video.mp4'}
    />
  )
}
export function Footage({
  id,
  select,
  disabled,
}: {
  id?: string
  select: (id?: string) => void
  disabled: boolean
}) {
  const { w, reload } = useApp()
  const { busy, error, run } = useJob()
  const files = w.videos.filter((v) => v.state === 'done')
  return (
    <div className="stack-xs">
      <label className="field">
        {t('本段视频')}
        <select
          disabled={disabled || busy}
          value={id || ''}
          onChange={(e) => select(e.target.value || undefined)}
        >
          <option value="">{t(disabled ? '如需视频，请先移除配图' : '无视频')}</option>
          {files.map((v) => (
            <option key={v.id} value={v.id}>
              {v.title} · {v.ratio} {v.bytes ? (v.bytes / 1048576).toFixed(1) + ' MB' : ''}
            </option>
          ))}
        </select>
      </label>
      <label className="field">
        {t('导入 MP4')}
        <input
          disabled={disabled || busy}
          type="file"
          accept="video/mp4,.mp4"
          onChange={(e) => {
            const file = e.target.files?.[0]
            if (!file) return
            e.target.value = ''
            void run(async () => {
              if (file.size > 128 * 1024 * 1024) throw Error('导入文件最大 128 MB')
              const res = await fetch('/api/videos/import', {
                method: 'POST',
                headers: { 'Content-Type': 'video/mp4', 'X-Workspace': w.me.id },
                body: file,
              })
              if (!res.ok) throw Error((await res.json().catch(() => null))?.error || '视频导入失败')
              const v: VideoInfo = await res.json()
              await reload()
              select(v.id)
            })
          }}
        />
      </label>
      <small>
        {t('每段可选一条 MP4 或最多四张图片。保存后关联的视频随稿保留，未关联的文件保留 24 小时。')}
      </small>
      {busy && <b>{t('正在导入')}</b>}
      {error && <small className="bad">{error}</small>}
      {id && (
        <div className="actions">
          <Button size="sm" onClick={() => select()}>
            解除关联
          </Button>
          <a className="link small" download href={'/api/videos/' + id + '/video.mp4?download=1'}>
            {t('下载 MP4')}
          </a>
        </div>
      )}
      <A className="link small" to="/tools/statechart-video">
        {t('查看短片工具')} <ArrowRight aria-hidden="true" size={15} />
      </A>
    </div>
  )
}
