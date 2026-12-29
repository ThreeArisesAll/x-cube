import { useId, useMemo, useState } from 'react'
import {
  ArrowUpRight,
  Bell,
  ChartNoAxesCombined,
  ChevronRight,
  Compass,
  FileText,
  List,
  Newspaper,
} from 'lucide-react'
import type { Person, Post } from '../../shared/types'
import { A, clock, fmt, integer, md, message, t, useApp } from '../core'
import { Fresh } from '../components/ui'
import { imageUrl } from '../creation/MediaShelf'
import { periods, measures, type Measure } from './periods'

function Delta({ now, prior }: { now: number | null; prior: number | null }) {
  if (now == null || prior == null || prior <= 0)
    return (
      <small className="muted">
        {t('上期')} {integer(prior)}
      </small>
    )
  const n = ((now - prior) / prior) * 100
  return (
    <small className={n > 0 ? 'good' : n < 0 ? 'bad' : 'muted'}>
      {n > 0 ? '+' : ''}
      {n.toFixed(1)}%
    </small>
  )
}
function Chart({ data, measure }: { data: ReturnType<typeof periods>; measure: Measure }) {
  const fill = useId()
  const { samples } = data
  const [index, set] = useState(samples.length - 1)
  const now = samples.map((r) => r.now[measure])
  const before = samples.map((r) => r.before[measure])
  const values = [...now, ...before].filter((x): x is number => x !== null)
  const low = Math.min(0, ...values),
    high = Math.max(0, ...values)
  const target = (high - low || 1) / 4
  const base = 10 ** Math.floor(Math.log10(target))
  const step = Math.max(
    1,
    ([1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find((n) => n * base >= target) || 10) * base,
  )
  const floor = Math.floor(low / step) * step,
    ceiling = Math.max(floor + step, Math.ceil(high / step) * step)
  const scale = Array.from({ length: Math.round((ceiling - floor) / step) + 1 }, (_, i) => floor + i * step)
  const x = (i: number) => (i / (now.length - 1)) * 1000
  const y = (v: number) => ((ceiling - v) / (ceiling - floor)) * 250
  const point = samples[index]
  function series(values: (number | null)[], prior = false) {
    const paths: { d: string; start: number; end: number }[] = []
    values.forEach((value, i) => {
      if (value == null) return
      const previous = paths.at(-1)
      if (!previous || values[i - 1] === null)
        paths.push({ d: 'M' + x(i) + ' ' + y(value), start: x(i), end: x(i) })
      else {
        previous.d += 'L' + x(i) + ' ' + y(value)
        previous.end = x(i)
      }
    })
    return (
      <>
        <svg viewBox="0 0 1000 250" preserveAspectRatio="none" aria-hidden="true">
          {paths.map(({ d, start: first, end: last }, i) => {
            return (
              <g key={i}>
                {!prior && (
                  <path
                    d={d + ' L' + last + ' ' + y(0) + ' L' + first + ' ' + y(0) + ' Z'}
                    fill={'url(#' + fill + ')'}
                  />
                )}
                <path
                  d={d}
                  fill="none"
                  stroke={prior ? 'var(--comparison)' : 'var(--link)'}
                  strokeDasharray={prior ? '6 6' : undefined}
                  vectorEffect="non-scaling-stroke"
                  style={{ strokeWidth: prior ? 2 : 2.7 }}
                  strokeLinejoin="round"
                />
              </g>
            )
          })}
          {!prior && (
            <defs>
              <linearGradient id={fill} x1="0" y1="0" x2="0" y2="1">
                <stop stopColor="var(--link)" stopOpacity=".19" />
                <stop offset="1" stopColor="var(--link)" stopOpacity="0" />
              </linearGradient>
            </defs>
          )}
        </svg>
        {values.map(
          (v, i) =>
            v !== null && (
              <i
                key={i}
                className={(i === index ? 'point selected' : 'point') + (prior ? ' prior' : '')}
                style={{ left: x(i) / 10 + '%', top: y(v) / 2.5 + '%' }}
              />
            ),
        )}
      </>
    )
  }
  const detail = md(point.now.end) + '　' + integer(now[index]) + ' / ' + integer(before[index])
  return (
    <>
      <div className="between small stats-day">
        <div className="line legend">
          <span>{message('近 {0} 天', samples.length)}</span>
          <span>{message('前 {0} 天', samples.length)}</span>
        </div>
        <b aria-live="polite">{detail}</b>
      </div>
      {values.length ? (
        <div
          className="chart-area"
          role="slider"
          tabIndex={0}
          aria-label={t(measures[measure])}
          aria-valuemin={1}
          aria-valuemax={now.length}
          aria-valuenow={index + 1}
          aria-valuetext={detail}
          onKeyDown={(e) => {
            if (!['ArrowLeft', 'ArrowRight', 'Home', 'End', 'ArrowDown', 'ArrowUp'].includes(e.key)) return
            e.preventDefault()
            set(
              e.key === 'Home'
                ? 0
                : e.key === 'End'
                  ? now.length - 1
                  : Math.max(
                      0,
                      Math.min(
                        now.length - 1,
                        index + (['ArrowRight', 'ArrowUp'].includes(e.key) ? 1 : -1),
                      ),
                    ),
            )
          }}
          onPointerMove={(e) => {
            const rect = e.currentTarget.getBoundingClientRect()
            set(
              Math.min(
                now.length - 1,
                Math.max(0, Math.round(((e.clientX - rect.left) / rect.width) * (now.length - 1))),
              ),
            )
          }}
        >
          {scale.map((v) => (
            <div className="chart-grid" key={v} style={{ top: y(v) / 2.5 + '%' }}>
              <span>{fmt(v)}</span>
            </div>
          ))}
          {series(before, true)}
          {series(now)}
          <span className="chart-at" style={{ left: x(index) / 10 + '%' }} />
          {samples.map(({ now }, i) =>
            i === samples.length - 1 ||
            (i % Math.ceil(samples.length / 7) === 0 &&
              samples.length - 1 - i >= Math.ceil(samples.length / 10)) ? (
              <time key={i} style={{ left: x(i) / 10 + '%' }}>
                {md(now.end).replace('-', '.')}
              </time>
            ) : null,
          )}
        </div>
      ) : (
        <div className="empty inset">{t('暂无可绘制的观测值。')}</div>
      )}
    </>
  )
}

export function Performance({ days, mine, person }: { days: number; mine: Post[]; person?: Person }) {
  const { w } = useApp()
  const [metric, pick] = useState<Measure>('views')
  const data = useMemo(() => periods(mine, person, w.dataAt, days), [mine, person, w.dataAt, days])
  const latest = mine
    .slice()
    .sort((a, b) => b.at - a.at)
    .slice(0, 4)
  return (
    <>
      <div className="performance-grid">
        <section className="porcelain paper-body stack work-chart">
          <div className="between">
            <h2>{t('作品表现')}</h2>
            <A className="link line" to="/studio?tab=review">
              {t('发布复盘')}
              <ArrowUpRight size={15} />
            </A>
          </div>
          <div className="metric-choices">
            {(Object.keys(measures) as Measure[]).map((key) => (
              <button key={key} onClick={() => pick(key)} aria-pressed={metric === key}>
                <b>{t(measures[key])}</b>
                <strong title={integer(data.current[key])}>
                  {Math.abs(data.current[key] ?? 0) >= 10_000_000
                    ? fmt(data.current[key])
                    : integer(data.current[key])}
                </strong>
                <Delta now={data.current[key]} prior={data.previous[key]} />
              </button>
            ))}
          </div>
          <Chart key={days} data={data} measure={metric} />
          <div className="stack-xs">
            <p className="small muted">
              {t(
                metric === 'followers'
                  ? '净增粉丝取自账号快照的差值。'
                  : '按发帖时间分组，汇总原创与引用的最新读数。',
              )}{' '}
              {clock(w.dataAt)} {t('北京时间')} · {t('缺测留空')}
              {(data.current.incomplete || data.previous.incomplete) &&
                metric !== 'followers' &&
                t('，仅汇总可用读数。')}
            </p>
            <Fresh label={t('账号指标更新于')} />
          </div>
        </section>
        <aside className="frost paper-body stack recent-pieces">
          <div className="between">
            <h2>{t('近期作品')}</h2>
            <A to="/account?tab=posts" className="line">
              {t('全部')}
              <ChevronRight size={16} />
            </A>
          </div>
          {latest.length ? (
            latest.map((p) => {
              const image = w.drafts.find((d) => d.url?.split('/').at(-1) === p.id)?.parts?.[0]?.images[0]
              return (
                <A key={p.id} className="piece" to={'/account?tab=posts&post=' + p.id}>
                  {image ? (
                    <img src={imageUrl(image)} alt="" />
                  ) : (
                    <span className="piece-date">{md(p.at).replace('-', '.')}</span>
                  )}
                  <div className="grow">
                    <strong className="clamp">{p.title || p.text}</strong>
                    <small>
                      {integer(p.views)} {t('曝光')} · {integer(p.bookmarks)} {t('收藏')}
                    </small>
                  </div>
                  <ChevronRight size={16} />
                </A>
              )
            })
          ) : (
            <div className="inset">
              <FileText size={17} /> {t('还没有收录本人的作品。')}
            </div>
          )}
          <A className="link line" to="/account?tab=brief">
            <Newspaper size={18} />
            {t('今日简报')} <ArrowUpRight aria-hidden="true" size={15} />
          </A>
        </aside>
      </div>
      <nav className="account-links">
        <A className="btn glass" to="/account?tab=trend">
          <ChartNoAxesCombined />
          {t('账号走势')}
        </A>
        <A className="btn glass" to="/account?tab=posts">
          <List />
          {t('我的帖子')}
        </A>
        <A className="btn glass" to="/account?tab=alerts">
          <Bell />
          {t('全部提醒')}
        </A>
        <A className="btn glass" to="/account?tab=profile">
          <Compass />
          {t('定位与写法')}
        </A>
      </nav>
    </>
  )
}
