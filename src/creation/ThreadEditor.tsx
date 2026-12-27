import { useState, useEffect } from 'react'
import { ArrowDown, ArrowUp, Plus, Scissors, Trash2, Image, GripVertical, Film } from 'lucide-react'
import type { Draft } from '../../shared/types'
import { authorOf } from '../../shared/creator'
import {
  asSections,
  continuity,
  bodyOf,
  openingAdvice,
  perPost,
  postLength,
  reorder,
  splitSections,
  threadIssues,
} from '../../shared/thread'
import type { Section } from '../../shared/thread'
import { useApp, t, intent, useJob, request } from '../core'
import { Input, Textarea, Button, CopyButton, Modal, Tag, Avatar } from '../components/ui'
import { PreviewVideo, Footage } from './Footage'
import { Images, MediaShelf } from './MediaShelf'

const linkText = (text: string) =>
  text.split(/(https?:\/\/[^\s，。！？]+|[@#][\p{L}\p{N}_]+)/gu).map((s, i) =>
    i % 2 ? (
      <span key={i} className="post-entity">
        {s}
      </span>
    ) : (
      s
    ),
  )

export function ThreadEditor({ draft, close }: { draft: Draft; close: () => void }) {
  const { w, toast, reload } = useApp()
  const [parts, set] = useState(asSections(draft))
  const [quote, cite] = useState(draft.quote || '')
  const [media, attach] = useState<number | null>(null)
  const [importing, setImporting] = useState(false)
  const [showFilm, film] = useState(false)
  const [drag, pick] = useState(-1)
  const [discard, ask] = useState(false)
  const { busy, error, run } = useJob()
  const blocked = busy || importing
  const author = authorOf(w)
  const [preview, show] = useState<{ handle: string; text: string } | null>(null)
  useEffect(() => {
    show(null)
    if (!quote.trim()) return
    let live = true
    const timer = setTimeout(() => {
      void request<{ handle: string; text: string } | null>('quote-preview', { quote })
        .then((row) => {
          if (live) show(row)
        })
        .catch(() => {
          if (live) show(null)
        })
    }, 180)
    return () => {
      live = false
      clearTimeout(timer)
    }
  }, [quote])
  const issues = [...threadIssues(parts), ...continuity(parts)]
  const dirty = quote !== (draft.quote || '') || JSON.stringify(parts) !== JSON.stringify(asSections(draft))
  const canSave = dirty && !blocked && parts.every((s) => s.text.trim())
  const change = (next: Section[]) => {
    if (next.length > 50) return toast('一次最多保存 50 条，请分批编辑')
    set(next)
    attach(null)
    ask(false)
  }
  const update = (i: number, fields: Partial<Section>) =>
    set((prev) => prev.map((s, j) => (i === j ? { ...s, ...fields } : s)))
  const reindex = (i: number, j: number) => change(reorder(parts, i, j))
  const save = () =>
    run(async () => {
      await request('action/draft', { id: draft.id, expected: draft.updated, parts, quote })
      await reload()
      toast('已保存串推和配图')
      close()
    })
  return (
    <Modal
      wide
      title="串推编辑器"
      close={() => {
        if (!dirty) return close()
        ask(true)
        document.querySelector('dialog.thread-modal')?.scrollTo(0, 0)
      }}
      className="thread-modal"
    >
      <div className="stack">
        {discard && (
          <div className="inset actions">
            <b>{t('还有未保存的修改')}</b>
            <Button onClick={() => ask(false)}>继续编辑</Button>
            <Button tone="danger" onClick={close}>
              放弃修改
            </Button>
          </div>
        )}
        <div className="between">
          <div className="actions">
            <Button size="sm" disabled={blocked} onClick={() => change(splitSections(parts))}>
              <Scissors />
              {t('按 280 自动拆分')}
            </Button>
            <Button
              size="sm"
              disabled={blocked}
              onClick={() => change([...parts, { text: '', images: [] }])}
            >
              <Plus />
              {t('增加一条')}
            </Button>
            <CopyButton label="复制整串" value={bodyOf(parts)} />
          </div>
          <Button tone="primary" disabled={!canSave} busy={busy} onClick={save}>
            保存串推
          </Button>
        </div>
        <label className="field">
          {t('首条引用（选填）')}
          <Input
            value={quote}
            readOnly={busy}
            maxLength={500}
            placeholder="https://x.com/username/status/…"
            onChange={(e) => cite(e.target.value)}
          />
        </label>
        <div className="thread-compose">
          <div className="stack-sm">
            {parts.map((s, i) => {
              const n = postLength(s.text)
              return (
                <section
                  key={i}
                  className="inset stack-xs"
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault()
                    if (!blocked && drag >= 0) reindex(drag, i)
                    pick(-1)
                  }}
                >
                  <div className="between">
                    <div className="line">
                      <span
                        draggable={!blocked}
                        className="grab line"
                        onDragStart={(e) => {
                          pick(i)
                          e.dataTransfer.setData('text/plain', String(i))
                        }}
                        onDragEnd={() => pick(-1)}
                      >
                        <GripVertical size={16} />
                        {i + 1}/{parts.length}
                      </span>
                      <small className={n > perPost ? 'bad' : 'muted'}>
                        {n} / {perPost}
                      </small>
                    </div>
                    <div className="line">
                      <button
                        type="button"
                        className="icon"
                        aria-label={t('上移')}
                        disabled={blocked || !i}
                        onClick={() => reindex(i, i - 1)}
                      >
                        <ArrowUp />
                      </button>
                      <button
                        type="button"
                        className="icon"
                        aria-label={t('下移')}
                        disabled={blocked || i === parts.length - 1}
                        onClick={() => reindex(i, i + 1)}
                      >
                        <ArrowDown />
                      </button>
                      <button
                        type="button"
                        className="icon"
                        aria-label={t('删除这段')}
                        disabled={blocked || parts.length === 1}
                        onClick={() => change(parts.filter((_, j) => i !== j))}
                      >
                        <Trash2 />
                      </button>
                    </div>
                  </div>
                  <Textarea
                    aria-label={t('第') + (i + 1) + t('条正文')}
                    value={s.text}
                    aria-invalid={n > perPost}
                    readOnly={busy}
                    rows={4}
                    maxLength={30000}
                    onChange={(e) => update(i, { text: e.target.value })}
                  />
                  <div className="actions">
                    <Button
                      size="sm"
                      disabled={blocked || !!s.video}
                      onClick={() => {
                        film(false)
                        attach(media === i && !showFilm ? null : i)
                      }}
                    >
                      <Image />
                      {t('配图')} {s.images.length}
                    </Button>
                    <Button
                      size="sm"
                      disabled={blocked || !!s.images.length}
                      onClick={() => {
                        film(true)
                        attach(media === i && showFilm ? null : i)
                      }}
                    >
                      <Film />
                      {t('视频')} {s.video ? 1 : 0}
                    </Button>
                    <CopyButton value={s.text} label="复制这条" />
                  </div>
                  {media === i && (
                    <div className="stack" inert={busy}>
                      {showFilm ? (
                        <Footage
                          id={s.video}
                          disabled={!!s.images.length}
                          select={(video) => update(i, { video })}
                        />
                      ) : (
                        <MediaShelf
                          value={s.images}
                          onImport={setImporting}
                          onChange={(images) => update(i, { images })}
                        />
                      )}
                    </div>
                  )}
                </section>
              )
            })}
            <Button disabled={blocked} onClick={() => change([...parts, { text: '', images: [] }])}>
              在末尾继续写
            </Button>
          </div>
          <aside className="box box-pad stack-sm">
            <div className="between">
              <b>𝕏 · {t('预览')}</b>
              <Tag>{t('标准长度')}</Tag>
            </div>
            <p className="small muted">{t(openingAdvice(parts))}</p>
            {!!issues.length && (
              <ul className="warn small">
                {issues.map((x) => (
                  <li key={x}>{x}</li>
                ))}
              </ul>
            )}
            {parts.map((s, i) => (
              <article className="thread-preview" key={i}>
                <Avatar name={w.me.name} src={w.me.avatar} size={34} />
                <div className="stack-xs">
                  <div className="line wrap">
                    <b>{author || w.me.name}</b>
                    {author && <span className="muted">@{author}</span>}
                  </div>
                  <p className="pre">{linkText(s.text || '…')}</p>
                  <Images ids={s.images} download />
                  {s.video && <PreviewVideo id={s.video} />}
                  {!i && quote && (
                    <div className="inset small pre">
                      {preview
                        ? '@' + preview.handle + '\n' + preview.text
                        : quote + ' · ' + t('尚无匹配的本地原帖')}
                    </div>
                  )}
                </div>
              </article>
            ))}
            <small className="muted">
              {t('手动发布时，逐条复制到 X 的同一串推中。点图片可下载，引用和图片需在 X 核对。')}
            </small>
            {!dirty && (
              <a
                href={intent(parts[0].text + (quote ? '\n' + quote : ''))}
                target="_blank"
                rel="noreferrer"
                className="btn sm"
              >
                {t('打开 X 首条撰写框')}
              </a>
            )}
          </aside>
        </div>
        <div className="actions end">
          {error && <span className="bad">{error}</span>}
          <Button tone="primary" busy={busy} disabled={!canSave} onClick={save}>
            保存串推
          </Button>
        </div>
      </div>
    </Modal>
  )
}
