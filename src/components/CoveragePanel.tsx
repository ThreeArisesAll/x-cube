import { useEffect, useState, useCallback } from 'react'
import { Network, Pause, Play, RefreshCw, ChevronRight, ArrowUpRight } from 'lucide-react'
import { A, integer, md, clock, request, useApp, useJob, t, message } from '../core'
import { Tag, Box, Button, Busy } from './ui'
import { dailyTarget, type Coverage } from '../../shared/coverage'
import './coverage.css'

export function CoveragePanel() {
  const { w } = useApp(),
    [info, set] = useState<Coverage>(),
    [offline, fail] = useState(false)
  const { run, error, busy } = useJob()
  const refresh = useCallback(async () => {
    try {
      const data = await request<Coverage>('coverage')
      set((old) => (old && old.now > data.now ? old : data))
      fail(false)
    } catch {
      fail(true)
    }
  }, [])
  useEffect(() => {
    const poll = () => {
      if (document.visibilityState === 'visible') void refresh()
    }
    poll()
    const timer = setInterval(poll, 15000)
    document.addEventListener('visibilitychange', poll)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', poll)
    }
  }, [refresh])
  if (!info)
    return (
      <Box title="公开作者池" id="collection" icon={Network}>
        {offline ? (
          <Button size="sm" onClick={refresh}>
            重新连接
          </Button>
        ) : (
          <Busy />
        )}
      </Box>
    )
  const { plan, roster, ranking, lastHour, lastDay, recent, now } = info
  const cooling = !!plan.cooldown && plan.cooldown > now
  const timelinesPaused = (plan.timelineUntil ?? 0) > now
  const detailsPaused = (plan.detailsUntil ?? 0) > now
  const live = plan.enabled && !cooling && !timelinesPaused && !detailsPaused && !offline
  const lag = plan.enabled && (!plan.heartbeat || now - plan.heartbeat > 4 * 60000)
  const state = offline
    ? '连接中断'
    : !plan.enabled
      ? '已暂停'
      : cooling || (timelinesPaused && detailsPaused)
        ? '冷却中'
        : timelinesPaused || detailsPaused
          ? '部分运行'
          : lag
            ? '等待启动'
            : '运行中'
  const peak = Math.max(1, ...ranking.byHour)
  const strength = (ranking.posts * 100) / dailyTarget
  const time = (at: number) => md(at) + ' ' + clock(at)
  const stamp = plan.lastDrop
  const lagText = (ms: number) =>
    ms < 1000
      ? '—'
      : ms < 60000
        ? message('{0} 秒', Math.floor(ms / 1000))
        : message('{0} 分钟', (ms / 60000).toFixed(1))
  return (
    <Box
      id="collection"
      title="公开作者池"
      icon={Network}
      className="coverage-panel"
      sub="公开作者时间线与热门搜索合并后，按帖子编号去重。榜单每次入库都会更新。"
      extra={
        <div className="actions">
          <Tag tone={!live || lag ? 'warn' : 'good'}>{t(state)}</Tag>
          <Button size="sm" onClick={refresh} aria-label={t('刷新覆盖数据')} title={t('刷新覆盖数据')}>
            <RefreshCw />
          </Button>
          {w.me.owner && (
            <Button
              size="sm"
              busy={busy}
              onClick={() =>
                run(async () => {
                  const next = await request<Coverage>('coverage', { enabled: !plan.enabled })
                  set(next)
                })
              }
            >
              {plan.enabled ? <Pause /> : <Play />}
              {t(plan.enabled ? '暂停作者池' : '启动作者池')}
            </Button>
          )}
        </div>
      }
    >
      <div className="stack">
        <div className="coverage-head">
          <div className="coverage-kpi">
            <div className="muted small">{t('近 24 小时中文原创与引用')}</div>
            <A className="coverage-total" to="/rankings?window=24h">
              {integer(ranking.posts)}
              <ArrowUpRight size={19} />
            </A>
            <div className="small">
              {message('{0} 位作者 · {1} 条引用', integer(ranking.authors), integer(ranking.quotes))}
            </div>
            <div className="small muted">
              {message(
                'FxEmbed {0} 条 · 其他来源 {1} 条',
                integer(ranking.native),
                integer(ranking.posts - ranking.native),
              )}
            </div>
          </div>
          <div className="coverage-hist">
            <div className="between small muted">
              <span>{t('每小时发布量')}</span>
              <span>
                {t('截至')} {time(ranking.at)}
              </span>
            </div>
            <div
              className="coverage-bars"
              role="img"
              aria-label={t('每小时发布量') + ' ' + ranking.byHour.join(', ')}
            >
              {ranking.byHour.map((n, i) => {
                const start = ranking.at - (24 - i) * 3600000
                return (
                  <div key={i} title={time(start) + ' – ' + clock(start + 3600000) + ' · ' + integer(n)}>
                    <i style={{ height: n ? Math.max(3, (100 * n) / peak) + '%' : 0 }} />
                  </div>
                )
              })}
            </div>
            <div className="between small muted">
              <span>{clock(ranking.at - 86400000)}</span>
              <span>{clock(ranking.at - 43200000)}</span>
              <span>{clock(ranking.at)}</span>
            </div>
          </div>
        </div>
        <div className="coverage-progress stack-xs">
          <A className="link small" to="/rankings/accounts?window=24h&board=posts">
            {message(
              '账号榜含各语种原创和引用 {0} 条，其中外文 {1} 条。仅由热门搜索收录的帖子不计入账号榜。',
              integer(ranking.accountPosts),
              integer(ranking.foreign),
            )}
          </A>
          <div className="between small">
            <b>
              {t('数量对照')} · {strength.toFixed(1)}%
            </b>
            <span className="muted">
              {t('原站历史观测值')} {integer(dailyTarget)} · {t('仅比较数量，未核对集合重合率')}
            </span>
          </div>
          <div className="coverage-track">
            <i style={{ width: Math.min(100, strength) + '%' }} />
          </div>
        </div>
        <div className="coverage-numbers">
          {[
            ['过去一小时新增', lastHour.added],
            ['过去一小时复采', lastHour.changed + info.checks.measuredHour],
            ['已检查作者', roster.checked],
            ['待检查作者', roster.pending],
          ].map(([label, value]) => (
            <div key={label}>
              <small className="muted">{t(String(label))}</small>
              <strong>{integer(Number(value))}</strong>
            </div>
          ))}
        </div>
        {!cooling && timelinesPaused && (
          <p className="inset warn">
            {message('作者时间线暂停至 {0}。新帖、翻页和历史补录在恢复后继续。', time(plan.timelineUntil!))}
          </p>
        )}
        {!cooling && detailsPaused && (
          <p className="inset warn">
            {message('单帖回访暂停至 {0}。已核实的读数保留。', time(plan.detailsUntil!))}
          </p>
        )}
        {offline || (plan.warning && cooling) || error ? (
          <p className="inset warn">
            {t(error || (offline ? '服务连接中断' : plan.warning || ''))}
            {cooling && message(' · {0} 后检查', time(plan.cooldown!))}
          </p>
        ) : null}
        <div className="small muted">
          {message(
            '近 24 小时读取 {0} 条候选，新增 {1} 条、复采 {2} 条。',
            integer(lastDay.received),
            integer(lastDay.added),
            integer(lastDay.updated + info.checks.measured),
          )}{' '}
          {message('{0} 个账号有待处理的读取错误。', integer(roster.failed))}
        </div>
        <details>
          <summary className="link small">
            {t('查看覆盖变化')} · {message('{0} 条可计算实测增速', integer(ranking.measured))}
          </summary>
          <div className="stack-sm mt">
            {ranking.recentNative > 0 && (
              <p className="small muted">
                {message(
                  '近 6 小时发布的 {0} 条 FxEmbed 作品中，{1} 条在截止前 90 分钟内取得过浏览读数，占 {2}%。',
                  integer(ranking.recentNative),
                  integer(ranking.observed90m),
                  ((100 * ranking.observed90m) / ranking.recentNative).toFixed(1),
                )}
              </p>
            )}
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    {['队列', '已到期', '最长等待'].map((h) => (
                      <th key={h}>{t(h)}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {(
                    [
                      ['新帖检查', info.delay.authors, info.delay.authorLag],
                      ['旧页续读', info.delay.continuations, info.delay.pageLag],
                      ['原帖回访', info.checks.due, info.delay.checkLag],
                      ['深度补页', info.gapPages.due, info.gapPages.lag],
                    ] as const
                  ).map(([label, n, ms]) => (
                    <tr key={label}>
                      <td>{t(label)}</td>
                      <td>{integer(n)}</td>
                      <td>{lagText(ms)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="small muted">
              {t(
                '运行时约每 15 分钟记录一次最近 24 小时的榜单。两次浏览量观测相隔 40 至 90 分钟，才计入实测增速。到期数包含正在等待下一批检查的任务。',
              )}
            </p>
            {info.samples.length > 0 ? (
              <div className="table-scroll">
                <table>
                  <thead>
                    <tr>
                      {[
                        '数据截至',
                        '帖子',
                        '作者',
                        '时间线与原帖',
                        '实测增速',
                        '最新发帖',
                        '到期作者',
                        '到期原帖',
                      ].map((v) => (
                        <th key={v}>{t(v)}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {info.samples.map((s) => (
                      <tr key={s.observed}>
                        <td>{time(s.at)}</td>
                        <td>{integer(s.posts)}</td>
                        <td>{integer(s.authors)}</td>
                        <td>{integer(s.native)}</td>
                        <td>{integer(s.measured)}</td>
                        <td>{s.freshest ? time(s.freshest) : '—'}</td>
                        <td>{integer(s.pending)}</td>
                        <td>{integer(s.checksDue)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <small>{t('等待首批榜单记录')}</small>
            )}
          </div>
        </details>
        <details>
          <summary className="link small">{t('查看筛选和批次记录')}</summary>
          <div className="stack-sm mt">
            {plan.lastPause && (
              <p className="small muted">
                {message(
                  '最近一次服务暂停 · HTTP {0} · {1} 至 {2}',
                  plan.lastPause.code,
                  time(plan.lastPause.at),
                  time(plan.lastPause.until),
                )}
              </p>
            )}
            {info.issues.map((item) => (
              <p key={item.issue} className="small warn">
                {t(item.issue)} ·{' '}
                {message('{0} 位作者 · 最早 {1} 复查', integer(item.authors), time(item.next))}
              </p>
            ))}
            <p className="small muted">
              {message(
                '翻页时补录 {0} 条历史作品，历史队列补录 {1} 条。复用时间线更新了 {3} 条历史读数，均不计为榜单新增。{2} 位作者等待补齐基线。',
                integer(plan.historyAdded || 0),
                integer(info.historical.added),
                integer(info.historical.waiting),
                integer(plan.historyUpdated || 0),
              )}
            </p>
            <p className="small muted">
              {message(
                '单帖回访按帖龄和增速排期。已排期 {0} 条，当前到期 {1} 条。近 24 小时取得 {2} 个新快照，未取得 {3} 条。',
                integer(info.checks.planned),
                integer(info.checks.due),
                integer(info.checks.measured),
                integer(info.checks.failed),
              )}
            </p>
            {info.checks.pendingReferences > 0 && (
              <p className="small muted">
                {message(
                  '单帖队列中有 {0} 条检索链接待核对，其中 {1} 条此前未通过。核实时保留已有读数。',
                  integer(info.checks.pendingReferences),
                  integer(info.checks.retryReferences),
                )}
              </p>
            )}
            <p className="small muted">
              {message(
                '分页记录覆盖 {0} 位作者，{1} 位暂未翻到 24 小时边界，其中 {2} 位排队续读。到达时间边界或末页仍可能有遗漏。',
                integer(info.depth.checked),
                integer(info.depth.partial),
                integer(info.depth.pending),
              )}
            </p>
            {info.checks.reclassified > 0 && (
              <p className="small muted">
                {message(
                  '近 24 小时有 {0} 条作品核实为回复或转帖，已从滚动榜移出。历史观测和封榜记录保留。',
                  integer(info.checks.reclassified),
                )}
              </p>
            )}
            {info.checks.issues.length > 0 && (
              <p className="small muted">
                {t('近 24 小时已有分类的单帖失败记录')} ·{' '}
                {info.checks.issues.map((i) => t(i.reason) + ' ' + integer(i.n)).join(' · ')}
              </p>
            )}
            {info.gapPages.checked > 0 && (
              <p className="small muted">
                {message(
                  '已安排 {0} 位作者单独补页，{1} 位已覆盖时间窗。当前等待补页 {3} 位，其中 {2} 位等待重试。补页不改变新帖检查时间。',
                  integer(info.gapPages.checked),
                  integer(info.gapPages.complete),
                  integer(info.gapPages.failed),
                  integer(info.gapPages.pending),
                )}
              </p>
            )}
            {stamp && recent.length > 0 && (
              <div className="inset small">
                {message(
                  '最近一批排除 · {0} 条回复 · {1} 条转帖 · {2} 条其他作者的对话 · {3} 条超出时窗 · {4} 条语言不符 · {5} 条重复 · {6} 条校验失败',
                  stamp.replies,
                  stamp.reposts,
                  stamp.context,
                  stamp.outside,
                  stamp.language,
                  stamp.duplicate,
                  recent[0].rejected,
                )}
              </div>
            )}
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    {['完成时间', '成功作者', '请求', '原始记录', '合格', '新增', '复采', '原帖样例'].map(
                      (v) => (
                        <th key={v}>{t(v)}</th>
                      ),
                    )}
                  </tr>
                </thead>
                <tbody>
                  {recent.map((r) => (
                    <tr key={r.seq} title={r.issue}>
                      <td>{time(r.finished)}</td>
                      <td>
                        {r.success}/{r.attempted}
                      </td>
                      <td>{r.requests}</td>
                      <td>{r.received}</td>
                      <td>{r.eligible}</td>
                      <td>{r.added}</td>
                      <td>{r.updated}</td>
                      <td>
                        {r.sample.length ? (
                          <A className="link" to={'/insight/' + r.sample[0] + '?view=history'}>
                            {t('查看')}
                            <ChevronRight size={13} />
                          </A>
                        ) : (
                          '—'
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="small muted">
              {t('公开时间线与账号发现来源')}{' '}
              <a
                href="https://docs.fxembed.com/api/twitter/operations/2profilehandlestatuses/"
                className="link"
                target="_blank"
                rel="noreferrer"
              >
                FxEmbed
              </a>{' '}
              ·{' '}
              <a href="https://lanbuzhu.org/" className="link" target="_blank" rel="noreferrer">
                蓝不住 lanbuzhu.org
              </a>{' '}
              {t(
                '每小时优先复采近期活跃作者。公开引用、提及、已收录帖子和开放热榜提供新作者线索。仅查询公开资料，不使用 X 登录状态。',
              )}
              {plan.directoryAt
                ? message(
                    '最近目录更新 {0}，取得 {1} 位候选。',
                    time(plan.directoryAt),
                    plan.directoryCount || 0,
                  )
                : ''}
              {plan.directoryIssue}
            </p>
          </div>
        </details>
      </div>
    </Box>
  )
}
