import { dailyLink } from '../../shared/dailyLink'
import { BoardHonors } from '../components/BoardHonors'
import { useState } from 'react'
import { useLocation, useParams } from 'react-router-dom'
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Lightbulb,
  PenLine,
  Quote,
  ScanSearch,
  Sparkles,
  TrendingUp,
} from 'lucide-react'
import {
  A,
  useApp,
  request,
  useJob,
  useQuery,
  fmt,
  times,
  integer,
  dateKey,
  clock,
  md,
  sign,
  NoData,
  studioLink,
  DAY,
  t,
} from '../core'
import { Stats, MiniPost, Original, Watch } from '../components/Post'
import {
  Box,
  Button,
  Header,
  Avatar,
  Tag,
  Segments,
  CopyButton,
  Meter,
  Modal,
  Expand,
} from '../components/ui'
import { Trend } from '../components/Trends'
import { Lookup, Report, UpdatePost } from '../components/AI'
import type { Post } from '../../shared/types'
import { same } from '../../shared/types'
import {
  appearances,
  quotesPost,
  byAuthor,
  original,
  multiple,
  pace,
  quality,
  articleActions,
  engagement,
  change,
  lastSnap,
  sum,
  inRange,
} from '../../shared/analytics'
import { styleCheck } from '../../shared/health'
import { related, patternStats } from '../../shared/radar'
import './account.css'
export function Measures({ items }: { items: (string | number | [string, string | number])[][] }) {
  return (
    <div className="measures">
      {items.map(([name, v, note], i) => (
        <div key={i}>
          <span className="small muted">{t(String(name))}</span>
          <strong>{t(String(v))}</strong>
          {note !== undefined && <span className="small muted">{t(String(note))}</span>}
        </div>
      ))}
    </div>
  )
}
export function PostDetail({ p, historyOpen = false }: { p: Post; historyOpen?: boolean }) {
  const { w } = useApp(),
    at = w.dataAt,
    rate = pace(p, at),
    x = multiple(p, at),
    mine = byAuthor(w.posts, p.handle).filter(original)
  const views = mine
    .filter((t) => t.views != null && t.at <= at - DAY && inRange(t, at, 30))
    .map((t) => t.views!)
  const history = p.history.map((x) => ({ name: md(x.at) + ' ' + clock(x.at), value: x.views }))
  const daily = w.selectedRank?.id === p.id ? w.selectedRank.rank : 0
  return (
    <div className="stack">
      <div className="between">
        <A className="line" to={'/u/' + p.handle}>
          <Avatar name={p.name} src={p.avatar} />
          <b>{p.name}</b> @{p.handle}
        </A>
        <span className="small muted">
          {dateKey(p.at)} {clock(p.at)} · {t(p.type)} · {t(p.form)}
        </span>
      </div>
      {p.title && <h2>{p.title}</h2>}
      <p className="pre base">{p.text}</p>
      {p.relation?.type === '回复' && p.relation.parent && (
        <a
          className="link small"
          target="_blank"
          rel="noreferrer"
          href={'https://x.com/' + p.relation.handle + '/status/' + p.relation.parent}
        >
          {t('已核实为回复，查看父帖')} · @{p.relation.handle} <ArrowUpRight aria-hidden="true" size={15} />
        </a>
      )}
      <div className="small muted">
        {p.source} · {p.source === 'X Search' ? t('公开帖子摘录或摘要 ·') : ''}
        {t('采集于')} {dateKey(p.fetched)} {clock(p.fetched)}
        {p.hotOnly ? ' · 中文热帖检索' : ''}
      </div>
      <Stats post={p} views />
      <Measures
        items={[
          ['同龄倍数', times(x) + ' 倍', at - p.at < DAY ? '观察中' : '已定型'],
          ['作者中位浏览', integer(p.baseline), views.length + ' 条可比帖子'],
          [
            '近一小时增速',
            rate == null ? '—' : sign(rate.value) + '/时',
            rate == null
              ? '等待可比快照'
              : rate.estimated
                ? '新帖按发布时间推算'
                : clock(rate.previous) + ' – ' + clock(rate.latest) + ' · ' + sign(rate.delta) + ' 浏览',
          ],
          ['加权互动', fmt(engagement(p)), '按互动类型加权'],
        ]}
      />
      <div className="inset stack-xs">
        <h3>{t('写法')}</h3>
        <div className="actions">
          <Tag>{p.structure}</Tag>
          <Tag>{p.opening}</Tag>
          <Tag>{p.closing}</Tag>
        </div>
        {x != null && (
          <span>
            {t('和作者相同帖龄的表现相比，浏览量')}
            {x - 1 >= 0 ? t('高') : t('低')} {Math.round(Math.abs(x - 1) * 100)}%。
          </span>
        )}
        {daily > 0 && (
          <A className="link" to={dailyLink('posts', dateKey(p.at))}>
            {t('该日样本第')} {daily} {t('名')} <ArrowRight aria-hidden="true" size={15} />
          </A>
        )}
      </div>
      <div>
        <h3>{t('浏览走势')}</h3>
        {history.length > 1 ? (
          <Trend rows={history} label={t('浏览')} height={164} />
        ) : (
          <p className="small muted">
            {t('目前只有')} {history.length} {t('个快照，后续复采或导入时会自动连成趋势。')}
          </p>
        )}
        {!!history.length && (
          <details open={historyOpen} className="mt">
            <summary className="link small">查看 {history.length} 次实测与来源</summary>
            <p className="small muted">下表只列该时点实际取得的数字。上方统计保留每项最近可用的值。</p>
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    {['北京时间', '来源', '浏览', '变化', '赞', '评论', '转发', '引用', '收藏'].map((s) => (
                      <th key={s}>{t(s)}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {p.history
                    .map((s, i) => (
                      <tr key={s.at}>
                        <td>
                          {md(s.at)} {clock(s.at)}
                        </td>
                        <td>{s.source || p.source}</td>
                        <td>{integer(s.views)}</td>
                        <td>{i ? sign(s.views - p.history[i - 1].views) : '—'}</td>
                        {[s.likes, s.replies, s.reposts, s.quotes, s.bookmarks].map((n, k) => (
                          <td key={k}>{integer(n)}</td>
                        ))}
                      </tr>
                    ))
                    .reverse()}
                </tbody>
              </table>
            </div>
          </details>
        )}
      </div>
      <div className="between">
        <div className="actions">
          <UpdatePost url={p.url} />
          <Original p={p} label={t('看原帖')} />
          <CopyButton value={p.url} label={t('复制链接')} />
        </div>
        <div className="actions">
          <A className="btn" to={'/insight/' + p.id}>
            <ScanSearch />
            {t('爆款拆解')}
          </A>
          <A className="btn primary" to={studioLink(p, 'account_detail')}>
            <PenLine />
            {t('照着写')}
          </A>
        </div>
      </div>
    </div>
  )
}
export function StyleAudit({ text }: { text: string }) {
  const report = styleCheck(text)
  return (
    <div className="stack-sm">
      <div className="between">
        <strong>{t('文风自检')}</strong>
        <Tag tone={report.score < 25 ? 'good' : 'warn'}>
          {report.level} · {report.hits} {t('处提示')}
        </Tag>
      </div>
      <Meter value={report.score} />
      <p className="small muted">{t('仅检查套话与重复表达，不能判断作者身份。')}</p>
      {report.flags
        .filter((f) => f.hits.length)
        .map((f) => (
          <div key={f.label}>
            <b>{f.label}</b>　{[...new Set(f.hits)].slice(0, 6).join('、')}
          </div>
        ))}
      <details>
        <summary className="small muted">{t('查看全部 13 项')}</summary>
        <div className="actions mt">
          {report.flags.map((f) => (
            <Tag key={f.label} tone={f.hits.length ? 'warn' : 'good'}>
              {f.label} · {f.hits.length}
            </Tag>
          ))}
        </div>
      </details>
    </div>
  )
}
export function ArticleView({ p }: { p: Post }) {
  const { w, reload } = useApp(),
    [show, set] = useState(false)
  const { busy, error, run } = useJob()
  const q = quality(p, w.posts, w.dataAt),
    actions = articleActions(p, w.posts, w.dataAt),
    duration = p.article ? Math.ceil(p.article.length / 420) : null
  return (
    <div className="stack">
      <div className="between">
        <A className="line" to={'/u/' + p.handle}>
          <Avatar name={p.name} src={p.avatar} size={32} />
          <b>{p.name}</b> @{p.handle}
        </A>
        <small>
          {dateKey(p.at)} · {duration ? duration + ' 分钟读完' : t('仅收录摘要')}
          {p.articleCheckedAt
            ? ' · ' + md(p.articleCheckedAt) + ' 已核对 X 文章页'
            : p.source === 'X Search'
              ? ' · 搜索识别，未逐篇核对'
              : ''}
        </small>
      </div>
      <h2 className="lg">{p.title || p.text}</h2>
      {p.title && <p className="pre">{p.text}</p>}
      <div className="actions">
        {actions.map((x) => (
          <Tag key={x}>{x}</Tag>
        ))}
        <Stats post={p} views />
      </div>
      <div className="actions">
        <Original p={p} label={t('去 X 阅读原文')} />
        <CopyButton value={p.url} label={t('复制链接')} />
        <A to={studioLink(p, 'article')} className="btn primary sm">
          {t('照着写')}
        </A>
        <A className="btn sm" to={'/insight/' + p.id}>
          {t('拆解')}
        </A>
      </div>
      {p.article && (
        <details className="inset">
          <summary>{t(p.articleReadAt ? '查看原帖文字段落' : '查看已导入正文')}</summary>
          {p.articleReadAt && (
            <small className="muted">
              {md(p.articleReadAt)} {clock(p.articleReadAt)} ·{' '}
              {t('只展示公开返回的文字段落，不含媒体，内容可能不完整。')}
            </small>
          )}
          <p className="pre mt">{p.article}</p>
        </details>
      )}
      <section className="stack-sm" id="ai-report">
        <div className="between">
          <h2>{t('长文质量分')}</h2>
          <A to="/methodology/articles" className="link small">
            {t('怎么算的')}
          </A>
        </div>
        {q ? (
          <Measures
            items={[
              [q.projected ? '预估分' : '质量分', q.score + '/100'],
              ['规模', Math.round(q.size * 100) + '%'],
              ['效率', Math.round(q.efficiency * 100) + '%'],
              ['相对作者', q.rel == null ? '—' : Math.round(q.rel * 100) + '%'],
            ]}
          />
        ) : (
          <p className="muted">{t('可比较的长文样本不足，暂无法计算。')}</p>
        )}
        <p className="small muted">
          {q ? '本地对照样本 ' + q.count + ' 篇。' : ''}
          {t('指标只反映相对互动表现。内容评分需另做正文体检。')}
        </p>
        {p.rating ? (
          <section className="inset stack-sm">
            <b>
              {t('内容评分')} · {p.rating.grade} · {p.rating.total}/70
            </b>
            <small className="muted">
              SuperGrok · {p.rating.excerpt ? t('节选') : t('公开文字段落')} · {md(p.rating.at)}{' '}
              {clock(p.rating.at)}
            </small>
            {['信息密度', '原创深度', '实操价值', '论证严谨'].map((title, i) => (
              <div key={title}>
                <b>
                  {t(title)} {p.rating!.scores[i]} / {i < 2 ? 20 : 15}
                </b>
                <p>{p.rating!.notes[i]}</p>
              </div>
            ))}
          </section>
        ) : (
          p.articleReadAt &&
          p.article &&
          p.article.length >= 200 &&
          w.providers.grok &&
          !p.unavailableAt && (
            <div className="stack-sm">
              <p className="muted small">
                {t(
                  '按需将公开文字段落交给 SuperGrok，最多取首、中、尾共 3000 字。内容评分不改变榜单名次。',
                )}
              </p>
              <Button
                busy={busy}
                onClick={() =>
                  run(async () => {
                    await request('article-rating/' + p.id, {})
                    await reload()
                  })
                }
              >
                {t('评估内容 · 70 分制')}
              </Button>
              {error && <p className="bad">{error}</p>}
            </div>
          )
        )}
        {p.article ? (
          <>
            <Button onClick={() => set(!show)}>{t('AI 味自检')}</Button>
            {show && <StyleAudit text={p.article} />}
          </>
        ) : (
          <p className="muted">{t('尚无完整正文，不能仅凭摘要检测文风。')}</p>
        )}
        <A className="link" to={'/account?tab=articles&check=' + p.id}>
          {t('粘贴正文做深度体检')} <ArrowRight aria-hidden="true" size={15} />
        </A>
      </section>
    </div>
  )
}
function RankingHistory() {
  const { w } = useApp()
  const info = w.insight?.ranking
  if (!info) return null
  const stamp = (at?: number) => (at ? md(at) + ' ' + clock(at) : '—')
  const line = (s: typeof info.current) =>
    s.observed ? t(s.why) + ' · ' + integer(s.views) + ' · ' + stamp(s.observed) : t(s.why)
  return (
    <details className="inset">
      <summary className="link">{t('24 小时入榜依据与历史名次')}</summary>
      <div className="stack-sm mt">
        <div>
          {t('跟踪池与热搜')} · {line(info.current)}
        </div>
        {info.experimental && (
          <div>
            {t('本地增强榜')} · {line(info.experimental)}
          </div>
        )}
        <p className="small muted">
          {t('目录佐证')} {stamp(info.directoryAt)} · {t('首次命中热搜')} {stamp(info.firstSearch)} ·{' '}
          {t('最近命中热搜')} {stamp(info.lastSearch)}
        </p>
        {info.interruption && (
          <p className="small muted">
            {t('最近一次公开原帖不可用')} · {stamp(info.interruption.at)} · HTTP {info.interruption.code}
            {info.interruption.resumed && (
              <>
                {' '}
                · {t('重新读到')} {stamp(info.interruption.resumed)}
              </>
            )}
          </p>
        )}
        {info.unavailableAt && (
          <p className="small muted">
            {stamp(info.unavailableAt)} ·{' '}
            {t('公开读取时不可用，保留之前的读数。此状态不能证明帖子已删除。')}
          </p>
        )}
        {info.local && (
          <p className="small muted">
            {t('本地检索候选')} · {stamp(info.local.observed)} · {integer(info.local.likes)} {t('赞')} ·{' '}
            {info.local.terms} {t('不同中文词')}
          </p>
        )}
        {info.history.length ? (
          <>
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    {[
                      '数据截至',
                      '跟踪池与热搜',
                      '本地增强榜',
                      '扩展库',
                      '严格对照曝光与观测时间',
                      '增强榜曝光与观测时间',
                    ].map((k) => (
                      <th key={k}>{t(k)}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {info.history.map((r) => (
                    <tr key={r.at}>
                      <td>{stamp(r.at)}</td>
                      <td>{r.rank ?? '—'}</td>
                      <td>{r.trial === undefined ? t('未记录') : (r.trial ?? '—')}</td>
                      <td>{r.broad === undefined ? t('未记录') : (r.broad ?? '—')}</td>
                      <td>{r.views == null ? '—' : integer(r.views) + ' · ' + stamp(r.observed)}</td>
                      <td>
                        {r.trialViews == null
                          ? '—'
                          : integer(r.trialViews) + ' · ' + stamp(r.trialObserved)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <small className="muted">
              {t('仅列本机公开榜的历史前百名。横线表示当期不在前百或无相应读数。')}
            </small>
          </>
        ) : (
          <p className="small muted">{t('暂无这个时间窗口的榜单存档')}</p>
        )}
      </div>
    </details>
  )
}
function Insight({ p }: { p: Post }) {
  const { w } = useApp(),
    [params, patch] = useQuery(),
    show = params.get('view') === 'history'
  const x = multiple(p, w.dataAt, false)
  const relatedRows =
    w.insight?.related ??
    related(
      w.posts.filter((q) => q.id !== p.id),
      p.text,
    ).slice(0, 4)
  const quotes = w.insight?.quotes ?? w.posts.filter((q) => quotesPost(q, p))
  return (
    <div className="stack-lg">
      <Header
        title={t('爆款拆解')}
        sub={
          '@' +
          p.handle +
          ' · ' +
          fmt(lastSnap(w.people.find((a) => same(a.handle, p.handle)))?.followers ?? p.followers) +
          ' 粉 · 发布于 ' +
          dateKey(p.at) +
          ' ' +
          clock(p.at)
        }
        side={<Original p={p} label={t('看原帖')} />}
      />
      <Box>
        <div className="stack">
          <h2 className="lg">{p.title || p.text.split('\n')[0].slice(0, 80)}</h2>
          <Expand text={p.text} />
          {p.quoted && (
            <a
              href={'https://x.com/' + p.quoted.handle + '/status/' + p.quoted.id}
              target="_blank"
              rel="noreferrer"
              className="link small"
            >
              {t('查看被引用的原帖')} · @{p.quoted.handle} <ArrowUpRight aria-hidden="true" size={15} />
            </a>
          )}
          <Measures
            items={[
              ['浏览', fmt(p.views)],
              ['是作者平时的', times(x) + ' 倍'],
              ['引用转发', fmt(p.quotes)],
              ['收藏', fmt(p.bookmarks)],
            ]}
          />
          <RankingHistory />
          <div className="inset">
            <b>{t('为什么值得学')}</b>
            <p>
              {x ? '这条的浏览是作者平时的 ' + times(x) + ' 倍。' : t('当前缺少足够的作者历史样本。')}
              {t('可以观察「')}
              {p.opening}
              {t('」如何过渡到「')}
              {p.structure}
              {t('」，再比较读者回应。')}
            </p>
          </div>
          <div className="between">
            <A className="link" to={'/u/' + p.handle}>
              {t('查看作者账号')} <ArrowRight aria-hidden="true" size={15} />
            </A>
            <A className="btn" to={'/studio?tab=ideas&ref=' + p.id}>
              存为选题
            </A>
            <A className="btn primary" to={studioLink(p, 'insight')}>
              <PenLine />
              {t('照这个写法起草')}
            </A>
          </div>
        </div>
      </Box>
      <Box title={t('大家怎么转')} icon={Quote} sub={quotes.length + ' 条可核对的引用样本'}>
        {quotes.length ? (
          quotes.map((p) => <MiniPost key={p.id} p={p} />)
        ) : (
          <p className="muted">
            {t('尚未收录可核对的引用帖。平台引用总数与本地可见的引用正文数量可能不同。')}
          </p>
        )}
      </Box>
      <Box title={t('完整报告')} icon={Sparkles}>
        <div className="stack">
          <div className="cols-2">
            <div className="inset">
              <h3>{t('A · 为什么爆')}</h3>
              {t('开头钩子、结构骨架、切入角度、可借鉴的和容易照搬出错的地方。')}
            </div>
            <div className="inset">
              <h3>{t('B · 怎么转')}</h3>
              {t('用自己的实测、分歧或使用条件切入，附填空模板。')}
            </div>
          </div>
          <Report
            op="breakdown"
            text={p.text || p.title || p.url}
            label={t('生成或查看拆解报告')}
            postId={p.id}
          />
        </div>
      </Box>
      {!!relatedRows.length && (
        <Box title={t('同主题帖子')} icon={ScanSearch}>
          <div className="cols-2">
            {relatedRows.map((q) => (
              <MiniPost p={q} key={q.id} />
            ))}
          </div>
        </Box>
      )}
      <Button onClick={() => patch({ view: 'history' })}>{t('查看帖子数据')}</Button>
      {show && (
        <Modal title={t('帖子详情')} wide close={() => patch({ view: null }, true)}>
          <PostDetail p={p} historyOpen />
        </Modal>
      )}
    </div>
  )
}
export function PersonPage({ handle }: { handle: string }) {
  const { w } = useApp(),
    [params, patch] = useQuery(),
    win = params.get('window') || '30',
    sort = params.get('sort') || 'views'
  const profile = w.people.find((p) => same(p.handle, handle)),
    latest = lastSnap(profile, 'followers', w.dataAt),
    following = lastSnap(profile, 'following', w.dataAt),
    posts = byAuthor(w.posts, handle).filter(original),
    filtered = posts
      .filter((p) => inRange(p, w.dataAt, +win))
      .sort((a, b) =>
        sort === 'time'
          ? b.at - a.at
          : sort === 'bookmarks'
            ? (b.bookmarks || 0) - (a.bookmarks || 0)
            : sort === 'mult'
              ? (multiple(b, w.dataAt) ?? 0) - (multiple(a, w.dataAt) ?? 0)
              : (b.views || 0) - (a.views || 0),
      )
  const growth = profile ? change(profile, w.dataAt, +win * DAY) : null
  const batch = w.alerts.find((a) => a.id === params.get('batch'))?.postIds
  const visible = batch ? posts.filter((p) => batch.includes(p.id)) : filtered
  const patterns = patternStats(posts, w.dataAt, 'structure')
  const [period, setPeriod] = useState<'day' | 'week'>('day')
  const achievements =
    w.authorBoards?.[period] ?? appearances(w.posts, w.dataAt, handle, period, w.editions)
  return (
    <div className="stack-lg">
      <Header
        title={profile?.name || '@' + handle}
        sub={'@' + handle + ' · ' + (profile?.field || '公开账号')}
        side={<Watch handle={handle} full />}
      />
      {w.authorScope && w.authorScope !== 'expanded' && (
        <p className="inset small">
          {t(
            {
              ai: 'AI 赛道作者，参与实时账号榜和推文榜。',
              all: '全部话题作者，参与推文榜和日榜，不参与 AI 账号榜。',
              discovery: '扩展库作者。热门作品可以单独进入推文榜。',
              excluded: '这个作者已从本机榜单排除。',
            }[w.authorScope],
          )}
        </p>
      )}
      <Box>
        <div className="stack">
          <div className="between">
            <div className="line">
              <Avatar src={profile?.avatar} name={profile?.name || handle} size={52} />
              <div>
                <h2>@{handle}</h2>
                <p className="line wrap small muted">
                  <span>
                    {t('粉丝')} {integer(latest?.followers)}
                  </span>
                  <span>
                    {t('关注')} {integer(following?.following)}
                  </span>
                  {latest && (
                    <span>
                      {t('粉丝观测')} {md(latest.at)} {clock(latest.at)}
                    </span>
                  )}
                  {following && following.at !== latest?.at && (
                    <span>
                      {t('关注观测')} {md(following.at)} {clock(following.at)}
                    </span>
                  )}
                </p>
                <p className="muted">{profile?.bio || '基于本地收录的公开数据'}</p>
              </div>
            </div>
            <div className="actions">
              <a
                className="link"
                target="_blank"
                rel="noreferrer"
                href={'https://x.com/' + encodeURIComponent(handle)}
              >
                {t('在 X 打开')} <ArrowUpRight aria-hidden="true" size={15} />
              </a>
              <Lookup account={handle} label={t('更新这个账号')} />
            </div>
          </div>
          <Segments
            items={{ '7': '7 天', '30': '30 天', '90': '90 天' }}
            value={win}
            onChange={(v) => patch({ window: v })}
          />
          <Measures
            items={[
              ['粉丝', integer(latest?.followers)],
              ['粉丝变化', sign(growth)],
              ['原创与引用', filtered.length],
              ['总曝光', fmt(sum(filtered, (p) => p.views))],
            ]}
          />
        </div>
      </Box>
      {profile && profile.history.length > 1 && (
        <Box title={t('粉丝走势')} icon={TrendingUp}>
          <Trend
            label={t('粉丝')}
            rows={profile.history
              .filter((p) => p.followers != null && p.at >= w.dataAt - +win * DAY)
              .map((p) => ({ name: md(p.at) + ' ' + clock(p.at), value: p.followers }))}
          />
        </Box>
      )}
      <Box
        title={t('上榜战绩')}
        icon={TrendingUp}
        extra={
          <Segments
            items={{ day: '帖子日榜', week: '帖子周榜' }}
            value={period}
            onChange={(k) => setPeriod(k as 'day' | 'week')}
          />
        }
        sub={t('统计已定格的全站前 20 名，每条作品单独计次。重建名次仅供查看，不计入战绩。')}
      >
        <div className="stack-sm">
          <Measures
            items={[
              [t('上榜次数'), achievements.count],
              [t('上榜期数'), achievements.days],
              [t('夺冠'), achievements.wins],
              [t('最长连续上榜'), achievements.longest],
            ]}
          />
          {achievements.items.length > 0 && (
            <details>
              <summary className="link">{t('查看历史名次')}</summary>
              {achievements.items.map((a) => (
                <div className="between list-row" key={a.postId}>
                  <A to={dailyLink('posts', a.date, period === 'week')} className="link">
                    {a.date} · #{a.rank}
                  </A>
                  <span>
                    {fmt(a.views)} {t('浏览')}
                  </span>
                  {a.reconstructed && <Tag tone="plain">{t('重建')}</Tag>}
                  <A className="link" to={'/insight/' + a.postId}>
                    {t('拆解')}
                  </A>
                </div>
              ))}
            </details>
          )}
        </div>
      </Box>
      <BoardHonors />
      {patterns.length > 0 && (
        <Box title={t('作者写法')} icon={Lightbulb}>
          <div className="actions">
            {patterns.map((x) => (
              <Tag key={x.name}>
                {x.name} · {x.count}
              </Tag>
            ))}
          </div>
        </Box>
      )}
      <Box
        id="recent-posts"
        title={batch ? '本批新收录 · ' + visible.length + ' 条' : t('近期帖子')}
        icon={ScanSearch}
        extra={
          batch ? (
            <Button size="sm" onClick={() => patch({ batch: null })}>
              查看全部帖子
            </Button>
          ) : (
            <Segments
              items={{ views: '浏览', time: '时间', bookmarks: '收藏', mult: '倍数' }}
              value={sort}
              onChange={(s) => patch({ sort: s })}
            />
          )
        }
        flat
      >
        {visible.length ? (
          visible.map((p) => (
            <div className="list-row" key={p.id}>
              <MiniPost p={p} />
            </div>
          ))
        ) : (
          <NoData>{t('还没有这个账号在该时段的公开帖子。')}</NoData>
        )}
      </Box>
    </div>
  )
}

export default function Details() {
  const { w } = useApp(),
    { handle, id } = useParams(),
    path = useLocation().pathname
  const p = w.posts.find((p) => p.id === id)
  if (handle) return <PersonPage handle={handle} />
  if (!p)
    return (
      <Box flat>
        <NoData>{t('这个帖子还没有导入工作区。')}</NoData>
      </Box>
    )
  if (path.includes('/insight/')) return <Insight p={p} />
  return (
    <>
      <Header
        title={t('长文详情')}
        side={
          <A className="link" to="/rankings/articles">
            <ArrowLeft aria-hidden="true" size={15} /> {t('长文榜')}
          </A>
        }
      />
      <Box>
        <ArticleView p={p} />
      </Box>
    </>
  )
}
