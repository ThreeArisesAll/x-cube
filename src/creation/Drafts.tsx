import { useState } from 'react'
import { useUnfinished } from '../editorState'
import { ArrowLeft, CalendarDays, Inbox, Plus, Search, PenLine } from 'lucide-react'
import { A, t, useApp, useQuery, relative } from '../core'
import { Header, Button, Segments, Tag } from '../components/ui'
import { deliveryLabel, locked } from '../../shared/delivery'
import { DraftCard } from './DraftCard'
import { draftName } from './draftLinks'
import './drafts.css'

export function Drafts() {
  const { w } = useApp()
  const [q, patch] = useQuery()
  const [search, set] = useState('')
  const unfinished = useUnfinished()
  const focus = q.get('draft')
  const status = q.get('status') || '全部'
  const rows = w.drafts
    .filter(
      (d) =>
        (!q.has('idea') || d.brief?.ideaId === q.get('idea')) &&
        (status === '全部' || d.status === status) &&
        [d.text, draftName(d), d.brief?.angle]
          .join(' ')
          .toLowerCase()
          .includes(search.trim().toLowerCase()),
    )
    .sort((a, b) => b.updated - a.updated)
  const active = rows.find((d) => d.id === focus) || rows[0]
  const close = { panel: null, register: null, edit: null, draft: null }
  const pending = unfinished.filter((v) => v.text.toLowerCase().includes(search.trim().toLowerCase()))
  const working = !!pending.length && (
    <section className="unfinished">
      <h3>
        {t('暂存稿')} · {pending.length}
      </h3>
      {pending.map((entry) => (
        <A key={entry.key} to={entry.to} state={entry.state} className="line">
          <PenLine size={16} />
          <span className="ellipsis">{entry.text}</span>
        </A>
      ))}
    </section>
  )
  return (
    <div className="draft-browser">
      <Header
        title="草稿箱"
        side={
          <>
            <A className="btn" to="/studio?tab=board" aria-label={t('内容计划')}>
              <CalendarDays />
              <span>{t('内容计划')}</span>
            </A>
            <A className="btn lime" to="/studio?tab=write&start=blank">
              <Plus />
              {t('新建草稿')}
            </A>
          </>
        }
      />
      {w.drafts.length ? (
        <div className={'drafts-split' + (focus && active ? ' has-focus' : '')}>
          <aside className="frost draft-shelf">
            {q.has('idea') && (
              <A className="link" to="/drafts">
                <ArrowLeft aria-hidden="true" size={15} /> {t('查看全部草稿')}
              </A>
            )}
            <label className="find-draft">
              <Search size={17} />
              <input
                type="search"
                placeholder={t('按标题或正文找稿')}
                aria-label={t('搜索草稿')}
                value={search}
                onChange={(e) => {
                  set(e.target.value)
                  if (focus) patch(close, true)
                }}
              />
            </label>
            <Segments
              items={{ 全部: '全部', 草稿: '草稿', 已发布: '已发布', 归档: '归档' }}
              value={status}
              onChange={(status) => patch({ ...close, status })}
            />
            <div className="draft-list">
              {status === '全部' && !q.has('idea') && working}
              {rows.map((d) => (
                <button
                  key={d.id}
                  aria-pressed={active?.id === d.id}
                  onClick={() => patch({ ...close, draft: d.id })}
                >
                  <span className="line muted small">
                    <Tag tone={d.status === '已发布' ? 'good' : ''}>
                      {d.status === '草稿'
                        ? t(
                            d.derivation?.format === 'X 长文'
                              ? 'X 长文'
                              : (d.parts?.length || 0) > 1
                                ? '串推'
                                : '短帖',
                          )
                        : t(d.status)}
                    </Tag>
                    {d.delivery
                      ? t(deliveryLabel[d.delivery.state])
                      : d.status === '草稿'
                        ? t(d.scheduled || d.ready ? '待发布' : '写作中')
                        : d.status === '已发布'
                          ? t(d.review ? '已复盘' : '待复盘')
                          : null}
                    <span className="grow" />
                    <time>{relative(d.updated)}</time>
                  </span>
                  <strong className="ellipsis">{draftName(d)}</strong>
                  <span className="ellipsis muted">{d.text}</span>
                </button>
              ))}
              {!active && (
                <div className="empty">
                  <b>{t('没有匹配的草稿')}</b>
                  <Button
                    onClick={() => {
                      set('')
                      patch({ ...close, status: null, idea: null })
                    }}
                  >
                    清除筛选
                  </Button>
                </div>
              )}
            </div>
          </aside>
          {active ? (
            <DraftCard
              key={[active.id, active.updated, q.get('register'), q.get('panel')].join(':')}
              draft={active}
              back={() => patch(close, true)}
            />
          ) : (
            <div className="porcelain empty">
              <Inbox />
              {t('没有匹配的草稿')}
            </div>
          )}
        </div>
      ) : (
        <div className="empty porcelain draft-empty">
          <Inbox />
          {working || <h2>{t('还没有草稿')}</h2>}
          <p>{t('从今天的选题中挑一条，或从空白稿开始。')}</p>
          <div className="actions mt">
            <A to="/studio" className="btn primary">
              {t('今日选题')}
            </A>
            <A to="/studio?tab=write" className="btn">
              {t('回到写作台')}
            </A>
          </div>
        </div>
      )}
    </div>
  )
}

export function canRevise(d: import('../../shared/types').Draft) {
  return d.status === '草稿' && !locked(d.delivery) && (d.parts?.length || 1) === 1
}
