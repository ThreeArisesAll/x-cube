import { useState } from 'react'
import {
  ArrowUpRight,
  ArrowRight,
  CalendarCheck,
  ChevronRight,
  Flame,
  MessagesSquare,
  PenLine,
} from 'lucide-react'
import {
  A,
  t,
  useQuery,
  useApp,
  fmt,
  relative,
  sign,
  dateName,
  studioLink,
  DAY,
  dateKey,
  useJob,
  request,
} from '../core'
import { Box, Tag, Button, Next } from '../components/ui'
import type { Post } from '../../shared/types'
import { same } from '../../shared/types'
import { byAuthor, dailyGrowth, original, performance, inRange } from '../../shared/analytics'
import { useCollection } from '../collection'
import './brief.css'

export function Alerts() {
  const { w, act } = useApp()
  const [limit, more] = useState(12)
  const unread = w.alerts.filter((a) => !a.read).length
  const rows = w.alerts.slice(0, limit)
  return (
    <Box id="alerts" className="alerts" flat>
      <div className="between list-row">
        <label className="line">
          <input
            type="checkbox"
            checked={!!w.prefs.notifications}
            onChange={async (e) => {
              const on = e.target.checked
              if (
                on &&
                (!('Notification' in window) || (await Notification.requestPermission()) !== 'granted')
              )
                return alert('浏览器未允许通知。')
              act('prefs', { notifications: on })
            }}
          />
          {t('浏览器通知')}
        </label>
        {unread > 0 && (
          <div className="line">
            <Tag>
              {unread} {t('条未读')}
            </Tag>
            <Button tone="ghost" size="sm" onClick={() => act('alert', { id: 'all' }, '已全部标为已读')}>
              {t('全部标为已读')}
            </Button>
          </div>
        )}
      </div>
      {rows.map((a) => (
        <div className="list-row line" key={a.id}>
          <A
            to={a.href}
            className="grow"
            onClick={() => {
              if (!a.read) act('alert', { id: a.id })
            }}
          >
            <div className="line small">
              <b className={a.read ? 'muted' : 'accent'}>{t(a.title)}</b>
              <span className="subtle">{relative(a.at)}</span>
              {!a.read && <Tag>{t('未读')}</Tag>}
            </div>
            <p>{a.text}</p>
          </A>
          {!a.read ? (
            <Button size="xs" onClick={() => act('alert', { id: a.id })}>
              {t('标为已读')}
            </Button>
          ) : (
            <ChevronRight size={15} className="muted" />
          )}
        </div>
      ))}
      {!rows.length && <div className="empty">{t('暂时没有提醒')}</div>}
      {rows.length < w.alerts.length && (
        <div className="list-row">
          <Button size="xs" onClick={() => more(limit + 12)}>
            {t('查看更多')}
          </Button>
        </div>
      )}
    </Box>
  )
}

function FirstSync() {
  const { w } = useApp()
  const { status, refresh } = useCollection()
  const { run, busy, error } = useJob()
  return (
    <div className="stack-sm">
      <p className="muted">
        {t(
          !status?.masterEnabled
            ? '在线采集已关闭。'
            : status.publicFeed
              ? '正在等待公开作者池更新。'
              : '暂无可用样本。',
        )}
      </p>
      <div className="actions">
        {w.me.owner && status?.masterEnabled && !status.publicFeed && (
          <Button
            tone="primary"
            busy={busy}
            onClick={() =>
              run(async () => {
                await request('coverage', { enabled: true })
                await refresh()
              })
            }
          >
            启动公开作者池
          </Button>
        )}
        <A className="link" to="/settings#collection">
          采集设置
        </A>
        <A className="link" to="/settings#data">
          导入数据
        </A>
      </div>
      {error && <p className="bad">{error}</p>}
    </div>
  )
}

