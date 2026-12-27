import { useId, useState, useRef, useMemo, useEffect, useLayoutEffect, type ReactNode } from 'react'
import {
  Check,
  Eye,
  Maximize2,
  Minimize2,
  PenLine,
  Undo2,
  NotebookPen,
  Clock3,
  CloudOff,
  LoaderCircle,
} from 'lucide-react'
import { postLength } from '../../shared/thread'
import { articleLength } from '../../shared/editorial'
import { lang, t } from '../core'
import { Textarea, Button } from '../components/ui'
import { ThemeButton } from '../components/Appearance'
import { ArticleTools } from './ArticleTools'
import { manuscriptHTML } from '../tools/markdown'
import './manuscript.css'

type Props = {
  text: string
  title?: string
  change: (text: string) => void
  rename: (title: string) => void
  format: ReactNode
  controls?: ReactNode
  reference?: () => void
  actions: ReactNode
  status?: string
  saveLabel?: string
  save: (source: 'button' | 'shortcut') => void
  canSave: boolean
  saving?: boolean
  error?: string
  editing?: boolean
  focusOnOpen?: boolean
}
export function Manuscript({
  text,
  title,
  change,
  rename,
  format,
  controls,
  reference,
  actions,
  status: saveStatus,
  saveLabel,
  save,
  canSave,
  saving,
  error,
  editing,
  focusOnOpen,
}: Props) {
  const [preview, show] = useState(false)
  const [focus, immerse] = useState(false)
  const [titleRequested, requestTitle] = useState(false)
  const titleHint = useId()
  const countHint = useId()
  const [formatEdit, remember] = useState<{ before: string; after: string }>()
  const toolbar = useRef<HTMLDivElement>(null)
  const sheet = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLTextAreaElement>(null)
  const heading = useRef<HTMLTextAreaElement>(null)
  const returnTo = useRef(0)
  const progress = useRef<number | null>(null)
  const article = title !== undefined
  const missingTitle = article && !title.trim()
  const readOnly = editing && saving
  const status = saving ? '正在保存…' : saveStatus
  const bodyLanguage =
    lang === 'en' && /\p{Script=Han}/u.test(text) && !/[ぁ-ヿ]/u.test(text) ? 'zh' : undefined
  const html = useMemo(
    () => (preview && article ? manuscriptHTML(text, title) : ''),
    [preview, article, text, title],
  )
  const count = useMemo(() => (article ? articleLength(text) : postLength(text)), [article, text])
  function readingPosition() {
    const { top, height } = sheet.current!.getBoundingClientRect()
    return { offset: toolbar.current!.offsetHeight - top, height }
  }
  function switchView(view: 'focus' | 'preview') {
    const { offset, height } = readingPosition()
    progress.current = offset > 0 && height ? offset / height : null
    if (view === 'focus') {
      if (!focus) returnTo.current = offset > 0 ? 0 : window.scrollY
      progress.current ??= 0
      immerse(!focus)
    } else show(!preview)
  }
  function focusMissingField() {
    show(false)
    requestTitle(missingTitle)
    requestAnimationFrame(() => {
      const field = missingTitle ? heading.current : input.current
      field?.focus({ preventScroll: true })
      field?.scrollIntoView({ block: 'center' })
    })
  }
  useLayoutEffect(() => {
    if (progress.current === null) return
    const { height, offset } = readingPosition()
    if (progress.current) window.scrollBy(0, height * progress.current - offset)
    else window.scrollTo(0, focus ? 0 : returnTo.current)
    progress.current = null
  }, [focus, preview])
  useEffect(() => {
    if (!focus) return
    const leave = (e: KeyboardEvent) => {
      if (
        e.key === 'Escape' &&
        !e.defaultPrevented &&
        !e.isComposing &&
        !document.querySelector('dialog[open]')
      ) {
        switchView('focus')
      }
    }
    document.addEventListener('keydown', leave)
    return () => document.removeEventListener('keydown', leave)
  }, [focus])
  return (
    <section
      className="manuscript box"
      data-focus={focus}
      aria-label={t('稿件编辑器')}
      onKeyDown={(e) => {
        if (
          !e.nativeEvent.isComposing &&
          e.currentTarget.contains(e.target as Node) &&
          (e.metaKey || e.ctrlKey) &&
          (e.key === 'Enter' || e.key.toLowerCase() === 's')
        ) {
          e.preventDefault()
          if (e.repeat || saving) return
          if (canSave) save('shortcut')
          else if (missingTitle || !text.trim()) focusMissingField()
        }
      }}
    >
      <div className="sheet-toolbar" ref={toolbar}>
        <div className="between sheet-head">
          {format}
          <div className="line sheet-controls">
            {reference && (
              <Button
                tone="light"
                className="peek"
                onClick={reference}
                title={t('写作参考')}
                aria-label={t('参考')}
                aria-haspopup="dialog"
              >
                <NotebookPen />
                <span>{t('参考')}</span>
              </Button>
            )}
            {focus && <ThemeButton />}
            {!focus && controls}
            <Button
              tone="ghost"
              title={t(preview ? '编辑' : '预览')}
              aria-label={t(preview ? '编辑' : '预览')}
              aria-pressed={preview}
              onClick={() => {
                switchView('preview')
                if (preview) requestAnimationFrame(() => input.current?.focus({ preventScroll: true }))
              }}
            >
              {preview ? <PenLine /> : <Eye />}
              <span>{t(preview ? '编辑' : '预览')}</span>
            </Button>
            <Button
              tone="ghost"
              title={t(focus ? '退出专注' : '专注写作')}
              aria-label={t(focus ? '退出专注' : '专注写作')}
              aria-pressed={focus}
              onClick={() => {
                switchView('focus')
                if (!preview) input.current?.focus({ preventScroll: true })
              }}
            >
              {focus ? <Minimize2 /> : <Maximize2 />}
              <span>{t(focus ? '退出专注' : '专注')}</span>
            </Button>
          </div>
        </div>
        {article && !focus && !preview && (
          <div className="sheet-tools actions">
            <ArticleTools
              title={title}
              body={text}
              disabled={readOnly}
              input={() => input.current}
              change={(next) => {
                remember({ before: text, after: next })
                change(next)
              }}
              toolbarOnly
            />
            {formatEdit?.after === text && (
              <Button
                tone="ghost"
                size="sm"
                disabled={readOnly}
                title={t('撤回格式修改')}
                aria-label={t('撤回格式修改')}
                onClick={() => {
                  change(formatEdit.before)
                  remember(undefined)
                  input.current?.focus()
                }}
              >
                <Undo2 />
              </Button>
            )}
          </div>
        )}
      </div>
      <div className="sheet" hidden={preview} ref={preview ? null : sheet}>
        {article && (
          <Textarea
            aria-label={t('长文标题')}
            ref={heading}
            aria-describedby={missingTitle ? titleHint : undefined}
            aria-invalid={missingTitle && titleRequested}
            variant="manuscript"
            rows={1}
            className="sheet-title"
            readOnly={readOnly}
            value={title}
            maxLength={160}
            placeholder={t(titleRequested ? '手写长文请填写标题' : '给这一篇起个名字')}
            onChange={(e) => {
              requestTitle(false)
              rename(e.target.value.replace(/\n/g, ''))
            }}
          />
        )}
        <Textarea
          variant="manuscript"
          className="sheet-copy"
          aria-invalid={!article && count > 280}
          aria-describedby={countHint}
          readOnly={readOnly}
          lang={bodyLanguage}
          autoFocus={editing || focusOnOpen}
          ref={input}
          aria-label={t('正文')}
          maxLength={30000}
          rows={5}
          value={text}
          placeholder={t('从你亲眼看到的一件事写起…')}
          onChange={(e) => {
            remember(undefined)
            change(e.target.value)
          }}
        />
      </div>
      {preview && (
        <div className="sheet sheet-preview" ref={sheet} lang={bodyLanguage}>
          {article && html ? (
            <div dangerouslySetInnerHTML={{ __html: html }} />
          ) : (
            <p className="pre">{text || t('尚无正文')}</p>
          )}
        </div>
      )}
      <div className="between status-line small muted">
        <span id={countHint} className={!article && count > 280 ? 'warn' : 'nums'}>
          {count}
          {article ? ' ' + t('字') : ' / 280'}
        </span>
        {status && (
          <span
            role="status"
            className={status === '待重试' ? 'bad' : status === '已存入草稿箱' ? 'good' : ''}
          >
            {saving || status === '正在暂存…' ? (
              <LoaderCircle size={15} className="spin" aria-hidden="true" />
            ) : status === '新稿' ? null : status === '已存入草稿箱' ? (
              <Check size={15} aria-hidden="true" />
            ) : status === '待重试' ? (
              <CloudOff size={15} aria-hidden="true" />
            ) : (
              <Clock3 size={15} aria-hidden="true" />
            )}
            {t(status)}
          </span>
        )}
      </div>
      {missingTitle && (
        <button type="button" className="link sheet-title-hint" id={titleHint} onClick={focusMissingField}>
          <PenLine size={15} />
          {t(editing ? '手写长文请填写标题' : '手写长文请填写标题，AI 起草时可留空。')}
        </button>
      )}
      {error && (
        <div className="bad sheet-error" role="alert">
          {t(error)}
        </div>
      )}
      <div className="between sheet-actions">
        {actions}
        <Button
          tone="primary"
          size="big"
          aria-keyshortcuts="Meta+Enter Control+Enter Meta+S Control+S"
          aria-describedby={missingTitle ? titleHint : undefined}
          disabled={saving || !canSave}
          aria-busy={saving}
          onClick={() => save('button')}
        >
          {t(saveLabel ?? (editing ? '保存修改' : '保存草稿'))}
          <kbd aria-hidden="true">⌘ ↵</kbd>
        </Button>
      </div>
    </section>
  )
}
