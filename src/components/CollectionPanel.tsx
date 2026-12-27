import { CoveragePanel } from './CoveragePanel'
import { MasterSwitch, CollectionSwitch } from './CollectionSwitch'
import { useState } from 'react'
import {
  Activity,
  RefreshCw,
  Play,
  Database,
  ChevronRight,
  RotateCw,
  Radio,
  TriangleAlert,
} from 'lucide-react'
import { useCollection, feedName, jobTime } from '../collection'
import { A, notify, integer, t, message, clock, dateKey, useApp, useJob } from '../core'
import { Input, Box, Button, Tag, Busy } from './ui'
import type { CollectionRun } from '../../shared/collection'
import { channels, defaultQuery } from '../../shared/collection'
import { Backfills } from './Backfills'

import { CollectionHistory, RunDetails, OutcomeTag, at } from './CollectionHistory'
export function CollectionPanel() {
  const { w } = useApp(),
    { status, control, refresh, disconnected } = useCollection()
  const [balanced, balance] = useState(!!w.prefs.balancedCollection)
  const [query, edit] = useState(w.prefs.query || defaultQuery),
    [limit, setLimit] = useState(String(w.prefs.collectionLimit ?? 90))
  const { run, error, busy } = useJob(),
    [focus, show] = useState<CollectionRun>()
  if (!status)
    return (
      <Box id="supplemental" title="SuperGrok 补充检索" icon={Database}>
        {disconnected ? <Button onClick={refresh}>{t('重连本机服务')}</Button> : <Busy />}
      </Box>
    )
  const { running, enabled, totals, paused, masterEnabled } = status
  const resume = () =>
    run(() =>
      control('settings', {
        enabled: true,
        balanced,
        limit: Number(limit),
        query: query.trim() || defaultQuery,
      }),
    )
  const counts = [
    ['新增帖子', totals.added],
    ['复采帖子', totals.updated],
    ['账号快照', totals.profiles],
    ['检索回执', totals.calls],
  ]
  const note =
    (!masterEnabled && '在线采集已关闭。现有数据仍可查看和导入。') ||
    paused ||
    (!w.providers.grok
      ? '本机没有可用的订阅助手。公开作者池和文件接收仍可独立运行。'
      : disconnected
        ? '本机服务暂时无法连接。'
        : '')
  return (
    <>
      <Box id="collection">
        <div className="collection-switches">
          <div className="between">
            <div className="grow">
              <h2>{t('采集总开关')}</h2>
              <p className="small muted">
                {t(
                  '关闭后，所有工作区停止在线采集，取消排队的检索。已发出的请求可能完成。重新开启时沿用原设置。',
                )}
              </p>
            </div>
            <MasterSwitch />
          </div>
          <div className="between">
            <div className="grow">
              <b>{t('SuperGrok 自动采集')}</b>
              <p className="small muted">
                {t('只想节省 Token，关掉此项即可。公开作者池不消耗模型额度，手动检索仍会使用订阅额度。')}
              </p>
            </div>
            <div className="actions">
              {enabled && !masterEnabled ? (
                <Tag>{t('总开关已关闭')}</Tag>
              ) : enabled && paused ? (
                <Tag tone="warn">{t('保护暂停')}</Tag>
              ) : null}
              <CollectionSwitch
                name="SuperGrok 自动采集"
                label={enabled ? '已开启' : '已关闭'}
                checked={enabled}
                disabled={busy || (!enabled && (!masterEnabled || !w.providers.grok))}
                title={enabled ? '关闭当前工作区的自动检索' : '开启自动检索会使用 SuperGrok 订阅额度'}
                onChange={() => (enabled ? run(() => control('settings', { enabled: false })) : resume())}
              />
            </div>
          </div>
        </div>
      </Box>
      <CoveragePanel />
      <Box
        title="SuperGrok 补充检索"
        id="supplemental"
        icon={Radio}
        sub="按关键词补充检索，核对观察名单，分析写法。独立于上方公开作者池，使用 SuperGrok 订阅内额度。"
        extra={
          <div className="actions">
            <Tag tone={!masterEnabled || !enabled ? 'plain' : note ? 'warn' : 'good'}>
              {t(!masterEnabled || !enabled ? '已暂停' : paused ? '保护暂停' : note ? '需检查' : '运行中')}
            </Tag>
            {enabled && paused && masterEnabled && (
              <Button size="sm" busy={busy} disabled={!w.providers.grok} onClick={resume}>
                <Play />
                {t('重新校验并恢复')}
              </Button>
            )}
            <A className="link small" to="/settings#collection">
              {t('采集设置')}
            </A>
          </div>
        }
      >
        <div className="stack">
          {note && (
            <div className="inset warn line">
              <TriangleAlert size={16} />
              {t(note)}
            </div>
          )}
          {masterEnabled && enabled && !note && status.balanced && (
            <p className="small muted">{t('已启用均衡更新，间隔随周期剩余额度调整。')}</p>
          )}
          <div className="between">
            <b className="line">
              <Activity size={16} className="accent" />
              {t('近 24 小时补充检索')}
            </b>
            <span className="small muted">
              {message('共 {0} 批 · {1} 批未完成 · 全部时间为北京时间', totals.runs, totals.errors)}
            </span>
          </div>
          <div className="cols-4 collection-counts">
            {counts.map(([name, n]) => (
              <div key={name} className="inset">
                <span className="small muted">{t(String(name))}</span>
                <strong>{integer(Number(n))}</strong>
              </div>
            ))}
          </div>
          <div className="between">
            <span className="small muted">
              {message(
                '近 24 小时发布 {0} 条 · {1} 位作者 · {2} 条有可比的小时快照',
                totals.fresh,
                totals.authors,
                totals.measured,
              )}
            </span>
            <div className="actions">
              <Button size="sm" onClick={() => refresh()}>
                <RefreshCw />
                {t('刷新状态')}
              </Button>
              <Button
                tone="primary"
                size="sm"
                busy={busy}
                disabled={!!note || !!running || status.queue.some((f) => f.queued)}
                onClick={() => run(() => control('run'))}
              >
                <RotateCw />
                {t('运行全部补充检索')}
              </Button>
            </div>
          </div>
          {running && (
            <div className="inset line wrap">
              <RefreshCw size={15} className="spin accent" />
              <b>{message('正在采集 · {0}', feedName(running))}</b>
              <span className="small muted">
                {message('{0} 开始 · 本轮完成后页面会自动更新', clock(running.started))}
              </span>
            </div>
          )}
          <div className="table-scroll" tabIndex={0}>
            <table className="feeds">
              <thead>
                <tr>
                  {['来源', '间隔', '上次成功', '下次执行', '最近一批', '结果', ''].map((title) => (
                    <th key={title}>{t(title)}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {status.queue.map((feed) => {
                  const last = feed.last,
                    active = running?.kind === feed.kind && running.target === feed.target
                  return (
                    <tr key={feed.key}>
                      <td>
                        <b>{feedName(feed)}</b>
                      </td>
                      <td data-label={t('间隔')}>
                        {feed.once
                          ? t('单次')
                          : feed.kind === 'patterns'
                            ? t('每日 07:30')
                            : feed.kind === 'timeline'
                              ? t('分段')
                              : feed.kind === 'archive'
                                ? t('逐日')
                                : (feed.interval ?? channels[feed.kind].minutes) + ' ' + t('分钟')}
                      </td>
                      <td data-label={t('上次成功')}>{at(feed.success)}</td>
                      <td data-label={t('下次执行')}>{jobTime(status, feed)}</td>
                      <td>
                        {last ? (
                          <button title={last.detail} className="link" onClick={() => show(last)}>
                            <OutcomeTag run={last} />
                            <ChevronRight size={13} />
                          </button>
                        ) : (
                          <OutcomeTag />
                        )}
                      </td>
                      <td>
                        {!last ? (
                          '—'
                        ) : last.status === 'failed' ? (
                          <button className="link" onClick={() => show(last)}>
                            {t('查看原因')}
                          </button>
                        ) : feed.kind === 'patterns' ? (
                          <A className="link" to="/radar">
                            {last.patterns || 0} 组写法
                          </A>
                        ) : feed.kind === 'reports' ? (
                          <A className="link" to="/rankings/signals">
                            {status.pending?.length || 0} 条待核查
                          </A>
                        ) : (
                          <>
                            {message(
                              '+{0} 新 · {1} 更新 · {2} 位',
                              last.added,
                              last.updated,
                              last.profiles,
                            )}
                          </>
                        )}
                      </td>
                      <td>
                        <Button
                          size="xs"
                          busy={active}
                          aria-label={
                            t(feed.queued ? '已排队' : active ? '进行中' : '立即采集') +
                            ' · ' +
                            feedName(feed)
                          }
                          disabled={
                            busy ||
                            !!note ||
                            feed.queued ||
                            (!!last?.finished && status.now - last.finished < 60000)
                          }
                          onClick={() => run(() => control('run', { key: feed.key }))}
                        >
                          {t(feed.queued ? '已排队' : active ? '进行中' : '立即采集')}
                        </Button>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          {status.publicFeed && (
            <p className="small muted">
              {t('公开作者池负责回访已知的搜索链接。互动复采只查其他到期作品，没有目标时不调用订阅搜索。')}
            </p>
          )}
          <div className="between">
            <span className="small muted">
              本人和观察名单逐个跟踪。作者池按活跃度分批轮巡，缺少数字的项目不会生成假快照。
            </span>
            <A className="link small" to="/watchlist">
              {t('管理观察名单 →')}
            </A>
          </div>
          <Backfills note={note} />
          <details className="inset">
            <summary>
              {t('采集范围与订阅保护')} · {t(status.balanced ? '均衡更新' : '原定间隔')} ·{' '}
              {status.used == null ? '待校验' : '当前周期已用 ' + status.used + '%'} · 保护线 {status.limit}
              %
            </summary>
            <form
              className="stack mt"
              onSubmit={(e) => {
                e.preventDefault()
                run(async () => {
                  await control('settings', {
                    query: query.trim() || defaultQuery,
                    balanced,
                    limit: Number(limit),
                  })
                  notify('已保存采集设置')
                })
              }}
            >
              <label className="field">
                {t('赛道关键词')}
                <Input maxLength={180} required value={query} onChange={(e) => edit(e.target.value)} />
              </label>
              <label className="line">
                <input type="checkbox" checked={balanced} onChange={(e) => balance(e.target.checked)} />
                {t('均衡使用本周期剩余的订阅额度')}
              </label>
              <small className="muted">
                至少积累 11
                份前置用量记录后，按近期整个账号的用量变化估算采集间隔。优先保留新帖、复采和本人及观察账号。表格显示实际排期间隔。手动任务、分日和作者回补独立执行，同样受用量保护线约束。
              </small>
              <label className="field">
                当 SuperGrok 已用额度达到这个百分比时暂停自动采集
                <Input
                  type="number"
                  min={1}
                  max={100}
                  value={limit}
                  required
                  onChange={(e) => setLimit(e.target.value)}
                />
              </label>
              <p className="small muted">
                使用订阅内的只读 X 搜索。雷达写法仅提交写法标签和句式统计，每日 07:30
                提炼一次。每次校验登录和计费条件。保护线按整个账号的周期用量计算，平台存在统计延迟。
                {status.reset ? '预计重置 ' + dateKey(status.reset) + ' ' + clock(status.reset) + '。' : ''}
                本地网络离线、电脑休眠或服务停止时无法检索，恢复后会接续到期任务。
              </p>
              <Button type="submit" disabled={busy}>
                {t('保存采集设置')}
              </Button>
            </form>
          </details>
          {error && <p className="bad">{error}</p>}
        </div>
      </Box>
      <CollectionHistory recent={status.recent} show={show} />
      {focus && <RunDetails item={focus} close={() => show(undefined)} />}
    </>
  )
}
