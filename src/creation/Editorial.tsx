import { useEffect, useRef, useState } from 'react'
import { MessageSquarePlus, Sparkles, Undo2 } from 'lucide-react'
import type { Draft } from '../../shared/types'
import { asSections } from '../../shared/thread'
import { locked } from '../../shared/delivery'
import {
  anchored,
  articleLength,
  articleTitle,
  pendingComments,
  type Anchor,
  type Question,
  type RevisionPreview,
} from '../../shared/editorial'
import { request, useApp, t, useJob } from '../core'
import { Textarea, selectTextareaRange, Button, CopyButton, Modal, Tag } from '../components/ui'
import { Diff } from '../components/Diff'
import { WriterSelect } from '../components/WriterSelect'
import { Images, MediaShelf } from './MediaShelf'
import { PreviewVideo } from './Footage'
import { ArticleTools } from './ArticleTools'
import { BackgroundFields, emptyBackground } from './BackgroundFields'
import './editorial.css'

const contents = (d: Draft) => ({
  title: articleTitle(d),
  sections: asSections(d).map((p) => p.text),
  background: d.background || emptyBackground,
  images: articleTitle(d) !== undefined ? asSections(d)[0].images : undefined,
})

export function Editorial({ draft, close }: { draft: Draft; close: () => void }) {
  const { reload, toast } = useApp()
  const [d, base] = useState(draft)
  const [fields, edit] = useState(() => contents(draft))
  const [remote, changed] = useState<Draft>()
  const [anchor, select] = useState<Anchor>()
  const [reply, answer] = useState('')
  const [note, write] = useState('')
  const [questions, review] = useState<Question[]>()
  const [preview, compare] = useState<RevisionPreview>()
  const [discard, confirm] = useState(false)
  const [history, show] = useState(false)
  const [remove, ask] = useState('')
  const [syncError, warn] = useState('')
  const [uploading, upload] = useState(false)
  const { busy, run, error } = useJob()
  const sections = asSections(d)
  const comments = d.annotations || []
  const open = comments.filter((c) => !c.resolved)
  const pending = pendingComments(d)
  const saved = contents(d)
  const dirty = JSON.stringify(saved) !== JSON.stringify(fields)
  const unsaved = dirty || !!note.trim() || !!preview || !!questions?.length
  const blocked = busy || uploading || !!remote || d.status !== '草稿' || locked(d.delivery)
  const updating = blocked || !!preview || !!questions?.length
  const inputs = useRef(new Map<number, HTMLTextAreaElement>())
  const panel = useRef<HTMLDivElement>(null)
  const composer = useRef<HTMLTextAreaElement>(null)
  const source = { id: d.id, expected: d.updated }
  function reset(next: Draft) {
    base(next)
    edit(contents(next))
    select(undefined)
    compare(undefined)
    review(undefined)
    answer('')
    write('')
    ask('')
    confirm(false)
    changed(undefined)
  }
  useEffect(() => {
    if (busy || uploading) return
    let active = true
    async function check() {
      if (document.visibilityState !== 'visible') return
      try {
        const { draft: latest } = await request<{ draft?: Draft }>(
          'editorial/' + d.id + '?since=' + d.updated,
        )
        if (!active) return
        warn('')
        if (latest && latest.updated > d.updated) {
          if (unsaved || reply || anchor) changed(latest)
          else {
            reset(latest)
            void reload().catch(() => {})
          }
        }
      } catch (e) {
        if (active) warn((e as Error).message)
      }
    }
    const timer = setInterval(check, 5000)
    window.addEventListener('focus', check)
    return () => {
      active = false
      clearInterval(timer)
      window.removeEventListener('focus', check)
    }
  }, [d.id, d.updated, unsaved, busy, uploading, reply, anchor, reload])

  const save = (change: object, message = '已保存') =>
    run(async () => {
      const { result } = await request<{ result: Draft }>('action/editorial', { ...source, ...change })
      reset(result)
      await reload()
      toast(message)
    })
  const inspect = () =>
    run(async () => {
      const items = await request<Question[]>('editorial/questions', source)
      if (!items.length) return toast('没有新的可定位问题')
      review(items)
    })
  const revise = () =>
    run(async () => {
      compare(await request<RevisionPreview>('editorial/revise', source))
      panel.current?.closest('dialog')?.scrollTo(0, 0)
    })
  const jump = (a: Anchor) => {
    const node = inputs.current.get(a.part)
    if (!node || dirty || !anchored(d, a)) return
    selectTextareaRange(node, a.start, a.start + a.quote.length)
    select(a)
  }
  function startReply(id: string) {
    select(undefined)
    answer(id)
    composer.current?.focus()
    composer.current?.scrollIntoView({ block: 'center' })
  }
  const comment = () =>
    reply
      ? save({ op: 'reply', comment: reply, text: note }, '已回复')
      : save({ op: 'add', text: note, anchor }, '已添加批注')
  const canAct = !dirty && !updating && !note.trim()
  const heading = (part: number) =>
    part === -1
      ? t('长文标题')
      : sections.length === 1
        ? t('正文')
        : t('第') + ' ' + (part + 1) + ' ' + t('条')
  const editor = (part: number, value: string) => {
    const item = sections[part]
    const after = part === -1 ? preview?.title : preview?.sections[part]
    function mark(node: HTMLTextAreaElement, clear = false) {
      if (dirty || reply || note.trim()) return
      const { selectionStart: start, selectionEnd: end } = node
      const quote = value.slice(start, end)
      if (quote.trim()) select({ part, start, quote })
      else if (clear) select(undefined)
    }
    return (
      <div className="stack-xs" key={part}>
        <div className="between">
          <b>{heading(part)}</b>
          <small className="muted">
            {part !== -1 && fields.title !== undefined ? articleLength(value) : value.length} {t('字')}
          </small>
        </div>
        {preview ? (
          <Diff before={value} after={after ?? value} mode="diff" />
        ) : (
          <Textarea
            variant="editor"
            aria-label={heading(part)}
            value={value}
            rows={part === -1 ? 2 : sections.length > 1 ? 4 : 12}
            maxLength={part === -1 ? 160 : 30000}
            ref={(node) => {
              if (node) inputs.current.set(part, node)
              else inputs.current.delete(part)
            }}
            readOnly={updating || !!note.trim()}
            onChange={(e) => {
              const next = e.target.value
              edit(
                part === -1
                  ? { ...fields, title: next }
                  : { ...fields, sections: fields.sections.map((v, i) => (i === part ? next : v)) },
              )
              select(undefined)
            }}
            onSelect={(e) => mark(e.currentTarget)}
            onKeyUp={(e) => mark(e.currentTarget, true)}
            onPointerUp={(e) => mark(e.currentTarget, true)}
            onBlur={(e) => mark(e.currentTarget)}
          />
        )}
        {item && <Images ids={fields.images ?? item.images} />}
        {item?.video && <PreviewVideo id={item.video} />}
      </div>
    )
  }

  return (
    <Modal
      wide
      className="editorial"
      title="批注改稿"
      close={() => {
        if (busy || uploading) return
        if (!unsaved) return close()
        confirm(true)
        panel.current?.closest('dialog')?.scrollTo(0, 0)
      }}
    >
      <div ref={panel} className="stack">
        {discard && (
          <div className="inset actions">
            <b>{t('还有未保存的修改')}</b>
            <Button onClick={() => confirm(false)}>继续编辑</Button>
            <Button tone="danger" onClick={close}>
              放弃修改
            </Button>
          </div>
        )}
        {remote && (
          <div className="inset stack-sm">
            <strong className="warn">
              {t('另一处已更新这篇稿件。你的内容仍在下方，请先核对两个版本。')}
            </strong>
            <Diff before={fields.sections.join('\n\n')} after={remote.text} mode="diff" />
            {fields.title !== articleTitle(remote) && (
              <Diff before={fields.title || ''} after={articleTitle(remote) || ''} mode="diff" />
            )}
            {(['facts', 'privateNotes'] as const).map(
              (key) =>
                fields.background[key] !== (remote.background?.[key] || '') && (
                  <Diff
                    key={key}
                    before={fields.background[key]}
                    after={remote.background?.[key] || ''}
                    mode="diff"
                  />
                ),
            )}
            <div className="actions">
              <Button
                onClick={() => {
                  reset(remote)
                  void reload()
                }}
              >
                载入对方版本
              </Button>
              <CopyButton value={fields.sections.join('\n\n')} label="复制我的正文" />
              {asSections(remote).length === fields.sections.length &&
                !locked(remote.delivery) &&
                remote.status === '草稿' && (
                  <Button
                    onClick={() => {
                      const latest = contents(remote)
                      base(remote)
                      edit({
                        title: fields.title === saved.title ? latest.title : fields.title,
                        sections: fields.sections.map((s, i) =>
                          s === saved.sections[i] ? latest.sections[i] : s,
                        ),
                        background: {
                          facts:
                            fields.background.facts === saved.background.facts
                              ? latest.background.facts
                              : fields.background.facts,
                          privateNotes:
                            fields.background.privateNotes === saved.background.privateNotes
                              ? latest.background.privateNotes
                              : fields.background.privateNotes,
                        },
                        images:
                          fields.images?.join() === saved.images?.join() ? latest.images : fields.images,
                      })
                      select(undefined)
                      compare(undefined)
                      review(undefined)
                      changed(undefined)
                      if (!remote.annotations?.some((c) => c.id === reply)) answer('')
                    }}
                  >
                    保留我的修改继续编辑
                  </Button>
                )}
            </div>
          </div>
        )}
        {syncError && <span className="bad">{syncError}</span>}
        {(locked(d.delivery) || d.status !== '草稿') && (
          <span className="warn">{t('稿件状态已变化，当前只读。')}</span>
        )}
        {preview && (
          <div className="between inset">
            <b>{t('修改预览 · 原稿尚未改变')}</b>
            <div className="actions">
              <Button disabled={blocked} onClick={() => compare(undefined)}>
                放弃本次改稿
              </Button>
              <Button
                tone="primary"
                disabled={blocked}
                busy={busy}
                onClick={() => save({ op: 'apply', revision: preview.revision }, '已应用改稿')}
              >
                应用改稿与回复
              </Button>
            </div>
          </div>
        )}
        <div className="editorial-grid">
          <div className="stack">
            {fields.title !== undefined && editor(-1, fields.title)}
            {fields.title !== undefined && !preview && (
              <ArticleTools
                disabled={updating || !!note.trim()}
                title={fields.title}
                body={fields.sections[0]}
                input={() => inputs.current.get(0)}
                change={(s) => {
                  edit({ ...fields, sections: [s] })
                  select(undefined)
                }}
              />
            )}
            {fields.sections.map((value, i) => editor(i, value))}
            {fields.images &&
              !sections[0].video &&
              !busy &&
              !remote &&
              !preview &&
              !questions?.length &&
              !note.trim() &&
              !locked(d.delivery) &&
              d.status === '草稿' && (
                <details className="compose-options">
                  <summary>
                    {t('长文配图')} <span className="muted small">{fields.images.length}/4</span>
                  </summary>
                  <MediaShelf
                    value={fields.images}
                    onImport={upload}
                    onChange={(images) => edit((prev) => ({ ...prev, images }))}
                  />
                </details>
              )}
            <BackgroundFields
              disabled={updating || !!note.trim()}
              value={fields.background}
              change={(background) => edit({ ...fields, background })}
            />
            {dirty && (
              <div className="actions">
                <Button
                  tone="primary"
                  busy={busy}
                  disabled={updating || !!note.trim() || fields.sections.some((s) => !s.trim())}
                  onClick={() => save({ op: 'save', ...fields })}
                >
                  保存正文与资料
                </Button>
                <Button disabled={updating} onClick={() => edit(saved)}>
                  取消修改
                </Button>
              </div>
            )}
            {!preview && d.revisionUndo && (
              <Button disabled={!canAct} onClick={() => save({ op: 'undo' }, '已撤回改稿和回复')}>
                <Undo2 />
                {t('撤回上次改稿')}
              </Button>
            )}
          </div>
          <div className="stack">
            <div className="between">
              <b>
                {t('批注')} · {open.length}
              </b>
              {comments.length > open.length && (
                <button className="link small" onClick={() => show(!history)}>
                  {t(history ? '隐藏已解决' : '查看已解决')}
                </button>
              )}
            </div>
            {!preview && !questions?.length && (
              <>
                {dirty && (
                  <span className="warn small">{t('请先保存正文和资料，再划词批注或使用 AI。')}</span>
                )}
                <div className="stack-sm">
                  {reply ? (
                    <div className="between">
                      <span className="clamp">
                        {t('回复')} · {comments.find((c) => c.id === reply)?.messages.at(-1)?.text}
                      </span>
                      <button className="link small" onClick={() => answer('')}>
                        {t('取消回复')}
                      </button>
                    </div>
                  ) : (
                    anchor && (
                      <div className="source-note stack-xs">
                        <span className="clamp">{anchor.quote}</span>
                        <button className="link small" onClick={() => select(undefined)}>
                          {t('取消选区')}
                        </button>
                      </div>
                    )
                  )}
                  <Textarea
                    ref={composer}
                    aria-label={t(reply ? '回复批注' : '新批注')}
                    value={note}
                    rows={3}
                    maxLength={1000}
                    disabled={updating || (dirty && !note)}
                    placeholder={t(
                      reply
                        ? '补充说明或回答问题'
                        : anchor
                          ? '说明这里需要怎么改'
                          : '选中原文，或直接给全文写批注',
                    )}
                    onChange={(e) => write(e.target.value)}
                  />
                  {anchor && anchor.quote.length > 1200 && (
                    <small className="warn">{t('选区请缩短到 1,200 字以内。')}</small>
                  )}
                  <div className="actions">
                    <Button
                      size="sm"
                      disabled={dirty || updating || !note.trim() || (anchor?.quote.length || 0) > 1200}
                      onClick={comment}
                    >
                      <MessageSquarePlus />
                      {t(reply ? '回复批注' : anchor ? '添加划词批注' : '添加全文批注')}
                    </Button>
                    <Button size="sm" disabled={!canAct} onClick={inspect}>
                      AI 审阅
                    </Button>
                  </div>
                </div>
                <div className="editorial-revise stack-sm">
                  <WriterSelect />
                  <Button tone="primary" busy={busy} disabled={!canAct || !pending.length} onClick={revise}>
                    <Sparkles />
                    {t('按批注修改')} · {pending.length}
                  </Button>
                  <small className="muted">
                    {t('AI 会收到正文、核对资料和启用的写作偏好。改稿还会附上待处理批注，先预览再应用。')}
                  </small>
                </div>
              </>
            )}
            {!!questions?.length && (
              <div className="stack-sm">
                <b>{t('建议向你确认的问题')}</b>
                {questions.map((q, i) => (
                  <div className="inset stack-xs" key={i}>
                    {q.anchor && <span className="muted clamp">{q.anchor.quote}</span>}
                    <p>{q.text}</p>
                    <button
                      className="link small"
                      disabled={busy}
                      onClick={() => review(questions.filter((_, j) => i !== j))}
                    >
                      {t('忽略')}
                    </button>
                  </div>
                ))}
                <div className="actions">
                  <Button
                    tone="primary"
                    disabled={blocked}
                    onClick={() => save({ op: 'questions', questions }, '已添加批注')}
                  >
                    加入批注
                  </Button>
                  <Button disabled={busy} onClick={() => review(undefined)}>
                    取消
                  </Button>
                </div>
              </div>
            )}
            {error && <p className="bad">{error}</p>}
            {comments
              .filter((c) => history || !c.resolved)
              .map((c) => {
                const a = c.anchor
                const detached = !!a && !anchored(d, a)
                const decision = preview?.revision.replies.find((r) => r.id === c.id)
                return (
                  <article className="inset stack-sm" key={c.id}>
                    <div className="line wrap">
                      {c.resolved ? (
                        <Tag>已解决</Tag>
                      ) : detached ? (
                        <Tag tone="bad">原文已变化</Tag>
                      ) : c.messages.at(-1)?.by === 'ai' ? (
                        <Tag>等你回复</Tag>
                      ) : (
                        <Tag tone="good">待处理</Tag>
                      )}
                      <small className="muted">{a ? heading(a.part) : t('全文')}</small>
                    </div>
                    {a && (
                      <button
                        className="editorial-quote clamp"
                        disabled={detached || dirty || updating}
                        onClick={() => jump(a)}
                      >
                        {a.quote}
                      </button>
                    )}
                    {c.messages.map((m, i) => (
                      <p key={i} className="pre">
                        <b className="small muted">{m.by === 'me' ? t('我') : 'AI'}　</b>
                        {m.text}
                      </p>
                    ))}
                    {decision && (
                      <div className="source-note">
                        <b>{t(decision.resolved ? '建议解决' : '待确认')}</b>
                        <p>{decision.reply}</p>
                      </div>
                    )}
                    {!preview && (
                      <div className="actions">
                        {detached && (
                          <Button
                            size="sm"
                            disabled={!canAct || !anchor || anchor.quote.length > 1200}
                            onClick={() => save({ op: 'attach', comment: c.id, anchor })}
                          >
                            关联新选区
                          </Button>
                        )}
                        <Button size="sm" disabled={!canAct} onClick={() => startReply(c.id)}>
                          回复
                        </Button>
                        <Button
                          size="sm"
                          disabled={!canAct}
                          onClick={() => save({ op: 'resolve', comment: c.id, resolved: !c.resolved })}
                        >
                          {t(c.resolved ? '重新打开' : '解决')}
                        </Button>
                        <Button
                          size="sm"
                          disabled={!canAct}
                          tone="ghost"
                          onClick={() =>
                            remove === c.id ? save({ op: 'remove', comment: c.id }) : ask(c.id)
                          }
                        >
                          {t(remove === c.id ? '确认删除' : '删除')}
                        </Button>
                      </div>
                    )}
                  </article>
                )
              })}
          </div>
        </div>
      </div>
    </Modal>
  )
}
