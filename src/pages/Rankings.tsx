import { dailyLink, dailyRoute } from '../../shared/dailyLink'
import { useGo } from '../core'
import { useCollection, jobTime } from '../collection'
import {
  boardNames,
  editionPosts,
  editionAccounts,
  findEdition,
  recentWinners,
} from '../../shared/editions'
import { Fragment, useEffect, useMemo, useState } from 'react'
import { useLocation } from 'react-router-dom'
import {
  ArrowRight,
  ArrowUpRight,
  Trophy,
  ArrowDown,
  ArrowUpDown,
  Radar,
  Eye,
  Flame,
  FileText,
  Users,
  BookOpen,
  ShieldAlert,
  SlidersHorizontal,
  Clock,
  Zap,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  MessageCircle,
  Share2,
} from 'lucide-react'
import type { Metric, Post, Signal } from '../../shared/types'
import { metrics, windows, dateKey, DAY, dayAt } from '../../shared/types'
import {
  dailyWindow,
  rankAccounts,
  rankPosts,
  velocity,
  pace,
  measuredSurge,
  surgeLeaders,
  articleActions,
  quality,
  tags,
  sum,
} from '../../shared/analytics'
import {
  A,
  t,
  useApp,
  clock,
  md,
  fmt,
  integer,
  message,
  useQuery,
  useLocal,
  useJob,
  NoData,
  copy,
  HOUR,
} from '../core'
import { Header, Box, Tag, Button, Help, Segments, Fresh, Avatar, Expand, Busy } from '../components/ui'
import { Stats, PostActions, Watch } from '../components/Post'
import './rankings.css'
const boards = [
  ['推文榜', '/rankings', FileText],
  ['账号榜', '/rankings/accounts', Users],
  ['长文榜', '/rankings/articles', BookOpen],
  ['风控与收益', '/rankings/signals', ShieldAlert],
  ['历史榜', '/rankings/daily', CalendarDays],
] as const
const labels: Record<string, string> = {
  '1h': '1 小时',
  '6h': '6 小时',
  '24h': '24 小时',
  '7d': '7 天',
  '30d': '30 天',
  all: '全部',
}
const accountLabels: Record<string, string> = {
  posts: '发帖数',
  replies: '评论数',
  growth: '涨粉数',
  total_views: '总流量数',
}
const signalLabels: Record<string, string> = {
  frozen: '冻结监测',
  lost_blue: '掉蓝标监测',
  demonetized: '疑似停分成',
  payouts: '收益晒单',
}
function Position({ index }: { index: number }) {
  return (
    <span
      className={'rank-num ' + (index >= 999 ? 'rank-long' : 'num-' + index)}
      title={'第 ' + (index + 1) + ' 名'}
    >
      {index + 1}
    </span>
  )
}
function Author({ p }: { p: Post }) {
  return (
    <div className="rank-meta line small muted">
      <A to={'/u/' + p.handle} className="line gap4" title={'@' + p.handle}>
        <Avatar name={p.name} src={p.avatar} size={32} />
        <b className="ellipsis">{p.name}</b>
      </A>
      <span className="nowrap">
        · {md(p.at)} {clock(p.at)}
      </span>
      <span className="nowrap">· {t(p.form)}</span>
    </div>
  )
}
function score(p: Post, key: string, at: number) {
  return key === 'surge' ? velocity(p, at) : p[key as Metric]
}
function RankedPost({
  p,
  i,
  sort,
  view,
  max,
  article = false,
  badge,
}: {
  p: Post
  i: number
  sort: string
  view: string
  max: number
  article?: boolean
  badge?: string
}) {
  const { w } = useApp(),
    n = score(p, sort, w.dataAt),
    label =
      sort === 'surge'
        ? pace(p, w.dataAt)?.estimated
          ? '新帖预估 / 时'
          : '每小时增速'
        : metrics[sort as Metric]
  if (!p.handle)
    return (
      <article className="rank-row box">
        <div className="line">
          <Position index={i} />
          {t('该账号未公开')}
        </div>
      </article>
    )
  const classes = article ? articleActions(p, w.posts, w.dataAt) : tags(p, w.dataAt)
  const grade = article ? quality(p, w.posts, w.dataAt) : null
  const details = '/rankings/articles/' + p.id
  return (
    <article className={view === 'list' ? 'rank-row box as-list' : 'rank-row box'}>
      <div className="rank-first">
        <div className="rank-ribbon">
          <Position index={i} />
          <Help label={t('为什么排在这')}>
            <p>
              {t('这一期按')}
              {label}
              {t('降序排列，')}
              {p.name} {t('的这条帖子以')} {integer(n)} {t('排在第')} {i + 1}{' '}
              {t('名。数值相同时先比较曝光，再比较帖子编号。')}
              {w.liveBoard && (
                <>
                  <br />
                  {t(
                    {
                      tracked: '跟踪池',
                      directory: '目录佐证',
                      index: '本地检索候选',
                      likes: '千赞补充',
                      search: '热门检索',
                      expanded: '扩展库',
                    }[w.liveBoard.basis[p.id].kind],
                  )}{' '}
                  · {t('观测时间')} {md(w.liveBoard.basis[p.id].observed)}{' '}
                  {clock(w.liveBoard.basis[p.id].observed)} · {p.source}
                  {w.liveBoard.basis[p.id].indexed && (
                    <>
                      <br />
                      {message(
                        '本地原帖核验时 {0} 赞，含 {1} 个不同的中文词。没有 X 热门搜索回执。',
                        integer(w.liveBoard.basis[p.id].indexed!.likes),
                        integer(w.liveBoard.basis[p.id].indexed!.terms),
                      )}
                    </>
                  )}
                  {w.liveBoard.basis[p.id].hotAt && (
                    <>
                      <br />
                      {t('首次命中热搜')} {md(w.liveBoard.basis[p.id].hotAt!)}{' '}
                      {clock(w.liveBoard.basis[p.id].hotAt!)}
                      {w.liveBoard.basis[p.id].lastHit !== w.liveBoard.basis[p.id].hotAt && (
                        <>
                          {' · '}
                          {t('最近命中热搜')} {md(w.liveBoard.basis[p.id].lastHit!)}{' '}
                          {clock(w.liveBoard.basis[p.id].lastHit!)}
                        </>
                      )}
                      <br />
                      {t(
                        w.liveBoard.basis[p.id].searchReading
                          ? '本期采用热搜核验时的原帖读数。'
                          : '这条作品曾命中热搜，本期读数未匹配到同一时刻的检索回执。',
                      )}
                    </>
                  )}
                  {w.liveBoard.basis[p.id].kind === 'search' &&
                    ['all', 'indexed'].includes(w.liveBoard.scope) && (
                      <>
                        <br />
                        {t('仅靠热搜入榜的帖子，发布后 72 小时内约每 6 小时更新一次。')}
                      </>
                    )}
                </>
              )}
            </p>
            <p>{t('榜单只覆盖本地已收录的样本。指标未取到时显示「—」。')}</p>
          </Help>
        </div>
        <div className="grow">
          <Author p={p} />
          <div className="rank-value line">
            <strong title={integer(n)}>{fmt(n)}</strong>
            <span className="small muted">{t(label)}</span>
            <i>
              <span style={{ width: (Math.max(0, n ?? 0) / Math.max(1, max)) * 100 + '%' }} />
            </i>
          </div>
        </div>
      </div>
      <div className="rank-copy grow">
        {article ? (
          <>
            <A to={details}>
              <h2 className="clamp">{p.title || p.text}</h2>
            </A>
            {p.title && <p className="muted clamp">{p.text}</p>}
          </>
        ) : (
          <Expand text={p.text} lines={view === 'list' ? 2 : 3} />
        )}
      </div>
      <div className="rank-bottom stack-xs">
        <div className="line wrap">
          {badge && <Tag tone="good">{t(badge)}</Tag>}
          {classes.map((s, k) => (
            <Tag key={s} tone={k === 0 ? 'pink' : ''}>
              {s === '值得评论' ? <MessageCircle /> : <Flame />}
              {t(s)}
            </Tag>
          ))}
          {article && (
            <A to={details + '#ai-report'}>
              <Tag tone="plain">
                {p.rating
                  ? t('内容评分') + ' ' + p.rating.grade + ' ' + p.rating.total + '/70'
                  : grade
                    ? (grade.projected ? t('预估分') : t('质量分')) + ' ' + grade.score
                    : t('查看详情')}
              </Tag>
            </A>
          )}
        </div>
        <Stats post={p} />
        <PostActions
          p={p}
          from={
            article
              ? 'rankings-art-row'
              : w.liveBoard?.basis[p.id]?.kind === 'search'
                ? 'rankings-hot-row'
                : 'rankings-row'
          }
        />
      </div>
    </article>
  )
}
function AccountRows({ data, label }: { data: ReturnType<typeof rankAccounts>; label: string }) {
  if (!data.length || (label === '涨粉数' && data.length < 10))
    return (
      <Box flat>
        <NoData>
          {label === '涨粉数'
            ? '已有 ' + data.length + ' 个账号具备两端快照。达到 10 个后开放涨粉榜。'
            : label === '评论数'
              ? '需要两个时点的账号发帖总数才能推算发出的评论，缺失时保留为空。'
              : '这个时段还没有可比的账号数据。'}
        </NoData>
      </Box>
    )
  return (
    <div className="cols-3 account-ranks">
      {data.map(({ person: p, views, value, followers, pair, posts }, i) =>
        !p.handle ? (
          <div key={'withheld-' + i} className="box rank-person">
            <Position index={i} />
            {t('该账号未公开')}
          </div>
        ) : (
          <div key={p.handle} className="box rank-person">
            <Position index={i} />
            <Avatar name={p.name} src={p.avatar} size={36} />
            <div className="grow">
              <A to={'/rankings/accounts/' + p.handle} className="line">
                <b className="ellipsis">{p.name}</b>
              </A>
              <div className="small muted">
                @{p.handle} · {fmt(followers)} {t('粉丝')}
              </div>
            </div>
            <div className="right">
              <b className="lg pink">{integer(value)}</b> <span className="small">{t(label)}</span>
              <div className="small muted">
                {pair && (label === '涨粉数' || label === '涨粉') ? (
                  <span
                    title={
                      md(pair.from) + ' ' + clock(pair.from) + ' 至 ' + md(pair.to) + ' ' + clock(pair.to)
                    }
                  >
                    {integer(pair.before)} → {integer(pair.after)}
                  </span>
                ) : label === '总曝光' || label === '总流量数' ? (
                  <>
                    {t('发帖数')} {integer(posts)}
                  </>
                ) : (
                  <>
                    {t('总曝光')} {fmt(views)}
                  </>
                )}
              </div>
            </div>
            <Watch handle={p.handle} />
          </div>
        ),
      )}
    </div>
  )
}
function Signals({ rows, kind }: { rows: Signal[]; kind: string }) {
  const { w, act, toast } = useApp(),
    { status, control } = useCollection(),
    { busy, error, run } = useJob()
  const feed = status?.queue.find((f) => f.kind === 'reports')
  const candidates = status?.pending?.filter((s) => s.kind === kind) ?? []
  const record = (row: Signal, accept: boolean) =>
    run(async () => {
      await control('review', { url: row.url, accept })
      toast(accept ? '已收录，经核对的公开自述仅在工作区可见' : '已忽略，后续不会重复提醒')
    })
  return (
    <div className="stack">
      <div className="inset stack-xs">
        <div className="between">
          <b>{t('数据来源与 4 项护栏')}</b>
          <Tag>{t('仅站内可见 · 不开放 MCP / CLI')}</Tag>
        </div>
        {[
          '来源包括公开认证读数、本地导入和作者自述。无法由此判断平台内部处置或结算。',
          '搜索候选保留原帖链接，未经人工核对不会进入记录。搜索无结果不会被判为冻结。',
          '按时间倒序显示，已恢复的状态会单独标记。',
          '只在工作区显示，有误时可重新导入同一条记录更正。',
        ].map((v, i) => (
          <div className="small muted" key={i}>
            <b>{i + 1}　</b>
            {v}
          </div>
        ))}
      </div>
      {kind === 'lost_blue' && w.badges && (
        <Box title={t('公开认证变化')} extra={<Tag>FxEmbed</Tag>}>
          <div className="stack-sm">
            <b>
              {message(
                '近 24 小时核对 {0} 个账号，{1} 个已复查，{2} 个显示个人认证，{3} 个等待确认。',
                integer(w.badges.checked),
                integer(w.badges.repeated),
                integer(w.badges.individuals),
                integer(w.badges.pending),
              )}
            </b>
            <small className="muted">
              {t('同一数字账号的两次有效读取需相隔至少 15 分钟。缺失、冲突、机构和政府认证不判为掉标。')}
            </small>
            {!!w.badges.latest && (
              <small className="muted">
                {t('最近一次核对')} {md(w.badges.latest)} {clock(w.badges.latest)}
              </small>
            )}
          </div>
        </Box>
      )}
      {w.me.owner && (
        <Box
          title={t('核对公开自述') + ' · ' + candidates.length + ' 条待核查'}
          extra={
            <Button
              size="sm"
              busy={busy || status?.running?.kind === 'reports'}
              disabled={
                !status?.masterEnabled || !w.providers.grok || !feed || feed.queued || !!status.paused
              }
              onClick={() => run(() => control('run', { key: feed!.key }))}
            >
              {t('搜索带原帖的候选')}
            </Button>
          }
        >
          <div className="stack-sm">
            <small className="muted">
              使用 SuperGrok 检索近 30 天的四类公开自述。请打开原帖核实作者和原话，再决定是否收录。
              {status && feed && (
                <>
                  {' '}
                  <A className="link" to="/settings#collection">
                    采集状态 · {jobTime(status, feed)} <ArrowRight aria-hidden="true" size={15} />
                  </A>
                </>
              )}
            </small>
            {candidates.map((v) => (
              <div key={v.url} className="list-row between">
                <a className="link grow" target="_blank" rel="noreferrer" href={v.url}>
                  @{v.handle} · {v.text} <ArrowUpRight aria-hidden="true" size={15} />
                </a>
                <div className="actions">
                  <small className="muted">
                    {md(v.at)} {clock(v.at)}
                  </small>
                  <Button size="sm" disabled={busy} onClick={() => record(v, false)}>
                    忽略
                  </Button>
                  <Button size="sm" disabled={busy} onClick={() => record(v, true)}>
                    {t('确认收录')}
                  </Button>
                </div>
              </div>
            ))}
            {error && <span className="bad">{error}</span>}
          </div>
        </Box>
      )}
      <h2>
        {t(signalLabels[kind] || '')} {t('· 共')} {rows.length} {t('条记录')}
      </h2>
      {!rows.length ? (
        <Box flat>
          <NoData>{t('当前范围暂无可核实的监测样本')}</NoData>
        </Box>
      ) : (
        rows.map((s) => (
          <Box
            key={s.at + s.handle}
            title={<A to={'/u/' + s.handle}>@{s.handle}</A>}
            extra={
              <Tag tone={s.recovered ? 'good' : 'warn'}>
                {s.recovered ? t('已恢复') : s.badge ? t('个人认证未显示') : signalLabels[kind]}
              </Tag>
            }
          >
            <p>{s.badge ? t(s.text) : s.text}</p>
            {s.badge && (
              <div className="line wrap small muted">
                <span>
                  {t('上次显示')} {md(s.badge.visibleAt)} {clock(s.badge.visibleAt)}
                </span>
                <span>
                  {t('首次未显示')} {md(s.badge.missingAt)} {clock(s.badge.missingAt)}
                </span>
                <span>
                  {t('复查确认')} {md(s.badge.confirmedAt)} {clock(s.badge.confirmedAt)}
                </span>
                {s.badge.recoveredAt && (
                  <span>
                    {t('恢复显示')} {md(s.badge.recoveredAt)} {clock(s.badge.recoveredAt)}
                  </span>
                )}
              </div>
            )}
            <div className="between small muted">
              <span>
                {dateKey(s.at)} {clock(s.at)}
              </span>
              {s.url && (
                <a className="link" target="_blank" rel="noreferrer" href={s.url}>
                  {t('核对原文')} <ArrowUpRight aria-hidden="true" size={15} />
                </a>
              )}
              {w.me.owner && (
                <button
                  className="link small"
                  onClick={() =>
                    act('hide-signal', { id: s.handle + '-' + s.kind + '-' + s.at }, '已隐藏记录')
                  }
                >
                  {t('隐藏误判记录')}
                </button>
              )}
            </div>
          </Box>
        ))
      )}
    </div>
  )
}
function Daily() {
  const { w } = useApp(),
    go = useGo(),
    { pathname, search } = useLocation()
  const route = dailyRoute(pathname, search)
  if (!route) return <NoData>{t('这期没有样本。')}</NoData>
  if (w.daily && (w.daily.kind !== route.kind || w.daily.search !== route.filter)) return <Busy />
  const { kind: board, params: q } = route
  const weekly = q.get('period') === 'week',
    date = q.get('date') || dateKey(w.dataAt),
    channel = q.get('channel') || 'all'
  const category = q.get('board') || channel
  const patch = (choice: { date?: string | null; board?: string; channel?: string }) =>
    go(
      dailyLink(
        board,
        choice.date === null ? undefined : (choice.date ?? q.get('date') ?? undefined),
        weekly,
        choice.board ?? choice.channel ?? category,
      ),
    )
  const range = dailyWindow(Number.isFinite(dayAt(date)) ? date : dateKey(w.dataAt), weekly),
    now = dateKey(w.dataAt)
  const locked = w.daily ? w.daily.locked : findEdition(w.editions, range.key, weekly)
  const rows = w.daily?.rows ?? editionPosts(w, range.key, weekly, board === 'articles', channel)
  const accounts = w.daily?.accounts ?? editionAccounts(w, range.key, weekly, q.get('board') === 'growth')
  const step = weekly ? 7 * DAY : DAY
  const view = [
    ['帖子日榜', 'posts', false],
    ['账号日榜', 'accounts', false],
    ['长文日榜', 'articles', false],
    ['帖子周榜', 'posts', true],
    ['涨粉周榜', 'accounts', true],
    ['长文周榜', 'articles', true],
  ] as const
  const archive = Object.groupBy(w.daily?.issues ?? [], (d) => d.slice(0, 7))
  const champions = w.daily?.champions ?? recentWinners(w, range.key, weekly, board === 'articles', channel)
  const last = findEdition(w.editions, dateKey(range.from - step), weekly)
  const prior = w.daily
    ? w.daily.previous
      ? new Set(w.daily.previous)
      : null
    : last && last.state !== 'missing'
      ? new Set(
          editionPosts(w, last.key, weekly, board === 'articles', channel)
            .slice(0, 20)
            .map((p) => p.handle.toLowerCase()),
        )
      : null
  const newcomer = (p: Post, i: number) =>
    !!locked &&
    i < 20 &&
    !!prior &&
    !prior.has(p.handle.toLowerCase()) &&
    rows.findIndex((row) => row.handle.toLowerCase() === p.handle.toLowerCase()) === i
  return (
    <>
      <nav className="actions archive-tabs" aria-label={t('日榜和周榜')}>
        {view.map(([label, suffix, week]) => {
          const selected = suffix === board && week === weekly
          return (
            <A
              key={label}
              to={dailyLink(suffix, q.get('date') ?? undefined, week)}
              aria-current={selected ? 'page' : undefined}
              className={selected ? 'btn primary' : 'btn'}
            >
              {t(label)}
            </A>
          )
        })}
      </nav>
      {board === 'posts' && !weekly && (
        <Segments items={boardNames} value={channel} onChange={(channel) => patch({ channel })} />
      )}
      {board === 'accounts' && !weekly && (
        <Segments
          value={q.get('board') || 'influence'}
          items={{ influence: '影响力', growth: '涨粉' }}
          onChange={(board) => patch({ board })}
        />
      )}
      <div className="line archive-date">
        <Button aria-label={t('上一期')} onClick={() => patch({ date: dateKey(range.from - step) })}>
          <ChevronLeft />
          <span>{t('上一期')}</span>
        </Button>
        <input
          aria-label={t('选择日期')}
          type="date"
          value={date}
          max={now}
          onChange={(e) => patch({ date: e.target.value })}
        />
        <Button
          aria-label={t('下一期')}
          disabled={range.to >= w.dataAt}
          onClick={() => patch({ date: dateKey(range.from + step) })}
        >
          <span>{t('下一期')}</span>
          <ChevronRight />
        </Button>
        <Button size="sm" onClick={() => patch({ date: null })}>
          {t('回到今天')}
        </Button>
      </div>
      <div className="between">
        <p className="muted">
          {t('北京时间')} {dateKey(range.from)}
          {weekly ? ' 至 ' + dateKey(range.to) : ''} ·{' '}
          {locked?.state === 'missing'
            ? t('采集中断超过 48 小时 · 本期缺失')
            : locked
              ? (locked.state === 'delayed' ? t('延后定格') : t('已定格')) +
                ' · ' +
                md(locked.sealed) +
                ' ' +
                clock(locked.sealed) +
                ' · 数据截至 ' +
                md(locked.sourceAt) +
                ' ' +
                clock(locked.sourceAt)
              : range.freeze > w.dataAt
                ? range.to < w.dataAt
                  ? '待定格 · 次日 08:00 封榜'
                  : t('实时，定格前排名会变化')
                : t('历史榜 · 依据本地已记录的样本重建')}
        </p>
        <A className="link" to="/methodology/rankings">
          {t('日榜规则')}
        </A>
      </div>
      {board !== 'accounts' && champions.length > 0 && (
        <Box title={t('近期冠军')} flat>
          <div className="daily-winners">
            {champions.map((x) => (
              <button className="stack-xs" onClick={() => patch({ date: x.date })} key={x.date}>
                <small className="muted">{x.date}</small>
                <b>{x.p.handle ? x.p.name : t('该账号未公开')}</b>
                {x.p.handle && x.first && <Tag>首次夺冠</Tag>}
                {!x.locked && <small className="muted">重建</small>}
                {x.p.handle && (
                  <Tag tone="warn">
                    {board === 'articles'
                      ? fmt(x.p.bookmarks) + ' ' + t('收藏')
                      : fmt(x.p.views) + ' ' + t('曝光')}
                  </Tag>
                )}
              </button>
            ))}
          </div>
        </Box>
      )}
      {board === 'accounts' ? (
        <AccountRows data={accounts} label={weekly || q.get('board') === 'growth' ? '涨粉' : '总曝光'} />
      ) : rows.length ? (
        <div className="rank-grid">
          {rows.map((p, i) => (
            <RankedPost
              key={p.id}
              p={p}
              i={i}
              badge={newcomer(p, i) ? '新上榜' : undefined}
              max={(board === 'articles' ? rows[0].bookmarks : rows[0].views) || 1}
              sort={board === 'articles' ? 'bookmarks' : 'views'}
              view="card"
              article={board === 'articles'}
            />
          ))}
        </div>
      ) : (
        <NoData>{t('这期没有样本。')}</NoData>
      )}
      {Object.keys(archive).length > 0 && (
        <Box title={t('往期')}>
          <div className="stack">
            {Object.entries(archive).map(([month, dates]) => (
              <div className="stack-sm" key={month}>
                <h3>{month}</h3>
                <nav className="actions">
                  {dates!.map((d) => (
                    <A
                      key={d}
                      to={dailyLink(board, d, weekly, category)}
                      className={'btn sm ' + (d === range.key ? 'primary' : '')}
                      aria-current={d === range.key ? 'page' : undefined}
                    >
                      {d}
                    </A>
                  ))}
                </nav>
              </div>
            ))}
          </div>
        </Box>
      )}
    </>
  )
}
export default function Rankings() {
  const { w } = useApp(),
    locationState = useLocation(),
    path = locationState.pathname,
    [q, updateFilter] = useQuery()
  const patch = (data: Record<string, string | null | undefined>, replace = false) =>
    updateFilter({ start: null, ...data }, replace)
  const offset = w.liveBoard?.offset || 0
  function jump(rank: number) {
    patch({ start: rank > 1 ? String(rank) : null })
    document.getElementById('rank-results')?.scrollIntoView({ block: 'start' })
  }
  const daily = path.includes('/daily'),
    account = !daily && path.endsWith('/accounts'),
    article = !daily && path.endsWith('/articles'),
    signal = path.endsWith('/signals')
  const scope = w.liveBoard ?? w.liveAccounts
  const loading = !!scope && scope.search !== locationState.search
  const kind = account ? 1 : article ? 2 : signal ? 3 : daily ? 4 : 0
  const windowKey = q.get('window') || '',
    win = (article || signal
      ? ['24h', '7d', '30d', 'all']
      : account
        ? ['1h', '24h', '7d', '30d']
        : ['1h', '6h', '24h', '7d']
    ).includes(windowKey)
      ? windowKey
      : article
        ? '7d'
        : signal
          ? '30d'
          : '24h'
  const tabKey = q.get('tab') || ''
  const tab = signal
      ? Object.hasOwn(signalLabels, tabKey)
        ? tabKey
        : 'frozen'
      : !article && !account && tabKey === 'surge'
        ? 'surge'
        : 'hot',
    surge = tab === 'surge'
  const boardKey = q.get('board') || '',
    board = Object.hasOwn(accountLabels, boardKey) || boardKey === 'received' ? boardKey : 'posts'
  const zone = q.get('zone') === 'overseas' ? 'overseas' : 'zh',
    action = q.get('action') || ''
  const sortKey = q.get('sort') || '',
    sort = Object.hasOwn(metrics, sortKey) ? sortKey : surge ? 'surge' : 'views'
  const [view, show] = useLocal('rank-view', 'table'),
    [open, toggle] = useState(false),
    [count, setCount] = useState(article ? 50 : 20)
  const key = q.toString()
  useEffect(() => {
    setCount(article ? 50 : 20)
  }, [key, path])
  const at = w.dataAt
  const surgeTop = useMemo(
    () =>
      w.liveBoard ? new Set(w.liveBoard.leaders) : surge ? surgeLeaders(w.posts, at) : new Set<string>(),
    [w.posts, at, surge, w.liveBoard],
  )
  const comparable =
    w.liveBoard?.measured ?? (surge ? w.posts.filter((p) => measuredSurge(p, at)).length : 0)
  const candidates = useMemo(
    () =>
      account || signal || daily
        ? []
        : w.liveBoard
          ? w.posts
          : rankPosts(w.posts, at, {
              tab,
              sort,
              zone,
              window: win,
              action,
              articles: article,
              allContributors: article,
              q: q.get('q') || '',
              channel: q.get('channel') || 'all',
              structure: q.get('structure') || '',
            }),
    [w, article, key],
  )
  const rows = article ? candidates.slice(0, zone === 'overseas' ? 100 : 50) : candidates
  const label = accountLabels[board] || '获评数'

  const roll = account ? (w.liveAccounts?.rows ?? rankAccounts(w.people, w.posts, at, board, win)) : []
  const scores: Record<string, string> = surge ? { surge: '每小时增速', ...metrics } : metrics
  const range =
    article || signal
      ? ['24h', '7d', '30d', 'all']
      : account
        ? ['1h', '24h', '7d', '30d']
        : ['1h', '6h', '24h', '7d']
  const title = article
    ? zone === 'overseas'
      ? '外文区'
      : '中文区'
    : account
      ? label
      : surge
        ? '极速飙升'
        : '全网热帖'
  const { status: collectionStatus } = useCollection()
  const hotFeed = collectionStatus?.queue.find((feed) => feed.kind === 'hot')
  const showSearch =
    w.liveBoard && !surge && ['all', 'likes', 'indexed'].includes(w.liveBoard.scope) && hotFeed
  const warning =
    collectionStatus?.masterEnabled === false
      ? '采集已关闭'
      : collectionStatus?.paused
        ? '补充检索已暂停'
        : collectionStatus?.enabled && hotFeed?.last?.status === 'failed'
          ? '本轮热门检索失败'
          : ''
  const controls = signal
    ? Object.fromEntries(
        Object.entries(signalLabels).map(([k, v]) => [
          k,
          v +
            ' · ' +
            w.signals.filter((s) => s.kind === k).length +
            ((collectionStatus?.pending?.filter((s) => s.kind === k).length || 0) > 0
              ? ' · 待核 ' + collectionStatus!.pending!.filter((s) => s.kind === k).length
              : ''),
        ]),
      )
    : account
      ? accountLabels
      : article
        ? { zh: '中文区', overseas: '外文区' }
        : { hot: '全网热帖', surge: '极速飙升' }
  const signals = w.signals.filter((s) => s.kind === tab && at - s.at <= (windows[win] || 720) * HOUR)
  const authors = article
    ? Object.values(Object.groupBy(candidates, (p) => p.handle.toLowerCase()))
        .map((ps) => ({ p: ps![0], count: ps!.length, score: sum(ps!, (p) => score(p, sort, at)) }))
        .sort((a, b) => b.count - a.count || b.score - a.score)
    : []
  const poolOptions = scope && scope.mode !== 'expanded' && (
    <div className="between">
      <Segments<string>
        value={scope.scope === 'likes' && (account || surge || scope.mode === 'list') ? 'all' : scope.scope}
        items={
          account || surge || scope.mode === 'list'
            ? {
                all: account || surge ? '跟踪池' : '跟踪池与热搜',
                ai: 'AI 赛道',
                expanded: '扩展库',
              }
            : {
                indexed: '本地增强榜',
                all: '跟踪池与热搜',
                likes: '跟踪池与千赞',
                ai: 'AI 赛道',
                expanded: '扩展库',
              }
        }
        onChange={(value) => patch({ scope: value })}
      />
      <small className="muted">
        {scope.scope === 'expanded'
          ? t('包含由公开提及和引用发现的作者')
          : t(scope.mode === 'list' ? '按指定名单' : '本机识别的作者范围')}
        {w.liveBoard &&
          ['all', 'likes', 'indexed'].includes(scope.scope) &&
          !surge &&
          message(' · 池外热门 {0} 条', integer(w.liveBoard.searchOnly))}
        {showSearch && hotFeed.success && (
          <>
            {' '}
            · {t('上次热搜核验')} {md(hotFeed.success)} {clock(hotFeed.success)}
          </>
        )}
      </small>
    </div>
  )
  return (
    <div className="market-board">
      <Header
        title="榜单"
        sub={<Fresh label={t('数据截至')} />}
        side={
          <>
            <A className="btn" to="/watchlist" aria-label={t('观察名单')}>
              <Eye />
              <span>{t('观察名单')}</span>
            </A>
            <A className="btn lime" to="/radar">
              <Radar />
              {t('范式雷达')}
            </A>
          </>
        }
      />
      <div className="rankings porcelain paper-body stack-sm">
        <header className="rank-head">
          {(daily ||
            (account && board === 'replies') ||
            w.liveBoard?.scope === 'indexed' ||
            (showSearch && warning)) && (
            <div className="line wrap muted small">
              {daily && t('按北京时间统计，各期在次日或下周一早上 08:00 定格。')}
              {account && board === 'replies' && t('根据总发帖量变化与原创、引用帖推算发出的评论')}
              {w.liveBoard?.scope === 'indexed' && (
                <A className="link" to="/methodology/rankings">
                  {message('本地索引补充 {0} 条，不计入 X 热搜命中。', integer(w.liveBoard.indexedOnly))}
                </A>
              )}
              {showSearch && warning && (
                <span role="status">
                  <A className="link" to="/settings#supplemental">
                    {t(warning)}
                  </A>
                </span>
              )}
            </div>
          )}
          <div className="between rank-categories">
            <nav className="rank-tabs" aria-label={t('榜单分类')}>
              {boards.map(([n, href, I], i) => (
                <A
                  to={href}
                  key={n}
                  aria-current={i === kind ? 'page' : undefined}
                  title={href === '/rankings/daily' ? t('日榜与周榜归档') : undefined}
                >
                  <I size={19} aria-hidden="true" />
                  {t(n)}
                </A>
              ))}
            </nav>
            {!account && !daily && !signal && (
              <div className="rank-search line">
                <input
                  type="search"
                  aria-label={t('筛选关键词')}

                  placeholder={t('搜索账号、正文或标题…')}
                  value={q.get('q') || ''}
                  onChange={(e) => patch({ q: e.target.value }, true)}
                />

                <Button
                  aria-label={t('筛选与排序')}
                  title={t('筛选与排序')}
                  aria-expanded={open}
                  tone={open ? 'primary' : 'light'}
                  onClick={() => toggle(!open)}
                >
                  <SlidersHorizontal />
                </Button>
              </div>
            )}
          </div>
        </header>
        {daily ? (
          <Daily />
        ) : (
          <>
            <div className="between rank-controls">
              <div className="actions">
                {Object.entries(controls).map(([id, n]) => {
                  const active = account
                    ? board === id || (id === 'replies' && board === 'received')
                    : article
                      ? zone === id
                      : tab === id
                  return (
                    <Button
                      key={id}
                      tone={active ? 'primary' : ''}
                      aria-pressed={active}
                      onClick={() =>
                        patch(
                          account
                            ? { board: id }
                            : article
                              ? { zone: id, action: null }
                              : { tab: id, sort: null },
                        )
                      }
                    >
                      {id === 'hot' ? <Flame /> : id === 'surge' ? <Zap /> : null}
                      {t(n)}
                    </Button>
                  )
                })}
              </div>
              <div className="line wrap">
                <span className="small line gap4 muted">
                  <Clock size={13} />
                  {t('时间范围')}
                </span>
                <Segments
                  value={win}
                  items={Object.fromEntries(range.map((k) => [k, labels[k]]))}
                  onChange={(v) => patch({ window: v })}
                />
              </div>
            </div>
            {signal ? (
              <Signals key={tab} rows={signals} kind={tab} />
            ) : (
              <>
                {account && poolOptions}
                {account && ['replies', 'received'].includes(board) && (
                  <Segments
                    value={board}
                    items={{ replies: '发评论数', received: '获评数' }}
                    onChange={(board) => patch({ board })}
                  />
                )}
                {!account && (
                  <>
                    {open && (
                      <section className="sort-box inset">
                        <div className="stack-sm box-pad">
                          {poolOptions}
                          <div className="between">
                            <Segments items={scores} value={sort} onChange={(sort) => patch({ sort })} />
                            <Segments
                              value={view}
                              items={{ table: '表格', card: '卡片', list: '列表' }}
                              onChange={show}
                            />
                          </div>
                          <div className="actions">
                            {article ? (
                              <select
                                aria-label={t('行动分组')}
                                className="fit"
                                value={action}
                                onChange={(e) => patch({ action: e.target.value })}
                              >
                                <option value="">{t('全部行动')}</option>
                                {[
                                  '值得转发',
                                  '值得评论',
                                  '值得二创',
                                  ...(zone === 'overseas' ? ['值得翻译'] : []),
                                ].map((k) => (
                                  <option value={k} key={k}>
                                    {t(k)}
                                  </option>
                                ))}
                              </select>
                            ) : (
                              <select
                                aria-label={t('内容分类')}
                                className="fit"
                                value={q.get('channel') || 'all'}
                                onChange={(e) => patch({ channel: e.target.value })}
                              >
                                {Object.entries(boardNames).map(([k, v]) => (
                                  <option key={k} value={k}>
                                    {t(v)}
                                  </option>
                                ))}
                              </select>
                            )}
                            <A
                              className="link small"
                              to={'/methodology/' + (article ? 'articles' : 'rankings')}
                            >
                              {t('怎么算的')}
                            </A>
                          </div>
                          {w.liveBoard && w.liveBoard.total > 20 && (
                            <form
                              key={offset}
                              className="actions rank-jump"
                              onSubmit={(e) => {
                                e.preventDefault()
                                toggle(false)
                                jump(Number(new FormData(e.currentTarget).get('rank')))
                              }}
                            >
                              {offset > 0 && (
                                <Button size="sm" type="button" onClick={() => jump(1)}>
                                  {t('回到榜首')}
                                </Button>
                              )}
                              <span className="muted small">{t('从第')}</span>
                              <input
                                name="rank"
                                type="number"
                                className="fit"
                                aria-label={t('起始名次')}
                                min={1}
                                max={w.liveBoard.total}
                                defaultValue={offset + 1}
                                required
                              />
                              <span className="muted small">{t('名开始')}</span>
                              <Button size="sm" type="submit">
                                {t('跳转')}
                              </Button>
                            </form>
                          )}
                        </div>
                      </section>
                    )}
                  </>
                )}
                <div id="rank-results" />
                {loading ? (
                  <div role="status">
                    <Busy>{t('正在更新榜单…')}</Busy>
                  </div>
                ) : (
                  <>
                    <div className="rank-summary">
                      <h2>
                        {t(title)} · {!account && t(scores[sort] || '曝光数') + ' · '}
                        {t(labels[win] || '')}
                        {win !== 'all' && (
                          <span>
                            （{md(at - windows[win] * HOUR)} {clock(at - windows[win] * HOUR)} – {md(at)}{' '}
                            {clock(at)}）
                          </span>
                        )}
                      </h2>
                      <p className="muted small">
                        {t('共')}{' '}
                        {integer(
                          account
                            ? (w.liveAccounts?.total ?? roll.length)
                            : (w.liveBoard?.total ?? rows.length),
                        )}{' '}
                        {article ? t('篇') : account ? t('个') : t('条')}
                        {offset ? (
                          message(
                            '，显示第 {0} – {1} 名',
                            offset + 1,
                            offset + Math.min(count, rows.length),
                          )
                        ) : (
                          <>
                            {t('，显示前')}{' '}
                            {account && board === 'growth' && roll.length < 10
                              ? 0
                              : Math.min(account ? 50 : count, account ? roll.length : rows.length)}
                          </>
                        )}
                      </p>
                      {surge && (
                        <p className="small muted">
                          {comparable} 条有相隔 40–90 分钟的浏览快照 · 新帖不足一小时仅能推算 · 前 5%
                          且每小时增长至少 200 标记为极速飙升
                        </p>
                      )}
                      {article && (
                        <p className="small muted">
                          {t('上榜条件 ·')}{' '}
                          {zone === 'overseas'
                            ? t('收藏 ≥ 100、点赞 ≥ 200 或曝光 ≥ 1 万')
                            : t('收藏 ≥ 300、点赞 ≥ 3,000、转发 ≥ 300、评论 ≥ 300，满足任意一条')}
                        </p>
                      )}
                    </div>
                    {account ? (
                      <AccountRows data={roll.slice(0, 50)} label={label} />
                    ) : !rows.length ? (
                      <Box flat>
                        <NoData>
                          {surge
                            ? comparable < 20
                              ? '数据积累中，已有 ' +
                                comparable +
                                ' / 20 条可比快照。后台复采完成后会自动更新。'
                              : '这个时间范围没有具备有效增速的帖子。'
                            : t('这个时间范围没有匹配的帖子。')}
                        </NoData>
                      </Box>
                    ) : (
                      <>
                        {view === 'table' ? (
                          <RankingTable
                            rows={rows.slice(0, count)}
                            sort={sort}
                            change={(sort) => patch({ sort })}
                            offset={offset}
                            article={article}
                            surgeTop={surgeTop}
                          />
                        ) : (
                          <div className={view === 'card' ? 'rank-grid' : 'stack-sm'}>
                            {rows.slice(0, count).map((p, i) => (
                              <RankedPost
                                p={p}
                                key={p.id}
                                sort={sort}
                                i={i + offset}
                                article={article}
                                badge={surgeTop.has(p.id) ? '极速飙升' : undefined}
                                max={w.liveBoard?.high || score(rows[0], sort, at) || 1}
                                view={view}
                              />
                            ))}
                          </div>
                        )}
                        {count < Math.min(100, rows.length) && (
                          <Button onClick={() => setCount(count + 20)}>
                            {t('再看 20 条')}
                            <ChevronDown />
                          </Button>
                        )}
                        {w.liveBoard &&
                          (offset > 0 || (count >= 100 && offset + count < w.liveBoard.total)) && (
                            <div className="between">
                              <Button
                                disabled={!offset}
                                onClick={() => jump(Math.max(1, offset + 1 - count))}
                              >
                                <ChevronLeft />
                                {t('上一组')}
                              </Button>
                              <span className="small muted">
                                {offset + 1} – {offset + Math.min(count, rows.length)} / {w.liveBoard.total}
                              </span>
                              <Button
                                disabled={offset + count >= w.liveBoard.total}
                                onClick={() => jump(offset + count + 1)}
                              >
                                {t('下一组')}
                                <ChevronRight />
                              </Button>
                            </div>
                          )}
                      </>
                    )}
                  </>
                )}
                {article && zone === 'zh' && authors.length > 0 && (
                  <Box title={t('热门贡献榜')} icon={Trophy}>
                    <div className="cols-5">
                      {authors.slice(0, 10).map(({ p, count }) => (
                        <A to={'/u/' + p.handle} className="line" key={p.id}>
                          <Avatar name={p.name} src={p.avatar} />
                          {p.name}
                          <Tag>
                            {count} {t('篇')}
                          </Tag>
                        </A>
                      ))}
                    </div>
                  </Box>
                )}
              </>
            )}
          </>
        )}
        <div className="line end">
          <button className="link" onClick={() => copy(location.href)}>
            <Share2 size={14} />
            {t('复制榜单链接')}
          </button>
        </div>
      </div>
    </div>
  )
}

