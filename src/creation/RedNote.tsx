import { useEffect, useRef, useState } from 'react'
import { ArrowDown, ArrowUp, Download, Plus, Sparkles } from 'lucide-react'
import type { Draft } from '../../shared/types'
import { authorOf } from '../../shared/creator'
import { reorder } from '../../shared/thread'
import {
  localNote,
  noteCount,
  noteText,
  noteProject,
  noteSource,
  type NoteCopy,
  type NoteProject,
  type NoteSlide,
} from '../../shared/rednote'
import { useWorkspace } from '../editorState'
import { useApp, useJob, t, request, download } from '../core'
import { Input, Select, Textarea, Button, Box, CopyButton } from '../components/ui'
import { WriterSelect } from '../components/WriterSelect'
import { themes } from '../tools/markdown'
import { bitmap, savePages } from '../tools/export'
import { imageUrl } from './MediaShelf'

export function RedNote({ draft: d }: { draft: Draft }) {
  const { w } = useApp()
  const [note, set] = useWorkspace<NoteProject>(
    'edition.' + w.me.id + '.' + d.id + '.rednote',
    noteProject(localNote(d), d.updated, themes[0][0]),
  )
  const [previous, remember] = useState<NoteProject>()
  const [index, go] = useState(0)
  const [scale, resize] = useState(1)
  const [progress, status] = useState('')
  const { run, busy, error } = useJob()
  const frame = useRef<HTMLDivElement>(null)
  const track = useRef<HTMLDivElement>(null)
  const author = authorOf(w)
  const [, bg, ink, accent, soft, font] = themes.find((v) => v[0] === note.theme) || themes[0]
  const images = [...new Set(d.parts?.flatMap((part) => part.images))]
  const copy = noteText(note.body, note.topics)
  const copyLength = noteCount(copy)
  const full = note.title.trim() + '\n\n' + copy
  const file = note.title.replace(/[<>/:"|?*\x00-\x1F\\]/g, '').trim() || '小红书笔记'
  const count = note.slides.length + 1
  const current = note.slides[index - 1]
  const maxed = note.slides.length >= 8
  const missing = note.slides.some((s) =>
    'image' in s ? !w.media?.some((m) => m.id === s.image) : !s.heading.trim() || !s.text.trim(),
  )
  const valid =
    noteCount(note.title.trim()) <= 20 &&
    copyLength <= 1000 &&
    !!note.title.trim() &&
    !!note.body.trim() &&
    !missing
  useEffect(() => {
    const observer = new ResizeObserver(([e]) => resize(Math.min(e.contentRect.width / 540, 1)))
    observer.observe(frame.current!)
    return () => observer.disconnect()
  }, [])
  const patch = (value: Partial<NoteProject>) => set((prev) => ({ ...prev, ...value }))
  const update = (slide: NoteSlide) =>
    patch({ slides: note.slides.map((s, i) => (i === index - 1 ? slide : s)) })
  const add = (s: NoteSlide) => {
    patch({ slides: [...note.slides, s] })
    go(count)
  }
  function shift(delta: number) {
    patch({ slides: reorder(note.slides, index - 1, index - 1 + delta) })
    go(index + delta)
  }
  function regenerate(ai: boolean) {
    void run(async () => {
      const next = ai
        ? await request<NoteCopy>('editorial/rednote', { id: d.id, expected: d.updated })
        : localNote(d)
      remember(note)
      set(noteProject(next, d.updated, note.theme))
      go(0)
    })
  }
  async function page(i: number) {
    const el = track.current?.children[i] as HTMLElement | undefined
    if (!el) throw Error('等待预览加载')
    const area = el.querySelector<HTMLElement>('.rednote-content')
    if (el.scrollHeight > el.clientHeight + 1 || (area && area.scrollHeight > area.clientHeight + 1)) {
      go(i)
      throw Error('这张卡片文字过长，请精简后再导出。')
    }
    return bitmap(el, 1080, 1440)
  }
  function bundle() {
    void run(async () => {
      try {
        await savePages(file, 'PNG', count, page, status, { 'note.txt': new TextEncoder().encode(full) })
      } finally {
        status('')
      }
    })
  }
  return (
    <div className="studio-grid rednote">
      <Box title="小红书笔记" sub="本地摘取原文，可自由修改。文案和图卡单独保存在当前工作区。">
        <fieldset className="stack" disabled={busy}>
          {note.sourceVersion !== d.updated && (
            <p className="warn">{t('来源稿件已更新，你编辑的笔记仍保留。可重新摘取或继续修改。')}</p>
          )}
          <details className="growth-expand">
            <summary>{t('查看原稿')}</summary>
            <p className="pre extract-lines">{noteSource(d)}</p>
          </details>
          <label className="field">
            <span className={noteCount(note.title.trim()) > 20 ? 'bad' : ''}>
              {t('标题')} · {noteCount(note.title.trim())} / 20
            </span>
            <Input maxLength={180} value={note.title} onChange={(e) => patch({ title: e.target.value })} />
          </label>
          <label className="field">
            <span className={copyLength > 1000 ? 'bad' : ''}>
              {t('正文与话题')} · {copyLength} / 1,000
            </span>
            <Textarea
              variant="editor"
              rows={7}
              aria-invalid={copyLength > 1000}
              maxLength={30000}
              value={note.body}
              onChange={(e) => patch({ body: e.target.value })}
            />
          </label>
          <label className="field">
            {t('话题标签')}
            <Input
              maxLength={500}
              value={note.topics}
              onChange={(e) => patch({ topics: e.target.value })}
              placeholder={t('用空格或逗号分隔')}
            />
          </label>
          <label className="field">
            {t('视觉主题')}
            <Select value={note.theme} onChange={(e) => patch({ theme: e.target.value })}>
              {themes.map(([v]) => (
                <option key={v} value={v}>
                  {t(v)}
                </option>
              ))}
            </Select>
          </label>
          <div className="actions">
            <Button size="sm" onClick={() => regenerate(false)}>
              重新摘取原文
            </Button>
            <Button size="sm" onClick={() => regenerate(true)}>
              <Sparkles />
              {t('AI 生成笔记与图卡')}
            </Button>
            {previous && (
              <Button
                size="sm"
                onClick={() => {
                  set(previous)
                  remember(undefined)
                  go(0)
                }}
              >
                撤回重新生成
              </Button>
            )}
          </div>
          <WriterSelect />
          <small className="muted">
            {t('重新生成会替换当前笔记和图卡。AI 只接收原文、核对资料和已启用的写作偏好。')}
          </small>
          <div className="actions">
            <CopyButton value={note.title} label="复制标题" />
            <CopyButton value={copy} label="复制正文与话题" />
            <Button tone="primary" busy={busy} disabled={!valid} onClick={bundle}>
              <Download />
              {t('下载图文包')}
            </Button>
          </div>
          <small className={valid ? 'muted' : 'warn'}>
            {t(
              valid
                ? 'ZIP 含文案和按顺序编号的 3:4 图片，不会自动发布。'
                : '请检查标题、正文长度、空图卡和缺失的配图。',
            )}
          </small>
          {progress && <small>{progress}</small>}
          {error && <p className="bad">{error}</p>}
        </fieldset>
      </Box>
      <Box
        title="封面与要点卡"
        extra={
          <span>
            {index + 1} / {count}
          </span>
        }
      >
        <fieldset disabled={busy} className="stack">
          <div className="rednote-pages line wrap">
            {Array.from({ length: count }, (_, i) => (
              <button key={i} aria-pressed={index === i} onClick={() => go(i)}>
                {i === 0 ? t('封面') : i + 1}
              </button>
            ))}
            <Button size="sm" disabled={maxed} onClick={() => add({ heading: '', text: '' })}>
              <Plus />
              {t('要点卡')}
            </Button>
            {!!images.length && (
              <Select
                disabled={maxed}
                aria-label={t('追加原稿配图')}
                value=""
                onChange={(e) => {
                  if (e.target.value) add({ image: e.target.value })
                }}
              >
                <option value="">{t('追加原稿配图')}</option>
                {images.map((id) => (
                  <option value={id} key={id}>
                    {w.media?.find((m) => m.id === id)?.name || t('配图')}
                  </option>
                ))}
              </Select>
            )}
          </div>
          {current && (
            <>
              {'heading' in current && (
                <div className="stack-sm">
                  <Input
                    value={current.heading}
                    maxLength={64}
                    aria-label={t('要点标题')}
                    placeholder={t('要点标题')}
                    onChange={(e) => update({ ...current, heading: e.target.value })}
                  />
                  <Textarea
                    rows={3}
                    maxLength={400}
                    value={current.text}
                    aria-label={t('要点内容')}
                    placeholder={t('要点内容')}
                    onChange={(e) => update({ ...current, text: e.target.value })}
                  />
                </div>
              )}
              <div className="actions">
                <Button size="sm" disabled={index <= 1} onClick={() => shift(-1)}>
                  <ArrowUp />
                  {t('前移')}
                </Button>
                <Button size="sm" disabled={index >= count - 1} onClick={() => shift(1)}>
                  <ArrowDown />
                  {t('后移')}
                </Button>
                <Button
                  size="sm"
                  tone="ghost"
                  onClick={() => {
                    patch({ slides: note.slides.filter((_, i) => i !== index - 1) })
                    go(Math.min(index, count - 2))
                  }}
                >
                  移除本页
                </Button>
              </div>
            </>
          )}
          <div ref={frame} className="rednote-frame" style={{ height: scale * 720 }}>
            <div
              ref={track}
              className="rednote-track"
              style={{ transform: 'scale(' + scale + ') translateX(-' + index * 540 + 'px)' }}
            >
              {[null, ...note.slides].map((s, i) => (
                <div
                  key={i}
                  aria-hidden={i !== index}
                  className="rednote-page"
                  style={{ background: bg, color: ink, fontFamily: font }}
                >
                  {s && 'image' in s ? (
                    <img src={imageUrl(s.image)} alt={t('配图')} />
                  ) : (
                    <>
                      <div className="rednote-meta" style={{ color: accent }}>
                        <b>{author ? '@' + author : 'NOTES'}</b>
                        <span>
                          {String(i + 1).padStart(2, '0')} / {String(count).padStart(2, '0')}
                        </span>
                      </div>
                      <div className="rednote-content">
                        {s ? (
                          <>
                            <strong style={{ color: accent }}>{String(i).padStart(2, '0')}</strong>
                            <h3>{s.heading}</h3>
                            <p style={{ fontSize: noteCount(s.text) > 100 ? 21 : 25 }}>{s.text}</p>
                          </>
                        ) : (
                          <>
                            <i style={{ background: accent }} />
                            <h2 style={{ fontSize: noteCount(note.title) > 12 ? 62 : 78 }}>{note.title}</h2>
                          </>
                        )}
                      </div>
                      <div className="rednote-rule" style={{ background: soft }}>
                        <div style={{ background: accent, width: ((i + 1) / count) * 100 + '%' }} />
                      </div>
                    </>
                  )}
                </div>
              ))}
            </div>
          </div>
          <Button
            size="sm"
            disabled={!valid}
            onClick={() =>
              run(async () => download((await page(index)).blob, file + '-' + (index + 1) + '.png'))
            }
          >
            下载当前图片
          </Button>
        </fieldset>
      </Box>
    </div>
  )
}
