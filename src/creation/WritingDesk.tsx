import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import {
  ArrowUpRight,
  ArrowLeft,
  BookOpen,
  Check,
  ChevronDown,
  ChevronUp,
  Ellipsis,
  History,
  ImagePlus,
  Link2,
  LockKeyhole,
  Maximize,
  Minimize,
  PanelLeftClose,
  PanelLeftOpen,
  PenLine,
  Redo2,
  RotateCcw,
  Save,
  SlidersHorizontal,
  Sparkles,
  Undo2,
} from 'lucide-react'
import type { Draft } from '../../shared/types'
import { postLength } from '../../shared/thread'
import { A, dateName, clock, t, useApp, useLocal, useTitle, message } from '../core'
import { useManuscriptStatus } from '../editorState'
import { Button, Modal, Segments } from '../components/ui'
import { MediaShelf } from './MediaShelf'
import { compareLines, editions, type Edition } from './comparison'
import { Manuscript, type ManuscriptHandle } from './Manuscript'
import { useParallel } from './useParallel'
import './writing.css'

type DeskProps = {
  storageKey: string
  title: string
  text: string
  change: (next: string) => void
  save: (select?: boolean) => void
  busy: boolean
  error: string
  back: string
  count: number
  sources: ReactNode
  requirements: ReactNode
  assist?: ReactNode
  more: ReactNode
  images: string[]
  attach?: (images: string[]) => void
  draft?: Draft
  dirty?: boolean
  blocked?: boolean
  restore?: (value: string) => void
  warning?: ReactNode
}
const names = {
  sources: '查看来源',
  requirements: '写作要求',
  appearance: '阅读排版',
  link: '插入链接',
  media: '配图',
  history: '版本记录',
  more: '更多操作',
  assist: 'AI 起草',
  restore: '恢复为新稿',
  counts: '字数统计',
}
type Mode = keyof typeof names

function editionName(item: Edition) {
  if (item.draft) return t(item.draft.mode)
  if (item.kind === 'saved') return t('上次保存')
  if (item.kind === 'first') return t('初稿')
  if (item.kind === 'previous') return t('上一稿')
  return message('前 {0} 稿', item.step!)
}

function Reading({ text, article }: { text: string; article: boolean }) {
  const len = useMemo(() => postLength(text), [text])
  return (
    <div className="stack">
      <div className="between">
        {t('正文字符')}
        <b>{Array.from(text).length}</b>
      </div>
      <div className="between">
        {t('非空段落')}
        <b>{text.split('\n').filter((s) => s.trim()).length}</b>
      </div>
      {!article && (
        <div className="between">
          {t('X 加权长度')}
          <b>{len} / 280</b>
        </div>
      )}
      {!article && len > 280 && (
        <p className="muted">{t('超过单条标准长度，可以在「串推与配图」里拆分。')}</p>
      )}
    </div>
  )
}

function LinkForm({ insert }: { insert: (link: string) => void }) {
  const [url, set] = useState('')
  const valid = URL.canParse(url) && /^https?:\/\/\S+$/i.test(url)
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault()
        if (valid) insert(url)
      }}
    >
      <label className="field">
        {t('来源链接')}
        <input
          type="url"
          autoFocus
          required
          placeholder="https://"
          value={url}
          onChange={(e) => set(e.target.value.trim())}
        />
      </label>
      <Button type="submit" tone="primary" disabled={!valid}>
        插入链接
      </Button>
    </form>
  )
}