export default function Brief() {
  const { w } = useApp()
  const [params] = useQuery()
  const goal = params.get('goal') || w.prefs.goal || 'bookmarks'
  const at = w.dataAt
  const mine = byAuthor(w.posts, w.me.handle).filter(original)
  const recent = mine.filter((p) => inRange(p, at, 30))
  const yesterday = mine.filter((p) => dateKey(p.at) === dateKey(at - DAY))
  const last = [...yesterday].sort((a, b) => (b.views ?? 0) - (a.views ?? 0))[0]
  const perf = performance(yesterday, at)
  const { suggestions, topics, replies } = w.research!.brief!
  const score = (p: Post) =>
    goal === 'replies'
      ? (p.replies ?? 0)
      : goal === 'leads'
        ? ((p.bookmarks ?? 0) * 2 + (p.replies ?? 0)) / Math.max(p.views ?? 0, 200)
        : (p.bookmarks ?? 0)
  const idea = [...(recent.length ? recent : suggestions)].sort((a, b) => score(b) - score(a))[0]
  const discussions = replies.filter(
    (p, i) =>
      p.id !== idea?.id && replies.findIndex((r) => same(p.handle, r.handle) && p.text === r.text) === i,
  )
  const person = w.people.find((p) => same(p.handle, w.me.handle))
  const delta = person && dailyGrowth(person, dateKey(at - DAY))
  return (
    <div className="brief cols-2 start">
      <Box
        className="lead-card"
        title="今日选题"
        icon={PenLine}
        extra={<span className="small muted">{dateName(at)}</span>}
      >
        <div className="stack">
          <nav className="segments goals" aria-label={t('创作目标')}>
            {Object.entries({ bookmarks: '收藏', replies: '讨论', leads: '咨询' }).map(([key, name]) => (
              <A
                key={key}
                aria-current={goal === key ? 'page' : undefined}
                to={'/account?tab=brief&goal=' + key}
              >
                {t(name)}
              </A>
            ))}
          </nav>
          {idea ? (
            <>
              <p className="base clamp">{idea.text}</p>
              <a className="small link" href={idea.url} target="_blank" rel="noreferrer">
                @{idea.handle} · {fmt(idea.bookmarks)} {t('收藏')} · {fmt(idea.replies)} {t('回复')}{' '}
                <ArrowUpRight aria-hidden="true" size={15} />
              </a>
            </>
          ) : (
            <FirstSync />
          )}
          <div className="actions">
            <A
              className="btn primary"
              to={idea ? studioLink(idea, 'home_mine') + '&goal=' + goal : '/studio?goal=' + goal}
            >
              {t(idea ? '照着写' : '起草')}
              <ArrowRight />
            </A>
            <A className="link" to={'/studio?tab=ideas&goal=' + goal}>
              选题与素材
            </A>
          </div>
        </div>
      </Box>
      <Box title="昨日表现" icon={CalendarCheck} extra={<Next to="/account?tab=posts">我的帖子</Next>}>
        <div className="stack">
          <div className="summary-metrics">
            <div>
              <small>{t('发帖数')}</small>
              <b>{yesterday.length}</b>
            </div>
            <div>
              <small>{t('粉丝变化')}</small>
              <b>{sign(delta)}</b>
            </div>
            <div>
              <small>{t('高于平时')}</small>
              <b>{perf.total ? perf.above + ' / ' + perf.total : '—'}</b>
            </div>
          </div>
          {last ? (
            <div className="stack-sm inset">
              <div className="between small">
                <b>{t('昨天最好的一条')}</b>
                <span>
                  {fmt(last.views)} {t('浏览')}
                </span>
              </div>
              <A className="clamp" to={'/account?tab=posts&post=' + last.id}>
                {last.id === idea?.id ? t('看单帖详情') : last.text}
              </A>
              <div className="actions small">
                {last.id !== idea?.id && (
                  <A className="link" to={studioLink(last, 'review_best')}>
                    照着写
                  </A>
                )}
                <A className="link" to={'/insight/' + last.id}>
                  拆解
                </A>
              </div>
            </div>
          ) : (
            <p className="muted">{t('昨天没有采集到原创或引用帖。')}</p>
          )}
        </div>
      </Box>
      {topics.length > 0 && (
        <Box title="热门话题" icon={Flame} extra={<Next to="/radar?window=24h#topics">范式雷达</Next>} flat>
          {topics.map((row) => (
            <div key={row.id} className="list-row between">
              <A
                className="stack-xs grow"
                to={'/radar/topics/' + encodeURIComponent(row.id) + '?window=24h'}
              >
                <b>{row.name}</b>
                <small className="muted">
                  {row.authors} {t('位作者 ·')} {row.count} {t('条')}
                </small>
              </A>
              <A className="link" to={'/studio?topic=' + encodeURIComponent(row.id) + '&start=home_topic'}>
                {t('就这个写')}
              </A>
            </div>
          ))}
        </Box>
      )}
      {discussions.length > 0 && (
        <Box
          title="热门讨论"
          icon={MessagesSquare}
          extra={<Next to="/studio?tab=engage">互动中心</Next>}
          flat
        >
          {discussions.map((p) => (
            <A key={p.id} className="list-row line" to={'/studio?tab=engage&post=' + p.id}>
              <div className="grow stack-xs">
                <b className="ellipsis">{p.text}</b>
                <small className="muted">
                  @{p.handle} · {fmt(p.replies)} {t('回复')}
                </small>
              </div>
              <ChevronRight size={15} />
            </A>
          ))}
        </Box>
      )}
    </div>
  )
}
