import React, { useState, useRef, useLayoutEffect, useEffect } from 'react'
import { postLength } from '../../../shared/thread'
import { diffChars, diffArrays } from 'diff'
import MarkdownIt from 'markdown-it'
import DOMPurify from 'dompurify'
const renderer = new MarkdownIt({ html: false, breaks: true }).disable('image')
function Markdown({ children }) {
  const __html = DOMPurify.sanitize(renderer.render(children), {
    ALLOWED_TAGS: [
      'p',
      'strong',
      'em',
      'h1',
      'h2',
      'h3',
      'h4',
      'h5',
      'h6',
      'ul',
      'li',
      'ol',
      'blockquote',
      'code',
      'pre',
      'br',
      'table',
      'thead',
      'tbody',
      'th',
      'tr',
      'td',
      's',
    ],
    ALLOWED_ATTR: [],
  })
  return <div dangerouslySetInnerHTML={{ __html }} />
}
import {
  FileText,
  Check,
  ImagePlus,
  ArrowUpRight,
  Maximize2,
  Minimize2,
  History,
  Eye,
  PenLine,
  Quote,
  FlaskConical,
  LockKeyhole,
  Plus,
  ArrowRight,
  ChevronRight,
  MessageSquarePlus,
  Heading2,
  Bold,
  List,
  Table,
  Save,
  Ellipsis,
  Archive,
  ArchiveRestore,
  Copy,
  Trash2,
  Columns2,
  WandSparkles,
  ShieldCheck,
  CalendarDays,
  Files,
  Undo2,
  NotebookPen,
  Bookmark,
  BookMarked,
  FileCheck2,
  Send,
  X,
} from 'lucide-react'
import {
  languageOf,
  useX,
  t,
  Tag,
  Btn,
  Go,
  Row,
  Tabs,
  Panel,
  Modal,
  Find,
  Empty,
  Field,
  cap,
  copyText,
  time,
  blank,
  labelOf,
  fmt,
  id,
} from './core'
const goals = ['收藏|Saves', '讨论|Discussion', '咨询|Enquiries']
const titleField = '长文标题|Article title'
const wordCount = (s) => Array.from(s.replace(/\s/g, '')).length
function References({ tab, set, add }) {
  const { editor: d, db, open, go, update } = useX()
  const item = db.items.find((x) => x.id === d.source)
  return (
    <div className="stack references">
      <Row spread className="ref-head">
        <h2>{t('写作参考|References')}</h2>
        <Btn icon={Plus} label="添加参考素材|Add a source" tone="ghost" onClick={() => open('sources')} />
      </Row>
      <div className="underline" role="group" aria-label={t('参考类型|Reference type')}>
        {['素材|Sources', '批注|Notes', '写作要求|Brief'].map((a, i) => (
          <Btn key={i} tone="ghost" aria-pressed={tab === i} onClick={() => set(i)}>
            {t(a)}
            {i === 1 && !!d.comments.length && <span className="dot" />}
          </Btn>
        ))}
      </div>
      {tab === 0 && (
        <>
          {d.angle && <p className="notice">{d.angle}</p>}
          {item ? (
            <section className="source-part">
              <Row spread>
                <strong className="type">
                  <Quote />
                  {t(
                    item.kind === 'idea'
                      ? '选题|Idea'
                      : item.id === 'quote'
                        ? '采访原话|Interview'
                        : '素材原文|Source',
                  )}
                </strong>
                <Btn tone="link" onClick={() => open('item', item)}>
                  {t('出处|Origin')}
                  <ArrowUpRight />
                </Btn>
              </Row>
              <blockquote lang={languageOf(item.quote || item.title || item.body)}>
                {item.quote
                  ? '“' + cap(item.quote, 180) + '”'
                  : item.kind === 'idea'
                    ? item.title
                    : '“' + cap(item.body, 180) + '”'}
              </blockquote>
              <Row spread>
                <small lang={languageOf(item.from)}>{cap(item.from || item.title, 44)}</small>
                <Btn
                  tone="link"
                  onClick={() =>
                    add(
                      item.quote
                        ? '“' + item.quote + '”'
                        : item.kind === 'idea'
                          ? item.title
                          : '“' + item.body + '”',
                    )
                  }
                >
                  {t('插入|Insert')}
                  <Plus />
                </Btn>
              </Row>
            </section>
          ) : (
            <div className="source-part stack tight">
              <strong className="type">
                <Quote />
                {t('原始素材|Source material')}
              </strong>
              <p>
                {t(
                  '把采访、笔记或读者的问题放在手边。|Keep an interview, note or reader question beside the draft.',
                )}
              </p>
              <Row>
                <Btn tone="subtle" onClick={() => open('sources')}>
                  {t('从创作库选择|Choose a source')}
                </Btn>
                <Go to="ideas" />
              </Row>
            </div>
          )}
          <section className="source-part">
            <Row spread>
              <strong className="type fact">
                <FlaskConical />
                {t('个人实测|Field notes')}
              </strong>
              <Btn
                label="编辑实测和备注|Edit context"
                tone="ghost"
                icon={PenLine}
                onClick={() => open('context')}
              />
            </Row>
            <p lang={languageOf(d.fact)}>
              {d.fact || t('补一条可以核对的事实。|Add a fact you can verify.')}
            </p>
            <small>{t('可供 AI 核对|May be sent for AI review')}</small>
          </section>
          <section className="source-part">
            <Row spread>
              <strong className="type private">
                <LockKeyhole />
                {t('仅本机备注|Private note')}
              </strong>
              <Btn
                label="编辑本机备注|Edit private note"
                tone="ghost"
                icon={PenLine}
                onClick={() => open('context')}
              />
            </Row>
            <p lang={languageOf(d.note)}>
              {d.note || t('写下只提醒自己的事。|Leave yourself a reminder.')}
            </p>
            <small>{t('不发给 AI，不进入正文|Excluded from AI and copy')}</small>
          </section>
        </>
      )}
      {tab === 1 && (
        <>
          <Btn icon={MessageSquarePlus} tone="subtle" onClick={() => open('annotate')}>
            {t('添加批注|Add note')}
          </Btn>
          <div className="list">
            {d.comments.map((v, i) => (
              <div className="stack tight" key={i}>
                <small>{v.part || t('全文|Whole draft')}</small>
                <p lang={languageOf(v.text)}>{v.text}</p>
                <Row>
                  <Btn
                    tone="link"
                    onClick={() => {
                      update({ comments: d.comments.filter((x) => x !== v) })
                    }}
                  >
                    {t('标为已解决|Resolve')}
                  </Btn>
                </Row>
              </div>
            ))}
            {!d.comments.length && (
              <p>
                {t(
                  '选中文字后点批注，或直接评论全文。|Select text to annotate or comment on the whole draft.',
                )}
              </p>
            )}
          </div>
          <Btn onClick={() => open('ai', 'notes')}>{t('按批注修改|Revise from notes')}</Btn>
        </>
      )}
      {tab === 2 && (
        <>
          <Field title="创作目标|Goal">
            <Tabs items={goals} value={d.goal} set={(goal) => update({ goal })} />
          </Field>
          {[
            ['topic', '选题|Topic'],
            ['angle', '切入角度|Angle'],
            ['reason', '为什么写|Why now'],
          ].map(([k, l]) => (
            <Field key={k} title={l} value={d[k] || ''} onChange={(e) => update({ [k]: e.target.value })} />
          ))}
          <Row>
            <Field title="结构|Structure">
              <select value={d.shape || 0} onChange={(e) => update({ shape: e.target.value })}>
                {[
                  '自动选择|Auto',
                  '故事|Story',
                  '清单|List',
                  '对比|Comparison',
                  '问答|Q&A',
                  '步骤教程|Guide',
                  '观点加论据|Argument',
                  '进展汇报|Progress',
                  '新闻转述|Report',
                  '一句话|One line',
                  '作品展示|Showcase',
                  '框架或公式|Framework',
                  '单个资源推荐|Resource',
                  '资源合集|Roundup',
                  '提示词或模板|Template',
                ].map((a, i) => (
                  <option value={i} key={a}>
                    {t(a)}
                  </option>
                ))}
              </select>
            </Field>
            <Field title="长度|Length">
              <select value={d.length ?? 1} onChange={(e) => update({ length: e.target.value })}>
                {['短|Short', '中|Medium', '长|Long'].map((a, i) => (
                  <option value={i} key={a}>
                    {t(a)}
                  </option>
                ))}
              </select>
            </Field>
          </Row>
          <Go to="profile" tone="subtle" />
        </>
      )}
    </div>
  )
}
function Recent() {
  const { db, edit, open, editor } = useX()
  const things = [
    ...db.drafts.filter((x) => x.id !== editor.id && !x.archived).slice(0, 2),
    ...db.items.slice(0, 2),
  ]
  if (!things.length) return null
  return (
    <section className="recent">
      <Row spread>
        <h2>{t('最近内容|Recent work')}</h2>
        <Go to="drafts" tone="link">
          {t('全部草稿|All drafts')}
          <ArrowRight />
        </Go>
      </Row>
      <div className="list">
        {things.map((x) => {
          const I =
            x.kind === 'source' ? BookMarked : x.kind ? Bookmark : x.published ? FileCheck2 : FileText
          return (
            <button key={x.id} className="recent-row" onClick={() => (x.kind ? open('item', x) : edit(x))}>
              <I />
              <span lang={languageOf(labelOf(x))}>{cap(labelOf(x), 76)}</span>
              <small>
                {t(
                  x.kind === 'source'
                    ? '素材|Source'
                    : x.kind
                      ? '选题|Idea'
                      : x.published
                        ? '已发布|Published'
                        : '草稿|Draft',
                )}
                {x.at && ' · ' + x.at}
              </small>
              <ChevronRight />
            </button>
          )
        })}
      </div>
    </section>
  )
}
export function Write() {
  const { db, editor: d, update, save, dirty, go, open, focus, immersive, lost, notify, modal } = useX()
  const [extra, expand] = useState(false),
    [previous, remember] = useState(null)
  const [tab, setTab] = useState(0),
    [preview, see] = useState(false),
    [side, setSide] = useState(false)
  useEffect(() => {
    if (modal) setSide(false)
  }, [modal])
  const input = useRef(),
    title = useRef(),
    range = useRef(null),
    pending = useRef(null)
  const article = d.type === 'article'
  const selection = () => {
    const el = input.current
    if (el) range.current = [el.selectionStart, el.selectionEnd]
  }
  function insert(before, after = '', defaultValue = '') {
    const [s, e] =
      input.current && (range.current || input.current.selectionStart !== input.current.selectionEnd)
        ? [input.current.selectionStart, input.current.selectionEnd]
        : [d.body.length, d.body.length]
    const chosen = d.body.slice(s, e)
    const prefix = before.startsWith('\n') && !before.includes('|') ? before.slice(1) : null
    const value = prefix
      ? (s && d.body[s - 1] !== '\n' ? '\n' : '') +
        chosen
          .split('\n')
          .map((line) => prefix + line)
          .join('\n')
      : after
        ? before + (chosen || defaultValue) + after
        : chosen + before
    if (d.body.length + value.length - e + s > 30000)
      return notify(t('正文上限 30,000 字|Body limit is 30,000 characters'))
    remember(d.body)
    update({ body: d.body.slice(0, s) + value + d.body.slice(e) })
    setSide(false)
    expand(false)
    see(false)
    range.current = [s + value.length, s + value.length]
    pending.current = range.current
  }
  useLayoutEffect(() => {
    function resize() {
      for (const el of [input.current, title.current]) {
        if (!el) continue
        el.style.height = 'auto'
        el.style.height = el.scrollHeight + 5 + 'px'
      }
    }
    resize()
    if (pending.current && input.current) {
      const pos = pending.current
      pending.current = null
      input.current.focus()
      input.current.setSelectionRange(...pos)
    }
    document.fonts.ready.then(resize)
    window.addEventListener('resize', resize)
    const observer = new ResizeObserver(resize)
    if (input.current) observer.observe(input.current.parentNode, { box: 'border-box' })
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', resize)
    }
  }, [d.body, d.title, focus, article, preview])
  function toggle() {
    setSide(false)
    immersive(!focus)
    requestAnimationFrame(() => {
      window.scrollTo(0, 0)
      if (!preview) {
        input.current?.focus({ preventScroll: true })
        if (range.current) input.current?.setSelectionRange(...range.current)
      }
    })
  }
  const count = article ? wordCount(d.body) : postLength(d.body)
  const refs = <References tab={tab} set={setTab} add={insert} />
  return (
    <>
      <div className="cols desk">
        <Panel className="manuscript">
          <Row spread className="editor-head">
            <Tabs
              items={[
                ['post', '帖子|Post'],
                ['article', 'X 长文|X Article'],
              ]}
              value={d.type}
              set={(type) => {
                update({ type })
                see(false)
              }}
              label="作品形式|Format"
            />
            <Row className="options">
              <Btn
                tone="ghost"
                icon={History}
                label="版本比较|Compare drafts"
                onClick={() => go('compare')}
              >
                <span>{t('版本比较|Compare')}</span>
              </Btn>
              <Btn
                tone="ghost"
                icon={preview ? PenLine : Eye}
                label={preview ? '编辑|Edit' : '预览|Preview'}
                onClick={() => see(!preview)}
              >
                <span>{t(preview ? '编辑|Edit' : '预览|Preview')}</span>
              </Btn>
              <Btn
                tone="ghost"
                icon={focus ? Minimize2 : Maximize2}
                label={focus ? '退出专注|Exit focus' : '专注写作|Focus mode'}
                onClick={toggle}
              >
                <span>{t(focus ? '退出专注|Exit focus' : '专注|Focus')}</span>
              </Btn>
            </Row>
          </Row>
          {!preview ? (
            <>
              <Row className="formatting">
                {article &&
                  [
                    [Heading2, '二级标题|Heading', '\n## '],
                    [Bold, '加粗|Bold', '**', '**', '文字|Text'],
                    [Quote, '引用|Quote', '\n> '],
                    [List, '列表|List', '\n- '],
                    [Table, '表格|Table', '\n| A | B |\n|---|---|\n| 1 | 2 |\n'],
                  ].map(([I, l, a, b, c]) => (
                    <Btn
                      className={I === Table || I === List || I === Heading2 ? 'rare' : ''}
                      key={l}
                      label={l}
                      tone="ghost"
                      icon={I}
                      onClick={() => insert(a, b, t(c))}
                    />
                  ))}
                <Btn
                  label="串推与配图|Thread and images"
                  tone="ghost"
                  icon={ImagePlus}
                  onClick={() => open('media')}
                />
                <Btn
                  label="添加批注|Add note"
                  tone="ghost"
                  icon={MessageSquarePlus}
                  onClick={() => {
                    setTab(1)
                    open('annotate', range.current ? d.body.slice(...range.current) : '')
                  }}
                />
                {previous !== null && (
                  <Btn
                    label="撤回插入|Undo insert"
                    className="undo"
                    tone="ghost"
                    icon={Undo2}
                    onClick={() => {
                      update({ body: previous })
                      range.current = null
                      remember(null)
                    }}
                  />
                )}
                <Btn
                  className="rare"
                  label="更多操作|More actions"
                  tone="ghost"
                  icon={Ellipsis}
                  onClick={() => open('more', d)}
                />
                <Btn
                  className="mobile-tools"
                  icon={Ellipsis}
                  tone="ghost"
                  label="更多编辑工具|More editing tools"
                  onClick={() => expand(true)}
                />
                <Btn tone="subtle" icon={NotebookPen} className="peek" onClick={() => setSide(true)}>
                  {t('参考|Sources')}
                </Btn>
              </Row>
              <div className="sheet">
                {article && (
                  <textarea
                    ref={title}
                    className="headline"
                    lang={languageOf(d.title)}
                    rows="1"
                    maxLength="180"
                    aria-label={t(titleField)}
                    placeholder={t('给这一篇起个名字|Name this story')}
                    value={d.title}
                    onChange={(e) => update({ title: e.target.value.replace(/\n/g, '') })}
                  />
                )}
                <textarea
                  ref={input}
                  className="body-copy"
                  lang={languageOf(d.body)}
                  maxLength="30000"
                  rows="5"
                  value={d.body}
                  onSelect={selection}
                  onBlur={selection}
                  onChange={(e) => {
                    remember(null)
                    update({ body: e.target.value })
                  }}
                  aria-label={t('正文|Body')}
                  placeholder={t('从你亲眼看到的一件事写起…|Start with something you saw…')}
                />
                {d.pictures?.length > 0 && (
                  <Row className="thumbnails">
                    {d.pictures.map((x, i) => (
                      <img key={i} alt={t('配图|Image') + (i + 1)} src={x} />
                    ))}
                  </Row>
                )}
              </div>
            </>
          ) : (
            <div className="sheet preview" lang={languageOf(d.body)}>
              {article && <h2 lang={languageOf(d.title)}>{d.title}</h2>}
              {article ? <Markdown>{d.body}</Markdown> : <p className="prose">{d.body}</p>}
              {!d.body && (
                <Empty title="还没有正文|No text yet" desc="切回编辑，写下第一句。|Start in Edit." />
              )}
            </div>
          )}
          <div className="editor-end">
            <Row spread className="status-line">
              <small className={count > 280 && !article ? 'accent' : ''}>
                {fmt(count)}
                {article ? t(' 字| characters') : ' / 280'}
                {!article && count > 280 && (
                  <Btn tone="link" onClick={() => open('media')}>
                    {t('拆串|Split')}
                  </Btn>
                )}
              </small>
              <small>
                <Check />
                {lost
                  ? t('仅当前页面|In memory')
                  : dirty
                    ? t('已暂存 · 未存入草稿箱|In session · Unsaved')
                    : d.at
                      ? t('已保存|Saved') + ' ' + d.at
                      : t('本机编辑|Local only')}
              </small>
            </Row>
            <Row spread className="editor-actions">
              <Row className="aid">
                <Btn tone="ghost" icon={WandSparkles} onClick={() => open('ai')}>
                  {t('AI 助手|AI assistant')}
                </Btn>
                <Btn tone="ghost" icon={ShieldCheck} onClick={() => open('check', d)}>
                  {t('发前检查|Checks')}
                </Btn>
              </Row>
              <Btn
                tone="primary"
                className="save"
                aria-keyshortcuts="Meta+Enter Control+Enter"
                disabled={!d.body.trim()}
                onClick={() => save()}
              >
                {t('保存草稿|Save draft')}
                <kbd aria-hidden="true">⌘ ↵</kbd>
              </Btn>
            </Row>
          </div>
        </Panel>
        <aside className="tray side">{refs}</aside>
      </div>
      {extra && (
        <Modal title="更多编辑工具|More editing tools" close={() => expand(false)}>
          {article && (
            <Row>
              <Btn icon={Heading2} onClick={() => insert('\n## ')}>
                {t('二级标题|Heading')}
              </Btn>
              <Btn icon={List} onClick={() => insert('\n- ')}>
                {t('列表|List')}
              </Btn>
              <Btn icon={Table} onClick={() => insert('\n| A | B |\n|---|---|\n| 1 | 2 |\n')}>
                {t('表格|Table')}
              </Btn>
            </Row>
          )}
          <Btn
            icon={Ellipsis}
            onClick={() => {
              expand(false)
              open('more', d)
            }}
          >
            {t('稿件操作|Draft actions')}
          </Btn>
        </Modal>
      )}
      {side && !modal && (
        <Modal
          title="写作参考|References"
          cls="peek-dialog"
          tools={
            <Btn
              className="add-source"
              tone="ghost"
              icon={Plus}
              label="添加参考素材|Add source"
              onClick={() => open('sources')}
            />
          }
          close={() => setSide(false)}
        >
          {refs}
        </Modal>
      )}
      <Recent />
    </>
  )
}

