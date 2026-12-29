import { useEffect, useState } from 'react'
import { Sparkles } from 'lucide-react'
import { Button } from '../components/ui'
import { request, t, useApp } from '../core'

type Preview = {
  previewVersion: string
  inputs: {
    voice: string[]
    reference?: { text: string; structure?: string }
    examples?: { text: string; url: string }[]
    knowledge?: string
    identity?: Record<string, string>
    details?: string
    style?: string
    length?: string
    goal?: string
  }
}

export function WritingPreview({
  data,
  busy,
  disabled,
  send,
}: {
  data: object
  busy: boolean
  disabled: boolean
  send: (previewVersion: string) => void
}) {
  const { w } = useApp()
  const body = disabled ? '' : JSON.stringify(data)
  const [result, set] = useState<{ key: string; preview?: Preview; error?: string }>()
  const [attempt, refresh] = useState(0)
  const key = body + w.me.id + w.prefs.writer + attempt
  useEffect(() => {
    if (!body) return
    let live = true
    const delay = setTimeout(() => {
      request<Preview>('writing-preview', JSON.parse(body))
        .then((preview) => {
          if (live) set({ key, preview })
        })
        .catch((e) => {
          if (live) set({ key, error: e.message })
        })
    }, 180)
    return () => {
      live = false
      clearTimeout(delay)
    }
  }, [key, body])
  const active = result?.key === key ? result : undefined
  const { preview, error } = active || {}
  const info = preview?.inputs
  const profile = Object.values(info?.identity || {})
    .filter(Boolean)
    .join('\n')
  const examples = info?.examples || []
  return (
    <>
      {info ? (
        <div className="preview-parts">
          <details>
            <summary>
              {t('参考帖')} · {examples.length + Number(!!info.reference)}
            </summary>
            {info.reference && (
              <p className="inset pre">
                {info.reference.structure} {info.reference.text}
              </p>
            )}
            {examples.map((row) => (
              <p className="inset pre" key={row.url}>
                {row.text}
                {'\n'}
                <a className="link" href={row.url} target="_blank" rel="noreferrer">
                  {row.url}
                </a>
              </p>
            ))}
          </details>
          <details>
            <summary>
              {t('本次引用')} · {info.knowledge?.length || 0} / 12,000
            </summary>
            <p className="inset pre">{info.knowledge || t('未选择知识。')}</p>
          </details>
          <details>
            <summary>
              {t('创作者档案')} · {t('文风样本')} {info.voice.length}
            </summary>
            {profile && <p className="inset pre">{profile}</p>}
            {info.voice.map((value, i) => (
              <p key={i} className="inset pre">
                {value}
              </p>
            ))}
            {!profile && !info.voice.length && <p className="muted small">{t('未提供文风样本。')}</p>}
          </details>
          <details>
            <summary>
              {t('写作要求')} · {t(info.style || '')}
            </summary>
            <p className="inset pre">
              {[info.goal, info.style, info.length, info.details].filter(Boolean).join('\n')}
            </p>
          </details>
        </div>
      ) : (
        !disabled && (
          <div className="between" role="status">
            {error ? (
              <>
                <span className="bad">{t(error)}</span>
                <Button onClick={() => refresh((n) => n + 1)}>重新加载</Button>
              </>
            ) : (
              t('正在本机核对发送内容…')
            )}
          </div>
        )
      )}
      <Button
        tone="primary"
        disabled={disabled || !preview}
        busy={busy}
        onClick={() => preview && send(preview.previewVersion)}
      >
        <Sparkles />
        {t('AI 起草 3 版')}
      </Button>
    </>
  )
}
