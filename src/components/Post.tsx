import { useState } from 'react'
import {
  Bookmark,
  Check,
  ChevronRight,
  ExternalLink,
  Eye,
  Heart,
  MessageCircle,
  Quote,
  Repeat2,
  ScanSearch,
  Lock,
  Clock,
  Send,
  PenLine,
  TrendingUp,
} from 'lucide-react'
import type { Post } from '../../shared/types'
import { same } from '../../shared/types'
import { multiple, velocity, ageFraction } from '../../shared/analytics'
import {
  A,
  HOUR,
  fmt,
  integer,
  times,
  relative,
  t,
  studioLink,
  useApp,
  intent,
  request,
  useJob,
} from '../core'
import { Avatar, Button, CopyButton, Expand, Modal, Tag } from './ui'
export function Stats({ post: p, views = false }: { post: Post; views?: boolean }) {
  return (
    <div className="stats line small muted">
      {(
        [
          ['views', '浏览', Eye],
          ['likes', '赞', Heart],
          ['replies', '回复', MessageCircle],
          ['reposts', '转发数', Repeat2],
          ['quotes', '引用数', Quote],
          ['bookmarks', '收藏', Bookmark],
        ] as const
      ).map(([key, label, I]) =>
        key === 'views' && !views ? null : (
          <span
            key={key}
            title={t(label) + ' ' + integer(p[key])}
            aria-label={t(label) + ' ' + integer(p[key])}
          >
            <I size={13} />
            {fmt(p[key])}
          </span>
        ),
      )}
    </div>
  )
}
export function Watch({ handle, full = false }: { handle: string; full?: boolean }) {
  const { w, act } = useApp()
  if (same(w.me.handle, handle)) return null
  const active = w.watched.some((h) => same(h, handle)),
    label = active ? '移出观察' : '加入观察',
    Icon = active ? Check : Eye
  return (
    <button
      className={(full ? 'btn sm' : 'icon') + (active ? ' accent' : '')}
      title={t(label)}
      aria-label={t(label)}
      onClick={() => act('watch', { handle, remove: active }, active ? '已移出观察名单' : '已加入观察名单')}
    >
      <Icon size={14} />
      {full && t(label)}
    </button>
  )
}
export function Original({ p, label }: { p: Post; label?: string }) {
  return (
    <a
      className={label ? 'link line' : 'icon'}
      href={p.url}
      target="_blank"
      rel="noopener noreferrer"
      title={p.unavailableAt ? t('上次未能访问原帖，展示最后一次公开读数') : t('看原帖')}
      aria-label={label || '看原帖（在新窗口打开）'}
    >
      {label && t(label)}
      {p.unavailableAt ? <Clock size={14} /> : <ExternalLink size={14} />}
    </a>
  )
}
export function Comment({ p, close }: { p: Post; close: () => void }) {
  const { act } = useApp()
  const [text, set] = useState(''),
    [ideas, update] = useState<string[]>([])
  const { busy, error, run } = useJob()
  return (
    <Modal title={t('写评论')} close={close}>
      <div className="stack">
        <div className="inset stack-xs">
          <b>
            {p.name} @{p.handle}
          </b>
          <Expand text={p.text} />
          <Original p={p} label={t('查看原帖')} />
        </div>
        <Button
          busy={busy}
          onClick={() =>
            run(async () => {
              const data = await request<{ result: string[] }>('generate', {
                op: 'comment',
                text: p.text,
                ref: p.id,
              })
              update(data.result)
            })
          }
        >
          {t('给我 3 个评论思路')}
        </Button>
        {error && <p className="bad small">{error}</p>}
        {ideas.map((v, i) => (
          <button className="inset left" key={i} onClick={() => set(v)}>
            {v}
          </button>
        ))}
        <textarea
          value={text}
          onChange={(e) => set(e.target.value)}
          placeholder={t('写下你的补充、问题或不同看法…')}
        />
        <div className="between">
          <span className="muted small">
            {text.length} {t('字 · 只打开撰写框，不会代发')}
          </span>
          <div className="line">
            <CopyButton value={text} />
            <a
              className="btn primary"
              href={intent(text, p.id)}
              target="_blank"
              rel="noreferrer"
              onClick={() => act('task', { key: 'comment-' + p.id })}
            >
              <Send />
              {t('去 X 评论')}
            </a>
          </div>
        </div>
      </div>
    </Modal>
  )
}
export function PostActions({
  p,
  compact = false,
  from = 'rankings-row',
}: {
  p: Post
  compact?: boolean
  from?: string
}) {
  const { w } = useApp()
  const [comment, show] = useState(false)
  return (
    <div className="actions end post-actions">
      {from !== 'rankings-hot-row' && <Watch handle={p.handle} />}
      <Original p={p} />
      <A
        className={compact ? 'icon' : 'btn xs'}
        to={'/insight/' + p.id + '?from=' + from}
        title={t('爆款拆解')}
        aria-label={t('爆款拆解')}
      >
        <ScanSearch size={14} />
        {!compact && (
          <>
            {t('拆解')}
            {w.me.id && from !== 'rankings-hot-row' && !!p.quotes && (
              <Tag tone="pink">
                {fmt(p.quotes)} {t('人在转')}
              </Tag>
            )}
          </>
        )}
      </A>
      {!compact && (
        <Button size="xs" onClick={() => show(true)}>
          <MessageCircle />
          {t('写评论')}
        </Button>
      )}
      <A className="btn stroke xs" to={studioLink(p)}>
        <PenLine />
        {t(compact ? '起草' : '照着写')}
      </A>
      {comment && <Comment p={p} close={() => show(false)} />}
    </div>
  )
}
export function MiniPost({ p, index, detail = true }: { p: Post; index?: number; detail?: boolean }) {
  const { w } = useApp(),
    x = multiple(p, w.dataAt, false)
  return (
    <div className="mini-post stack-xs">
      <div className="between">
        <div className="line wrap small muted">
          {index != null && <b className="accent">#{index + 1}</b>}
          <A className="line" to={'/u/' + p.handle}>
            <Avatar name={p.name} src={p.avatar} size={22} />
            <b>{p.name}</b>
          </A>
          <span>· {relative(p.at, w.dataAt)}</span>
          <span>
            · {t(p.structure || '')} · {t(p.form)}
          </span>
        </div>
        <Stats post={p} views />
      </div>
      <div className="line">
        <div className="grow">
          <Expand text={p.title || p.text} lines={detail ? 3 : 2} />
        </div>
        {x != null && (
          <div className="right">
            <strong className="lg pink">{times(x)}</strong>
            <div className="small muted">{t('倍于平时')}</div>
          </div>
        )}
      </div>
      {detail ? (
        <PostActions p={p} compact />
      ) : (
        <div className="line end">
          <Original p={p} />
          <A className="icon" title={t('拆解')} to={'/insight/' + p.id}>
            <ScanSearch size={14} />
          </A>
        </div>
      )}
    </div>
  )
}
export function PostProgress({
  p,
  home = false,
  detailUrl,
}: {
  p: Post
  home?: boolean
  detailUrl?: string
}) {
  const { w } = useApp(),
    at = w.dataAt,
    h = (at - p.at) / HOUR,
    running = h < 24,
    x = multiple(p, at),
    rate = velocity(p, at),
    views = p.views
  const estimate = views != null ? Math.round(views / ageFraction(h)) : null
  const bars = p.history.map((s, i) => (i ? s.views - p.history[i - 1].views : s.views))
  const max = Math.max(...bars, 1)
  const url = detailUrl || '/account?tab=posts&post=' + p.id
  return (
    <article className="box progress-card">
      <Tag tone={running ? 'info' : 'plain'}>
        {running ? <Clock /> : <Lock />}
        {running
          ? t('观察中 · 还剩') + ' ' + Math.max(1, Math.ceil(24 - h)) + ' ' + t('小时')
          : t('已定型')}
      </Tag>
      <div className="line start">
        <div className="grow stack-sm">
          <div className="line small muted wrap">
            <span>{relative(p.at, at)}</span>
            {!home && (
              <span>
                · {t(p.structure || '')} · {t(p.form)} · {t(p.closing || '')}
                {p.type === '引用' ? t('· 引用帖') : ''}
              </span>
            )}
            {running && views != null && (
              <span
                className="accent line gap4"
                title={rate == null ? t('发布以来每小时平均新增浏览') : t('每小时新增浏览')}
              >
                <TrendingUp size={13} />+{fmt(rate ?? Math.round(views / Math.max(h, 1)))}
                {t('/时')}
              </span>
            )}
            <span className="line gap4">
              <Eye size={13} />
              {fmt(views)}
            </span>
          </div>
          <Expand text={p.text} lines={home ? 3 : 2} />
        </div>
        <div className="right">
          <strong
            className="lg nums"
            title={p.baseline ? '作者基线 ' + p.baseline + ' 浏览' : t('样本不足 10 条')}
          >
            {times(x)}
          </strong>
          <div className="muted small">{running ? t('倍 · 同龄') : t('倍于平时')}</div>
          <div className="actions end">
            <Original p={p} />
            {!home && (
              <A to={'/insight/' + p.id} className="icon" aria-label={t('拆解')}>
                <ScanSearch size={14} />
              </A>
            )}
            <A className="icon" aria-label={'详情 · ' + p.id} title={t('详情')} to={url}>
              <ChevronRight size={14} />
            </A>
          </div>
        </div>
      </div>
      <div className="line small wrap">
        <div className="bars" title={t('采集快照之间的新增浏览')}>
          {bars.slice(-24).map((v, i) => (
            <i
              key={i}
              style={{
                height: Math.max(2, (v / max) * 100) + '%',
                width: bars.length === 1 ? (Math.min(h, 24) / 24) * 100 + '%' : '4%',
              }}
            />
          ))}
        </div>
        {running && estimate != null ? (
          <span title={t('按同龄累积比例外推，仅供参考')}>
            {t('24 小时预计')} {fmt(Math.max(views!, Math.round(estimate * 0.82)))}–
            {fmt(Math.round(estimate * 1.74))} {t('浏览')}
          </span>
        ) : p.type === '引用' && x != null && x < 1 ? (
          <span className="muted">{t('引用表现低于平时，可试试独立成帖')}</span>
        ) : null}
      </div>
    </article>
  )
}
