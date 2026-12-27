import { useState } from 'react'
import { ImagePlus, Trash2, X } from 'lucide-react'
import { Button } from '../components/ui'
import { useApp, useJob, request, t } from '../core'
import type { Media } from '../../shared/ideas'

export const imageUrl = (id: string) => '/api/studio-image/' + id
export function Images({ ids, download = false }: { ids: string[]; download?: boolean }) {
  const { w } = useApp()
  if (!ids.length) return null
  return (
    <div className="studio-images">
      {ids.map((id) => {
        const m = w.media?.find((m) => m.id === id)
        return (
          <a
            key={id}
            href={imageUrl(id)}
            target="_blank"
            rel="noreferrer"
            download={download ? m?.name : undefined}
            title={download ? t('下载图片') : m?.name}
          >
            <img src={imageUrl(id)} loading="lazy" alt={m?.name || t('配图')} />
          </a>
        )
      })}
    </div>
  )
}
async function add(file: File) {
  if (!['image/jpeg', 'image/png'].includes(file.type) || file.size > 4 * 1024 * 1024)
    throw Error('每张图片请用不超过 4 MB 的 JPEG 或 PNG')
  const image = await createImageBitmap(file)
  image.close()
  const data = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(Error('读取文件失败'))
    reader.readAsDataURL(file)
  })
  return (await request<{ result: Media }>('action/image', { name: file.name, data })).result.id
}
export function MediaShelf({
  value,
  onChange,
  onImport,
}: {
  value: string[]
  onChange: (v: string[]) => void
  onImport?: (pending: boolean) => void
}) {
  const { w, act, reload } = useApp()
  const { busy, run, error } = useJob()
  const [confirm, ask] = useState('')
  function receive(files: File[]) {
    if (!files.length || busy) return
    void run(async () => {
      if (value.length + files.length > 4) throw Error('最多选择四张图片')
      const ids = [...value]
      onImport?.(true)
      try {
        for (const file of files) ids.push(await add(file))
      } finally {
        if (ids.length > value.length) onChange(ids)
        onImport?.(false)
        await reload()
      }
    })
  }
  return (
    <div
      className="stack-xs media-drop"
      tabIndex={0}
      role="group"
      aria-label={t('本地配图')}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('Files')) e.preventDefault()
      }}
      onDrop={(e) => {
        e.preventDefault()
        receive(Array.from(e.dataTransfer.files))
      }}
      onPaste={(e) => {
        if (e.clipboardData.files.length) {
          e.preventDefault()
          receive(Array.from(e.clipboardData.files))
        }
      }}
    >
      <div className="between">
        <b role="status">
          {t('本地配图')} · {value.length}/4
        </b>
        <label className="btn sm file-add">
          <ImagePlus size={16} />
          {t(busy ? '正在导入' : '添加图片')}
          <input
            type="file"
            multiple
            accept="image/jpeg,image/png"
            disabled={busy || value.length >= 4}
            onChange={(e) => {
              const files = Array.from(e.target.files || [])
              e.target.value = ''
              receive(files)
            }}
          />
        </label>
      </div>
      {error && (
        <small className="bad" role="alert">
          {t(error)}
        </small>
      )}
      {!!w.media?.length && (
        <div className="image-choices">
          {w.media.map((m) => {
            const selected = value.includes(m.id)
            return (
              <div key={m.id}>
                <button
                  type="button"
                  disabled={busy || (!selected && value.length >= 4)}
                  aria-label={m.name}
                  aria-pressed={selected}
                  onClick={() => onChange(selected ? value.filter((id) => id !== m.id) : [...value, m.id])}
                >
                  <img loading="lazy" alt={m.name} src={imageUrl(m.id)} />
                  {selected ? <span className="image-order">{value.indexOf(m.id) + 1}</span> : null}
                </button>
                {!selected && (
                  <button
                    type="button"
                    className="small"
                    onClick={() => ask(confirm === m.id ? '' : m.id)}
                    aria-expanded={confirm === m.id}
                    aria-label={t('移除图片') + ' ' + m.name}
                  >
                    {confirm === m.id ? <X size={14} /> : <Trash2 size={14} />}
                  </button>
                )}
              </div>
            )
          })}
        </div>
      )}
      {confirm && (
        <div className="line wrap">
          <span>{w.media?.find((m) => m.id === confirm)?.name}</span>
          <Button
            size="sm"
            tone="danger"
            onClick={async () => {
              if (await act('image-delete', { id: confirm }, '已删除图片')) ask('')
            }}
          >
            从本地图库删除
          </Button>
          <Button size="sm" onClick={() => ask('')}>
            取消
          </Button>
        </div>
      )}
      <small className="muted">
        {t('可拖入或在此粘贴 JPEG、PNG。每张最多 4 MB，保存在本工作区，按选中顺序排列。')}
      </small>
    </div>
  )
}
