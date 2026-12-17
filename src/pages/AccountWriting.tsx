import { t } from '../core'
import { useState, useEffect } from 'react'
import { A, useApp, integer, fmt, relative, DAY, useQuery, useLocal, dateKey, NoData, md } from '../core'
import {
  BookOpen,
  ArrowRight,
  SlidersHorizontal,
  BadgeDollarSign,
  ClipboardCheck,
  ChartNoAxesCombined,
} from 'lucide-react'
import { Box, Tag, Button, Modal, Segments, Meter, Next, Fold } from '../components/ui'
import { Stats, Original } from '../components/Post'
import { Trend } from '../components/Trends'
import { Report } from '../components/AI'
import { ArticleView, StyleAudit, Measures } from './Details'
import type { Revenue as Rev } from '../../shared/types'

import { byAuthor, original, quality, sum, inRange, median } from '../../shared/analytics'
export function Articles() {
  const { w, act } = useApp(),
    [q, patch] = useQuery(),
    mine = byAuthor(w.posts, w.me.handle).filter((p) => p.form === '长文')
  const selected = mine.find((p) => p.id === q.get('article')),
    target = w.posts.find((p) => p.id === q.get('check'))
  const [mode, switchMode] = useState(target ? 'published' : 'draft'),
    [id, choose] = useState(target?.id || mine[0]?.id || '')
  const [versions, saveVersions] = useLocal<Record<string, { title: string; text: string }>>(
    'article-review.' + w.me.id,
    {},
  )
  const [show, preview] = useState(false),
    [inspect, setInspect] = useState('')
  const items = target && !mine.includes(target) ? [target, ...mine] : mine
  const current = items.find((p) => p.id === id)
  const key = mode === 'draft' ? 'draft' : id || 'published'
  const { title, text } = versions[key] || {
    title: mode === 'draft' ? '' : current?.title || '',
    text: mode === 'draft' ? '' : current?.article || '',
  }
  const setTitle = (value: string) =>
    saveVersions((previous) => ({ ...previous, [key]: { text, title: value } }))
  const set = (value: string) =>
    saveVersions((previous) => ({ ...previous, [key]: { title, text: value } }))
  const check = (id: string) => {
    choose(id)
    preview(false)
    setInspect('')
  }
  useEffect(() => {
    if (target) {
      switchMode('published')
      choose(target.id)
    }
  }, [target?.id])
  return (
    <div className="stack-lg">
      <Box
        title={t('长文深度体检（多维打分 + AI 味融合）')}
        icon={ClipboardCheck}
        sub={t(
          '结合信息密度、原创深度、实操价值、论证严谨、传播表现与 13 项文风特征，给出可执行改稿清单。',
        )}
      >
        <div className="stack">
          <Segments
            items={{ draft: '发前草稿体检', published: '已发长文体检' }}
            value={mode}
            onChange={(m) => {
              switchMode(m)
              if (m === 'published') check(id)
            }}
          />
          {mode === 'published' && (
            <>
              <select value={id} onChange={(e) => check(e.target.value)} aria-label={t('选择已发长文')}>
                {items.map((p) => (
                  <option value={p.id} key={p.id}>
                    {p.title || p.text}
                  </option>
                ))}
              </select>
              {current && !current.article && (
                <p className="small muted">{t('当前仅有标题或摘要，完整体检请粘贴文章正文。')}</p>
              )}
            </>
          )}
          <input
            maxLength={240}
            placeholder={t('长文标题（选填）')}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
          <textarea
            rows={7}
            value={text}
            maxLength={24000}
            onChange={(e) => set(e.target.value)}
            placeholder={t('把准备发布的长文正文粘贴到这里（至少 300 字）……')}
          />
          <div className="between">
            <span className="muted small">
              {text.length} {t('/ 24,000 字 · 体检至少需要 300 字')}
            </span>
            <div className="actions">
              <Button disabled={!text.trim()} onClick={() => preview(!show)}>
                {t('AI 味自检')}
              </Button>
              <A className="link" to="/tools/de-ai?from=article" state={{ article: text }}>
                {t('去 AI 味 →')}
              </A>
            </div>
          </div>
          {show && (
            <div className="inset">
              <StyleAudit text={text} />
            </div>
          )}
          <Report
            op="article"
            text={text.trim().length >= 300 ? title + '\n' + text : ''}
            label={t('开始深度体检')}
          />
        </div>
      </Box>
      <Box
        title={t('我的长文')}
        icon={BookOpen}
        sub={mine.length + ' 篇 · 按发表时间倒序'}
        extra={<Next to="/rankings/articles">{t('去长文榜')}</Next>}
        flat
      >
        {mine.map((p) => {
          const s = quality(p, w.posts, w.dataAt)
          return (
            <div className="list-row stack-sm" key={p.id}>
              <div className="between">
                <div className="line">
                  <b>{p.name}</b>
                  <span className="muted small">{relative(p.at, w.dataAt)}</span>
                </div>
                <Stats post={p} views />
              </div>
              <button
                className="left"
                style={{ alignSelf: 'flex-start', fontWeight: 600 }}
                onClick={() => patch({ article: p.id })}
              >
                {p.title || p.text}
                <ArrowRight size={14} />
              </button>
              <div className="between">
                <div className="actions">
                  <Tag tone="plain">
                    {s ? (s.projected ? t('预估分') : t('质量分')) + ' ' + s.score : t('质量待评估')}
                  </Tag>
                  <Original p={p} label={t('查看原帖')} />
                  <A className="link" to={'/insight/' + p.id}>
                    {t('拆解')}
                  </A>
                </div>
                <div className="actions">
                  <Button
                    size="sm"
                    onClick={() => {
                      if (p.article) setInspect(inspect === p.id ? '' : p.id)
                      else {
                        switchMode('published')
                        check(p.id)
                        window.scrollTo({ top: 0, behavior: 'smooth' })
                      }
                    }}
                  >
                    {t('AI 味自检')}
                  </Button>
                  <Button
                    size="sm"
                    onClick={() => act('article-reminder', { id: p.id }, '已添加长文再推提醒')}
                  >
                    {t('再推提醒')}
                  </Button>
                </div>
              </div>
              {inspect === p.id && p.article && <StyleAudit text={p.article} />}
            </div>
          )
        })}
        {!mine.length && <NoData>{t('还没有收录你的长文。')}</NoData>}
      </Box>
      {selected && (
        <Modal wide title={t('长文详情')} close={() => patch({ article: null })}>
          <ArticleView p={selected} />
        </Modal>
      )}
    </div>
  )
}
function GoalMeter({
  name,
  actual,
  max,
  extra,
}: {
  name: string
  actual?: number
  max: number
  extra: string
}) {
  return (
    <div className="inset stack-sm">
      <div className="between">
        <h2>{name}</h2>
        <Tag tone={actual == null ? 'plain' : actual >= max ? 'good' : 'warn'}>
          {actual == null ? t('待填写') : actual >= max ? '已满足' : '未满足'}
        </Tag>
      </div>
      <div className="between">
        <strong className="lg">{integer(actual)}</strong>
        <span>
          {t('门槛')} {integer(max)}
        </span>
      </div>
      <Meter value={actual || 0} max={max} />
      <span className="muted small">{extra}</span>
    </div>
  )
}
export function Revenue() {
  const { w, act } = useApp(),
    [rev, set] = useState<Rev>(w.prefs.revenue || {})
  const [editing, edit] = useState(!w.prefs.revenue),
    [amount, change] = useState(''),
    [views, setViews] = useState(''),
    [date, setDate] = useState(dateKey(w.dataAt))
  const mine = byAuthor(w.posts, w.me.handle)
    .filter(original)
    .filter((p) => inRange(p, w.dataAt, 90))
  const total = sum(mine, (p) => p.views)
  const daily = Array.from({ length: 90 }, (_, i) => {
    const d = w.dataAt - (89 - i) * DAY,
      rows = mine.filter((p) => dateKey(p.at) === dateKey(d))
    return { name: md(d), value: rows.length ? sum(rows, (p) => p.views) : null }
  })
  const income = rev.income || [],
    rates = income
      .filter((r) => r.views > 0)
      .map((i) => (1000 * i.amount) / i.views)
      .sort((a, b) => a - b)
  const period =
    Date.UTC(2026, 0, 7) + Math.floor((w.dataAt - Date.UTC(2026, 0, 7)) / (14 * DAY)) * 14 * DAY
  const recent = sum(
    mine.filter((p) => p.at >= period),
    (p) => p.views,
  )
  const est = (median(rates) * recent) / 1000
  async function update(next: Rev) {
    const r = await act('prefs', { revenue: next }, '收益设置已保存')
    if (r !== undefined) {
      set(next)
      edit(false)
    }
  }
  const patch = (next: Partial<Rev>) => set({ ...rev, ...next })
  return (
    <div className="stack-lg">
      <Box
        title={t('你的设置')}
        icon={SlidersHorizontal}
        extra={
          <button className="link" onClick={() => edit(!editing)}>
            {t('修改设置')}
          </button>
        }
        sub={rev.active == null ? t('还没告诉我们是否开通') : rev.active ? '已开通原创奖励' : '还没有开通'}
      >
        <div className="stack">
          <p className="muted">
            {t(
              '本地估算使用已采集的公开浏览和你填入的记录。X 不公开统一单价，实际资格和到账以 Creator Studio 为准。',
            )}
          </p>
          {editing && (
            <>
              <h2>{t('你已经开通 X 的创作者收益（原创奖励）了吗？')}</h2>
              <Segments
                items={{ yes: '已开通', no: '还没有' }}
                value={rev.active === undefined ? '' : rev.active ? 'yes' : 'no'}
                onChange={(k) => patch({ active: k === 'yes' })}
              />
              <div className="cols-2">
                <label className="field">
                  {t('所在地区')}
                  <input
                    placeholder={t('例如，澳大利亚')}
                    value={rev.region || ''}
                    onChange={(e) => patch({ region: e.target.value })}
                  />
                </label>
                <label className="field">
                  {t('X 会员档位')}
                  <select value={rev.tier || ''} onChange={(e) => patch({ tier: e.target.value })}>
                    <option value="">先不选</option>
                    <option>无</option>
                    <option>Basic</option>
                    <option>Premium</option>
                    <option>Premium+</option>
                    <option>Business</option>
                  </select>
                </label>
              </div>
              <Button tone="primary" onClick={() => update(rev)}>
                {t('保存设置')}
              </Button>
            </>
          )}
        </div>
      </Box>
      {rev.active ? (
        <Box
          icon={BadgeDollarSign}
          title={t('本期收益预估')}
          sub={
            '按双周试算 · ' +
            new Date(period).toISOString().slice(0, 10) +
            ' 至 ' +
            new Date(period + 14 * DAY - 1).toISOString().slice(0, 10) +
            '（UTC）'
          }
        >
          <div className="stack">
            <Measures
              items={[
                ['本期浏览', integer(recent)],
                ['历史千次浏览中位数', rates.length ? '$' + median(rates).toFixed(3) : '—'],
                ['估算中值', rates.length ? '$' + est.toFixed(2) : '待校准'],
                [
                  '历史单价范围折算',
                  rates.length
                    ? '$' +
                      ((rates[0] * recent) / 1000).toFixed(2) +
                      ' – $' +
                      ((rates.at(-1)! * recent) / 1000).toFixed(2)
                    : '—',
                ],
              ]}
            />
            <p className="muted">
              {t('每增加一条实收记录，按自己的历史数据重新校准。公开样本不完整时，区间可能偏差很大。')}
            </p>
            <form
              className="stack-sm"
              onSubmit={(e) => {
                e.preventDefault()
                update({
                  ...rev,
                  income: [
                    { date, views: +views, amount: +amount },
                    ...income.filter((a) => a.date !== date),
                  ],
                })
                change('')
                setViews('')
              }}
            >
              <div className="cols-3">
                <label className="field">
                  {t('到账日期')}
                  <input required type="date" value={date} onChange={(e) => setDate(e.target.value)} />
                </label>
                <label className="field">
                  {t('本期总浏览')}
                  <input
                    type="number"
                    min={1}
                    required
                    value={views}
                    onChange={(e) => setViews(e.target.value)}
                  />
                </label>
                <label className="field">
                  {t('到账美元')}
                  <input
                    type="number"
                    min={0}
                    step=".01"
                    required
                    value={amount}
                    onChange={(e) => change(e.target.value)}
                  />
                </label>
              </div>
              <Button type="submit">{t('添加校准记录')}</Button>
            </form>
            {income.map((i) => (
              <div className="between list-row" key={i.date}>
                <b>{i.date}</b>
                {integer(i.views)} {t('浏览 · $')} {i.amount}
                <Button
                  size="sm"
                  onClick={() => update({ ...rev, income: income.filter((x) => x.date !== i.date) })}
                >
                  {t('移除')}
                </Button>
              </div>
            ))}
          </div>
        </Box>
      ) : (
        <Box
          title={t('开通创作者收益的进度')}
          icon={BadgeDollarSign}
          sub={t('核对两个数字门槛。还需满足地区、订阅等其他条件并通过平台审核。')}
        >
          <div className="stack">
            <div className="cols-2">
              <GoalMeter
                name="认证粉丝"
                actual={rev.verified}
                max={500}
                extra="公开粉丝总数不能用作认证粉丝数。"
              />
              <GoalMeter
                name="近 90 天认证首页曝光"
                actual={rev.impressions}
                max={500000}
                extra={'已收录帖子总浏览 ' + integer(total) + '，不含回复。认证首页曝光需要在后台核实。'}
              />
            </div>
            <p className="muted">
              {t('若仅作情景试算，分别按总浏览的 4%、10%、25% 计算，认证首页曝光约为')}{' '}
              {fmt(Math.round(total * 0.04))}、{fmt(Math.round(total * 0.1))}、
              {fmt(Math.round(total * 0.25))}
              {t('。这些比例是假设值。')}
            </p>
            <h3>{t('从 Creator Studio 抄两个数（最准）')}</h3>
            <div className="cols-2">
              {(['verified', 'impressions'] as const).map((k, i) => (
                <label className="field" key={k}>
                  {i ? t('近 90 天认证首页曝光') : t('认证粉丝')}
                  <input
                    type="number"
                    min={0}
                    value={rev[k] ?? ''}
                    onChange={(e) =>
                      patch({ [k]: e.target.value === '' ? undefined : Math.max(0, +e.target.value) })
                    }
                  />
                </label>
              ))}
            </div>
            <Button onClick={() => update(rev)}>{t('保存')}</Button>
          </div>
        </Box>
      )}
      <Box title={t('近 90 天每天发的帖子总浏览')} icon={ChartNoAxesCombined}>
        <Trend rows={daily} bar label={t('总浏览')} />
      </Box>
      <Fold title={t('规则核对')}>
        <p>
          {t(
            '数字门槛使用 X 原创奖励的公开说明，2026 年 12 月 17 日核对。双周周期是本地估算口径，可能与实际结算期不同。',
          )}
        </p>
        <a
          className="link"
          target="_blank"
          rel="noreferrer"
          href="https://help.x.com/en/using-x/original-content-rewards"
        >
          {t('X 帮助中心 · Original Content Rewards ↗')}
        </a>
      </Fold>
    </div>
  )
}
