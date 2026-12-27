import { ReadPublication } from './ReadPublication'
import { locked } from '../../shared/delivery'
import { DeliveryPanel } from './DeliveryPanel'
import { useEffect, useState } from 'react'
import {
  PenLine,
  ExternalLink,
  Trash2,
  Clock3,
  History,
  CalendarDays,
  ShieldCheck,
  MessageSquarePlus,
  Link2,
  ChevronDown,
} from 'lucide-react'
import type { Draft } from '../../shared/types'
import { authorOf, goals, publishedPost } from '../../shared/creator'
import { A, useApp, useQuery, t, relative, intent, useJob, request } from '../core'
import { Input, Button, Tag, CopyButton, Modal } from '../components/ui'
import { Stats } from '../components/Post'
import { Report } from '../components/AI'
import { ThreadEditor } from './ThreadEditor'
import { PreviewVideo } from './Footage'
import { Images } from './MediaShelf'
import { postLength } from '../../shared/thread'
import { Originality } from './Originality'
import { TimeForm } from './Planner'
import { Manuscript } from './Manuscript'
import { CreationRecord } from './Record'
import { Editorial } from './Editorial'
import { articleLength, articleTitle } from '../../shared/editorial'
export function DraftCard({ draft: d }: { draft: Draft }) {
  const [active, open] = useState(false)
  return (
    <>
      <DraftBody key={d.updated} draft={d} annotate={() => open(true)} />
      {active && <Editorial draft={d} close={() => open(false)} />}
    </>
  )
}
function DraftBody({ draft: d, annotate }: { draft: Draft; annotate: () => void }) {
  const { w, act } = useApp(),
    [q] = useQuery(),
    [text, set] = useState(d.text),
    [title, rename] = useState(articleTitle(d)),
    [mode, open] = useState(
      q.get('draft') === d.id && q.get('register') && !d.url && !locked(d.delivery) ? 'publish' : '',
    ),
    [link, url] = useState(d.url || '')
  const { busy, run, error } = useJob()
  const frozen = locked(d.delivery)
  const [assisted, setAssisted] = useState(false)
  const count = d.annotations?.filter((c) => !c.resolved).length || 0
  const thread = !!d.parts && d.parts.length > 1
  const story = articleTitle(d) !== undefined
  const posted = d.status === '已发布'
  const tracked = posted ? publishedPost(d, w.posts) : null
  const [persisting, mark] = useState(false)
  const save = async (extra: object = {}, msg = '已保存') => {
    if (persisting) return
    mark(true)
    const result = await act(
      'draft',
      { id: d.id, expected: d.updated, ...(mode === 'edit' ? { text, title, assisted } : {}), ...extra },
      msg,
    )
    mark(false)
    if (result !== undefined) open('')
  }
  const adapt = () =>
    run(async () => {
      const { result } = await request<{ result: string }>('generate', {
        op: 'voice',
        text,
        background: { facts: d.background?.facts },
      })
      setAssisted(true)
      set(result)
      open('edit')
    })
  return (
    <article className="draft-card stack-sm" id={'draft-' + d.id}>
      <div className="between draft-meta">
        <div className="line wrap">
          <Tag tone={posted ? 'good' : d.status === '归档' ? 'plain' : ''}>{d.status}</Tag>
          <b>{t(d.mode)}</b>
          {d.brief && <Tag>{goals[d.brief.goal]}</Tag>}
          {d.selected && <Tag tone="good">已选</Tag>}
        </div>
        <div className="line small muted nums">
          {(!story || d.mode !== 'X 长文') && (
            <span>
              {story
                ? t('X 长文')
                : thread
                  ? d.parts!.length + ' ' + t('条串推')
                  : postLength(text) + ' / 280'}
            </span>
          )}
          <time dateTime={new Date(d.updated).toISOString()}>{relative(d.updated)}</time>
        </div>
      </div>
      {story && mode !== 'edit' && <h3>{title}</h3>}
      {mode === 'edit' ? (
        <Manuscript
          text={text}
          title={title}
          rename={rename}
          change={set}
          editing
          saving={persisting}
          format={<b>{t(story ? 'X 长文' : '帖子')}</b>}
          canSave={!!text.trim() && (!story || !!title?.trim())}
          save={() => void save()}
          actions={
            <Button
              disabled={persisting}
              onClick={() => {
                set(d.text)
                rename(articleTitle(d))
                setAssisted(false)
                open('')
              }}
            >
              取消
            </Button>
          }
        />
      ) : story && text.length > 500 ? (
        <details className="draft-article">
          <summary className="stack-xs">
            <span className="clamp" aria-hidden="true">
              {text.slice(0, 240).replace(/^#{1,6}\s+/gm, '')}
            </span>
            <span className="line link small">
              <ChevronDown size={15} />
              <span className="expand-label">{t('展开长文')}</span>
              <span className="collapse-label">{t('收起')}</span>· {articleLength(text)} {t('字')}
            </span>
          </summary>
          <p className="pre mt">{text}</p>
        </details>
      ) : (
        <p className="pre">{text}</p>
      )}
      {d.parts?.[0]?.images?.length ? <Images ids={d.parts[0].images} download /> : null}
      {d.derivation && (
        <div className="line wrap small">
          <A className="link" to={'/drafts?draft=' + d.derivation.sourceId}>
            查看来源稿 →
          </A>
          {!story && d.derivation.title}
        </div>
      )}
      {d.quote && (
        <a className="link small" href={d.quote} target="_blank" rel="noreferrer">
          {t('引用')} · {d.quote}
        </a>
      )}
      {d.brief?.topic && (
        <span className="muted small">
          {d.brief.topic} {d.brief.angle && ' · ' + d.brief.angle}
        </span>
      )}
      {d.source && (
        <A className="small link" to={'/insight/' + d.source}>
          {t('回看参考帖 ↗')}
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
              {t('看已发布的帖子 ↗')}
            </a>
            {d.url && <ReadPublication id={d.id} />}
          </div>
        )
      )}
      {d.parts?.[0]?.video && <PreviewVideo id={d.parts[0].video} />}
      <DeliveryPanel draft={d} />
      {!frozen && mode !== 'edit' && (
        <div className="actions draft-actions">
          {!thread && (
            <Button tone="light" size="sm" onClick={() => open('edit')}>
              <PenLine />
              {t('编辑')}
            </Button>
          )}
          <Button size="sm" onClick={() => open('record')}>
            <History />
            {t('版本比较')}
          </Button>

          {d.status === '草稿' && (
            <Button size="sm" onClick={annotate}>
              <MessageSquarePlus />
              {t('批注改稿')}
              {count ? ' · ' + count : ''}
            </Button>
          )}
          <Button size="sm" onClick={() => open('review')}>
            <ShieldCheck />
            {t('发前检查')}
          </Button>
          {d.status === '草稿' && (
            <Button size="sm" onClick={() => open('schedule')}>
              <CalendarDays />
              {t(d.scheduled ? '修改提醒' : '发布提醒')}
            </Button>
          )}
          <CopyButton value={text} />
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
            <Link2 />
            {posted ? t('修改链接') : t('标记已发布')}
          </Button>
          <Button
            size="sm"
            tone="ghost"
            aria-expanded={mode === 'more'}
            onClick={() => open(mode === 'more' ? '' : 'more')}
          >
            {t(mode === 'more' ? '收起' : '更多')}
            <ChevronDown />
          </Button>
        </div>
      )}
      {mode === 'more' && (
        <div className="inset actions">
          <A className="btn sm" to={'/studio?tab=versions&draft=' + d.id}>
            {t(story ? '长文预览与导出' : '一稿多用')}
          </A>
          {!story && (
            <Button size="sm" onClick={() => open('thread')}>
              串推与配图
            </Button>
          )}

          {!thread && (
            <Button size="sm" onClick={adapt} busy={busy}>
              {t('AI 按我的语气改')}
            </Button>
          )}

          <A className="btn sm" to={'/tools/rewrite-text?draft=' + d.id}>
            {t('文本改写')}
          </A>
          <A className="btn sm" to={'/textcard/editor/?draft=' + d.id}>
            {t('做文字卡片')}
          </A>

          <Button size="sm" onClick={() => save({ status: d.status === '归档' ? '草稿' : '归档' })}>
            {d.status === '归档' ? t('恢复') : t('归档')}
          </Button>
          <Button size="sm" tone="danger" onClick={() => open('delete')}>
            <Trash2 />
            {t('删除')}
          </Button>
        </div>
      )}
      {error && <p className="bad">{error}</p>}
      {mode === 'thread' && <ThreadEditor draft={d} close={() => open('')} />}
      {mode === 'review' && (
        <Modal title={t('发前检查')} close={() => open('')}>
          <div className="stack">
            <p>
              {story ? articleLength(text) : text.length} {t('字，')}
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
        <Modal wide className="record-dialog" title="版本比较" close={() => open('')}>
          <CreationRecord
            draft={d}
            close={() => open('')}
            restore={
              thread
                ? undefined
                : (value, oldTitle) => {
                    set(value)
                    rename(oldTitle ?? articleTitle(d))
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
              <Input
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
              {t('核对原帖')} ↗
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
