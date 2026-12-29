import { useCollection } from '../collection'
import { useState, useEffect } from 'react'
import { useParams, useLocation } from 'react-router-dom'
import {
  ArrowLeft,
  ArrowRight,
  ListOrdered,
  ArrowUpRight,
  BarChart2,
  Crown,
  Flame,
  Lightbulb,
  PenLine,
  TrendingUp,
  Users,
} from 'lucide-react'
import {
  A,
  request,
  message,
  fmt,
  clock,
  md,
  relative,
  t,
  sign,
  useApp,
  useGo,
  useQuery,
  NoData,
} from '../core'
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
            <ArrowLeft aria-hidden="true" size={15} /> {t('范式雷达')}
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
  const { weekly, compare, topics: rows, topicCount, topicPosts, page, pages, table } = w.research!.radar!
  const [picked, pick] = useState('')
  const [mode, switchMode] = useState('topics')
  const styles = mode === 'styles'
  const options = styles
    ? table.structure.slice(0, 6).map((x) => ({
        id: x.name,
        name: x.name,
        value: x.winners,
        prior: x.priorWins,
        example: x.rows[0],
      }))
    : rows.slice(0, 6).map((x) => ({
        id: x.id,
        name: x.name,
        value: x.authors,
        prior: x.priorAuthors,
        example: x.rows[0],
      }))
  const comparable = styles ? weekly.comparable : compare.comparable
  const maximum = Math.max(1, ...options.flatMap((x) => [x.value, comparable ? x.prior : 0]))
  const spotlight = options.find((x) => x.id === picked) || options[0]
  const sample = spotlight?.example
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
      <p className="muted">{t(sub)}</p>
    </header>
  )
  return (
    <>
      <Header
        title={t('范式雷达')}
        sub={message(
          '近 7 天 · {0} 位作者 · {1} 条原创和引用',
          weekly.current.authors,
          weekly.current.count,
        )}
        side={
          <>
            <A className="btn" to="/rankings">
              <ListOrdered />
              {t('榜单')}
            </A>
            <A className="btn lime" to="/methodology/patterns">
              {t('查看口径')} <ArrowUpRight aria-hidden="true" size={15} />
            </A>
          </>
        }
      />
      <div className="radar-lead">
        <section className="porcelain paper-body stack">
          <div className="between">
            <Segments
              value={mode}
              items={{ topics: '话题', styles: '写法' }}
              onChange={(m) => {
                switchMode(m)
                pick('')
              }}
            />
            {!styles ? (
              <Segments
                value={win}
                items={{ '24h': '24 小时', '72h': '72 小时', '7d': '7 天' }}
                onChange={(window) => {
                  go('/radar?' + new URLSearchParams({ window, sort }))
                  pick('')
                }}
              />
            ) : (
              <a className="link" href="#patterns">
                {t('四个榜')} ↓
              </a>
            )}
          </div>
          <div className="between">
            <h2>{t(styles ? '跑赢作者基线的写法' : '哪些话题在升温')}</h2>
            <small className="radar-legend line muted">
              {t('本期')}
              {comparable && <span>{t('上一期')}</span>}
            </small>
          </div>
          <div className="radar-lines" aria-busy={loading}>
            {options.length ? (
              options.map((row) => (
                <button key={row.id} aria-pressed={row === spotlight} onClick={() => pick(row.id)}>
                  <b className="ellipsis">{row.name}</b>
                  <span className="radar-bars">
                    <i style={{ width: (row.value / maximum) * 100 + '%' }} />
                    {comparable && <i style={{ width: (row.prior / maximum) * 100 + '%' }} />}
                  </span>
                  <span className="nums">
                    <b>{row.value}</b>
                    {comparable && <small> / {row.prior}</small>}
                  </span>
                </button>
              ))
            ) : (
              <div className="inset stack">
                <b>{t(styles ? '暂无可比写法' : '当前窗口还没有至少 5 位非推广作者讨论的话题。')}</b>
                <A className="link" to="/settings#collection">
                  {t('检查采集')} <ArrowUpRight aria-hidden="true" size={15} />
                </A>
              </div>
            )}
          </div>
          <div className="between">
            <p className="muted small">
              {t(
                styles
                  ? '按跑赢作者个人基线的作品数统计。'
                  : '按非推广作者数统计，同一话题每位作者只计一次。',
              )}
              {!comparable && t('上期覆盖不足，暂不比较。')}
            </p>
            <Fresh />
          </div>
        </section>
        <aside className="frost paper-body stack">
          {spotlight ? (
            <>
              <h2>{spotlight.name}</h2>
              <div className="line wrap">
                <Tag tone={comparable && spotlight.value > spotlight.prior ? 'good' : ''}>
                  {spotlight.value} {t(styles ? '条' : '位作者')}
                </Tag>
                {comparable && (
                  <span className="muted small">
                    {t('较上期')} {sign(spotlight.value - spotlight.prior)}
                  </span>
                )}
              </div>
              {sample && (
                <A className="radar-quote" to={'/insight/' + sample.id}>
                  <p className="clamp">{sample.text}</p>
                  <span className="line">
                    @{sample.handle} · {fmt(sample.views)} {t('曝光')} <ArrowUpRight size={16} />
                  </span>
                </A>
              )}
              <div className="actions">
                {styles ? (
                  <Button tone="primary" onClick={() => show({ name: spotlight.name, axis: 'structure' })}>
                    {t('查看依据')}
                  </Button>
                ) : (
                  <>
                    <A className="btn primary" to={'/studio?topic=' + spotlight.id + '&start=radar_topic'}>
                      <PenLine />
                      {t('带入起草')}
                    </A>
                    <A className="btn" to={topicLink(spotlight.id)}>
                      {t('话题详情')}
                    </A>
                  </>
                )}
                {sample && (
                  <A className="link" to={'/studio?tab=ideas&ref=' + sample.id}>
                    {t('存为选题')}
                  </A>
                )}
              </div>
            </>
          ) : (
            <>
              <h2>{t('常用写作模板')}</h2>
              {templates.slice(0, 3).map((f) => (
                <A to={formulaUrl(f)} className="inset stack-xs" key={f.id}>
                  <b>
                    {f.name} <ArrowUpRight aria-hidden="true" size={15} />
                  </b>
                  <span className="muted small clamp">{f.flow}</span>
                </A>
              ))}
            </>
          )}
        </aside>
      </div>
      <nav className="radar-nav frost" aria-label={t('雷达分区')}>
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
      <div className="radar-block stack porcelain paper-body" id="radar-formulas">
        {section(1, '本周爆款公式', '仅统计高于作者平时水平的作品，每组至少两位作者。')}
        <div className="small muted line wrap">
          {message(
            '样本覆盖 · 本周 {0}/7 天 · 上周 {1}/7 天',
            weekly.current.observed,
            weekly.previous.observed,
          )}
          {!weekly.comparable && (
            <A className="link" to="/settings#collection">
              {t('有缺口，查看回补进度')} <ArrowRight aria-hidden="true" size={15} />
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
                  {t('照着写')} <ArrowRight aria-hidden="true" size={15} />
                </A>
              </div>
            ))}
          </div>
        </Fold>
      </div>
      <div className="radar-block stack porcelain paper-body" id="patterns">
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
      <div className="radar-block stack porcelain paper-body" id="topics" aria-busy={loading}>
        {section(3, '大家在发什么', '每位作者仅展示一条代表帖，按相对浏览量排序。')}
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
                {!r.rows.length && <small className="muted">{t('暂无符合条件的证据帖')}</small>}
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
      <div id="evidence" className="radar-block stack porcelain paper-body">
        <Next to="/account?tab=profile#writing">{t('查看我的写法分布')}</Next>
        <Fold defer open={hash === '#evidence'} title={t('样本与统计依据')}>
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
