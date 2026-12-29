import { useState } from 'react'
import { authorOf } from '../../shared/creator'
import { ArrowLeft, ArrowUpRight, Bell, MessageCircle, UsersRound } from 'lucide-react'
import { A, fmt, t, useApp, useQuery, useJob, request, relative } from '../core'
import { Box, Button, Tag, Modal, Segments, Expand } from '../components/ui'
import { Comment, Original, Watch } from '../components/Post'
import { localTime } from './IdeaForm'
import type { Post } from '../../shared/types'
import type { Conversation } from '../../shared/engagement'
import { same } from '../../shared/types'

function FollowForm({ p, close }: { p: Post; close: () => void }) {
  const { w, reload, toast } = useApp()
  const prev = w.conversations?.find((c) => c.id === p.id)
  const [state, stage] = useState<Conversation['state']>(prev?.state || '待回复')
  const [note, edit] = useState(prev?.note || '')
  const [reply, link] = useState(prev?.reply || '')
  const author = authorOf(w)
  const linkId =
    prev?.credit?.post || (p.relation?.parent && same(p.relation.handle, author) ? p.relation.parent : '')
  const [credit, creditTo] = useState<string>(prev?.credit?.stage || '')
  const [target, match] = useState(linkId && author ? 'https://x.com/' + author + '/status/' + linkId : '')
  const [outcome, record] = useState(prev?.outcome || '')
  const [next, set] = useState(localTime(prev?.next))
  const { run, error, busy } = useJob()
  const save = (del = false) =>
    run(async () => {
      await request('action/conversation', {
        id: p.id,
        expected: prev?.updated,
        state,
        reply,
        note,
        outcome,
        credit: credit ? { url: target, stage: credit } : null,
        next: next ? Date.parse(next) : null,
        delete: del,
      })
      await reload()
      toast(del ? '已移除互动记录' : '已保存互动记录')
      close()
    })
  return (
    <Modal title="记录互动" close={close}>
      <div className="stack">
        <div className="inset">
          <b>@{p.handle}</b>
          <p className="clamp">{p.text}</p>
        </div>
        <Segments<Conversation['state']>
          items={{ 待回复: '待回复', 待跟进: '待跟进', 已回复: '已回复', 忽略: '忽略' }}
          value={state}
          onChange={stage}
        />
        <label className="field">
          {t('私有备注')}
          <textarea
            value={note}
            maxLength={800}
            placeholder={t('对方关心什么？下次可以补充什么？')}
            onChange={(e) => edit(e.target.value)}
          />
        </label>
        {state === '待跟进' && (
          <label className="field">
            {t('跟进提醒（本机时间）')}
            <input type="datetime-local" value={next} onChange={(e) => set(e.target.value)} />
          </label>
        )}
        <label className="field">
          {t('本人回复链接（选填）')}
          <input
            value={reply}
            type="url"
            placeholder="https://x.com/username/status/…"
            onChange={(e) => link(e.target.value)}
          />
        </label>
        <label className="field">
          {t('互动结果（选填）')}
          <input
            value={outcome}
            maxLength={500}
            onChange={(e) => record(e.target.value)}
            placeholder={t('例如收到进一步追问，约好补充实测')}
          />
        </label>
        {author && state !== '忽略' && (
          <>
            <label className="field">
              {t('已确认的业务结果')}
              <select value={credit} onChange={(e) => creditTo(e.target.value)}>
                <option value="">{t('暂不归因')}</option>
                <option value="咨询">{t('咨询')}</option>
                <option value="成交">{t('成交')}</option>
              </select>
            </label>
            {credit && (
              <label className="field">
                {t('带来这次互动的本人原帖')}
                <input
                  type="url"
                  value={target}
                  onChange={(e) => match(e.target.value)}
                  placeholder={'https://x.com/' + author + '/status/…'}
                />
                <small>{t('按作品和读者去重。单独统计已确认人数，不叠加到 CSV 或手填的总量。')}</small>
              </label>
            )}
          </>
        )}
        <small className="muted">{t('已回复由你确认。打开 X 撰写框不会自动标记，也不读取私信。')}</small>
        {error && <span className="bad">{error}</span>}
        <div className="actions">
          <Button tone="primary" busy={busy} onClick={() => save()}>
            保存互动
          </Button>
          {prev && (
            <Button
              tone="danger"
              disabled={busy}
              onClick={() => window.confirm(t('移除此条备注、互动结果和跟进提醒？')) && save(true)}
            >
              移除记录
            </Button>
          )}
        </div>
      </div>
    </Modal>
  )
}
export function Engagement() {
  const { w, act } = useApp()
  const [params, patch] = useQuery()
  const [tab, set] = useState('待处理')
  const [filter, find] = useState('')
  const [limit, more] = useState(12)
  const [current, edit] = useState<Post | null>(null)
  const [comment, write] = useState<Post | null>(null)
  const data = w.opportunities || []
  const records = w.conversations || []
  const byId = new Map(records.map((r) => [r.id, r]))
  const focus = params.get('post')
  const contacts = Object.entries(
    Object.groupBy(
      records.filter((c) => c.state !== '忽略'),
      (c) => c.handle.toLowerCase(),
    ),
  ).sort((a, b) => b[1]!.length - a[1]!.length)
  const visible = data.filter(({ post: p, direct }) => {
    const item = byId.get(p.id)
    if (focus) return p.id === focus
    if (filter.startsWith('@') && !same(filter.slice(1), p.handle)) return false
    if (
      ![p.text, p.handle, p.name, item?.note, item?.outcome]
        .join(' ')
        .toLowerCase()
        .includes(filter.toLowerCase().replace(/^@/, ''))
    )
      return false
    if (tab === '提及我') return direct && item?.state !== '忽略'
    if (tab === '观察名单') return w.watched.some((h) => same(h, p.handle)) && item?.state !== '忽略'
    if (tab === '待处理') return !item || item.state === '待回复'
    if (tab === '已记录') return !!item
    return item?.state === tab
  })
  const replies = records.flatMap((c) =>
    c.reply
      ? (w.posts.find(
          (p) =>
            c.reply?.endsWith('/' + p.id) &&
            same(c.reply.split('/')[3], p.handle) &&
            p.type === '回复' &&
            (!p.relation?.parent || p.relation.parent === c.id),
        ) ?? [])
      : [],
  )
  return (
    <div className={records.length ? 'studio-grid engagement' : 'engagement'}>
      <Box
        title="讨论"
        icon={MessageCircle}
        sub="近 72 小时的提及和回复、近 24 小时的公开讨论及已保存记录。"
      >
        <div className="stack">
          {focus ? (
            <A className="link" to="/studio?tab=engage">
              <ArrowLeft aria-hidden="true" size={15} /> {t('返回互动中心')}
            </A>
          ) : (
            <>
              <Segments
                items={{
                  待处理: '待处理',
                  提及我: '提及我',
                  观察名单: '观察名单',
                  待跟进: '待跟进',
                  已回复: '已回复',
                  已记录: '已记录',
                }}
                value={tab}
                onChange={(v) => {
                  set(v)
                  more(12)
                }}
              />
              <input
                type="search"
                placeholder={t('搜索作者、正文和私有备注')}
                value={filter}
                onChange={(e) => find(e.target.value)}
              />
            </>
          )}
          {!visible.length && (
            <p className="muted">
              {t('当前没有匹配的讨论。')}{' '}
              <A to="/watchlist" className="link">
                管理观察名单
              </A>
            </p>
          )}
          {visible.slice(0, limit).map(({ post: p, reason }) => {
            const c = byId.get(p.id)
            return (
              <article key={p.id} className="conversation stack-sm">
                <div className="between">
                  <A to={'/u/' + p.handle} className="link">
                    <b>{p.name}</b> @{p.handle}
                  </A>
                  <div className="line">
                    <small className="muted">{relative(p.at)}</small>
                    {c && <Tag>{c.state}</Tag>}
                  </div>
                </div>
                <span className="accent small">{reason}</span>
                <Expand text={p.text} />
                <span className="muted small">
                  {fmt(p.views)} {t('曝光')} · {fmt(p.replies)} {t('回复')} · {fmt(p.bookmarks)} {t('收藏')}
                </span>
                {c && (
                  <div className="inset small stack-xs">
                    {c.note && <p className="pre">{c.note}</p>}
                    {c.next && (
                      <span className="line">
                        <Bell size={14} />
                        {localTime(c.next).replace('T', ' ')}
                      </span>
                    )}
                    {c.reply && (
                      <a className="link" href={c.reply} target="_blank" rel="noreferrer">
                        {t('查看本人回复')} <ArrowUpRight aria-hidden="true" size={15} />
                      </a>
                    )}
                    {c.credit && (
                      <a
                        className="link small"
                        href={'https://x.com/i/status/' + c.credit.post}
                        target="_blank"
                        rel="noreferrer"
                      >
                        {t(c.credit.stage)} · {t('来源原帖')} <ArrowUpRight aria-hidden="true" size={15} />
                      </a>
                    )}
                    {c.outcome && <p className="good">{c.outcome}</p>}
                    {c.repliedAt && (
                      <small>
                        {t('已手工确认回复')} · {localTime(c.repliedAt).replace('T', ' ')}
                      </small>
                    )}
                  </div>
                )}
                <div className="actions">
                  <Button size="sm" tone="primary" onClick={() => write(p)}>
                    写评论
                  </Button>
                  <Button size="sm" onClick={() => edit(p)}>
                    记录互动
                  </Button>
                  <Watch handle={p.handle} />
                  <Original p={p} />
                  {!c && (
                    <Button
                      size="sm"
                      tone="ghost"
                      onClick={() =>
                        act('conversation', { id: p.id, state: '忽略' }, '已忽略，可在已记录中恢复')
                      }
                    >
                      忽略
                    </Button>
                  )}
                </div>
              </article>
            )
          })}
          {visible.length > limit && <Button onClick={() => more(limit + 12)}>查看更多</Button>}
        </div>
      </Box>
      {records.length > 0 && (
        <div className="stack">
          <Box title="互动复盘" sub="仅统计手动确认的结果。">
            <div className="cols-2">
              {[
                ['互动作者', contacts.length],
                ['已确认回复', records.filter((c) => c.repliedAt).length],
                ['待跟进', records.filter((c) => c.state === '待跟进').length],
                ['已记录结果', records.filter((c) => c.outcome).length],
                [
                  '确认咨询或成交',
                  new Set(records.filter((c) => c.credit).map((c) => c.handle.toLowerCase())).size,
                ],
                [
                  '成交读者',
                  new Set(
                    records.filter((c) => c.credit?.stage === '成交').map((c) => c.handle.toLowerCase()),
                  ).size,
                ],
              ].map(([name, n]) => (
                <div key={name} className="stack-xs">
                  <small className="muted">{t(String(name))}</small>
                  <b className="reading-value">{n}</b>
                </div>
              ))}
            </div>
            {replies.length > 0 && (
              <p className="mt small">
                {t('已收录本人回复')} {replies.length} · {t('收到回复')}{' '}
                {replies.some((p) => p.replies != null)
                  ? replies.reduce((n, p) => n + (p.replies || 0), 0)
                  : '—'}
              </p>
            )}
          </Box>
          {contacts.length > 0 && (
            <Box title="互动作者" icon={UsersRound}>
              <div className="stack-sm">
                {contacts.map(([handle, items]) => (
                  <button
                    key={handle}
                    className="between"
                    onClick={() => {
                      if (focus) patch({ post: null })
                      set('已记录')
                      find('@' + handle)
                      more(12)
                    }}
                  >
                    <b className="accent">@{handle}</b>
                    <small>
                      {items!.length} {t('条记录')}
                    </small>
                  </button>
                ))}
              </div>
            </Box>
          )}
        </div>
      )}
      {current && <FollowForm p={current} close={() => edit(null)} />}
      {comment && <Comment p={comment} close={() => write(null)} />}
    </div>
  )
}