export function Drafts() {
  const { db, edit, open, go, editor, dirty, patch, changeDraft, start } = useX()
  const [status, set] = useState(0),
    [q, find] = useState('')
  const rows = db.drafts.filter(
    (d) =>
      [true, !d.archived && !d.published, d.published, d.archived][status] &&
      (d.title + d.body).toLowerCase().includes(q.toLowerCase()),
  )
  return (
    <Panel className="stack">
      <Row spread>
        <Tabs
          value={status}
          set={set}
          items={['全部|All', '草稿|Drafts', '已发布|Published', '归档|Archived']}
        />
        <Find value={q} set={find} label="搜索草稿|Search drafts" />
        <Btn icon={Plus} tone="primary" onClick={() => start()}>
          {t('新建草稿|New draft')}
        </Btn>
      </Row>
      <div className="list drafts">
        {rows.map((d, i) => (
          <article key={d.id} className="stack tight">
            <Row>
              <Tag tone={d.due ? 'warm' : ''}>
                {t(
                  d.archived
                    ? '归档|Archived'
                    : d.published
                      ? '已发布|Published'
                      : d.due
                        ? '待发布|Scheduled'
                        : '草稿|Draft',
                )}
              </Tag>
              <small>
                {t(d.type === 'article' ? 'X 长文|X Article' : '帖子|Post')} · {d.at}
              </small>
              {d.selected && <Tag>{t('已选|Chosen')}</Tag>}
              {d.due && (
                <Btn tone="link" icon={CalendarDays} onClick={() => open('schedule', d)}>
                  {d.due.replace('T', ' ')}
                </Btn>
              )}
            </Row>
            <button className="text-link" onClick={() => edit(d)}>
              <h2 lang={languageOf(labelOf(d))}>{cap(labelOf(d), 94)}</h2>
            </button>
            {d.title && (
              <p lang={languageOf(d.body)} className="muted">
                {cap(d.body, 125)}
              </p>
            )}
            <Row>
              {d.archived ? (
                <Btn icon={ArchiveRestore} onClick={() => changeDraft(d, { archived: false })}>
                  {t('恢复草稿|Restore')}
                </Btn>
              ) : d.published ? (
                <Go to="review" tone="subtle" />
              ) : (
                <>
                  <Btn icon={PenLine} tone="subtle" onClick={() => edit(d)}>
                    {t('继续写作|Continue')}
                  </Btn>
                  <Btn
                    icon={Columns2}
                    tone="ghost"
                    onClick={() => {
                      if (dirty && editor.id !== d.id) return open('replace', { ...d, compareAfter: true })
                      if (d.id !== editor.id) patch({ editor: d })
                      go('compare')
                    }}
                  >
                    {t('版本比较|Compare')} · {d.history.length + 1}
                  </Btn>
                  <Btn tone="ghost" icon={MessageSquarePlus} onClick={() => open('commentDraft', d)}>
                    {t('批注改稿|Annotate')}
                  </Btn>
                  <Btn tone="ghost" icon={CalendarDays} onClick={() => open('schedule', d)}>
                    {t(d.due ? '改期|Reschedule' : '排期|Schedule')}
                  </Btn>
                  <Btn
                    tone="ghost"
                    icon={Send}
                    onClick={() =>
                      dirty && editor.id === d.id ? open('beforeAction', 'publish') : open('publish', d)
                    }
                  >
                    {t('手动发布|Publish manually')}
                  </Btn>
                </>
              )}
              <Btn icon={Ellipsis} label="更多|More" tone="ghost" onClick={() => open('more', d)} />
            </Row>
          </article>
        ))}
        {!rows.length && (
          <Empty
            title={q || status ? undefined : '第一篇草稿会留在这里|Your first draft will appear here'}
            desc={
              q || status ? undefined : '手写也能存稿，不需要关联账号。|Write without linking an account.'
            }
          >
            <Btn
              tone="subtle"
              onClick={() => {
                if (q || status) {
                  find('')
                  set(0)
                } else start()
              }}
            >
              {t(q || status ? '清空筛选|Clear filters' : '开始写作|Start writing')}
            </Btn>
          </Empty>
        )}
      </div>
    </Panel>
  )
}
function Diff({ a, b, mode }) {
  const parts = diffChars(a, b, { maxEditLength: 1200 }) || [
    { removed: true, value: a },
    { added: true, value: b },
  ]
  return parts.map((p, i) =>
    p.removed ? (
      mode === 'after' ? null : (
        <del key={i}>{p.value}</del>
      )
    ) : p.added ? (
      mode === 'before' ? null : (
        <ins key={i}>{p.value}</ins>
      )
    ) : (
      p.value
    ),
  )
}
function aligned(a, b) {
  const before = a.split(/\n{2,}/),
    after = b.split(/\n{2,}/)
  const chunks = diffArrays(before, after, { maxEditLength: 500 }) || [
    { removed: true, value: before },
    { added: true, value: after },
  ]
  const rows = []
  for (let i = 0; i < chunks.length; i++) {
    const c = chunks[i]
    if (!c.removed && !c.added) {
      for (const s of c.value) rows.push([s, s])
      continue
    }
    const l = c.removed ? c.value : [],
      r = c.added ? c.value : chunks[i + 1]?.added ? chunks[++i].value : []
    for (let j = 0; j < Math.max(l.length, r.length); j++) rows.push([l[j] || '', r[j] || ''])
  }
  return rows
}
export function Compare() {
  const { editor: d, db, open, go, save, notify, update } = useX()
  const [v, set] = useState(0),
    [mode, choose] = useState(() => (matchMedia('(max-width:740px)').matches ? 1 : 0))
  const old = d.history[v]
  const parallel = mode === 0
  const pairs = old ? aligned(old.body, d.body) : []
  const paragraphs = (side) =>
    pairs.map(([before, after], i) => (
      <div key={i} lang={languageOf(side ? after : before)} className="prose">
        {before === after ? before : side ? <ins>{after}</ins> : <del>{before}</del>}
      </div>
    ))
  return (
    <Panel className="stack">
      <Row spread>
        <Go to="write" icon={PenLine}>
          {t('返回编辑|Edit')}
        </Go>
        <Tabs value={mode} set={choose} items={['两稿对照|Both drafts', '逐字|Inline', '净稿|Clean']} />
        {old && (
          <select
            className="auto"
            aria-label={t('历史版本|History')}
            value={v}
            onChange={(e) => set(+e.target.value)}
          >
            {d.history.map((h, i) => (
              <option key={i} value={i}>
                v{d.history.length - i} · {h.at}
              </option>
            ))}
          </select>
        )}
      </Row>
      {old ? (
        <div className={'compare ' + (parallel ? 'halves' : '')} style={{ '--rows': pairs.length + 2 }}>
          <article hidden={!parallel}>
            <Row spread>
              <Tag tone="danger">{t('旧稿 · 删除|Earlier · removed')}</Tag>
              <Btn icon={Undo2} tone="link" onClick={() => open('restore', old)}>
                {t('载入旧稿|Restore')}
              </Btn>
            </Row>
            <h2>
              <Diff a={old.title} b={d.title} mode="before" />
            </h2>
            {paragraphs(0)}
          </article>
          <article>
            <Row spread>
              <Tag>
                {t(
                  mode === 1
                    ? '删除与新增|Changes'
                    : parallel
                      ? '当前稿 · 新增|Current · added'
                      : '当前稿|Current',
                )}
              </Tag>
              <small>
                {wordCount(d.body)} {t('字|characters')}
              </small>
            </Row>
            <h2>
              {mode === 2 ? d.title : <Diff a={old.title} b={d.title} mode={parallel ? 'after' : 'all'} />}
            </h2>
            {parallel ? (
              paragraphs(1)
            ) : (
              <div className="prose" lang={languageOf(d.body)}>
                {mode === 2 ? d.body : <Diff a={old.body} b={d.body} mode="all" />}
              </div>
            )}
          </article>
        </div>
      ) : (
        <Empty
          title="还没有历史版本|No previous version"
          desc="修改正文并再次保存，就能在这里比较两稿。|Edit your draft and save again to see both versions."
        >
          <Go to="write" tone="primary" />
        </Empty>
      )}
      <Row>
        {!parallel && old && <Btn onClick={() => open('restore', old)}>{t('载入旧稿|Restore')}</Btn>}
        <Field
          title="选用理由|Why this version?"
          placeholder={t('哪一句最像你自己？|Which line sounds like you?')}
          maxLength={500}
          value={d.reasonPicked || ''}
          onChange={(e) => update({ reasonPicked: e.target.value })}
        />
        <Btn
          tone="primary"
          disabled={!d.body.trim()}
          onClick={() => {
            save({ ...d, selected: true }, false)
            go('drafts')
            notify(t('已选用当前稿，历史版本仍保留|Version selected. History retained.'))
          }}
        >
          {t('选定当前稿|Choose current draft')}
        </Btn>
      </Row>
      <details>
        <summary>{t('创作记录与来源|Creative brief and source')}</summary>
        <p>
          {d.topic || labelOf(d)} · {t(goals[d.goal])}
        </p>
        <p>
          {d.angle} {d.reason}
        </p>
        <p>{db.items.find((i) => i.id === d.source)?.body}</p>
      </details>
    </Panel>
  )
}
function Media() {
  const { editor: d, update, pop, go } = useX(),
    [error, set] = useState('')
  const pics = d.pictures || []
  function upload(files) {
    const f = files?.[0]
    if (!f) return
    if (!['image/png', 'image/jpeg'].includes(f.type) || f.size > 4194304 || pics.length >= 4)
      return set(t('最多 4 张 JPEG 或 PNG，单张不超过 4 MB。|Up to 4 JPEG or PNG images, 4 MB each.'))
    const r = new FileReader()
    r.onload = () => {
      update({ pictures: [...pics, r.result] })
      set('')
    }
    r.readAsDataURL(f)
  }
  return (
    <Modal title="串推与配图|Thread and images">
      <p>
        {t(
          '按顺序添加 JPEG 或 PNG，最多 4 张。仅在此原型预览。|Add up to four local JPEG or PNG images for preview.',
        )}
      </p>
      <input
        type="file"
        aria-label={t('添加图片|Add image')}
        accept="image/jpeg,image/png"
        disabled={pics.length >= 4}
        onChange={(e) => upload(e.target.files)}
      />
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      <div className="row thumbnails">
        {pics.map((src, i) => (
          <div key={i}>
            <img src={src} alt={String(i + 1)} />
            <Btn
              icon={Trash2}
              label="移除图片|Remove image"
              onClick={() => update({ pictures: pics.filter((_, j) => j !== i) })}
            />
          </div>
        ))}
      </div>
      <Row spread>
        <Btn
          onClick={() => {
            pop()
            go('formats')
          }}
        >
          {t('制作串推|Make thread')}
        </Btn>
        <Btn tone="primary" onClick={pop}>
          {t('返回稿件|Done')}
        </Btn>
      </Row>
    </Modal>
  )
}
export function WritingDialogs() {
  const {
    editor: d,
    patch,
    db,
    update,
    pop,
    open,
    go,
    notify,
    modal,
    save,
    changeDraft,
    dirty,
    route,
  } = useX()
  const { type: k, value: x } = modal
  const [a, set] = useState(''),
    [b, change] = useState(''),
    [q, find] = useState(''),
    [done, next] = useState(false)
  const exit = (msg) => {
    pop()
    notify(t(msg))
  }
  const dest = x?.id ? x : d
  const changed = dirty && dest.id === d.id
  const useDraft = (nextPage, dialog) => {
    if (dirty && d.id !== dest.id) return open('replace', { ...dest, after: nextPage, dialog })
    if (d.id !== dest.id) patch({ editor: dest })
    if (nextPage) go(nextPage)
    if (dialog) open(dialog)
  }
  switch (k) {
    case 'replace': {
      const { after, dialog, compareAfter, ...row } = x
      function proceed(keep) {
        if (keep && !save(d, false)) return
        patch({ editor: row })
        go(compareAfter ? 'compare' : after || 'write')
        if (dialog) open(dialog)
      }
      return (
        <Modal title="保存手上的稿件？|Save before switching?">
          <p>
            {t(
              '当前编辑尚未存入草稿箱。直接切换会放弃这些改动。|Switching without saving will discard unsaved changes.',
            )}
          </p>
          <Row>
            <Btn tone="primary" disabled={!d.body.trim()} onClick={() => proceed(true)}>
              {t('保存并切换|Save and switch')}
            </Btn>
            <Btn onClick={() => proceed(false)}>{t('放弃改动|Discard')}</Btn>
            <Btn onClick={pop}>{t('取消|Cancel')}</Btn>
          </Row>
        </Modal>
      )
    }
    case 'restore':
      return (
        <Modal title="载入这个版本？|Load this version?">
          <p>
            {t(
              '返回编辑后可继续修改。保留已存版本，替换未保存的正文和标题。|This replaces unsaved title and text. Saved versions remain available.',
            )}
          </p>
          <Row>
            <Btn
              tone="primary"
              onClick={() => {
                update({ title: x.title, body: x.body, type: x.type || d.type })
                go('write')
              }}
            >
              {t('载入编辑器|Load in editor')}
            </Btn>
            <Btn onClick={pop}>{t('取消|Cancel')}</Btn>
          </Row>
        </Modal>
      )
    case 'sources':
      return (
        <Modal title="从创作库选择|Choose a source">
          <Find value={q} set={find} />
          <div className="list">
            {db.items
              .filter((i) => (i.title + i.body).includes(q))
              .map((i) => (
                <Btn
                  className="search-hit"
                  tone="ghost"
                  key={i.id}
                  onClick={() => {
                    update({ source: i.id })
                    exit('已更换参考，正文未变|Source updated. Draft unchanged.')
                  }}
                >
                  <span lang={languageOf(i.title)}>{i.title}</span>
                  <ArrowRight />
                </Btn>
              ))}
          </div>
          <Go to="ideas" tone="subtle" />
        </Modal>
      )
    case 'context':
      return (
        <Modal title="背景资料|Context">
          <Field title="个人实测 · 可供 AI 核对|Facts available to AI">
            <textarea
              rows={4}
              defaultValue={d.fact}
              onChange={(e) => set(e.target.value)}
              onInput={() => next(true)}
            />
          </Field>
          <Field
            title="仅本机备注|Private note"
            hint="不进入作品或 AI 请求。|Never in your work or AI requests."
          >
            <textarea
              defaultValue={d.note}
              onChange={(e) => {
                change(e.target.value)
                find('yes')
              }}
            />
          </Field>
          <Btn
            tone="primary"
            onClick={() => {
              update({ fact: done ? a : d.fact, note: q ? b : d.note })
              exit('背景资料已更新|Context updated')
            }}
          >
            {t('应用到当前稿|Apply to draft')}
          </Btn>
        </Modal>
      )
    case 'commentDraft':
    case 'annotate':
      return (
        <Modal title="批注改稿|Annotate">
          <p>{k === 'annotate' && x ? '“' + cap(x, 140) + '”' : t('评论全文|Whole draft')}</p>
          <Field title="批注|Note">
            <textarea value={a} onChange={(e) => set(e.target.value)} />
          </Field>
          <Btn
            tone="primary"
            disabled={!a.trim()}
            onClick={() => {
              const note = { part: k === 'annotate' ? x : '', text: a }
              if (k === 'commentDraft') {
                changeDraft(x, { comments: [note, ...x.comments] })
                if (d.id === x.id && dirty) update({ comments: [note, ...d.comments] })
              } else update({ comments: [note, ...d.comments] })
              exit('批注已添加|Note added')
            }}
          >
            {t('添加批注|Add note')}
          </Btn>
        </Modal>
      )
    case 'media':
      return <Media />
    case 'ai':
      return (
        <Modal title="AI 助手|AI assistant">
          <p className="notice">
            {t(
              '原型只预览授权范围，不连接订阅、不发送内容。|Demo only. No subscription or content transfer.',
            )}
          </p>
          <Field
            title="写作服务|Writing provider"
            hint="正式版使用所选订阅额度。不可用时停止。|Uses the chosen subscription only. Stops if unavailable."
          >
            <select value={db.provider} onChange={(e) => patch({ provider: e.target.value })}>
              <option>Codex</option>
              <option>SuperGrok</option>
            </select>
          </Field>
          <Field title="任务|Task">
            <select defaultValue={x === 'notes' ? 1 : 0}>
              {[
                '起草三个版本|Draft three options',
                '按批注修改|Revise from notes',
                '按我的语气改|Match my voice',
                '审阅全文|Review',
              ].map((s) => (
                <option key={s}>{t(s)}</option>
              ))}
            </select>
          </Field>
          <p>
            {t(
              '可能发送正文、选题、所选参考、公开事实和已启用的文风样本。批注改稿还会包含批注。|May include text, brief, selected sources, facts and enabled style samples. Revisions include notes.',
            )}
          </p>
          <small>
            <LockKeyhole /> {t('始终排除仅本机备注|Private notes always excluded')}
          </small>
          <Row>
            <Btn disabled>{t('确认发送 · 演示停用|Send unavailable')}</Btn>
            <Btn tone="primary" onClick={pop}>
              {t('继续手写|Keep writing')}
            </Btn>
          </Row>
        </Modal>
      )
    case 'check':
      return (
        <Modal title="发前检查|Before publishing">
          <p>
            {t(
              '核对数字、引文和来源。相似片段只提示复核。|Check numbers, quotes and sources. Matches only flag text for review.',
            )}
          </p>
          <div className="list">
            {[
              [t('数字|Numbers'), dest.body.match(/\d+(?:\.\d+)?/g)],
              [t('引文|Quotes'), dest.body.match(/[“「].+?[”」]/g)],
              [t('链接|Links'), dest.body.match(/https?:\/\/[^\s]+/g)],
              [
                t('与素材重合|Source matches'),
                db.items.filter((i) => i.body.length > 5 && dest.body.includes(i.body)).map((i) => i.title),
              ],
            ].map(([head, l]) => (
              <div key={head}>
                <b>{head}</b>
                <p>{l?.join(' · ') || '—'}</p>
              </div>
            ))}
          </div>
          <small>
            {t('仅在示例库内检查完整片段，未核实事实。|Exact sample matches only. Facts unverified.')}
          </small>
          <Btn tone="primary" onClick={pop}>
            {t('返回|Back')}
          </Btn>
        </Modal>
      )
    case 'draftInfo':
      return (
        <Modal title="稿件详情|Draft details">
          <h3>{labelOf(x)}</h3>
          <p className="prose">{x.body}</p>
          {x.published ? (
            <Go to="review" tone="primary" />
          ) : (
            <Btn
              onClick={() => {
                changeDraft(x, { archived: false })
                pop()
              }}
            >
              {t('恢复|Restore')}
            </Btn>
          )}
        </Modal>
      )
    case 'beforeAction':
      return (
        <Modal title="先保存当前修改？|Save your edits first?">
          <p>
            {t(
              '此稿的正文或资料有改动。保存新版本后，继续刚才的操作。|Save the current draft and context before continuing.',
            )}
          </p>
          <Row>
            <Btn
              tone="primary"
              disabled={!d.body.trim()}
              onClick={() => {
                if (!save(d, false)) return
                if (x === 'archive') {
                  changeDraft(d, { archived: true })
                  patch({ editor: blank() })
                  exit('已存档，可从草稿箱恢复|Saved and archived')
                } else open(x, { ...d, at: time() })
              }}
            >
              {t('保存并继续|Save and continue')}
            </Btn>
            <Btn onClick={pop}>{t('返回编辑|Back to editing')}</Btn>
          </Row>
        </Modal>
      )
    case 'delete':
      return (
        <Modal title="删除这篇示例草稿？|Delete this demo draft?">
          <p>{cap(labelOf(x))}</p>
          <Row>
            <Btn
              tone="danger"
              onClick={() => {
                patch({
                  drafts: db.drafts.filter((z) => z.id !== x.id),
                  editor: d.id === x.id ? blank() : d,
                })
                exit('已删除|Deleted')
              }}
            >
              {t('删除草稿和历史|Delete draft and history')}
            </Btn>
            <Btn onClick={pop}>{t('取消|Cancel')}</Btn>
          </Row>
        </Modal>
      )
    case 'more':
      return (
        <Modal title="稿件操作|Draft actions">
          <h3>{cap(labelOf(dest))}</h3>
          <div className="actions-menu">
            <Btn
              icon={Copy}
              onClick={() => {
                pop()
                copyText(dest.body, notify)
              }}
            >
              {t('复制正文|Copy text')}
            </Btn>
            <Btn icon={ShieldCheck} onClick={() => open('check', dest)}>
              {t('发前检查|Checks')}
            </Btn>
            {!dest.archived && !dest.published && (
              <>
                <Btn icon={Files} onClick={() => useDraft('formats')}>
                  {t('一稿多用|Repurpose')}
                </Btn>
                <Btn icon={ImagePlus} onClick={() => useDraft(null, 'media')}>
                  {t('串推与配图|Images')}
                </Btn>
                <Btn icon={WandSparkles} onClick={() => useDraft('rewrite')}>
                  {t('文本改写|Rewrite')}
                </Btn>
                <Btn icon={FileText} onClick={() => useDraft('card')}>
                  {t('文字卡片|Text card')}
                </Btn>
                {db.drafts.some((r) => r.id === dest.id) && (
                  <>
                    <Btn icon={CalendarDays} onClick={() => open('schedule', dest)}>
                      {t('发布提醒|Reminder')}
                    </Btn>
                    <Btn
                      icon={Send}
                      onClick={() => (changed ? open('beforeAction', 'publish') : open('publish', dest))}
                    >
                      {t('手动发布|Publish manually')}
                    </Btn>
                    {!dest.due && (
                      <Btn
                        icon={Archive}
                        onClick={() => {
                          if (changed) return open('beforeAction', 'archive')
                          changeDraft(dest, { archived: true })
                          if (dest.id === d.id) patch({ editor: blank() })
                          exit('已归档，可在草稿箱恢复|Archived. Restore from Drafts.')
                        }}
                      >
                        {t('归档|Archive')}
                      </Btn>
                    )}
                  </>
                )}
              </>
            )}
            {route === 'drafts' && !dest.published && (
              <Btn icon={Trash2} tone="danger" onClick={() => open('delete', dest)}>
                {t('删除|Delete')}
              </Btn>
            )}
          </div>
        </Modal>
      )
    default:
      return null
  }
}