export function WritingDesk({
  storageKey,
  title,
  text,
  change,
  save,
  back,
  error,
  busy,
  count,
  sources,
  requirements,
  assist,
  more,
  images,
  attach,
  draft,
  dirty,
  restore,
  blocked,
  warning,
}: DeskProps) {
  useTitle(title || '写作台')
  const { w } = useApp()
  const saveStatus = useManuscriptStatus(storageKey)
  const temporary =
    saveStatus === '待重试' || saveStatus === '正在暂存…' || (dirty !== false && text.trim())
      ? t(saveStatus)
      : ''
  const editor = useRef<ManuscriptHandle>(null)
  const [mode, open] = useState<Mode>()
  const [focus, concentrate] = useState(false)
  const [paired, pair] = useState(
    !!draft &&
      (!!draft.versions?.length ||
        !!dirty ||
        w.drafts.some((d) => d.group === draft.group && d.id !== draft.id)),
  )
  const [pinned, pin] = useState<Edition>()
  const [show, highlight] = useState(true)
  const [size, scale] = useLocal('readingSize', 'normal')
  const [face, font] = useLocal('readingFace', 'sans')
  const [undoBits, undoState] = useState(0)
  const versions = useMemo(() => (draft ? editions(draft, w.drafts, text) : []), [draft, w.drafts, text])
  const basis = pinned || versions[0]
  const before = basis?.text
  const comparing = paired && !focus && before !== undefined
  const diff = useMemo(
    () => (comparing ? compareLines(before!, text) : undefined),
    [comparing, before, text],
  )
  const { left, right, rules, old, small, showOld, active, jump, sync, fold } = useParallel(
    diff,
    size + face,
  )
  const length = Array.from(text).length
  const article = draft?.derivation?.format === 'X 长文'
  const weight = useMemo(() => (article ? 0 : postLength(text)), [article, text])
  const spoken = useMemo(() => {
    if (!active || !diff) return ''
    const changes = diff.lines.flatMap((row) => row.parts.filter((p) => p.hit === active))
    const from = changes
      .filter((p) => p.removed)
      .map((p) => p.value)
      .join('')
    const to = changes
      .filter((p) => p.added)
      .map((p) => p.value)
      .join('')
    return (
      (from ? t('原文') + ' ' + from.slice(0, 120) + '。' : '') +
      (to ? t('当前稿') + ' ' + to.slice(0, 120) : '')
    )
  }, [diff, active])
  const over = text.trim().length > 30000
  const canSave = !busy && !blocked && !!text.trim() && !over
  const backTitle = draft ? '草稿箱' : '今日选题'
  function commit(select = false) {
    if (!canSave || editor.current?.composing()) return
    save(select)
  }
  function switchCompare() {
    if (comparing) void fold(() => pair(false))
    else {
      pair(true)
      showOld(false)
    }
  }
  function step(direction: number) {
    highlight(true)
    jump(direction)
  }
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (event.isComposing || document.querySelector('dialog[open]')) return
      if ((event.metaKey || event.ctrlKey) && ['Enter', 's'].includes(event.key)) {
        event.preventDefault()
        if (!event.repeat) commit()
      } else if (event.altKey && comparing && ['ArrowDown', 'ArrowUp'].includes(event.key)) {
        event.preventDefault()
        step(event.key === 'ArrowDown' ? 1 : -1)
      } else if (event.key === 'Escape' && focus) concentrate(false)
    }
    document.addEventListener('keydown', key)
    return () => document.removeEventListener('keydown', key)
  })
  const notice = warning || error || (over ? t('正文超过 30,000 字，请精简后再存为草稿。') : '')
  const status =
    saveStatus === '待重试' ? t(saveStatus) : dirty === false ? t('已保存') : text ? t('正在编辑') : ''
  const versionPicker = (
    <div className="stack">
      <Button
        tone={!pinned ? 'primary' : 'light'}
        onClick={() => {
          pin(undefined)
          pair(true)
          open(undefined)
        }}
      >
        {t('自动对照最近一稿')}
        {!pinned && <Check />}
      </Button>
      {draft?.selected && (
        <p className="inset">
          {draft.selectedHistory
            ? message('已选用前 {0} 稿', draft.selectedHistory.step)
            : t(text === draft.text ? '当前稿 · 已选用' : '上次保存 · 已选用')}
          {draft.selected !== '已选用' && ' · ' + draft.selected}
        </p>
      )}
      {versions.map((v, i) => (
        <button
          key={i}
          className="version-entry"
          aria-pressed={pinned?.text === v.text}
          onClick={() => {
            pin(v)
            pair(true)
            open(undefined)
          }}
        >
          <span className="between">
            <b>
              {editionName(v)}
              {v.selected && ' · ' + t('已选用')}
              {i === versions.length - 1 && v.kind !== 'first' && v.text === draft?.firstText
                ? ' · ' + t('初稿')
                : ''}
            </b>
            <small>{v.draft ? t('同组备选') : message('{0} 字', Array.from(v.text).length)}</small>
          </span>
          <span className="clamp">{v.text}</span>
        </button>
      ))}
      <p className="muted small">{t('点选一版固定对照。查看历史不会改写正文。')}</p>
    </div>
  )
  return (
    <div
      className={
        'writing-desk ' +
        (comparing ? 'paired' : 'solo') +
        (focus ? ' is-focused' : '') +
        (old ? ' view-old' : '') +
        ' ' +
        size +
        '-type is-' +
        face
      }
    >
      <style ref={rules} />
      <header className="page-title writing-title">
        {!focus && (
          <A className="btn back" to={back} title={t(backTitle)} aria-label={t(backTitle)}>
            <ArrowLeft />
          </A>
        )}
        <h1 className="grow">
          <button
            className={'draft-title ellipsis' + (title.length > 11 ? ' extended' : '')}
            title={title || t('写作要求')}
            onClick={() => open('requirements')}
          >
            {title || t('写作台')}
          </button>
        </h1>
        <div className="side">
          {!focus && (
            <Button className="source-btn" aria-label={t('查看来源')} onClick={() => open('sources')}>
              <BookOpen />
              <span>{t('查看来源')}</span>
              {count > 0 && <b className="mini-count">{count}</b>}
            </Button>
          )}
          <Button
            className="focus-btn"
            onClick={() => concentrate(!focus)}
            aria-label={t(focus ? '退出专注' : '专注写作')}
          >
            {focus ? <Minimize /> : <Maximize />}
            <span>{t(focus ? '退出专注' : '专注写作')}</span>
          </Button>
          <Button
            tone="primary"
            aria-label={t('保存草稿')}
            busy={busy}
            disabled={!canSave}
            aria-keyshortcuts="Meta+Enter Control+Enter Meta+s Control+s"
            onClick={() => commit()}
          >
            <Save />
            <span>{t('保存草稿')}</span>
            <b>{t('保存')}</b>
          </Button>
        </div>
      </header>
      {notice && (
        <div className="write-notice" role="alert">
          {notice}
        </div>
      )}
      {comparing && small && (
        <div className="narrow-pair" aria-label={t('双稿对照')}>
          <button aria-pressed={old} onClick={() => showOld(true)}>
            {editionName(basis)}
          </button>
          <button aria-pressed={!old} onClick={() => showOld(false)}>
            {t('当前稿')}
          </button>
        </div>
      )}
      <div className="papers">
        {comparing && (
          <article key="old" className="draft-sheet old-sheet frost">
            <header className="sheethead">
              <button
                className="baseline ellipsis"
                aria-label={t('选择对照版本')}
                onClick={() => open('history')}
              >
                <span className="ellipsis">{editionName(basis)}</span>
                <ChevronDown size={15} />
              </button>
              <span className="mode-note">
                <LockKeyhole size={14} />
                {t('只读')}
              </span>
              <span className="grow" />
              {pinned ? (
                <small>{t('固定对照')}</small>
              ) : draft && basis.kind === 'saved' ? (
                <time className="small">
                  {dateName(draft.updated, false)} {clock(draft.updated)}
                </time>
              ) : null}
            </header>
            <div
              className="ink-scroll"
              ref={left}
              tabIndex={0}
              aria-label={t('对照稿')}
              onScroll={(e) => sync(e.currentTarget, right.current)}
            >
              <div className="ink-text">
                {diff?.lines.map((r, i) => (
                  <p
                    key={i}
                    className={
                      r.left < 0
                        ? 'blank-line'
                        : r.blankHit && show
                          ? 'removed blank-change'
                          : r.parts.every((p) => !p.value || p.added)
                            ? 'break-line'
                            : ''
                    }
                    data-hit={r.blankHit}
                  >
                    {r.parts.map((p, k) =>
                      p.added ? null : p.removed ? (
                        <span
                          key={k}
                          data-hit={p.hit}
                          className={show ? 'removed' + (p.hit === active ? ' current-change' : '') : ''}
                        >
                          {p.value}
                        </span>
                      ) : (
                        p.value
                      ),
                    )}
                  </p>
                ))}
              </div>
            </div>
            <footer className="sheetfoot">
              <span className="grow">{message('{0} 字', Array.from(before!).length)}</span>
              {restore && (
                <Button className="recover" disabled={busy} onClick={() => open('restore')}>
                  <RotateCcw />
                  {t('恢复为新稿')}
                </Button>
              )}
            </footer>
          </article>
        )}
        <article key="working" className="draft-sheet working-sheet porcelain">
          <header className="sheethead">
            <h2>{t(comparing ? '当前稿' : article ? 'X 长文' : '短帖')}</h2>
            {status && (
              <span className="mode-note">
                {dirty === false && saveStatus !== '待重试' ? <Check size={15} /> : <PenLine size={15} />}
                {status}
              </span>
            )}
            <div className="grow" />
            <div className="editing-tools line">
              <button
                disabled={busy || !(undoBits & 1)}
                aria-label={t('撤销')}
                title={t('撤销')}
                onClick={() => editor.current?.undo()}
              >
                <Undo2 size={17} />
              </button>
              <button
                disabled={busy || !(undoBits & 2)}
                aria-label={t('重做')}
                title={t('重做')}
                onClick={() => editor.current?.redo()}
              >
                <Redo2 size={17} />
              </button>
              <span className="sep" />
              <button title={t('阅读排版')} aria-label={t('阅读排版')} onClick={() => open('appearance')}>
                Aa
              </button>
              <button
                disabled={busy}
                title={t('插入链接')}
                aria-label={t('插入链接')}
                onClick={() => open('link')}
              >
                <Link2 size={17} />
              </button>
              {attach && (
                <button
                  disabled={busy}
                  title={t('配图')}
                  aria-label={t('配图')}
                  onClick={() => open('media')}
                >
                  <ImagePlus size={17} />
                  {images.length || null}
                </button>
              )}
            </div>
          </header>
          <div
            className="ink-scroll"
            ref={right}
            onScroll={(e) => sync(e.currentTarget, left.current)}
            onClick={(e) => {
              if (e.target === e.currentTarget) editor.current?.focus()
            }}
          >
            <Manuscript
              ref={editor}
              value={text}
              change={change}
              show={show}
              active={active}
              result={diff}
              readOnly={busy}
              undoState={undoState}
              placeholder={t('从最想说的那句话写起…')}
            />
          </div>
          <footer className="sheetfoot">
            {draft?.selected && (draft.selectedHistory || text !== draft.text) && (
              <button className="previous-selection" onClick={() => open('history')}>
                {draft.selectedHistory
                  ? message('已选用前 {0} 稿', draft.selectedHistory.step)
                  : t('上次保存 · 已选用')}
              </button>
            )}
            <button className="word-counter" onClick={() => open('counts')} title={t('字数统计')}>
              {message('{0} 字', length)}
              {!article && (!comparing || weight > 280) && (
                <span className={'weighted' + (weight > 280 ? ' warn' : '')}> · {weight} / 280</span>
              )}
            </button>
            <div className="grow" />
            {!focus && (
              <>
                {!comparing && (
                  <Button
                    className="requirements"
                    tone="ghost"
                    aria-label={t('写作要求')}
                    onClick={() => open('requirements')}
                  >
                    <SlidersHorizontal />
                    <span>{t('写作要求')}</span>
                  </Button>
                )}
                <Button
                  className="only"
                  tone="ghost"
                  aria-label={t('更多操作')}
                  title={t('更多操作')}
                  onClick={() => open('more')}
                >
                  <Ellipsis />
                </Button>
                {draft ? (
                  <Button tone="primary" disabled={!canSave} onClick={() => commit(true)}>
                    <Check />
                    {t(
                      draft.selected && !draft.selectedHistory && text === draft.text
                        ? '已选用'
                        : '选用此稿',
                    )}
                  </Button>
                ) : (
                  <Button tone="primary" disabled={busy} onClick={() => open('assist')}>
                    <Sparkles />
                    {t('AI 起草 3 版')}
                  </Button>
                )}
              </>
            )}
            {focus && temporary && <small>{temporary}</small>}
          </footer>
        </article>
      </div>
      {!focus && (
        <footer className="write-foot">
          {diff ? (
            <div className="line changes">
              <button role="switch" aria-checked={show} onClick={() => highlight(!show)}>
                <i />
                {t('显示改动')}
              </button>
              <span className="sep" />
              <span aria-live="polite">
                {active ? active + ' / ' + diff.count : message('共 {0} 处', diff.count)}
                <span className="sr">{spoken}</span>
              </span>
              <button
                aria-label={t('上一处改动')}
                aria-keyshortcuts="Alt+ArrowUp"
                disabled={!diff.count}
                onClick={() => step(-1)}
              >
                <ChevronUp size={17} />
              </button>
              <button
                aria-label={t('下一处改动')}
                aria-keyshortcuts="Alt+ArrowDown"
                disabled={!diff.count}
                onClick={() => step(1)}
              >
                <ChevronDown size={17} />
              </button>
            </div>
          ) : (
            temporary && (
              <span className="local-save" role="status">
                {temporary}
              </span>
            )
          )}
          <div className="grow" />
          {versions.length > 0 && (
            <button title={t('版本记录')} aria-label={t('版本记录')} onClick={() => open('history')}>
              <History size={18} />
              <span>{t('版本记录')}</span>
            </button>
          )}
          {!draft && (
            <button onClick={() => open('more')}>
              <History size={18} />
              {t('最近内容')}
            </button>
          )}
          {basis ? (
            <button aria-label={t(comparing ? '收起对照' : '对照上一稿')} onClick={switchCompare}>
              {comparing ? <PanelLeftClose size={17} /> : <PanelLeftOpen size={17} />}
              <span>{t(comparing ? '收起对照' : '对照上一稿')}</span>
            </button>
          ) : (
            <A to="/drafts">
              {t('草稿箱')} <ArrowUpRight aria-hidden="true" size={15} />
            </A>
          )}
        </footer>
      )}
      {mode && (
        <Modal
          title={names[mode]}
          wide={['sources', 'requirements', 'assist', 'more'].includes(mode)}
          close={() => open(undefined)}
        >
          <div className="stack">
            {mode === 'sources' && sources}
            {mode === 'requirements' && requirements}
            {mode === 'more' && more}
            {mode === 'assist' && assist}
            {mode === 'media' && attach && <MediaShelf value={images} onChange={attach} />}
            {mode === 'history' && versionPicker}
            {mode === 'appearance' && (
              <>
                <div className="between">
                  {t('正文字体')}
                  <Segments items={{ sans: '黑体', serif: '宋体' }} value={face} onChange={font} />
                </div>
                <div className="between">
                  {t('字号')}
                  <Segments
                    items={{ small: '小', normal: '标准', large: '大' }}
                    value={size}
                    onChange={scale}
                  />
                </div>
              </>
            )}
            {mode === 'counts' && <Reading text={text} article={article} />}
            {mode === 'link' && (
              <LinkForm
                insert={(url) => {
                  open(undefined)
                  editor.current?.insert(url)
                }}
              />
            )}
            {mode === 'restore' && basis && (
              <>
                <p>
                  {t(
                    '把对照稿的文字另存为独立草稿，保留当前稿及其历史。新稿不含排期、发布记录或媒体附件。',
                  )}
                </p>
                <p className="inset pre clamp">{before}</p>
                <div className="actions end">
                  <Button onClick={() => open(undefined)}>取消</Button>
                  <Button tone="primary" busy={busy} onClick={() => restore?.(basis.text)}>
                    恢复为新稿
                  </Button>
                </div>
              </>
            )}
            {['requirements', 'sources', 'appearance', 'media'].includes(mode) && (
              <div className="actions end">
                <Button
                  tone="primary"
                  onClick={() => {
                    open(undefined)
                    if (!old) requestAnimationFrame(() => editor.current?.focus())
                  }}
                >
                  返回正文
                </Button>
              </div>
            )}
            {error && <p className="bad">{t(error)}</p>}
          </div>
        </Modal>
      )}
    </div>
  )
}
