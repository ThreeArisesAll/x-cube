import { useState } from 'react'
import {
  ArrowRight,
  CalendarCheck,
  Bell,
  ScanSearch,
  PenLine,
  ChevronRight,
  ChevronDown,
  Check,
  Flame,
  ListChecks,
  X,
  Sparkles,
  Eye,
} from 'lucide-react'
import {
  A,
  t,
  lang,
  useQuery,
  useApp,
  fmt,
  times,
  relative,
  sign,
  dateName,
  studioLink,
  intent,
  DAY,
  dateKey,
  NoData,
  useJob,
  request,
} from '../core'
import { Header, Box, Tag, Button, Next, Fresh } from '../components/ui'
import { MiniPost, PostProgress, Comment } from '../components/Post'
import type { Post } from '../../shared/types'
import { checkRewards, same, streak } from '../../shared/types'
import { byAuthor, dailyGrowth, original, performance, multiple, inRange } from '../../shared/analytics'
import { trendingTopics } from '../../shared/radar'
import { useCollection, feedName } from '../collection'
import { formulaUrl } from '../../shared/formulas'
import './home.css'
export function Alerts({ short = false }: { short?: boolean }) {
  const { w, act } = useApp()
  const [limit, more] = useState(12),
    unread = w.alerts.filter((a) => !a.read).length
  const rows = short
    ? [...w.alerts].sort((a, b) => Number(!!a.read) - Number(!!b.read)).slice(0, 3)
    : w.alerts.slice(0, limit)
  return (
    <Box
      title={t('提醒')}
      icon={Bell}
      extra={
        <Tag>
          {unread} {t('条未读')}
        </Tag>
      }
      id="alerts"
      className="alerts"
      flat
    >
      {!short && (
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
          <span className="small muted">{t('页面打开时，每 5 分钟检查新提醒')}</span>
        </div>
      )}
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
              {!short && !a.read && <Tag>{t('未读')}</Tag>}
            </div>
            <p className={short ? 'clamp' : ''}>{a.text}</p>
          </A>
          {!short && !a.read ? (
            <Button size="xs" onClick={() => act('alert', { id: a.id })}>
              {t('标为已读')}
            </Button>
          ) : (
            <ChevronRight size={15} className="muted" />
          )}
        </div>
      ))}
      {!rows.length && <div className="empty">{t('暂时没有提醒')}</div>}
      <div className="between list-row">
        {short ? (
          <Next to="/account#alerts">{t('全部提醒')}</Next>
        ) : rows.length < w.alerts.length ? (
          <Button size="xs" onClick={() => more(limit + 12)}>
            {t('查看更多')}
          </Button>
        ) : (
          <span />
        )}
        <Button
          tone="ghost"
          size="sm"
          disabled={!unread}
          onClick={() => act('alert', { id: 'all' }, '已全部标为已读')}
        >
          {t('全部标为已读')}
        </Button>
      </div>
      {!short && (
        <details className="list-row small muted">
          <summary>{t('提醒哪些事、标准是什么')}</summary>
          {t(
            '文章发布满 7 天、原创与引用帖高于平时 2 倍、定型后低于平时一半、对标账号发帖、稿件审核、草稿预约时间到达会产生提醒。',
          )}
        </details>
      )}
    </Box>
  )
}
export function Checkin() {
  const { w, act } = useApp(),
    s = streak(w.checkins)
  return (
    <Box
      title={t('每日签到')}
      icon={CalendarCheck}
      id="checkin"
      sub={
        s.done
          ? t('已连续签到') + ' ' + s.n + ' ' + t('天')
          : t('今天签到领') + ' ' + checkRewards[s.idx] + ' ' + t('点')
      }
      extra={<span className="muted small">{t('7 天一轮，断一天从第 1 天重来')}</span>}
    >
      <div className="days">
        {checkRewards.map((n, i) => {
          const done = i < s.idx || (i === s.idx && s.done),
            today = i === s.idx
          return (
            <button
              key={i}
              className={done ? 'claimed' : today ? 'today' : ''}
              disabled={done || !today}
              onClick={() => act('checkin', {}, '签到成功，获得 ' + n + ' 点')}
            >
              <span>{today ? t('今天') : lang === 'en' ? 'Day ' + (i + 1) : '第 ' + (i + 1) + ' 天'}</span>
              <strong>
                {done ? <Check size={16} /> : null}+{n}
              </strong>
              <small>{today ? t(done ? '已签到' : '签到领点') : done ? t('已领取') : ''}</small>
            </button>
          )
        })}
      </div>
    </Box>
  )
}
function DailyTasks({
  topic,
  rows,
  yesterday,
}: {
  topic?: ReturnType<typeof trendingTopics>[number]
  rows: Post[]
  yesterday: Post[]
}) {
  const { w, act } = useApp(),
    [show, set] = useState(true),
    [y, expand] = useState(false),
    [p, comment] = useState<Post>()
  const done = w.tasks[dateKey()] || [],
    count = done.filter((k) => k.startsWith('comment-')).length,
    needed = Math.min(3, rows.length)
  const complete = [done.includes('write'), needed > 0 && count >= needed, done.includes('review')]
  return (
    <Box
      title={t('今天三件事')}
      icon={ListChecks}
      sub={t('每天完成写一条、评论五条、看昨天，稳步拉高曝光与互动。')}
      extra={<Tag>{complete.filter(Boolean).length}/3</Tag>}
      flat
    >
      <div className="list-row between">
        <div className="line wrap">
          <TaskLabel active={complete[0]} name="写一条" />
          {topic && (
            <>
              {t('接今天在涨的话题「')}
              {topic.name}」
              <small className="muted">
                {topic.authors} {t('位作者在发')}
              </small>
            </>
          )}
        </div>
        <Next to={'/studio' + (topic ? '?topic=' + topic.id + '&start=home_topic' : '')}>
          {t('带素材去写作台')}
        </Next>
      </div>
      <div className="list-row">
        <div className="between">
          <div className="line wrap">
            <TaskLabel active={complete[1]} name="评论五条" />
            <span className="muted">
              {needed ? (
                <>
                  {t('点开')} {Math.min(count, needed)}/{needed} {t('条去 X 评论即完成')}
                </>
              ) : (
                t('更新赛道数据后可查看候选帖')
              )}
            </span>
          </div>
          <button className="link small" onClick={() => set(!show)}>
            {show ? t('收起') : t('展开')}
            {t('候选帖')}
            <ChevronDown size={14} />
          </button>
        </div>
        {show && (
          <div className="candidate-list">
            {rows.map((item) => (
              <div key={item.id} className="candidate">
                <div className="grow">
                  <div className="line small wrap">
                    <b>{item.name}</b>
                    <span className="muted">@{item.handle}</span>
                    {item.followers != null && (
                      <span>
                        {fmt(item.followers)} {t('粉')}
                      </span>
                    )}
                    <Tag tone="good">
                      {fmt(item.replies)} {t('评')}
                    </Tag>
                  </div>
                  <p className="clamp">{item.text}</p>
                </div>
                <div className="line">
                  <Button size="sm" onClick={() => comment(item)}>
                    {t('写评论')}
                  </Button>
                  <a
                    href={intent('', item.id)}
                    target="_blank"
                    rel="noreferrer"
                    onClick={() => act('task', { key: 'comment-' + item.id })}
                    className="btn sm stroke"
                  >
                    {done.includes('comment-' + item.id) && <Check />}
                    {t('去 X 评论')}
                  </a>
                </div>
              </div>
            ))}
            {!rows.length && <NoData>{t('没有候选帖')}</NoData>}
          </div>
        )}
      </div>
      <div className="list-row stack-sm">
        <div className="between">
          <div className="line">
            <TaskLabel name="看昨天" active={complete[2]} />
            {t('昨天发了')} {yesterday.length} {t('条')}
          </div>
          <button
            className="link small"
            onClick={() => {
              expand(!y)
              if (!y) act('task', { key: 'review' })
            }}
          >
            {y ? t('收起') : t('展开')}
            {t('看昨天')}
          </button>
        </div>
        {y && (
          <>
            {yesterday.map((p) => (
              <MiniPost key={p.id} p={p} />
            ))}
            {!yesterday.length && <p className="muted">{t('昨天没有采集到原创或引用帖。')}</p>}
          </>
        )}
      </div>
      {p && <Comment p={p} close={() => comment(undefined)} />}
    </Box>
  )
}
function TaskLabel({ name, active }: { name: string; active: boolean }) {
  return (
    <b className={'line ' + (active ? 'good' : '')}>
      {active ? <Check size={16} /> : <span className="task-dot" />}
      {t(name)}
    </b>
  )
}
export function Promo() {
  const { w, act } = useApp()
  if ((w.prefs.hidePromo ?? 0) > Date.now()) return null
  return (
    <section className="promo">
      <Tag tone="pink">{t('社区奖励 · 新')}</Tag>
      <h2 className="lg">{t('写一篇介绍我们的内容，拿点数')}</h2>
      <p className="muted">
        {t('发在 X 以外的平台，短内容、长文、视频都可以。好评差评都收，审核通过后点数进你的本地钱包。')}
      </p>
      <div className="line wrap small">
        <span>{t('单篇最高 1500 点')}</span>
        <span>{t('支持 18 个平台')}</span>
        <span>{t('本地审核')}</span>
      </div>
      <div className="actions">
        <A to="/rewards#submit" className="btn primary sm">
          {t('提交投稿')}
        </A>
        <A className="link" to="/rewards#rules">
          {t('查看完整规则')}
        </A>
      </div>
      <button
        className="icon"
        aria-label={t('关闭，30 天内不再显示')}
        onClick={() => act('prefs', { hidePromo: Date.now() + 30 * DAY })}
      >
        <X size={16} />
      </button>
    </section>
  )
}
function performanceSummary(n: number, hits: number) {
  return hits + ' of ' + n + ' posts exceeded your baseline at the same age.'
}
function FirstSync() {
  const { w } = useApp(),
    { control, status, refresh } = useCollection()
  const { run, busy, error } = useJob()
  const begin = () => run(() => control('settings', { enabled: true }))
  return (
    <div className="stack-sm">
      {w.me.owner && !status?.publicFeed && (
        <div className="stack-sm">
          <p>
            启动后会从公开热榜与创作者时间线建立中文作者池，也会核对本人和观察名单的公开账号。只读 FxEmbed
            和蓝不住开放数据，无需登录 X。
          </p>
          <div>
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
          </div>
        </div>
      )}
      {status?.publicFeed ? (
        <p>公开作者池已启动，首次核对完成后本页自动更新。</p>
      ) : status?.paused ? (
        <p className="warn">{status.paused}</p>
      ) : status?.enabled ? (
        <p>
          {status.running
            ? '正在采集 ' + feedName(status.running) + '，完成后会在这里显示。'
            : '已启动自动采集，首批通过校验的数据会在这里显示。'}
        </p>
      ) : w.providers.grok ? (
        <>
          <p>
            通过本机 SuperGrok
            只读检索公开帖子，跟踪本人和观察名单，定期更新榜单与雷达。会使用订阅内额度，默认用到 90%
            时暂停。
          </p>
          <div>
            <Button tone="primary" busy={busy} onClick={begin}>
              {t('开启 SuperGrok 补充检索')}
            </Button>
          </div>
        </>
      ) : (
        <p>本机尚未连接只读检索助手。可以先导入 X 统计文件。</p>
      )}
      {error && <p className="bad">{error}</p>}
      <div className="actions">
        <Next to="/settings#collection">{t('查看采集进度')}</Next>
        <Next to="/settings#data">导入数据</Next>
      </div>
    </div>
  )
}
export default function Home() {
  const { w } = useApp(),
    [params] = useQuery(),
    goal = params.get('goal') || w.prefs.goal || 'bookmarks',
    at = w.dataAt
  const mine = byAuthor(w.posts, w.me.handle).filter(original),
    recent = mine.filter((p) => inRange(p, at, 30))
  const best = [...recent].sort(
    (p, q) => (multiple(q, at, false) ?? q.views ?? 0) - (multiple(p, at, false) ?? p.views ?? 0),
  )[0]
  const yesterday = mine
    .filter((p) => dateKey(p.at) === dateKey(at - DAY))
    .sort((a, b) => (b.views ?? 0) - (a.views ?? 0))
  const last = yesterday[0],
    perf = performance(yesterday, at),
    now = mine
      .filter((p) => inRange(p, at, 1))
      .sort((a, b) => (multiple(b, at) ?? 0) - (multiple(a, at) ?? 0))
      .slice(0, 2)
  const brief = w.research!.brief!
  const { topics: topicRows, replies, hot } = brief
  const score = (p: Post) =>
    goal === 'replies'
      ? (p.replies ?? 0)
      : goal === 'leads'
        ? ((p.bookmarks || 0) * 2 + (p.replies || 0)) / Math.max(p.views || 0, 200)
        : (p.bookmarks ?? 0)
  const idea = [...(recent.length ? recent : brief.suggestions)].sort((a, b) => score(b) - score(a))[0]
  const topic = topicRows[0]
  const person = w.people.find((p) => same(p.handle, w.me.handle)),
    delta = person && dailyGrowth(person, dateKey(at - DAY))
  const patterns = w.research!.cards.slice(0, 3)
  const risk = [...yesterday]
    .sort((a, b) => b.at - a.at)
    .filter((p, i, ordered) => i > 0 && ordered[i - 1].at - p.at < 15 * 60000).length
  return (
    <>
      <Header
        title={t('今日简报')}
        sub={dateName(at) + ' · ' + t('基于公开中文原创与引用，按本地收录的作者和作品统计')}
        side={<Fresh />}
      />
      <div className="stack-lg home">
        <Box className="lead-card">
          <div className="stack-sm">
            <nav className="goals" aria-label={t('这次想获得什么？')}>
              {Object.entries({ bookmarks: '收藏', replies: '讨论', leads: '咨询' }).map(([key, name]) => (
                <A key={key} aria-current={goal === key ? 'page' : undefined} to={'/?goal=' + key}>
                  {t(name)}
                </A>
              ))}
            </nav>
            <h2 className="lg">{t('今天先做这件事')}</h2>
            {idea ? (
              <>
                <p className="base clamp">{idea.text}</p>
                <p className="muted">
                  {goal === 'leads'
                    ? t('这条的收藏与讨论较集中，可从读者的具体问题切入')
                    : t('近期同类帖子中，这条有') +
                      ' ' +
                      fmt(goal === 'replies' ? idea.replies : idea.bookmarks) +
                      ' ' +
                      t(goal === 'replies' ? '次回复' : '次收藏')}
                </p>
              </>
            ) : (
              <FirstSync />
            )}
            <div className="actions gap12">
              <A
                className="btn primary big"
                to={idea ? studioLink(idea, 'home_mine') + '&goal=' + goal : '/studio'}
              >
                <ArrowRight />
                {t('起草一条')}
              </A>
              {idea && (
                <a className="link" href={idea.url} target="_blank" rel="noreferrer">
                  {t('查看原帖')}
                </a>
              )}
              <A className="muted" to="/studio?start=home_blank">
                {t('空白开始写')}
              </A>
            </div>
          </div>
        </Box>
        <details className="box ideas">
          <summary>{t('更多选题与工具')}</summary>
          <div className="stack box-pad">
            <h2>{t('今天写点什么')}</h2>
            <div className="cols-2">
              {topic && (
                <A className="inset stack-xs" to={'/studio?topic=' + topic.id + '&start=home_topic'}>
                  {t(topic.rising ? '接今天在涨的话题' : '接今天热门的话题')}
                  <b>「{topic.name}」</b>
                  <span className="accent">
                    {topic.authors} {t('位作者在发 · 去写 →')}
                  </span>
                </A>
              )}
              {best && (
                <A className="inset stack-xs" to={studioLink(best, 'home_mine')}>
                  {t('照你最近最好的一条再写')}
                  <b className="clamp">{best.text}</b>
                  <span className="accent">
                    {t('平时的')} {times(multiple(best, at))} {t('倍 · 去写 →')}
                  </span>
                </A>
              )}
            </div>
            <h3>{t('发帖路径')}</h3>
            <div className="path-steps">
              {[
                ['找选题', '榜单、雷达里挑一条', '/rankings'],
                ['起草', '一次出 3 版，可改写', '/studio'],
                ['发前检查', '检查账号健康与风险', '/account?tab=health'],
                ['配图', '卡片、长图、短片', '/tools/textcard'],
                ['发布', '自己发出，回来登记', '/drafts'],
                ['发后跟踪', '看表现、收提醒', '/account?tab=posts'],
                ['复盘分享', '周报、成绩卡、证书', '/account?tab=cards'],
              ].map(([n, s, url], i) => (
                <A to={url} key={n}>
                  <b>
                    {i + 1} · {t(n)}
                  </b>
                  <span>{t(s)}</span>
                </A>
              ))}
            </div>
          </div>
        </details>
        <div className="home-top">
          <Box
            title={
              <span className="line wrap">
                {t('你的账号 · 昨天')} <span className="small muted">{dateName(at - DAY)}</span>
              </span>
            }
            icon={CalendarCheck}
            extra={<Next to="/account">{t('看完整体检')}</Next>}
          >
            <div className="stack-sm">
              <strong className="base">
                {' '}
                {!yesterday.length
                  ? t('昨天没有采集到帖子')
                  : !perf.total
                    ? t('可比样本不足，暂不计算同龄倍数')
                    : lang === 'en'
                      ? performanceSummary(yesterday.length, perf.above)
                      : t('发了') +
                        ' ' +
                        yesterday.length +
                        ' ' +
                        t('条，') +
                        perf.above +
                        ' ' +
                        t('条高于你平时同龄帖子的水平')}
              </strong>
              <div className="summary-metrics">
                {[
                  ['粉丝', sign(delta), delta && delta < 0 ? 'bad' : 'good'],
                  ['风险操作', lang === 'en' ? String(risk) : risk + ' ' + t('次'), 'warn'],
                  ['高于平时', perf.total ? perf.above + ' / ' + perf.total : '—', ''],
                ].map(([key, value, cls]) => (
                  <div key={key}>
                    <span className="muted small">{t(key)}</span>
                    <b className={cls}>{value}</b>
                  </div>
                ))}
              </div>
              {last ? (
                <div className="inset review-best">
                  <div className="between small">
                    <b className="good">{t('昨天最好的一条')}</b>
                    <b>
                      {t('平时的')} {times(multiple(last, at))} {t('倍')}
                    </b>
                  </div>
                  <A className="ellipsis" to={'/account?tab=posts&post=' + last.id}>
                    {last.text}
                  </A>
                  <div className="actions">
                    <A className="btn primary sm" to={studioLink(last, 'review_best')}>
                      <PenLine />
                      {t('照这条再写一条')}
                    </A>
                    <A to={'/insight/' + last.id + '?from=home-review'} className="line small link gap4">
                      <ScanSearch size={13} />
                      {t('拆解')}
                    </A>
                  </div>
                </div>
              ) : (
                <Next to="/settings#data">{t('更新或导入数据')}</Next>
              )}
            </div>
          </Box>
          <Alerts short />
        </div>
        <Box
          title={t('你的帖子 · 现在最值得看的')}
          icon={Eye}
          sub={t('发布不满 24 小时的帖子里，同龄倍数最高的两条')}
          extra={<Next to="/account?tab=posts&state=observing&sort=mult">{t('看全部帖子')}</Next>}
        >
          <div className="cols-2 mt">
            {now.map((p) => (
              <PostProgress key={p.id} p={p} home />
            ))}
          </div>
          {!now.length && <p className="muted">{t('暂时没有仍在观察期的帖子。')}</p>}
        </Box>
        <DailyTasks topic={topic} rows={replies} yesterday={yesterday} />
        <Checkin />
        <Promo />
        <A className="ads-link" to="/ads">
          {t('首页头图位招商')} <span className="accent">{t('了解广告合作 ↗')}</span>
        </A>
        <Box
          icon={Sparkles}
          title={t('今日 3 个公式')}
          sub={t('这周在起量的写法，点开看开头、骨架、模板和真实例子')}
          extra={<Next to="/radar">{t('全部公式')}</Next>}
        >
          <div className="cols-3">
            {patterns.map((f, i) => (
              <div className="inset stack-xs" key={f.id}>
                <div className="between">
                  <b>
                    <Tag>{i + 1}</Tag> <A to={'/radar#f-' + f.id}>{f.name}</A>
                  </b>
                  <A to={formulaUrl(f)} className="link">
                    {t('起草 →')}
                  </A>
                </div>
                <p>{f.flow}</p>
                <small className="muted">
                  {f.live ? f.authors + ' 位作者 · ' + f.winners + ' 条跑赢平时' : '写作模板'}
                </small>
              </div>
            ))}
          </div>
        </Box>
        <Box
          icon={Flame}
          title={t(topic?.rising ? '赛道里正在涨' : '赛道热门讨论')}
          sub={
            t('跟踪') +
            ' ' +
            brief.authors +
            ' ' +
            t('个账号 · 近 72 小时') +
            ' ' +
            brief.recent +
            ' ' +
            t('条热帖候选')
          }
          extra={<Next to="/rankings">{t('看榜单')}</Next>}
        >
          <div className="stack">
            <h3>{t('近 24 小时话题 · 按参与作者数')}</h3>
            <div className="cols-4">
              {!topicRows.length && <p className="muted">暂未出现至少 5 位作者参与的热门话题</p>}
              {topicRows.slice(0, 4).map((row) => (
                <div key={row.id} className="inset stack-xs">
                  <A to={'/radar/topics/' + row.id}>
                    <b>{row.name}</b>
                    {row.rising && <Tag tone="good">{t('在涨')}</Tag>}
                  </A>
                  <div className="between small">
                    <span className="muted">
                      {row.authors} {t('位作者 ·')} {row.count} {t('条')}
                    </span>
                    <A className="link" to={'/studio?topic=' + row.id + '&start=home_topic'}>
                      {t('就这个写')}
                    </A>
                  </div>
                </div>
              ))}
            </div>
            <h3>{t('热帖 · 有基线的按平时倍数排，其余按曝光排')}</h3>
            <div className="cols-2">
              {hot.map((p, i) => (
                <div className="box box-pad" key={p.id}>
                  <MiniPost p={p} index={i} />
                </div>
              ))}
            </div>
            <Next to="/rankings">{t('看完整榜单')}</Next>
          </div>
        </Box>
        <div className="actions small muted">
          {t('还可以试试')}{' '}
          <A to="/rankings/articles" className="link">
            {t('长文榜')}
          </A>
          <A className="link" to="/account?tab=articles">
            {t('长文 AI 味自检')}
          </A>
          <A className="link" to="/account?tab=revenue">
            {t('创作者收益预估')}
          </A>
        </div>
      </div>
    </>
  )
}
