import { useState, useRef, useMemo, useEffect, useLayoutEffect, type ReactNode } from 'react'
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
} from 'lucide-react'
import { postLength } from '../../shared/thread'
import { lang, t } from '../core'
import { Button } from '../components/ui'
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
  save: () => void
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
  status,
  save,
  canSave,
  saving,
  error,
  editing,
  focusOnOpen,
}: Props) {
  const [preview, show] = useState(false)
  const [focus, immerse] = useState(false)
  const [formatEdit, remember] = useState<{ before: string; after: string }>()
  const input = useRef<HTMLTextAreaElement>(null)
  const heading = useRef<HTMLTextAreaElement>(null)
  const returnTo = useRef(0)
  const article = title !== undefined
  const bodyLanguage =
    lang === 'en' && /\p{Script=Han}/u.test(text) && !/[ぁ-ヿ]/u.test(text) ? 'zh' : undefined
  const html = useMemo(
    () => (preview && article ? manuscriptHTML(text, title) : ''),
    [preview, article, text, title],
  )
  const count = useMemo(
    () => (article ? Array.from(text.replace(/\s/g, '')).length : postLength(text)),
    [article, text],
  )
  useLayoutEffect(() => {
    const body = input.current
    if (preview || !body || CSS.supports('field-sizing', 'content')) return
    function fit() {
      for (const el of [heading.current, input.current])
        if (el) {
          el.style.height = 'auto'
          el.style.height = el.scrollHeight + 2 + 'px'
        }
    }
    fit()
    let width = body.clientWidth
    const observer = new ResizeObserver(() => {
      if (width !== body.clientWidth) {
        width = body.clientWidth
        fit()
      }
    })
    observer.observe(body)
    document.fonts.ready.then(fit)
    return () => observer.disconnect()
  }, [preview, title, text, focus])
  useEffect(() => {
    if (!focus) return
    const leave = (e: KeyboardEvent) => {
      if (
        e.key === 'Escape' &&
        !e.defaultPrevented &&
        !e.isComposing &&
        !document.querySelector('dialog[open]')
      ) {
        immerse(false)
        requestAnimationFrame(() => window.scrollTo(0, returnTo.current))
      }
    }
    document.addEventListener('keydown', leave)
    return () => document.removeEventListener('keydown', leave)
  }, [focus])
  function toggle() {
    if (!focus) returnTo.current = window.scrollY
    immerse(!focus)
    requestAnimationFrame(() => {
      const field = input.current
      const scroll = focus ? returnTo.current : Math.max(0, returnTo.current - 220)
      window.scrollTo(0, scroll)
      if (!preview) field?.focus({ preventScroll: true })
    })
  }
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
          if (!e.repeat && canSave && !saving) save()
        }
      }}
    >
      <div className="between sheet-head">
        {format}
        <div className="line sheet-controls">
          {focus && <ThemeButton />}
          {!focus && controls}
          <Button
            tone="ghost"
            title={t(preview ? '编辑' : '预览')}
            aria-label={t(preview ? '编辑' : '预览')}
            aria-pressed={preview}
            onClick={() => {
              show(!preview)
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
            onClick={toggle}
          >
            {focus ? <Minimize2 /> : <Maximize2 />}
            <span>{t(focus ? '退出专注' : '专注')}</span>
          </Button>
        </div>
      </div>
      {!preview && (
        <div className="sheet-tools actions">
          {article && !focus && (
            <ArticleTools
              title={title}
              body={text}
              input={() => input.current}
              change={(next) => {
                remember({ before: text, after: next })
                change(next)
              }}
              toolbarOnly
            />
          )}
          {article && !focus && formatEdit?.after === text && (
            <Button
              tone="ghost"
              size="sm"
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
          {reference && (
            <Button
              tone="light"
              className="peek"
              size="sm"
              onClick={reference}
              title={t('参考')}
              aria-label={t('参考')}
            >
              <NotebookPen />
              <span>{t('参考')}</span>
            </Button>
          )}
        </div>
      )}
      <div className="sheet" hidden={preview}>
        {article && (
          <textarea
            aria-label={t('长文标题')}
            ref={heading}
            rows={1}
            className="sheet-title"
            value={title}
            maxLength={160}
            placeholder={t('给这一篇起个名字')}
            onChange={(e) => rename(e.target.value.replace(/\n/g, ''))}
          />
        )}
        <textarea
          className="sheet-copy"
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
        <div className="sheet sheet-preview" lang={bodyLanguage}>
          {article && html ? (
            <div dangerouslySetInnerHTML={{ __html: html }} />
          ) : (
            <p className="pre">{text || t('尚无正文')}</p>
          )}
        </div>
      )}
      <div className="between status-line small muted">
        <span className={!article && count > 280 ? 'warn' : 'nums'}>
          {count}
          {article ? ' ' + t('字') : ' / 280'}
        </span>
        {status && (
          <span role="status" className={'line gap4' + (status === '待重试' ? ' bad' : '')}>
            {status === '新稿' ? null : status === '已存入草稿箱' ? (
              <Check size={15} />
            ) : status === '待重试' ? (
              <CloudOff size={15} />
            ) : (
              <Clock3 size={15} />
            )}
            {t(status)}
          </span>
        )}
      </div>
      {article && !title.trim() && (
        <small className="muted sheet-error">{t('手写长文请填写标题，AI 起草时可留空。')}</small>
      )}
      {error && (
        <div className="bad sheet-error" role="alert">
          {error}
        </div>
      )}
      <div className="between sheet-actions">
        {actions}
        <Button
          tone="primary"
          size="big"
          aria-keyshortcuts="Meta+Enter Control+Enter Meta+S Control+S"
          disabled={!canSave}
          busy={saving}
          onClick={save}
        >
          {t(editing ? '保存修改' : '保存草稿')}
          <kbd aria-hidden="true">⌘ ↵</kbd>
        </Button>
      </div>
    </section>
  )
}
