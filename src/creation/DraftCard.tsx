import {
  ArrowRight,
  ArrowUpRight,
  ArrowLeft,
  Ellipsis,
  FileText,
  ListChecks,
  PanelLeftOpen,
} from 'lucide-react'
import { draftName, revisionPath } from './draftLinks'
import { ReadPublication } from './ReadPublication'
import { locked } from '../../shared/delivery'
import { DeliveryPanel } from './DeliveryPanel'
import { useEffect, useState } from 'react'
import { PenLine, ExternalLink, Trash2, Clock3 } from 'lucide-react'
import type { Draft } from '../../shared/types'
import { authorOf, goals, publishedPost } from '../../shared/creator'
import { A, useApp, useQuery, t, relative, intent, useJob, request } from '../core'
import { Button, Tag, CopyButton, Modal } from '../components/ui'
import { Stats } from '../components/Post'
import { Report } from '../components/AI'
import { ThreadEditor } from './ThreadEditor'
import { PreviewVideo } from './Footage'
import { Images } from './MediaShelf'
import { postLength } from '../../shared/thread'
import { Originality } from './Originality'
import { TimeForm } from './Planner'
import { CreationRecord } from './Record'
export function DraftCard({ draft: d, back }: { draft: Draft; back: () => void }) {
  const { w, act } = useApp(),
    [q] = useQuery(),
    [text, set] = useState(d.text),
    [mode, open] = useState(() => {
      if (q.get('draft') !== d.id || locked(d.delivery)) return ''
      if (q.get('register') && !d.url) return 'publish'
      const panel = q.get('panel')
      if (panel === 'thread' && d.derivation?.format !== 'X 长文') return panel
      return panel === 'record' || panel === 'review' ? panel : ''
    }),
    [link, url] = useState(d.url || '')
  const { busy, run, error } = useJob()
  const [assisted, setAssisted] = useState(false)
  const frozen = locked(d.delivery)
  const thread = !!d.parts && d.parts.length > 1
  const story = d.derivation?.format === 'X 长文'
  const posted = d.status === '已发布'
  const tracked = posted ? publishedPost(d, w.posts) : null
  const save = async (extra: object = {}, msg = '已保存') => {
    const result = await act(
      'draft',
      {
        id: d.id,
        expected: d.updated,
        ...(mode === 'edit' ? { text, manualEdit: !assisted, assisted } : {}),
        ...extra,
      },
      msg,
    )
    if (result !== undefined) open('')
  }
  const adapt = () =>
    run(async () => {
      const { result } = await request<{ result: string }>('generate', { op: 'voice', text })
      set(result)
      setAssisted(true)
      open('edit')
    })

  const canEdit = d.status === '草稿' && !frozen && !thread
  const longTitle = draftName(d)
  const editorPath = revisionPath(d.id)
  return (
    <article className="draft-reader porcelain" id={'draft-' + d.id}>
      <header className="reader-bar line">
        <button className="icon back-list" aria-label={t('返回草稿箱')} onClick={back}>
          <ArrowLeft size={18} />
        </button>
        <span className="line muted small grow ellipsis">
          <FileText size={17} />
          {story
            ? t('X 长文')
            : thread
              ? d.parts!.length + ' ' + t('条串推')
              : t('短帖') + ' · ' + postLength(d.text) + ' / 280'}
        </span>
        {!frozen && (
          <Button size="sm" tone="ghost" onClick={() => open('more')} aria-label={t('更多操作')}>
            <span>{t('更多')}</span>
            <Ellipsis />
          </Button>
        )}
        {canEdit ? (
          <A className="btn primary" to={editorPath}>
            <PenLine />
            {t('继续写')}
          </A>
        ) : !frozen && thread ? (
          <Button tone="primary" onClick={() => open('thread')}>
            串推与配图
          </Button>
        ) : posted ? (
          <A className="btn primary" to={'/studio?tab=review&draft=' + d.id}>
            {t('发布复盘')}
          </A>
        ) : (
          <Tag>{t(d.status)}</Tag>
        )}
      </header>
      <div className="reader-body stack" tabIndex={0}>
        {(d.brief?.title || d.brief?.topic || d.derivation?.title) && <h2>{longTitle}</h2>}
        <div className="line muted small wrap">
          {t(d.mode)} · {relative(d.updated)}
          {d.brief && <> · {t(goals[d.brief.goal])}</>}
          {!!d.citations?.length && (
            <button className="link" onClick={() => open('record')}>
              {t('知识引用')} · {d.citations.length}
            </button>
          )}
          {d.versions?.length ? (
            <button className="link" onClick={() => open('record')}>
              {d.versions.length + 1} {t('个版本')}
            </button>
          ) : null}
          {d.selected && <Tag tone="good">{t(d.selectedHistory ? '已选用历史稿' : '已选')}</Tag>}
        </div>
        <p className="reader-copy pre">{d.text}</p>
        {d.parts?.map((part, i) =>
          part.images.length || part.video ? (
            <div className="stack-xs" key={i}>
              {thread && (
                <small>
                  {t('串推')} {i + 1}
                </small>
              )}
              <Images ids={part.images} download />
              {part.video && <PreviewVideo id={part.video} />}
            </div>
          ) : null,
        )}
        {d.derivation && (
          <div className="line wrap small">
            <A className="link" to={'/drafts?draft=' + d.derivation.sourceId}>
              {t('查看来源稿')} <ArrowRight aria-hidden="true" size={15} />
            </A>
            {d.derivation.title}
          </div>
        )}
        {d.quote && (
          <a className="link small" href={d.quote} target="_blank" rel="noreferrer">
            {t('引用')} · {d.quote}
          </a>
        )}
        {d.brief?.angle && <p className="muted small">{d.brief.angle}</p>}
        {d.source && (
          <A className="small link" to={'/insight/' + d.source}>
            {t('回看参考帖')} <ArrowUpRight aria-hidden="true" size={15} />
          </A>
        )}
        {d.scheduled && (
          <small className="line">
            <Clock3 size={14} />
            {new Date(d.scheduled).toLocaleString()} {t('提醒')}{' '}
            <button className="link" onClick={() => save({ scheduled: null })}>
              {t('取消提醒')}
            </button>
          </small>
        )}
        {posted && (
          <A to={'/studio?tab=review&draft=' + d.id} className="link small">
            查看发布复盘
          </A>
        )}
        {tracked ? (
          <div className="inset between">
            <Stats post={tracked} views />
            <A
              className="link"
              to={w.me.browserOnly ? '/insight/' + tracked.id : '/account?tab=posts&post=' + tracked.id}
            >
              {t('跟踪详情')}
            </A>
          </div>
        ) : (
          posted && (
            <div className="line wrap">
              <a href={d.url} className="link" target="_blank" rel="noreferrer">
                {t('看已发布的帖子')} <ArrowUpRight aria-hidden="true" size={15} />
              </a>
              {d.url && <ReadPublication id={d.id} />}
            </div>
          )
        )}

        <DeliveryPanel draft={d} />
      </div>
      <footer className="reader-bar line">
        {canEdit && d.versions?.length ? (
          <A className="btn light" to={editorPath}>
            <PanelLeftOpen />
            {t('对照上一稿')}
          </A>
        ) : (
          <Button tone="light" onClick={() => open('record')}>
            {t('创作记录')}
          </Button>
        )}
        {!frozen && (
          <Button tone="ghost" onClick={() => open('review')}>
            <ListChecks />
            {t('发前检查')}
          </Button>
        )}
        <div className="grow" />
        <CopyButton value={d.text} />
      </footer>
      {mode === 'edit' && (
        <Modal
          wide
          title="编辑正文"
          close={() => {
            set(d.text)
            setAssisted(false)
            open('')
          }}
        >
          <div className="stack">
            <textarea autoFocus value={text} rows={12} onChange={(e) => set(e.target.value)} />
            <div className="actions">
              <Button tone="primary" disabled={!text.trim()} onClick={() => save()}>
                {t('保存修改')}
              </Button>
              <Button
                onClick={() => {
                  set(d.text)
                  setAssisted(false)
                  open('')
                }}
              >
                {t('取消')}
              </Button>
            </div>
          </div>
        </Modal>
      )}
      {mode === 'more' && !frozen && (
        <Modal title="更多操作" close={() => open('')}>
          <div className="stack reader-actions">
            <h3>{t('排期与发布')}</h3>
            <div className="actions">
              {!thread && !story && (
                <a
                  href={intent(text + (d.quote ? '\n' + d.quote : ''))}
                  className="btn sm"
                  target="_blank"
                  rel="noreferrer"
                >
                  <ExternalLink />
                  {t('去 X 发布')}
                </a>
              )}
              <Button size="sm" onClick={() => open('publish')}>
                {posted ? t('修改链接') : t('标记已发布')}
              </Button>

              {d.status === '草稿' && (
                <Button size="sm" onClick={() => open('schedule')}>
                  {t(d.scheduled ? '修改提醒' : '发布提醒')}
                </Button>
              )}
            </div>
            <hr />
            <h3>{t('创作工具')}</h3>
            <div className="actions">
              <A className="btn sm" to={'/studio?tab=versions&draft=' + d.id}>
                {t(story ? '长文预览与导出' : '一稿多用')}
              </A>
              {!story && (
                <Button size="sm" onClick={() => open('thread')}>
                  串推与配图
                </Button>
              )}
              <Button size="sm" onClick={() => open('record')}>
                {t(d.versions?.length ? '创作记录与历史' : '创作记录')}
              </Button>
              {!thread && (
                <Button size="sm" onClick={adapt} busy={busy}>
                  {t('AI 按我的语气改')}
                </Button>
              )}
              <Button size="sm" onClick={() => open('review')}>
                {t('发前检查')}
              </Button>
              <A className="btn sm" to={'/tools/rewrite-text?draft=' + d.id}>
                {t('文本改写')}
              </A>
              <A className="btn sm" to={'/textcard/editor/?draft=' + d.id}>
                {t('做文字卡片')}
              </A>

              {!canEdit && !thread && (
                <Button size="sm" onClick={() => open('edit')}>
                  {t('编辑正文')}
                </Button>
              )}
            </div>
            <hr />
            <div className="actions">
              <Button size="sm" onClick={() => save({ status: d.status === '归档' ? '草稿' : '归档' })}>
                {d.status === '归档' ? t('恢复') : t('归档')}
              </Button>
              <Button size="sm" tone="danger" onClick={() => open('delete')}>
                <Trash2 />
                {t('删除')}
              </Button>
            </div>
            {error && <p className="bad">{t(error)}</p>}
          </div>
        </Modal>
      )}
      {mode === 'thread' && <ThreadEditor draft={d} close={() => open('')} />}
      {mode === 'review' && (
        <Modal title={t('发前检查')} close={() => open('')}>
          <div className="stack">
            <p>
              {text.length} {t('字，')}
              {text.split('\n').length} {t('行，')}
              {(text.match(/https?:\/\//g) || []).length} {t('个链接')}
            </p>
            <p>
              {/〔.*?〕|待补|TODO/.test(text) ? t('有占位内容没有替换。') : t('未发现未替换的模板标记。')}
            </p>
            <Originality draft={d} close={() => open('')} />
            <Report op="review" text={text} label={t('检查内容')} />
            <A to="/account?tab=health" className="link">
              {t('检查账号健康与风险')}
            </A>
          </div>
        </Modal>
      )}
      {mode === 'record' && (
        <Modal wide title="创作记录" close={() => open('')}>
          <CreationRecord
            draft={d}
            close={() => open('')}
            restore={
              thread || frozen
                ? undefined
                : (value) => {
                    set(value)
                    setAssisted(true)
                    open('edit')
                  }
            }
          />
        </Modal>
      )}
      {mode === 'publish' && (
        <Modal title={t('标记已发布')} close={() => open('')}>
          <form
            className="stack"
            onSubmit={(e) => {
              e.preventDefault()
              save({ status: '已发布', url: link, scheduled: null }, '已登记帖子')
            }}
          >
            {!posted && <PublishedMatches id={d.id} url={url} />}
            <label className="field">
              {t('粘贴已发布的 X 帖子链接')}
              <input
                type="url"
                required
                value={link}
                onChange={(e) => url(e.target.value)}
                placeholder={'https://x.com/' + (authorOf(w) || 'username') + '/status/…'}
              />
            </label>
            <p className="muted">{t('只登记链接，不会发送帖子。')}</p>
            {!authorOf(w) && (
              <p className="small">{t('只关联当前草稿，不切换工作区，也不会验证账号所有权。')}</p>
            )}
            <Button type="submit" tone="primary">
              {t('确认登记')}
            </Button>
          </form>
        </Modal>
      )}
      {mode === 'schedule' && (
        <TimeForm
          item={{ id: d.id, title: d.text, draft: d, at: d.scheduled }}
          initial={d.scheduled || d.planned || Date.now() + 3600000}
          close={() => open('')}
        />
      )}
      {mode === 'delete' && (
        <Modal title={t('删除这条草稿？')} close={() => open('')}>
          <div className="stack">
            <p>{t('草稿和历史版本将一起从本地移除。')}</p>
            <div className="actions end">
              <Button onClick={() => open('')}>{t('取消')}</Button>
              <Button
                tone="danger"
                onClick={() => act('draft', { id: d.id, expected: d.updated, delete: true }, '已删除')}
              >
                {t('确认删除')}
              </Button>
            </div>
          </div>
        </Modal>
      )}
    </article>
  )
}

function PublishedMatches({ id, url }: { id: string; url: (s: string) => void }) {
  type Matches = { id: string; text: string; url: string; coverage: number }[]
  const [matches, set] = useState<Matches>([])
  const { error, run } = useJob()
  useEffect(() => {
    void run(async () =>
      set((await request<{ matches: Matches }>('draft-check/' + id, { kind: 'match' })).matches),
    )
  }, [id, run])
  return (
    <>
      {error && <span className="bad">{error}</span>}
      {matches.map((p) => (
        <div key={p.id} className="inset stack-xs">
          <b>
            {t('候选原帖')} · {p.coverage}% {t('文本重合')}
          </b>
          <p className="clamp">{p.text}</p>
          <div className="actions">
            <a href={p.url} target="_blank" className="link" rel="noreferrer">
              {t('核对原帖')} <ArrowUpRight aria-hidden="true" size={15} />
            </a>
            <Button size="sm" onClick={() => url(p.url)}>
              填入此链接
            </Button>
          </div>
        </div>
      ))}
    </>
  )
}