function RankingTable({
  rows,
  sort,
  change,
  offset,
  article,
  surgeTop,
}: {
  rows: Post[]
  sort: string
  change: (name: string) => void
  offset: number
  article: boolean
  surgeTop: Set<string>
}) {
  const { w } = useApp()
  const [expanded, show] = useState('')
  const labels: Record<string, string> = {
    views: '曝光',
    likes: '喜欢',
    bookmarks: '收藏',
    replies: '回复',
    reposts: '转发',
    quotes: '引用',
    surge: '每小时增速',
  }
  const fields = ['views', 'likes', 'bookmarks', 'replies']
  if (!fields.includes(sort)) fields.unshift(sort)
  const high = w.liveBoard?.high || score(rows[0], sort, w.dataAt) || 1
  return (
    <div className="market-scroll">
      <table className="market-table">
        <thead>
          <tr>
            <th>{t('名次')}</th>
            <th>{t('作品与作者')}</th>
            {fields.map((k) => (
              <th key={k} data-sort={sort === k} aria-sort={sort === k ? 'descending' : 'none'}>
                <button onClick={() => change(k)}>
                  {t(labels[k])}
                  {sort === k ? <ArrowDown size={13} /> : <ArrowUpDown size={13} />}
                </button>
              </th>
            ))}
            <th>{t('操作')}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((p, i) => {
            const opened = expanded === p.id
            const badge = surgeTop.has(p.id) ? '极速飙升' : undefined
            const detail = article ? '/rankings/articles/' + p.id : '/insight/' + p.id
            return (
              <Fragment key={p.id}>
                <tr className="market-row" data-open={opened}>
                  <td className="rank-place">{String(i + offset + 1).padStart(2, '0')}</td>
                  <td>
                    {p.handle ? (
                      <div className="line gap12">
                        <A to={'/u/' + p.handle} aria-label={p.name}>
                          <Avatar name={p.name} src={p.avatar} size={36} />
                        </A>
                        <div className="grow">
                          <A className="market-title ellipsis" to={detail}>
                            {p.title || p.text}
                          </A>
                          <div className="line muted small">
                            <A className="ellipsis" to={'/u/' + p.handle}>
                              {p.name}
                            </A>{' '}
                            · {md(p.at)} {clock(p.at)}
                            {badge && <Tag tone="good">{t(badge)}</Tag>}
                          </div>
                        </div>
                      </div>
                    ) : (
                      t('该账号未公开')
                    )}
                  </td>
                  {fields.map((k) => (
                    <td key={k} data-label={t(labels[k])} data-sort={sort === k}>
                      {integer(score(p, k, w.dataAt))}
                    </td>
                  ))}
                  <td>
                    <Button
                      size="sm"
                      tone="light"
                      aria-expanded={opened}
                      onClick={() => show(opened ? '' : p.id)}
                    >
                      {t(opened ? '收起' : '拆解')}
                    </Button>
                  </td>
                </tr>
                {opened && (
                  <tr className="market-detail">
                    <td colSpan={fields.length + 3}>
                      <RankedPost
                        p={p}
                        i={i + offset}
                        sort={sort}
                        view="list"
                        max={high}
                        article={article}
                        badge={badge}
                      />
                    </td>
                  </tr>
                )}
              </Fragment>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
