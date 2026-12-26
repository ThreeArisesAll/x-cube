import { useEffect, useRef, useState } from 'react'
import { Mic, Square } from 'lucide-react'
import { Button } from '../components/ui'
import { checkSession, download, t, useApp, useJob } from '../core'

export function AudioNotes({
  append,
  remaining,
  pause,
}: {
  append: (text: string, title: string) => void
  remaining: number
  pause: (v: boolean) => void
}) {
  const { w } = useApp()
  const { run, busy, error } = useJob()
  const [language, choose] = useState('zh')
  const [file, load] = useState<File>()
  const [recording, record] = useState(false)
  const [transcript, edit] = useState<string>()
  const recorder = useRef<MediaRecorder | null>(null)
  const pending = useRef<AbortController | null>(null)
  const mounted = useRef(false)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      pending.current?.abort()
      recorder.current?.stream.getTracks().forEach((track) => track.stop())
    }
  }, [])
  useEffect(() => {
    pause(recording || busy)
    return () => pause(false)
  }, [recording, busy, pause])
  function open(file: File) {
    if (file.size > 64 * 1024 * 1024 || !file.size) throw Error('请选择 64 MB 以内的录音')
    edit(undefined)
    load(file)
  }
  const start = () =>
    run(async () => {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      const stop = () => stream.getTracks().forEach((track) => track.stop())
      if (!mounted.current) return stop()
      try {
        const mic = new MediaRecorder(stream)
        const chunks: Blob[] = []
        let size = 0
        const timer = setTimeout(() => {
          if (mic.state === 'recording') mic.stop()
        }, 1799 * 1000)
        mic.ondataavailable = (e) => {
          size += e.data.size
          chunks.push(e.data)
          if (size > 62 * 1024 * 1024 && mic.state === 'recording') mic.stop()
        }
        mic.onstop = () => {
          clearTimeout(timer)
          stop()
          if (!mounted.current) return
          record(false)
          const ext = mic.mimeType.includes('mp4') ? 'm4a' : mic.mimeType.includes('ogg') ? 'ogg' : 'webm'
          const name =
            t('口述记录') + '-' + new Date().toISOString().slice(0, 19).replaceAll(':', '-') + '.' + ext
          void run(async () => open(new File(chunks, name, { type: mic.mimeType })))
        }
        recorder.current = mic
        mic.start(1000)
        record(true)
      } catch (e) {
        stop()
        throw e
      }
    })
  const transcribe = () =>
    run(async () => {
      if (!file) return
      pending.current = new AbortController()
      const response = await fetch('/api/transcribe?language=' + language, {
        method: 'POST',
        headers: { 'Content-Type': 'application/octet-stream', 'X-Workspace': w.me.id },
        body: file,
        signal: pending.current.signal,
      })
      checkSession(response.status)
      const result = await response.json()
      if (!response.ok) throw Error(result.error || '本地转写失败')
      edit(result.text)
    })
  return (
    <details className="inset">
      <summary>
        {t('录音与本地转写')}
        {recording && <b className="bad"> · {t('录音中')}</b>}
      </summary>
      {w.providers.transcription ? (
        <div className="stack-sm mt">
          <small className="muted">
            {t('音频仅在本机处理，最长 30 分钟、64 MB。转写不区分发言人，请核对后再追加。')}
          </small>
          <div className="line wrap">
            {typeof MediaRecorder !== 'undefined' &&
              (recording ? (
                <Button size="sm" tone="danger" onClick={() => recorder.current?.stop()}>
                  <Square />
                  {t('结束录音')}
                </Button>
              ) : (
                <Button disabled={busy} size="sm" onClick={start}>
                  <Mic />
                  {t('开始录音')}
                </Button>
              ))}
            <label className="btn sm file-add">
              {t('选择录音')}
              <input
                disabled={busy || recording}
                type="file"
                accept=".wav,.m4a,.mp3,.ogg,.flac,.webm"
                onChange={(e) => {
                  const source = e.target.files?.[0]
                  e.target.value = ''
                  if (source) void run(async () => open(source))
                }}
              />
            </label>
          </div>
          {file && !recording && (
            <>
              <div className="between small">
                <span>{file.name}</span>
                <button className="link" onClick={() => download(file, file.name)}>
                  {t('下载录音')}
                </button>
              </div>
              <div className="line wrap">
                <select
                  className="audio-lang"
                  disabled={busy}
                  aria-label={t('录音语言')}
                  value={language}
                  onChange={(e) => choose(e.target.value)}
                >
                  <option value="zh">{t('中文')}</option>
                  <option value="en">English</option>
                  <option value="auto">{t('自动识别')}</option>
                </select>
                <Button size="sm" busy={busy} onClick={transcribe}>
                  {t(busy ? '本地转写中…' : '本地转写')}
                </Button>
                {busy && (
                  <Button size="sm" onClick={() => pending.current?.abort()}>
                    取消
                  </Button>
                )}
              </div>
              {transcript !== undefined && (
                <div className="stack-sm">
                  <label className="field">
                    {t('核对转写结果')}
                    <textarea
                      disabled={busy}
                      value={transcript}
                      rows={4}
                      onChange={(e) => edit(e.target.value)}
                    />
                  </label>
                  {transcript.trim().length > remaining && (
                    <small className="warn">{t('追加后超过字数限制，请精简转写结果。')}</small>
                  )}
                  <Button
                    disabled={busy || !transcript.trim() || transcript.trim().length > remaining}
                    onClick={() => {
                      append(transcript.trim(), file.name.replace(/\.[^.]+$/, '').slice(0, 180))
                      edit(undefined)
                      load(undefined)
                    }}
                  >
                    追加到笔记
                  </Button>
                </div>
              )}
            </>
          )}
          {error && <p className="bad">{error}</p>}
        </div>
      ) : (
        <p className="muted small mt">{t('未配置本地 Whisper。可先导入逐字稿，安装步骤见 README。')}</p>
      )}
    </details>
  )
}
