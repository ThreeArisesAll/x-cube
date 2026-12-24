import { useCollection } from '../collection'
import { useState, useEffect } from 'react'
import { useParams, useLocation } from 'react-router-dom'
import { BarChart2, Crown, Flame, Lightbulb, PenLine, TrendingUp, Users } from 'lucide-react'
import { A, request, fmt, clock, md, relative, t, sign, useApp, useGo, useQuery, NoData } from '../core'
import { byAuthor, original } from '../../shared/analytics'
import type { EvidenceRow } from '../../shared/research'
import type { Axis } from '../../shared/radar'
import { DAY } from '../../shared/types'
import { formulaUrl, formulas } from '../../shared/formulas'
import {
  Box,
  Header,
  Tag,
  Next,
  Fresh,
  CopyButton,
  Button,
  Modal,
  Segments,
  Meter,
  Fold,
} from '../components/ui'
import { MiniPost } from '../components/Post'
import { Report } from '../components/AI'
import { Distribution } from './Account'
import { Measures } from './Details'
import './radar.css'
type Formula = ReturnType<typeof formulas>[number]
function FormulaBlock({
  formula: f,
  index,
  comparable,
}: {
  formula: Formula
  index: number
  comparable: boolean
}) {
  const rising = comparable && f.live && f.delta > 0
  return (
    <Box id={'f-' + f.id} flat className="formula">
      <div className="box-head stack-xs">
        <div className="between">
          <div className="line">
            <Tag tone="warn">
              <Crown />
              {index + 1}
            </Tag>
            <h2>{f.name}</h2>
          </div>
          <div className="line gap4 formula-labels">
            <Tag tone="plain">{t(f.live ? '数据归纳' : '写作模板')}</Tag>
            <Tag tone={rising ? 'good' : 'plain'}>
              <TrendingUp />
              {rising ? t('起量') : t('参考')}
            </Tag>
          </div>
        </div>
        <div className="formula-flow">
          <b>{t('公式')}</b> {f.flow}
        </div>
        <div className="actions small muted">
          <Users size={14} /> {t('本周')} {f.authors} {t('位作者 ·')} {f.winners} {t('条跑赢平时')}{' '}
          <span className={comparable && f.delta >= 0 ? 'good' : 'muted'}>
            {!comparable
              ? '上周跑赢 ' + (f.winners - f.delta) + ' 条，覆盖不足'
              : f.delta === 0
                ? t('与上周持平')
                : '比上周' + (f.delta > 0 ? '多' : '少') + Math.abs(f.delta) + ' 条'}
          </span>
        </div>
        <small className="muted">
          {f.win != null
            ? f.measured +
              ' 条有作者基线，其中 ' +
              f.winners +
              ' 条跑赢平时' +
              (f.measured >= 5 ? '（' + f.win + '%）' : '') +
              '。'
            : t('同作者可比样本不足，不估算跑赢比例。')}
        </small>
      </div>
      <div className="formula-content">
        <div className="stack box-pad">
          <b className="small muted">{t('开头怎么写')}</b>
          {f.generatedAt ? (
            <small className="muted">
              {t('模板提炼于')} {md(f.generatedAt)} {clock(f.generatedAt)} · SuperGrok
            </small>
          ) : (
            <small className="muted">{t(f.live ? '按本地样本归纳' : '内置写作模板')}</small>
          )}
          <p>{f.opening}</p>
          <b className="small muted">{t('骨架')}</b>
          <ol>
            {f.flow.split('→').map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ol>
          <div className="between">
            <b className="small muted">{t('填空模板')}</b>
            <CopyButton value={f.template} label={t('复制模板')} />
          </div>
          <div className="inset pre">{f.template}</div>
          <div>
            <A className="btn primary" to={formulaUrl(f)}>
              <PenLine />
              {t('照着写')}
            </A>
          </div>
        </div>
        <div>
          <div className="small label box-pad">
            {t('同结构参考 ·')} {f.examples.length} {t('条，不同作者')}
          </div>
          {f.examples.map((p) => (
            <div key={p.id} className="list-row">
              <MiniPost p={p} detail={false} />
            </div>
          ))}
          {!f.examples.length && (
            <div className="empty">
              <Lightbulb />
              {t('该结构暂无同周示例。')}
              <A className="link" to="/rankings">
                {t('去榜单找素材')}
              </A>
            </div>
          )}
        </div>
      </div>
    </Box>
  )
}
function Topic() {
  const { id } = useParams(),
    { w } = useApp(),
    [q, patch] = useQuery()
  const name = id
  const period = q.get('window') || '7d'
  const back = new URLSearchParams({
    window: period,
    sort: q.get('order') || 'authors',
    page: q.get('page') || '1',
  })
  const row = w.topic
  const sort = q.get('sort') || 'views'
  const rows = w.posts
  return (
    <>
      <Header
        title={name || '话题详情'}
        sub={t('已收录的相关讨论和写法')}
        side={
          <A to={'/radar?' + back + '#topics'} className="link">
            {t('← 范式雷达')}
          </A>
        }
      />
      <div className="between">
        <Segments
          value={period}
          items={{ '24h': '24 小时', '72h': '3 天', '7d': '7 天', '30d': '30 天' }}
          onChange={(window) => patch({ window, start: null })}
        />
      </div>
      {row ? (
        <div className="stack-lg mt">
          <Measures
            items={[
              ['参与作者', row.handles.length],
              ['帖子', row.count],
              ['曝光', fmt(row.views)],
              ['收藏', fmt(row.bookmarks)],
            ]}
          />
          <Box
            title={t('参与作者')}
            sub={'最早收录 @' + row.starter + ' · ' + md(row.first) + ' · 每位作者仅出现一次'}
          >
            <div className="actions">
              {row.handles.map((handle) => (
                <A to={'/u/' + handle} className="link small" key={handle.toLowerCase()}>
                  @{handle}
                </A>
              ))}
            </div>
          </Box>
          <Box
            title={t('就这个写')}
            icon={PenLine}
            extra={
              <A
                className="btn primary"
                to={'/studio?topic=' + encodeURIComponent(row.name) + '&start=radar_topic'}
              >
                {t('带素材去写作台')}
              </A>
            }
          >
            <Report
              label={t('分析话题切入点')}
              op="playbook"
              text={[row.name, ...row.examples].join('\n')}
            />
          </Box>
          <Box
            title={t('代表帖子')}
            icon={Flame}
            extra={
              <Segments
                value={sort}
                items={{ views: '曝光', bookmarks: '收藏', replies: '回复', time: '最新' }}
                onChange={(sort) => patch({ sort, start: null })}
              />
            }
            flat
          >
            {rows.map((p, i) => (
              <div className="list-row" key={p.id}>
                <MiniPost p={p} index={row.offset + i} />
              </div>
            ))}
            {row.count > rows.length && (
              <div className="list-row between">
                <Button
                  disabled={row.offset === 0}
                  onClick={() => patch({ start: String(Math.max(1, row.offset - 49)) })}
                >
                  {t('上一页')}
                </Button>
                <span>
                  {row.offset + 1}–{row.offset + rows.length} / {row.count}
                </span>
                <Button
                  disabled={row.offset + rows.length >= row.count}
                  onClick={() => patch({ start: String(row.offset + rows.length + 1) })}
                >
                  {t('下一页')}
                </Button>
              </div>
            )}
          </Box>
        </div>
      ) : (
        <NoData>{t('没有找到这个话题的可用样本。')}</NoData>
      )}
    </>
  )
}
function intervalText(row: EvidenceRow['focused']) {
  const pp = (v: number) => sign(Number((v * 100).toFixed(1)))
  return row.low == null || row.high == null || row.diff == null
    ? t('样本不足')
    : pp(row.diff) + ' (' + pp(row.low) + ' ～ ' + pp(row.high) + ')'
}

function Evidence() {
  const { w } = useApp()
  const [axis, choose] = useState<Axis>('structure')
  const [result, setPatterns] = useState<{ axis: Axis; rows: EvidenceRow[] }>()
  const patterns = result?.axis === axis ? result.rows : undefined
  const [error, fail] = useState('')
  useEffect(() => {
    let active = true
    fail('')
    request<EvidenceRow[]>('evidence?axis=' + axis)
      .then((rows) => {
        if (active) setPatterns({ axis, rows })
      })
      .catch((e) => {
        if (active) fail(e.message)
      })
    return () => {
      active = false
    }
  }, [axis, w.revision])
  return (
    <div className="stack">
      <p>
        {t(
          '命中指浏览超过作者自身近期已定型作品的第 75 百分位。每位作者需要至少 10 条可比记录，并且用过和未用过这种写法的帖子各至少 3 条。',
        )}
      </p>
      <p>
        {t(
          '同作者命中率差按两组样本量加权。至少 10 位合格作者时按作者重采样 2,000 次得到 95% 区间。仅表示关联，不能据此认定因果。',
        )}
      </p>
      <Segments
        value={axis}
        items={{ structure: '结构', form: '格式', opening: '开头', closing: '收尾', type: '原创与引用' }}
        onChange={(key) => choose(key as Axis)}
      />
      {error ? (
        <p className="bad">{error}</p>
      ) : !patterns ? (
        <p className="muted">{t('正在计算同作者对比…')}</p>
      ) : null}
      <p className="muted small">
        {t(
          '差异与 95% 区间均为百分点。赛道内用 AI 相关词筛选并剔除推广。粉丝不足一万组只统计有公开粉丝数的作者。',
        )}
      </p>
      <div className="radar-evidence">
        {patterns
          ?.filter((p) => p.examples.length > 0 || ['多用', '少用', '先看看'].includes(p.tier))
          .map((p) => (
            <Box key={p.name} title={p.name} extra={<Tag>{t(p.tier)}</Tag>}>
              <div className="stack-sm">
                <div>
                  {t('赛道内非推广')} · {p.focused.n} {t('位作者')} · {intervalText(p.focused)}
                </div>
                {p.smallConfirmed && <span className="good">{t('小号也成立')}</span>}
                {p.examples.map((example) => (
                  <A key={example.id} className="link line" to={'/insight/' + example.id}>
                    @{example.handle} · {fmt(example.views)} · {example.ratio.toFixed(1)}×
                  </A>
                ))}
                {!p.examples.length && <small className="muted">{t('暂无符合条件的证据帖')}</small>}
              </div>
            </Box>
          ))}
      </div>
      <div className="table-scroll">
        <table>
          <thead>
            <tr>
              {[
                '标签',
                '近 7 天帖子',
                '作者',
                '全部作品',
                '赛道内非推广',
                '粉丝不足一万',
                '判断',
                '本周中位浏览',
              ].map((v) => (
                <th key={v}>{t(v)}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {patterns?.map((p) => (
              <tr key={p.name} className={p.tier === '仅统计' ? 'muted' : ''}>
                <td>{p.name}</td>
                <td>{p.count}</td>
                <td>{p.authors}</td>
                {[p, p.focused, p.small].map((s, i) => (
                  <td key={i}>
                    {s.n} {t('位作者')}
                    <br />
                    {intervalText(s)}
                  </td>
                ))}
                <td>{t(p.tier)}</td>
                <td>{fmt(p.median)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="muted">
        {t(
          '结构、格式等来自已导入标签或文本特征。本地没有原站人工抽查结果。模板库为独立编写，按实际样本匹配示例。',
        )}
      </p>
      <Next to="/methodology/patterns">{t('查看计算方法')}</Next>
    </div>
  )
}
export default function Radar({ loading = false }: { loading?: boolean }) {
  const { id } = useParams()
  return id ? <Topic /> : <Overview loading={loading} />
}
function Overview({ loading }: { loading: boolean }) {
  const { w } = useApp(),
    [q] = useQuery(),
    go = useGo(),
    hash = useLocation().hash
  const [expanded, set] = useState(false),
    [current, active] = useState('radar-formulas'),
    [focus, show] = useState<{ axis: Axis; name: string }>()
  const at = w.dataAt,
    win = q.get('window') || '7d',
    sort = q.get('sort') || 'authors'
  const mine = byAuthor(w.posts, w.me.handle).filter(original)
  const { weekly, compare, topics: rows, topicCount, topicPosts, page, pages, table } = w.research!.radar!
  const { status } = useCollection()
  const patterns = status?.queue.find((feed) => feed.kind === 'patterns')
  const paused = patterns && (!status?.masterEnabled || status.paused)
  const failed = patterns?.last?.status === 'failed'
  const cards = w.research!.cards
  const live = cards.filter((f) => f.live),
    templates = cards.filter((f) => !f.live),
    liveCount = live.length
  function browse(next: number, window = win, order = sort) {
    const params = new URLSearchParams({ window, sort: order, page: String(next) })
    go('/radar?' + params + '#topics')
    document.getElementById('topics')?.scrollIntoView({ block: 'start' })
  }
  const topicLink = (id: string) =>
    '/radar/topics/' + id + '?' + new URLSearchParams({ window: win, order: sort, page: String(page) })
  const anchors = [
    ['radar-formulas', '本周公式', liveCount + ' 组趋势 · ' + (cards.length - liveCount) + ' 个模板'],
    ['patterns', '四个榜', '这周比上周'],
    ['topics', '话题', topicCount + ' 个话题'],
    ['your-writing', '你的写法', '按你的帖子对照'],
    ['evidence', '依据', '统计细节'],
  ]
  const axes: Record<string, string> = {
    structure: '公式（结构）',
    opening: '开头钩子',
    form: '格式',
    topic: '话题',
  }
  useEffect(() => {
    if (hash.startsWith('#f-') && cards.findIndex((f) => '#f-' + f.id === hash) > 2) set(true)
  }, [hash])
  useEffect(() => {
    const bar = document.querySelector('.radar-nav')
    const update = () => {
      const start = (bar?.getBoundingClientRect().bottom ?? 0) + 48
      const m = anchors.findLast(
        ([key]) => (document.getElementById(key)?.getBoundingClientRect().top ?? Infinity) < start,
      )
      const end = window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 1
      const target =
        end &&
        anchors.find(
          ([key]) =>
            '#' + key === hash && (document.getElementById(key)?.getBoundingClientRect().top ?? -1) >= 0,
        )
      active(target ? target[0] : m?.[0] || 'radar-formulas')
    }
    update()
    window.addEventListener('scroll', update, { passive: true })
    window.addEventListener('resize', update)
    return () => {
      window.removeEventListener('scroll', update)
      window.removeEventListener('resize', update)
    }
  }, [hash])
  const section = (i: number, title: string, sub: string) => (
    <header className="radar-h">
      <div className="line gap12">
        <b>0{i}</b>
        <h2>{title}</h2>
      </div>
      <p className="muted">{sub}</p>
    </header>
  )
  return (
    <>
      <Header
        title={t('范式雷达')}
        sub={
          '这周什么公式在起量 · 近 7 天收录 ' +
          weekly.current.authors +
          ' 位作者的 ' +
          weekly.current.count +
          ' 条原创和引用。对照上期 ' +
          weekly.previous.authors +
          ' 位作者、' +
          weekly.previous.count +
          ' 条。'
        }
        side={<Fresh />}
      />
      <nav className="radar-nav" aria-label={t('雷达分区')}>
        {anchors.map(([key, name, sub], i) => (
          <a key={key} href={'#' + key} aria-current={current === key ? 'location' : undefined}>
            <b>
              <span aria-hidden="true">0{i + 1}　</span>
              {t(name)}
            </b>
            <small>{sub}</small>
          </a>
        ))}
      </nav>
      <div className="radar-block stack" id="radar-formulas">
        {section(
          1,
          '本周爆款公式',
          '只用近 7 天跑赢各自作者平时水平的作品归纳。每组至少两位作者，例子按作者去重。',
        )}
        <div className="small muted line wrap">
          {t('样本更新于')} {md(at)}{' '}
          {new Date(at).toLocaleTimeString('zh-CN', {
            hour: '2-digit',
            minute: '2-digit',
            timeZone: 'Asia/Shanghai',
          })}{' '}
          · 每天至少两位作者的时段，本周 {weekly.current.observed}/7 天，上周 {weekly.previous.observed}/7
          天
          {!weekly.comparable && (
            <A className="link" to="/settings#collection">
              有缺口，查看回补进度 →
            </A>
          )}
        </div>
        {patterns && (paused || failed) && (
          <div className="line wrap small" role="status">
            <A to="/settings#supplemental" className="link">
              {t(paused ? '写法提炼已暂停' : '本轮写法提炼失败')}
            </A>
            {patterns.success && (
              <span>
                {t('上次成功提炼')} {md(patterns.success)} {clock(patterns.success)}
              </span>
            )}
            <span className="muted">{t('话题和统计按当前样本计算，模板单独标注来源。')}</span>
          </div>
        )}
        {!live.length && (
          <p className="inset muted">
            本周还没有两个不同作者用同一写法跑赢各自基线。可到后台回补作者历史。
          </p>
        )}
        {live.slice(0, expanded ? liveCount : 3).map((f, i) => (
          <FormulaBlock key={f.id} formula={f} index={i} comparable={weekly.comparable} />
        ))}
        {liveCount > 3 && (
          <Button onClick={() => set(!expanded)}>
            {expanded ? t('收起其他公式') : '还有 ' + (liveCount - 3) + ' 个公式'}
          </Button>
        )}
        <Fold
          title={'常用写作模板 · ' + templates.length + ' 个（不参与本周排名）'}
          open={templates.some((f) => hash === '#f-' + f.id)}
        >
          <div className="cols-2">
            {templates.map((f) => (
              <div key={f.id} className="inset stack-sm" id={'f-' + f.id}>
                <div className="between">
                  <b>{f.name}</b>
                  <CopyButton value={f.template} label={t('复制模板')} />
                </div>
                <p className="muted small">{f.flow}</p>
                <div className="pre">{f.template}</div>
                <A className="link" to={formulaUrl(f)}>
                  照着写 →
                </A>
              </div>
            ))}
          </div>
        </Fold>
      </div>
      <div className="radar-block stack" id="patterns">
        {section(
          2,
          '四个榜：这周比上周',
          '按跑赢作者平时的作品数排序。涨跌是两周跑赢比例之差，点击可查看参与计算的帖子。',
        )}
        <div className="cols-4">
          {Object.entries(axes).map(([key, name]) => {
            const stats = table[key]
            return (
              <Box key={name} title={name} icon={BarChart2} flat>
                {stats.slice(0, 8).map((row) => (
                  <button
                    key={row.name}
                    onClick={() => show({ name: row.name, axis: key as Axis })}
                    className="list-row between full left"
                  >
                    <div className="grow stack-xs">
                      <b>{row.name}</b>
                      <small className="muted">
                        跑赢 {row.winners} / {row.measured} · {row.win == null ? '样本不足' : row.win + '%'}
                      </small>
                      <Meter value={row.winners} max={Math.max(1, stats[0].winners)} />
                    </div>
                    <div className="right">
                      <b
                        className={
                          row.rateChange == null || !weekly.comparable
                            ? 'muted'
                            : row.rateChange < 0
                              ? 'bad'
                              : 'good'
                        }
                      >
                        {row.rateChange == null || !weekly.comparable
                          ? '—'
                          : sign(row.rateChange) + ' 个百分点'}
                      </b>
                      <div className="muted small">
                        上期 {row.priorWins} / {row.priorMeasured}
                      </div>
                    </div>
                  </button>
                ))}
              </Box>
            )
          })}
        </div>
      </div>
      <div className="radar-block stack" id="topics" aria-busy={loading}>
        {section(3, '大家在发什么', '同话题的不同作者和代表帖。样本覆盖有限，数量不代表全网。')}
        <div className="between">
          <Segments
            value={win}
            items={{ '24h': '24 小时', '72h': '72 小时', '7d': '7 天' }}
            onChange={(window) => browse(1, window)}
          />
          <Segments
            value={sort}
            items={{ authors: '作者数', latest: '最新出现', posts: '帖子数', growth: '新增作者' }}
            onChange={(sort) => browse(1, win, sort)}
          />
        </div>
        <div className="between small muted">
          {loading ? (
            <span role="status">{t('加载中…')}</span>
          ) : (
            <span>
              {topicCount} 个热门话题 · {compare.current.authors} 位作者的 {compare.current.count} 条作品，
              {topicPosts} 条归入热门话题
            </span>
          )}
          <Next to="/methodology/patterns">怎么算的</Next>
        </div>
        {!loading && !rows.length && <NoData>当前窗口还没有至少 5 位非推广作者讨论的话题。</NoData>}
        <div className="cols-2" inert={loading}>
          {rows.map((r) => (
            <Box
              key={r.id}
              title={
                <span className="line wrap">
                  <A to={topicLink(r.id)}>{r.name}</A>
                  {at - r.first < DAY && <Tag>{t('新')}</Tag>}
                  {r.share >= 0.1 && <Tag tone="good">{t('很多人在发')}</Tag>}
                  {r.promotion >= 0.3 && <Tag tone="warn">{t('含较多推广')}</Tag>}
                </span>
              }
              sub={
                r.authors +
                ' 位作者 · 占活跃作者 ' +
                (r.share * 100).toFixed(1) +
                '% · ' +
                r.count +
                ' 条 · 最早 @' +
                r.starter +
                ' ' +
                relative(r.first, at) +
                (compare.comparable
                  ? ' · 较上期 ' + sign(r.growth) + ' 位作者，' + sign(r.delta) + ' 条帖子'
                  : ' · 上期收录 ' + r.previous + ' 条，覆盖不足')
              }
              extra={
                <A className="btn sm stroke" to={'/studio?topic=' + r.id + '&start=radar_topic'}>
                  {t('就这个写')}
                </A>
              }
            >
              <div className="stack-sm">
                <small className="muted">
                  {t(
                    r.rows.length ? '按相对作者平时的浏览倍数排序，每位作者一条。' : '暂无符合条件的证据帖',
                  )}
                </small>
                {r.rows.map((p) => (
                  <MiniPost key={p.id} p={p} detail={false} />
                ))}
                <Next to={topicLink(r.id)}>{t('查看全部相关帖子')}</Next>
              </div>
            </Box>
          ))}
        </div>
        {pages > 1 && (
          <form
            key={page}
            inert={loading}
            className="actions topic-pager"
            onSubmit={(e) => {
              e.preventDefault()
              browse(Number(new FormData(e.currentTarget).get('page')))
            }}
          >
            <Button size="sm" disabled={page === 1} onClick={() => browse(page - 1)}>
              {t('上一页')}
            </Button>
            <input
              name="page"
              type="number"
              min={1}
              max={pages}
              defaultValue={page}
              aria-label={t('话题页码')}
              required
            />
            <span className="muted small">/ {pages}</span>
            <Button size="sm" type="submit">
              {t('跳转')}
            </Button>
            <Button size="sm" disabled={page === pages} onClick={() => browse(page + 1)}>
              {t('下一页')}
            </Button>
          </form>
        )}
      </div>
      <div id="your-writing" className="radar-block stack">
        {section(4, '你的写法', '把这周的发布记录和榜单中的写法对照。')}
        <Distribution posts={mine} at={at} />
        <Next to="/account?tab=profile">{t('定位与写法')}</Next>
      </div>
      <div id="evidence" className="radar-block stack">
        {section(5, '依据', '读数据时，先看覆盖了多少位作者。')}
        <Fold defer title={t('展开依据：同作者对比、标签可信度、样本说明、统计表')}>
          <Evidence />
        </Fold>
      </div>
      {focus && (
        <Modal title={focus.name + ' · 证据帖'} close={() => show(undefined)} wide>
          <div className="stack">
            {table[focus.axis]
              .find((r) => r.name === focus.name)
              ?.rows.slice(0, 15)
              .map((p) => (
                <div className="list-row" key={p.id}>
                  <MiniPost p={p} />
                </div>
              ))}
          </div>
        </Modal>
      )}
    </>
  )
}
