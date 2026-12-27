import { RankingPool } from './RankingPool'
import { useEffect, useState, useCallback } from 'react'
import { Network, Pause, Play, RefreshCw, ChevronRight, ArrowUpRight } from 'lucide-react'
import { A, integer, md, clock, request, useApp, useJob, t, message } from '../core'
import { Select, Tag, Box, Button, Busy, Modal } from './ui'
import type { Coverage, LeaderSnapshot } from '../../shared/coverage'
import { useCollection } from '../collection'
import './coverage.css'

const variants = {
  strict: '跟踪池与热搜',
  indexed: '本地增强榜',
  roster: '只调整作者证据',
  text: '只增加本地检索',
  clock: '只调整复采时间',
  likes: '千赞对照',
  withoutDirectory: '只用原跟踪池与搜索',
  latest: '加目录并使用最新读数',
  expanded: '扩展库',
}
export function CoveragePanel() {
  const { status, refresh: refreshStatus } = useCollection()
  const enabled = status?.publicFeed
  const configured = status?.publicConfigured
  const { w } = useApp(),
    [info, set] = useState<Coverage>(),
    [offline, fail] = useState(false)
  const [record, openRecord] = useState<LeaderSnapshot>()
  const [comparison, choose] = useState<keyof typeof variants>('likes')
  const control = record?.comparisons?.[comparison]
  const matches = record?.top.slice(0, 20).map((p) => control?.ids.indexOf(p.id) ?? -1) ?? []
  const overlap = matches.filter((n) => n >= 0 && n < 20).length
  const exact = matches.filter((n, i) => n === i).length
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
  }, [refresh, enabled])
  if (!info)
    return (
      <Box title="公开作者池" id="public-feed" icon={Network}>
        {offline ? (
          <Button size="sm" onClick={refresh}>
            重新连接
          </Button>
        ) : (
          <Busy />
        )}
      </Box>
    )
  const { plan, roster, selected: ranking, lastHour, lastDay, recent, now } = info
  const cooling = !!plan.cooldown && plan.cooldown > now
  const timelinesPaused = (plan.timelineUntil ?? 0) > now
  const detailsPaused = (plan.detailsUntil ?? 0) > now
  const live = enabled && !cooling && !timelinesPaused && !detailsPaused && !offline
  const lag = enabled && (!plan.heartbeat || now - plan.heartbeat > 4 * 60000)
  const state = offline
    ? '连接中断'
    : !enabled
      ? '已暂停'
      : cooling || (timelinesPaused && detailsPaused)
        ? '冷却中'
        : timelinesPaused || detailsPaused
          ? '部分运行'
          : lag
            ? '等待启动'
            : '运行中'
  const peak = Math.max(1, ...ranking.byHour)
  const strength = info.ranking.posts ? (ranking.posts * 100) / info.ranking.posts : 0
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
      id="public-feed"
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
              disabled={!status?.masterEnabled}
              onClick={() =>
                run(async () => {
                  const next = await request<Coverage>('coverage', { enabled: !configured })
                  set(next)
                  await refreshStatus()
                })
              }
            >
              {configured ? <Pause /> : <Play />}
              {t(!status?.masterEnabled ? '总开关已关闭' : configured ? '暂停作者池' : '启动作者池')}
            </Button>
          )}
        </div>
      }
    >
      <div className="stack">
        <div className="coverage-head">
          <div className="coverage-kpi">
            <div className="muted small">{t('默认榜 · 近 24 小时中文原创与引用')}</div>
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
          <A className="link small" to="/rankings/accounts?window=24h&board=posts&scope=all">
            {message(
              '账号榜含各语种原创和引用 {0} 条，其中外文 {1} 条。仅由热门搜索收录的帖子不计入账号榜。',
              integer(ranking.accountPosts),
              integer(ranking.foreign),
            )}
          </A>
          <div className="between small">
            <b>
              {message(
                '跟踪作品 {0} 条 · 池外热门 {1} 条',
                integer(ranking.posts - ranking.hotOnly),
                integer(ranking.hotOnly),
              )}
            </b>
            <A className="link" to="/rankings?window=24h&scope=expanded">
              {message('扩展库 {0} 条 · 默认榜占 {1}%', integer(info.ranking.posts), strength.toFixed(1))}
            </A>
          </div>
          <div className="coverage-track">
            <i style={{ width: Math.min(100, strength) + '%' }} />
          </div>
        </div>
        {w.me.owner && <RankingPool />}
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
            <div className="table-scroll" tabIndex={0}>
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
                      ['首次检查', roster.pending, info.firstVisits.oldest],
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
              {message(
                '过去一小时首次检查 {0} 位作者，成功 {1} 位。',
                integer(info.firstVisits.attempted),
                integer(info.firstVisits.success),
              )}
              {t(
                '运行时约每 15 分钟记录一次最近 24 小时的榜单。两次浏览量观测相隔 40 至 90 分钟，才计入实测增速。到期数包含正在等待下一批检查的任务。',
              )}
            </p>
            <p className="small muted">
              {message(
                '到期的单帖任务中，{0} 条按小时复查，{1} 条已逾期 15 分钟以上。',
                integer(info.checks.urgent),
                integer(info.checks.overdue),
              )}
              {info.checks.consolidated > 0 &&
                message(
                  '最近一小时有 {0} 条池外低互动作品在本次读取成功后，改随作者页更新。',
                  integer(info.checks.consolidated),
                )}
              {info.checks.grouped.requests > 0 &&
                message(
                  '过去一小时用 {0} 次作者页请求复查 {1} 条，核实 {2} 条，请求失败 {3} 次。未核实的仍保留原任务。',
                  integer(info.checks.grouped.requests),
                  integer(info.checks.grouped.targets),
                  integer(info.checks.grouped.confirmed),
                  integer(info.checks.grouped.failed),
                )}
            </p>
            {info.samples.length > 0 ? (
              <div className="table-scroll" tabIndex={0}>
                <table>
                  <thead>
                    <tr>
                      {[
                        '数据截至',
                        '当期公开榜',
                        '扩展库',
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
                        <td>
                          {s.selected == null ? (
                            '—'
                          ) : (
                            <button
                              className="link"
                              disabled={busy}
                              onClick={() =>
                                run(async () =>
                                  openRecord(await request<LeaderSnapshot>('coverage/ranks/' + s.observed)),
                                )
                              }
                            >
                              {integer(s.selected)} · {t('查看')}
                            </button>
                          )}
                        </td>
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
        {record && (
          <Modal
            title={t('曝光榜历史前百') + ' · ' + time(record.at)}
            close={() => openRecord(undefined)}
            wide
          >
            <p className="muted small">
              {record.method === 'public-index' && <>{t('本地增强榜')} · </>}
              {t('按当期真实读数封存，点开作品可对照当前数据。')}
            </p>
            {control && (
              <div className="stack-sm">
                <div className="actions">
                  <label>
                    {t('同一时刻的本地对照榜')}{' '}
                    <Select
                      value={comparison}
                      onChange={(e) => choose(e.target.value as keyof typeof variants)}
                    >
                      {Object.entries(variants)
                        .filter(
                          ([k]) =>
                            Object.hasOwn(record.comparisons, k) &&
                            k !== (record.method === 'public-index' ? 'indexed' : 'strict'),
                        )
                        .map(([k, v]) => (
                          <option key={k} value={k}>
                            {t(v)}
                          </option>
                        ))}
                    </Select>
                  </label>
                  <small>
                    {message(
                      '对照榜共 {0} 条 · 前 20 重合 {1} 条 · 同位 {2} 条',
                      integer(control.total),
                      String(overlap),
                      String(exact),
                    )}
                  </small>
                </div>
                <small className="muted">
                  {t('仅比较本机的不同筛选规则。对照名次为空表示未进对照榜前百。')}
                </small>
              </div>
            )}
            <div className="table-scroll" tabIndex={0}>
              <table>
                <thead>
                  <tr>
                    {[
                      '名次',
                      ...(control ? ['对照名次'] : []),
                      '作者',
                      '曝光数',
                      '观测时间',
                      '入榜依据',
                      '来源',
                    ].map((k) => (
                      <th key={k}>{t(k)}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {record.top.map((r, i) => (
                    <tr key={r.id}>
                      <td>{i + 1}</td>
                      {control && <td>{control.ids.indexOf(r.id) + 1 || '—'}</td>}
                      <td>
                        <A to={'/insight/' + r.id}>@{r.handle}</A>
                      </td>
                      <td>{r.views == null ? '—' : integer(r.views)}</td>
                      <td>{time(r.observed)}</td>
                      <td>
                        {t(
                          {
                            tracked: '跟踪池',
                            directory: '目录佐证',
                            index: '本地检索候选',
                            search: '热门检索',
                            likes: '千赞补充',
                            expanded: '扩展库',
                          }[r.entry],
                        )}
                      </td>
                      <td>{r.source}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Modal>
        )}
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
            <div className="table-scroll" tabIndex={0}>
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
              {plan.reviewAt &&
                message(
                  ' · 补查 {0} 位作者，目录确认 {1} 位',
                  integer(plan.reviewed ?? 0),
                  integer(plan.verified ?? 0),
                )}
              {plan.reviewIssue}
              {plan.indexedAt && (
                <>
                  <br />
                  {message(
                    '本地检索 {0} · 候选 {1} 条 · 分词门槛 {2} · 命中 {3} 条',
                    time(plan.indexedAt),
                    integer(plan.indexedCount ?? 0),
                    integer(plan.indexedThreshold ?? 0),
                    integer(plan.indexedHits ?? 0),
                  )}
                </>
              )}
            </p>
          </div>
        </details>
      </div>
    </Box>
  )
}
