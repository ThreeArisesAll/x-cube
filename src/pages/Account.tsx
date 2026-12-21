import { BoardHonors } from '../components/BoardHonors'
import { useState, useEffect, lazy } from 'react'
import {
  LayoutDashboard,
  ListOrdered,
  Compass,
  Stethoscope,
  ChartLine,
  BookOpen,
  BadgeDollarSign,
  GalleryHorizontalEnd,
  Bell,
  PartyPopper,
  Sparkles,
  X,
  Share2,
  TrendingUp,
  ArrowRight,
  ShieldCheck,
  Flame,
  Eye,
  Trophy,
} from 'lucide-react'
import {
  A,
  t,
  useApp,
  request,
  useJob,
  useQuery,
  integer,
  fmt,
  times,
  sign,
  studioLink,
  NoData,
  md,
  dateKey,
  clock,
  DAY,
} from '../core'
import {
  original,
  byAuthor,
  dailyGrowth,
  inRange,
  performance,
  multiple,
  change,
  lastSnap,
  observationChanges,
  sum,
} from '../../shared/analytics'
import { same } from '../../shared/types'
import type { Post, Visibility } from '../../shared/types'
import { formulaUrl } from '../../shared/formulas'
import { diagnostics, groups } from '../../shared/health'
import { patternStats, personalDistribution } from '../../shared/radar'
import { Header, Fresh, Box, Tag, Next, Segments, Button, Modal, Help, Meter } from '../components/ui'
import { PostProgress, MiniPost } from '../components/Post'
import { Trend } from '../components/Trends'
import { Report, Lookup } from '../components/AI'
import { PostDetail, Measures } from './Details'
import { Alerts } from './Home'
import { Articles, Revenue } from './AccountWriting'
import './account.css'
const tabs = [
  ['', '总览', LayoutDashboard],
  ['posts', '我的帖子', ListOrdered],
  ['profile', '定位与写法', Compass],
  ['health', '健康与风险', Stethoscope],
  ['trend', '账号走势', ChartLine],
  ['articles', '我的长文', BookOpen],
  ['revenue', '创作者收益', BadgeDollarSign],
  ['cards', '我的卡片', GalleryHorizontalEnd],
] as const
function useMine() {
  const { w } = useApp(),
    mine = byAuthor(w.posts, w.me.handle).filter(original),
    at = w.dataAt
  return {
    w,
    at,
    mine,
    week: mine.filter((p) => inRange(p, at, 7)),
    person: w.people.find((p) => same(p.handle, w.me.handle))!,
  }
}
const bestOf = (posts: Post[]) => [...posts].sort((a, b) => (b.views || 0) - (a.views || 0))[0]
function Overview() {
  const { w, at, mine, week, person } = useMine(),
    state = lastSnap(person)
  const today = mine.filter((p) => dateKey(p.at) === dateKey(at)),
    fortnight = mine.filter((p) => inRange(p, at, 14)),
    before = fortnight.filter((p) => !week.includes(p)),
    last20 = mine.slice(0, 20)
  const watched = w.people.filter((p) => w.watched.some((h) => same(h, p.handle)))
  const best = bestOf(mine.filter((p) => inRange(p, at, 30))),
    bestWeek = bestOf(week)
  const health = diagnostics(w, w.prefs.healthGoal),
    red = health.filter((c) => c.status === '提醒')
  const perf = performance(last20, at),
    alerts = w.alerts.filter((a) => !a.read).length
  const count = byAuthor(w.posts, w.me.handle).filter(
    (p) => p.type === '回复' && dateKey(p.at) === dateKey(at),
  ).length
  const delta = person && change(person, at, DAY)
  const patterns = [...w.research!.cards].sort((a, b) => b.authors - a.authors).slice(0, 3)
  return (
    <div className="stack-lg account-section">
      <Box
        icon={Sparkles}
        title={t('账号近况一句话')}
        sub={
          '账号' +
          (red.length ? '有 ' + red.length + ' 处要留意' : '暂未发现明确异常') +
          '，最近帖子中位表现 ' +
          times(perf.median) +
          ' 倍。'
        }
        className="summary-box"
      >
        <div className="small muted">{t('现在先做这三件事')}</div>
        <div className="overview-tips">
          <A to="/account?tab=health" className="inset stack-xs">
            <Tag tone="warn">{t('体检优先')}</Tag>
            <b>{red[0]?.name || '检查最近的发布节奏'}</b>
            <span className="small accent">{t('去体检看改法 →')}</span>
          </A>
          <A to={best ? studioLink(best, 'account_best') : '/studio'} className="inset stack-xs">
            <Tag>{t('写作建议')}</Tag>
            <b>
              {t('照最近最好的一条')}
              {best ? '（' + times(multiple(best, at)) + ' 倍）' : ''}
              {t('再写一条同路子的新帖')}
            </b>
            <span className="small accent">{t('去写作台 →')}</span>
          </A>
        </div>
      </Box>
      <div className="stack-sm">
        <div className="line end">
          <A className="line muted small" to="/account?tab=cards&card=week">
            <Share2 size={15} />
            {t('分享本周战报')}
          </A>
        </div>
        <div className="cols-4 numbers">
          <A to="/account?tab=trend">
            <small>{t('粉丝')}</small>
            <strong>{integer(state?.followers)}</strong>
            <small>
              <span className={delta && delta < 0 ? 'bad' : 'good'}>{sign(delta)}</span>　{t('近 24 小时')}
            </small>
            <div className="spark">
              <Trend
                label={t('粉丝')}
                height={40}
                mini
                rows={person?.history.map((p) => ({ name: md(p.at), value: p.followers })) || []}
              />
            </div>
          </A>
          <A to="/account?tab=posts">
            <small>{t('今天发了')}</small>
            <strong>
              {today.length} {t('条')}
            </strong>
            <small>
              {t('原创和引用，另有回复')} {count} {t('条 · 你平时每天')} {Math.round(fortnight.length / 14)}{' '}
              {t('条')}
            </small>
          </A>
          <A to="/account?tab=posts&sort=mult">
            <small>{t('最近 20 条帖子')}</small>
            <strong>
              {t('中位')} {times(perf.median)} {t('倍')}
            </strong>
            <small style={{ maxWidth: '72%' }}>
              {perf.high} {t('条到了平时 2 倍以上 · 近 7 天发了')} {week.length} {t('条')}
            </small>
            <span className="microbars">
              {last20.map((p) => (
                <i key={p.id} style={{ height: Math.min(100, 12 + (multiple(p, at) ?? 0) * 12) + '%' }} />
              ))}
            </span>
          </A>
          <A to="/account#alerts">
            <small>{t('提醒')}</small>
            <strong>
              {alerts} {t('条未读')}
            </strong>
            <small>{t('查看最近的表现与长文提醒')}</small>
          </A>
        </div>
      </div>
      <Box
        title={t('我的本周变化')}
        sub={t('近 7 天与上周（第 8–14 天）对照，取自已有账号快照。')}
        icon={TrendingUp}
      >
        <Measures
          items={[
            [
              '粉丝变化',
              sign(person && change(person, at, 7 * DAY)),
              '上周 ' + sign(person && change(person, at - 7 * DAY, 7 * DAY)),
            ],
            ['发帖数', week.length + ' 条', '上周 ' + before.length + ' 条'],
            [
              '中位倍数',
              times(performance(week, at).median) + ' 倍',
              '上周 ' + times(performance(before, at).median) + ' 倍',
            ],
          ]}
        />
        {bestWeek && (
          <div className="inset stack-xs mt">
            <div className="between">
              <b>{t('本周最好一条')}</b>
              <Tag>
                {times(multiple(bestWeek, at))} {t('倍')}
              </Tag>
            </div>
            <div className="clamp">{bestWeek.text}</div>
            <Next to={'/account?tab=posts&post=' + bestWeek.id}>{t('看这条帖子')}</Next>
          </div>
        )}
      </Box>
      <Box
        title={t('适合我的公式')}
        sub={t('按本地已收录的结构与开头，比较近期活跃的写法。')}
        icon={Compass}
        extra={<Next to="/radar">{t('看全部本周公式')}</Next>}
      >
        <div className="cols-3">
          {patterns.map((p) => (
            <div key={p.id} className="inset stack-xs">
              <Tag>{mine.some((q) => q.structure === p.structure) ? t('我用过的') : t('我没用过的')}</Tag>
              <b>{p.name}</b>
              <span>
                {p.authors} {t('位作者 ·')} {p.count} {t('条样本')}
              </span>
              <Next to={formulaUrl(p)}>{t('照着写')}</Next>
            </div>
          ))}
        </div>
      </Box>
      {best && (
        <Box
          title={t('我最好的帖子')}
          sub={t('最近 30 天相对自己表现最佳的原创或引用。')}
          icon={Flame}
          extra={<Next to={'/account?tab=posts&post=' + best.id}>{t('看单帖详情')}</Next>}
        >
          <MiniPost p={best} />
        </Box>
      )}
      <Box
        title={t('对标对比')}
        icon={Eye}
        sub={t('观察名单里的账号和你的近 7 天表现。')}
        extra={<Next to="/watchlist">{t('去观察名单添加')}</Next>}
      >
        {watched.length ? (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>{t('账号')}</th>
                  <th>{t('粉丝变化')}</th>
                  <th>{t('发帖数')}</th>
                  <th>{t('总浏览')}</th>
                </tr>
              </thead>
              <tbody>
                {[person, ...watched].filter(Boolean).map((p) => {
                  const rows = byAuthor(w.posts, p.handle).filter((t) => original(t) && inRange(t, at, 7))
                  return (
                    <tr key={p.handle}>
                      <td>
                        <A className="link" to={'/u/' + p.handle}>
                          @{p.handle}
                        </A>
                      </td>
                      <td>{sign(change(p, at, 7 * DAY))}</td>
                      <td>{rows.length}</td>
                      <td>{integer(sum(rows, (t) => t.views))}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <span className="muted">{t('还没有添加对标账号。加入观察后可并排查看涨粉与更新节奏。')}</span>
        )}
      </Box>
      <Box
        title={t('账号命盘')}
        icon={Sparkles}
        extra={<Next to="/tools/account-chart">{t('生成我的命盘')}</Next>}
      >
        {t('把发帖节奏、触达和互动表现放到同一张五行画像上。')}
      </Box>
      <Box title={t('哪里要注意')} icon={ShieldCheck}>
        <div className="cols-3">
          {['最近 48 小时的操作', '逐项体检', '搜索可见性'].map((title, i) => (
            <A
              key={title}
              className="inset stack-xs"
              to={'/account?tab=health#' + ['risk', 'health', 'visibility'][i]}
            >
              <b>{title}</b>
              <span>
                {
                  [
                    health.find((p) => p.name === '最近的操作')?.detail,
                    red.length + ' 处提醒，共 ' + health.length + ' 项',
                    health.find((p) => p.name === '搜索可见性')?.detail,
                  ][i]
                }
              </span>
            </A>
          ))}
        </div>
      </Box>
      <div className="cols-4">
        {tabs
          .slice(1, 7)
          .filter(([key]) => ['revenue', 'profile', 'trend', 'articles'].includes(key))
          .map(([key, label, I]) => (
            <A className="box box-pad between" key={key} to={'/account?tab=' + key}>
              <span className="line">
                <I size={16} />
                {t(label)}
              </span>
              <ArrowRight size={15} />
            </A>
          ))}
      </div>
      <BoardHonors />
      <Alerts />
    </div>
  )
}
function Posts() {
  const { at, mine } = useMine(),
    [q, patch] = useQuery(),
    [size, more] = useState(30)
  const state = q.get('state') || 'all',
    sort = q.get('sort') || 'time',
    post = mine.find((p) => p.id === q.get('post'))
  const rows = mine
    .filter((p) => state === 'all' || (state === 'observing') === at - p.at < DAY)
    .sort((a, b) =>
      sort === 'time'
        ? b.at - a.at
        : sort === 'views'
          ? (b.views ?? 0) - (a.views ?? 0)
          : (multiple(b, at) ?? 0) - (multiple(a, at) ?? 0),
    )
  return (
    <div className="stack-lg">
      <div className="actions gap16">
        <Segments
          value={state}
          items={{ all: '全部', observing: '观察中', settled: '已定型' }}
          onChange={(state) => patch({ state })}
        />
        <Segments
          value={sort}
          items={{ time: '时间', mult: '同龄倍数', views: '浏览' }}
          onChange={(sort) => patch({ sort })}
        />
        <span className="small muted">
          {t('共')} {rows.length} {t('条原创和引用（回复不统计，不在这里）')}
        </span>
        <span className="line gap4 small muted">
          {t('同龄倍数')}
          <Help label={t('同龄倍数 是怎么算的')}>
            {t(
              '用当前浏览除以作者的历史中位浏览和相同帖龄的典型比例。满 24 小时按 100% 计。可比样本少于 10 条时不计算。',
            )}
          </Help>
          {t('观察期')}
          <Help label={t('观察期 是怎么算的')}>
            {t('发布 24 小时内的帖子处于观察期。定型后仍可导入新数据，倍数改为直接和中位浏览对比。')}
          </Help>
        </span>
      </div>
      <div className="cols-3 my-posts">
        {rows.slice(0, size).map((p) => (
          <PostProgress
            p={p}
            key={p.id}
            detailUrl={'/account?' + new URLSearchParams({ ...Object.fromEntries(q), post: p.id })}
          />
        ))}
      </div>
      {size < rows.length && <Button onClick={() => more(size + 30)}>{t('再看 30 条')}</Button>}
      {!rows.length && <NoData>{t('当前没有匹配的帖子。')}</NoData>}
      {post && (
        <Modal wide title={t('帖子详情')} close={() => patch({ post: null })}>
          <PostDetail p={post} />
        </Modal>
      )}
    </div>
  )
}

export function Distribution({ posts, at }: { posts: Post[]; at: number }) {
  const [axis, set] = useState<'structure' | 'form' | 'opening' | 'closing' | 'type'>('structure')
  const { rows, total, average } = personalDistribution(posts, at, axis)
  return (
    <Box
      title={t('你的写法分布')}
      icon={ChartLine}
      sub={
        '近 30 天有 ' +
        total +
        ' 条原创和引用已满 24 小时且有浏览记录。' +
        (average == null
          ? '满 10 条后计算命中率。'
          : '平均命中率 ' + Math.round(100 * average) + '% · 命中代表浏览超过自己的第 75 百分位。')
      }
      extra={
        <Segments
          style="small"
          value={axis}
          items={{ structure: '结构', form: '格式', opening: '开头', closing: '收尾', type: '原创与引用' }}
          onChange={(value) => set(value as typeof axis)}
        />
      }
    >
      <div className="stack-sm">
        {rows.length ? (
          <div className="table-scroll">
            <table className="writing-table">
              <thead>
                <tr>
                  {['写法', '条数', '占比', '命中率', '倍数中间值', '和你的平时比'].map((h) => (
                    <th key={h}>{t(h)}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.name}>
                    <td>{t(row.name)}</td>
                    <td>{row.count}</td>
                    <td>
                      {Math.round(row.share * 100)}%<Meter value={row.share} max={1} />
                    </td>
                    <td>{row.rate == null ? '—' : Math.round(100 * row.rate) + '%'}</td>
                    <td>{row.multiple == null ? '—' : times(row.multiple) + ' 倍'}</td>
                    <td
                      className={
                        row.relative == null
                          ? 'muted'
                          : row.relative > 0
                            ? 'good'
                            : row.relative < 0
                              ? 'bad'
                              : ''
                      }
                    >
                      {row.relative == null
                        ? '—'
                        : sign(Math.round(1000 * row.relative) / 10) + ' 个百分点'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p>{t('近 30 天暂无可对比数据')}</p>
        )}
        <small className="muted">
          每项只和你的作品比较。类型来自原帖标签和文本特征，摘要可能无法还原完整写法。
        </small>
      </div>
    </Box>
  )
}

function Positioning() {
  const { mine, w, at } = useMine(),
    { act } = useApp()
  const [field, set] = useState(w.me.field),
    [bio, edit] = useState(w.me.bio)
  const top = mine
    .filter((p) => at - p.at >= DAY && p.views != null)
    .slice(0, 120)
    .sort((p, q) => (q.views || 0) - (p.views || 0))
  const distribution = patternStats(mine, at, 'topic').slice(0, 6)
  return (
    <div className="stack-lg">
      <Box title={t('定位')} icon={Compass} sub={t('根据公开资料和已收录帖子整理，可自行补充。')}>
        <div className="stack">
          <textarea
            aria-label={t('账号定位')}
            value={bio}
            maxLength={500}
            onChange={(e) => edit(e.target.value)}
          />
          <h3>{t('内容构成')}</h3>
          <div>
            {distribution.map((a) => (
              <div key={a.name} className="between list-row">
                <span>{a.name}</span>
                <b>
                  {t('约')}{' '}
                  {Math.round(
                    (a.count /
                      Math.max(
                        1,
                        sum(distribution, (t) => t.count),
                      )) *
                      100,
                  )}
                  %
                </b>
              </div>
            ))}
          </div>
          <div className="actions">
            <label>{t('你的领域')}</label>
            <select
              aria-label={t('你的领域')}
              className="fit"
              value={field}
              onChange={(e) => set(e.target.value)}
            >
              {[
                'AI 与大模型',
                '科技与数码',
                '开发与编程',
                '商业与创业',
                '投资与财经',
                '加密与 Web3',
                '设计与艺术',
                '媒体与创作',
                '教育与成长',
                '生活方式',
                '其他',
              ].map((s) => (
                <option key={s} value={s}>
                  {t(s)}
                </option>
              ))}
            </select>
            <Button tone="primary" onClick={() => act('profile', { field, bio }, '已保存定位')}>
              {t('保存')}
            </Button>
          </div>
          <Report
            op="profile"
            label={t('按你的帖子分析定位')}
            text={mine
              .slice(0, 80)
              .map((p) => p.text.slice(0, 125) + ' · ' + fmt(p.views) + ' 浏览')
              .join('\n')}
          />
        </div>
      </Box>
      {['你表现最好的 5 条', '你表现最弱的 5 条'].map((label, k) => (
        <Box
          title={label}
          icon={k ? ChartLine : Trophy}
          sub={t('最近 120 条中已定型且有浏览记录的帖子')}
          key={k}
          flat
        >
          {(k ? top.slice(-5).reverse() : top.slice(0, 5)).map((p) => (
            <div key={p.id} className="list-row">
              <MiniPost p={p} />
            </div>
          ))}
        </Box>
      ))}
      <Distribution posts={mine} at={at} />
    </div>
  )
}
function Health() {
  const { w, act } = useApp(),
    goal = w.prefs.healthGoal || '垂直粉丝',
    all = diagnostics(w, goal),
    [verify, show] = useState(false)
  const { reload } = useApp(),
    { busy, error, run } = useJob()
  async function verifyX() {
    await run(async () => {
      const result = await request<Visibility>('visibility', {})
      set(result.checks)
      edit(result.note)
      await reload()
    })
  }
  const [checks, set] = useState<Record<string, string>>(w.prefs.visibility?.checks || {}),
    [note, edit] = useState(w.prefs.visibility?.note || '')
  const warn = all.filter((x) => x.status === '提醒'),
    unknown = all.filter((x) => x.status === '数据不够')
  const ids = ['pace', 'articles', 'visibility', 'risk', 'base']
  return (
    <div className="stack-lg">
      <Box
        title={t('账号体检 · 总体') + ' ' + t(warn.length ? '有提醒' : '平稳')}
        icon={Stethoscope}
        id="health"
        extra={<Button onClick={() => show(true)}>{t('重新检测')}</Button>}
      >
        <div className="stack">
          <h2 className="lg">{warn.length ? '有 ' + warn.length + ' 处要留意' : t('暂未发现明确异常')}</h2>
          <p className="muted">
            {t('按你的目标「')}
            {goal}
            {t('」判断，')}
            {all.length} {t('项里')} {all.length - unknown.length} {t('项能判断，其中')}{' '}
            {all.filter((x) => x.status === '正常').length} {t('项正常，另有')} {unknown.length}{' '}
            {t('项数据不够。')}
          </p>
          {warn.length > 0 && (
            <div className="inset stack-xs">
              <b>{t('最该先做的')}</b>
              {warn.map((c) => (
                <a key={c.name} href={'#' + ids[groups.indexOf(c.group)]} className="line">
                  <Tag tone="warn">{t('提醒')}</Tag>
                  {c.name} · {c.detail}
                </a>
              ))}
            </div>
          )}
          <div className="cols-5">
            {groups.map((name, i) => {
              const rows = all.filter((c) => c.group === name),
                num = rows.filter((c) => c.status !== '正常' && c.status !== '数据不够').length
              return (
                <a key={name} href={'#' + ids[i]} className="inset stack-xs">
                  <b>{t(name)}</b>
                  <span className="small muted">
                    {num} {t('处建议 ·')} {rows.filter((c) => c.status === '正常').length} {t('项正常')}
                  </span>
                </a>
              )
            })}
          </div>
          <div className="between">
            <div className="line wrap">
              {t('按目标判断')}{' '}
              <Segments
                value={goal}
                items={{ 垂直粉丝: '垂直粉丝', 流量分成: '流量分成' }}
                onChange={(healthGoal) => act('prefs', { healthGoal })}
              />
            </div>
            <span className="small muted">{t('本地体检仅供参考，未连接 X 内部风险系统。')}</span>
          </div>
        </div>
      </Box>
      {groups.map((name, i) => (
        <Box key={name} title={name} icon={ShieldCheck} id={ids[i]} flat>
          {all
            .filter((c) => c.group === name)
            .map((c) => (
              <details className="list-row health-rule" key={c.name} open={c.status === '提醒'}>
                <summary>
                  <Tag
                    tone={
                      c.status === '正常'
                        ? 'good'
                        : c.status === '提醒'
                          ? 'bad'
                          : c.status === '可以更好'
                            ? 'warn'
                            : 'plain'
                    }
                  >
                    {c.status}
                  </Tag>
                  <b>{t(c.name)}</b>
                  <span className="muted">{c.detail}</span>
                </summary>
                <div className="inset stack-xs mt">
                  <strong>{t('为什么要紧')}</strong>
                  <p>{c.why}</p>
                  <strong>{t('怎么改')}</strong>
                  <p>{c.advice}</p>
                  <div className="actions small">
                    {c.refs.map((id, i) => (
                      <A key={id} className="link" to={'/account?tab=posts&post=' + id}>
                        {t('相关帖子')} {i + 1} ↗
                      </A>
                    ))}
                  </div>
                </div>
              </details>
            ))}
          {i === 2 && !w.me.browserOnly && (
            <div className="list-row between">
              <span>{w.prefs.visibility?.note || '搜索结果可自行核对并保留证据。'}</span>
              <Button size="sm" onClick={() => show(true)}>
                {t('自己验证')}
              </Button>
            </div>
          )}
        </Box>
      ))}
      {verify && (
        <Modal title={t('重新检测搜索可见性')} close={() => show(false)}>
          <div className="stack">
            <p>
              {t('点击项目在 X 中核对，建议同时在另一账号或未登录窗口验证。搜索结果会因账号不同而变化。')}
            </p>
            <Button busy={busy} onClick={verifyX}>
              {busy ? t('正在检索公开帖子…') : t('用 X 搜索核对原帖与回复')}
            </Button>
            <p className="small muted">
              {t('只检索近 14 天的公开帖子。没有结果时不作判断，其他项目可手动补充。')}
            </p>
            {error && <p className="bad">{error}</p>}
            {w.prefs.visibility?.evidence?.map((e) => (
              <a className="link small" href={e.url} target="_blank" rel="noreferrer" key={e.url}>
                {dateKey(e.at)} · {t(e.type)} · {e.summary} ↗
              </a>
            ))}
            {all
              .filter((x) => x.group === '可见性' && x.name !== '最近的表现')
              .map(({ name }, i) => (
                <div key={name} className="between">
                  <a
                    href={
                      i > 2
                        ? 'https://x.com/' + w.me.handle
                        : 'https://x.com/search?q=' +
                          encodeURIComponent(
                            i === 1
                              ? '@' + w.me.handle
                              : 'from:' + w.me.handle + (i === 2 ? ' filter:replies' : ''),
                          ) +
                          (i === 1 ? '&f=user' : '&f=live')
                    }
                    className="link"
                    target="_blank"
                    rel="noreferrer"
                  >
                    {t(name)} ↗
                  </a>
                  <select
                    aria-label={name}
                    className="fit"
                    value={checks[name] || '无法判断'}
                    onChange={(e) => set({ ...checks, [name]: e.target.value })}
                  >
                    {['无法判断', '可见', '需要留意'].map((x) => (
                      <option key={x} value={x}>
                        {t(x)}
                      </option>
                    ))}
                  </select>
                </div>
              ))}
            <textarea
              placeholder={t('记录检查时间、异常表现或证据链接')}
              value={note}
              onChange={(e) => edit(e.target.value)}
            />
            <Button
              tone="primary"
              onClick={async () => {
                await act('prefs', { visibility: { at: Date.now(), checks, note } }, '已更新检测记录')
                show(false)
              }}
            >
              {t('保存检查结果')}
            </Button>
          </div>
        </Modal>
      )}
    </div>
  )
}
function Trends() {
  const { person, at, w } = useMine(),
    [params, patch] = useQuery(),
    range = params.get('range') || '7d'
  const history = person?.history || [],
    start = range === 'all' ? history[0]?.at || at - 30 * DAY : at - (range === '24h' ? DAY : 7 * DAY)
  const rows = history.filter((p) => p.at >= start && p.at <= at)
  const recorded = Object.keys(person?.dailyFollowers || {})
    .filter((day) => day >= dateKey(start) && day <= dateKey(at))
    .sort()
    .map((day) => ({ name: day.slice(5), value: dailyGrowth(person, day) }))
  const fields = [
    ['followers', '粉丝'],
    ['following', '关注'],
    ['posts', '发帖总数'],
  ] as const
  const diffs = observationChanges(person, w.posts, start, at)
  function comparison(m: (typeof diffs)[number]['followers']) {
    if (!m) return <span className="muted">—</span>
    return (
      <span title={m.since ? '相较 ' + md(m.since) + ' ' + clock(m.since) : '首次实测'}>
        {integer(m.value)}{' '}
        <small
          className={m.change == null ? 'muted' : m.change > 0 ? 'good' : m.change < 0 ? 'bad' : 'muted'}
        >
          {m.change == null ? '首次' : sign(m.change)}
        </small>
      </span>
    )
  }
  return (
    <div className="stack-lg">
      <div className="between">
        <Segments
          items={{ '24h': '24 小时', '7d': '7 天', all: '全部' }}
          value={range}
          onChange={(range) => patch({ range })}
        />
        {w.me.browserOnly ? (
          <A className="link" to="/login">
            {t('切换或添加账号 →')}
          </A>
        ) : (
          <Lookup account={w.me.handle} label={t('更新公开帖子')} />
        )}
      </div>
      <Measures
        items={fields.map(([key, name]) => [
          name,
          integer(lastSnap(person, key, at)?.[key]),
          sign(person && change(person, at, at - start, key)),
        ])}
      />
      {fields.map(([key, name]) => (
        <Box
          title={name}
          key={key}
          icon={TrendingUp}
          sub={
            lastSnap(person, key, at)
              ? '最后实测 ' +
                md(lastSnap(person, key, at)!.at) +
                ' ' +
                clock(lastSnap(person, key, at)!.at) +
                ' · ' +
                t('每个点对应一次有记录的快照，点与点之间的数据未知。')
              : '尚未取得此项公开数字。'
          }
        >
          <Trend
            rows={rows
              .filter((x) => x[key] != null)
              .map((x) => ({ name: md(x.at) + ' ' + clock(x.at), value: x[key] }))}
            label={name}
          />
        </Box>
      ))}
      <Box
        title={t('净增粉丝')}
        sub={recorded.length ? t('按自然日统计的粉丝变化') : t('按相邻快照对照，跨日记录以实际时长为准。')}
      >
        <Trend
          bar
          label={t('净增粉丝')}
          height={155}
          rows={
            recorded.length
              ? recorded
              : diffs
                  .filter((x) => x.followers?.change != null)
                  .map((x) => ({ name: md(x.at) + ' ' + clock(x.at), value: x.followers!.change }))
          }
        />
        <p className="small muted">
          粉丝、关注和总帖数分别对照上次有读数的时间。—
          表示未取得该项数字。期间发帖与回复只统计两次快照间实际收录的帖子。
        </p>
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                {[
                  '时间',
                  '来源',
                  '粉丝 / 变化',
                  '关注 / 变化',
                  '总帖数 / 变化',
                  '期间原创和引用',
                  '期间回复',
                  '快照间隔',
                ].map((x) => (
                  <th key={x}>{t(x)}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {[...diffs].reverse().map((d) => (
                <tr key={d.at}>
                  <td>
                    {md(d.at)} {clock(d.at)}
                  </td>
                  <td>{d.source || '历史记录'}</td>
                  <td>{comparison(d.followers)}</td>
                  <td>{comparison(d.following)}</td>
                  <td>{comparison(d.posts)}</td>
                  <td>{integer(d.published)}</td>
                  <td>{integer(d.replies)}</td>
                  <td>
                    {d.minutes
                      ? d.minutes < 60
                        ? d.minutes + ' 分钟'
                        : +(d.minutes / 60).toFixed(1) + ' 小时'
                      : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Box>
    </div>
  )
}
export default function Account() {
  const { w, act } = useApp(),
    [q] = useQuery(),
    tab = q.get('tab') || '',
    { week, at } = useMine(),
    best = bestOf(week),
    unread = w.alerts.filter((a) => !a.read).length
  useEffect(() => {
    const nav = document.querySelector<HTMLElement>('.account-tabs')
    const current = nav?.querySelector<HTMLElement>('[aria-current]')
    if (nav && current) nav.scrollLeft = current.offsetLeft - nav.offsetLeft - 12
  }, [tab])
  return (
    <>
      <Header
        title={t('个人账号')}
        sub={w.me.browserOnly ? t('本机工作区') : '@' + w.me.handle + ' · ' + t(w.me.field)}
        side={<Fresh label={t('账号指标更新于')} />}
      />
      <div className="stack-lg">
        {!tab && best && !w.prefs.hideShare && (
          <div className="share-note between">
            <span className="line">
              <PartyPopper size={18} /> {t('这条帖子跑到了平时的')} {times(multiple(best, at))}{' '}
              {t('倍，晒一下成绩？')}
            </span>
            <div className="line">
              <A className="btn primary sm" to={'/account?tab=cards&card=best&post=' + best.id}>
                <Sparkles />
                {t('生成卡片')}
              </A>
              <button
                className="icon"
                onClick={() => act('prefs', { hideShare: true })}
                aria-label={t('关闭')}
              >
                <X size={16} />
              </button>
            </div>
          </div>
        )}
        <nav className="account-tabs" aria-label={t('个人账号')}>
          {tabs.map(([key, name, I]) => (
            <A
              key={key}
              to={'/account' + (key ? '?tab=' + key : '')}
              aria-current={tab === key ? 'page' : undefined}
            >
              <I size={16} />
              {t(name)}
              {!key && unread > 0 && (
                <Tag>
                  <Bell />
                  {unread}
                </Tag>
              )}
            </A>
          ))}
        </nav>
        {tab === 'posts' ? (
          <Posts />
        ) : tab === 'profile' ? (
          <Positioning />
        ) : tab === 'health' ? (
          <Health />
        ) : tab === 'trend' ? (
          <Trends />
        ) : tab === 'articles' ? (
          <Articles />
        ) : tab === 'revenue' ? (
          <Revenue />
        ) : tab === 'cards' ? (
          <Cards />
        ) : (
          <Overview />
        )}
      </div>
    </>
  )
}
const Cards = lazy(() => import('../tools/Cards'))
