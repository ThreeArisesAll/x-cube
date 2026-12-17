import { useState } from 'react'
import { A, md, useApp, useJob, t, message } from '../core'
import { useCollection } from '../collection'
import { baselines } from '../../shared/analytics'
import { Button } from './ui'

export function Backfills({ note }: { note: string }) {
  const { w } = useApp(),
    { status, control } = useCollection(),
    { run, busy, error } = useJob()
  const [days, range] = useState('14')
  const [count, choose] = useState('10')
  const [account, selectAccount] = useState(w.me.handle),
    [span, chooseSpan] = useState('30')

  if (!status) return null
  const { enabled, running, baselines: history, timeline } = status
  return (
    <>
      <div className="inset stack-sm">
        <div className="between">
          <div className="stack-xs grow">
            <b>{t('补齐历史窗口')}</b>
            <small className="muted">
              按北京时间逐日检索过去的高互动作品，为雷达提供上期对照。每个自然日单独记录，不影响新帖和账号的优先采集。
            </small>
          </div>
          {status.archive?.days.length ? (
            <Button size="sm" disabled={busy} onClick={() => run(() => control('backfill', { days: 0 }))}>
              {t('停止本轮回补')}
            </Button>
          ) : (
            <div className="actions">
              <select
                className="fit"
                aria-label="回补天数"
                value={days}
                onChange={(e) => range(e.target.value)}
              >
                {[3, 7, 14, 30].map((d) => (
                  <option key={d} value={d}>
                    {d} 天
                  </option>
                ))}
              </select>
              <Button
                size="sm"
                disabled={busy || !enabled || !!note}
                onClick={() => run(() => control('backfill', { days: +days }))}
              >
                {t('开始分日回补')}
              </Button>
            </div>
          )}
        </div>
        {status.archive && (
          <div className="small muted">
            {message(
              '已处理 {0}/{1} 天，{2} 天有记录，新增 {3} 条。',
              status.archive.success + status.archive.missing.length,
              status.archive.total,
              status.archive.success,
              status.archive.added,
            )}
            {status.archive.days.length ? '下一日期 ' + status.archive.days[0] : ''}{' '}
            {status.archive.missing.length ? '未取得有效结果 ' + status.archive.missing.join('、') : ''}
          </div>
        )}
        {status.archive?.finished && status.archive.missing.length > 0 && !status.archive.days.length && (
          <div>
            <Button
              size="sm"
              disabled={busy || !enabled || !!note}
              onClick={() => run(() => control('backfill', { days: 'missing' }))}
            >
              只重新核查缺失的 {status.archive.missing.length} 天
            </Button>
          </div>
        )}
      </div>
      <div className="inset stack-sm">
        <div className="between">
          <div className="stack-xs grow">
            <b>{message('作者基线 · 已有 {0} 位可比', baselines(w.posts, w.dataAt).size)}</b>
            <small className="muted">
              逐人回补近 30 天作品。发布满 24 小时、能看到浏览量的原创或引用满 10
              条，才计算这个人的平时水平。优先本人和观察名单，接着按活跃度选取。
            </small>
          </div>
          {history?.remaining.length ? (
            <Button size="sm" disabled={busy} onClick={() => run(() => control('baselines', { count: 0 }))}>
              {t('停止作者回补')}
            </Button>
          ) : (
            <div className="actions">
              <select
                aria-label="回补作者数"
                className="fit"
                value={count}
                onChange={(e) => choose(e.target.value)}
              >
                {[3, 5, 10, 20, 30].map((n) => (
                  <option key={n} value={n}>
                    {n} 人
                  </option>
                ))}
              </select>
              <Button
                size="sm"
                disabled={busy || !enabled || !!note || running?.kind === 'history'}
                onClick={() => run(() => control('baselines', { count: +count }))}
              >
                {t('回补作者历史')}
              </Button>
            </div>
          )}
        </div>
        {history && (
          <div className="small muted">
            已处理 {history.qualified.length + history.missing.length}/{history.total} 人，
            {history.qualified.length} 人达到基线，新增 {history.added} 条。
            {history.remaining.length ? '待处理 @' + history.remaining[0] : ''}
            {history.qualified.length > 0 && (
              <div className="line wrap">
                已达基线{' '}
                {history.qualified.map((h) => (
                  <A className="link" key={h} to={'/u/' + h}>
                    @{h}
                  </A>
                ))}
              </div>
            )}
            {history.missing.length > 0 && (
              <div className="line wrap">
                样本仍不足{' '}
                {history.missing.map((h) => (
                  <A className="link" key={h} to={'/u/' + h}>
                    @{h}
                  </A>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
      <div className="inset stack-sm" id="timeline">
        <div className="between">
          <div className="stack-xs grow">
            <b>{t('回补指定账号')}</b>
            <small className="muted">
              以北京时间为准，从昨天往前，每两天检索一次原创和引用，最多 20
              条。今日新帖由账号跟踪任务处理。没有结果的时段单独保留。
            </small>
          </div>
          {timeline?.remaining.length ? (
            <Button
              disabled={busy}
              size="sm"
              onClick={() => run(() => control('timeline', { handle: timeline.handle, days: 0 }))}
            >
              {t('停止账号回补')}
            </Button>
          ) : (
            <div className="actions">
              <select
                aria-label="回补哪个账号"
                className="fit"
                value={account}
                onChange={(e) => selectAccount(e.target.value)}
              >
                {[w.me.handle, ...w.watched].map((h) => (
                  <option value={h} key={h}>
                    @{h}
                  </option>
                ))}
              </select>
              <select
                aria-label="回补账号天数"
                className="fit"
                value={span}
                onChange={(e) => chooseSpan(e.target.value)}
              >
                {[7, 14, 30].map((d) => (
                  <option value={d} key={d}>
                    {d} 天
                  </option>
                ))}
              </select>
              <Button
                size="sm"
                disabled={busy || !enabled || !!note}
                onClick={() => run(() => control('timeline', { handle: account, days: +span }))}
              >
                {t('开始账号回补')}
              </Button>
            </div>
          )}
        </div>
        {timeline && (
          <div className="small muted">
            <A to={'/u/' + timeline.handle + '?sort=time'} className="link">
              @{timeline.handle}
            </A>{' '}
            · {timeline.days} 天，已处理 {timeline.success + timeline.missing.length}/{timeline.total}{' '}
            段，新增 {timeline.added} 条，更新 {timeline.updated} 条。
            {timeline.remaining[0] &&
              '待处理 ' + md(timeline.remaining[0].from) + ' 到 ' + md(timeline.remaining[0].to)}
            {!!timeline.missing.length && (
              <div className="actions">
                未取得记录 {timeline.missing.map((s) => md(s.from) + ' 至 ' + md(s.to)).join('、')}
                {!timeline.remaining.length && (
                  <Button
                    size="sm"
                    disabled={busy || !enabled || !!note}
                    onClick={() =>
                      run(() => control('timeline', { handle: timeline.handle, days: 'missing' }))
                    }
                  >
                    {t('核查空白时段')}
                  </Button>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {error && <p className="bad">{error}</p>}
    </>
  )
}
