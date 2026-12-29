import { useState, useEffect } from 'react'
import Papa from 'papaparse'
import { History, Clock, Download, ArrowUpRight, ChevronRight } from 'lucide-react'
import { A, clock, md, dateKey, t, request, integer, useApp, download } from '../core'
import { Box, Tag, Button, Modal, Busy } from './ui'
import { feedName } from '../collection'
import { channels, type CollectionRun, type Outcome } from '../../shared/collection'
const phase: Record<Outcome, string> = {
  running: '采集中',
  complete: '成功',
  partial: '部分成功',
  empty: '无新结果',
  failed: '失败',
  interrupted: '已中断',
}
export function OutcomeTag({ run }: { run?: CollectionRun }) {
  if (!run) return <span className="muted small">{t('待首次采集')}</span>
  return (
    <Tag
      tone={
        run.status === 'complete'
          ? 'good'
          : run.status === 'failed'
            ? 'bad'
            : run.status === 'running'
              ? ''
              : 'warn'
      }
    >
      {t(phase[run.status])}
    </Tag>
  )
}
export function at(time?: number) {
  return time ? (dateKey(time) === dateKey() ? '' : md(time) + ' ') + clock(time) : '—'
}
export function RunDetails({ item, close }: { item: CollectionRun; close: () => void }) {
  const { w } = useApp()
  const lookup = new Map(w.posts.map((p) => [p.id, p]))
  return (
    <Modal title={t('采集记录') + ' · ' + feedName(item)} close={close} wide>
      <div className="stack">
        <div className="between">
          <span className="small muted">
            {at(item.started)} → {at(item.finished)} ·{' '}
            {item.reason === 'auto' ? t('后台自动') : t('手动触发')}
          </span>
          <OutcomeTag run={item} />
        </div>
        <p className="inset">{item.detail || t('正在等待公开检索回执…')}</p>
        <div className="actions small">
          <Tag>新增 {item.added} 条</Tag>
          <Tag>复采 {item.updated} 条</Tag>
          <Tag>账号快照 {item.profiles} 个</Tag>
          <Tag tone="plain">过滤 {item.rejected} 条</Tag>
          <Tag tone="plain">X Search {item.calls} 次</Tag>
        </div>
        {item.kind !== 'profile' && (
          <p className="small muted">
            发布时间范围 {md(item.from)} {clock(item.from)} – {md(item.to)} {clock(item.to)}（北京时间）
          </p>
        )}
        {item.handles.length > 0 && (
          <div className="actions small">
            {item.handles.map((h) => (
              <A to={'/u/' + h} key={h} className="link" onClick={close}>
                @{h}
              </A>
            ))}
          </div>
        )}
        {item.evidence && item.evidence.length > 0 && (
          <div className="actions small">
            {item.evidence.map((url) => (
              <a className="link" key={url} target="_blank" rel="noreferrer" href={url}>
                @{new URL(url).pathname.split('/')[1]} 原帖 <ArrowUpRight aria-hidden="true" size={15} />
              </a>
            ))}
          </div>
        )}
        <div>
          {item.postIds.map((id) => {
            const post = lookup.get(id)
            if (!post) return null
            const sample = post.history.findLast(
              (x) => (item.kind === 'patterns' || x.at >= item.started) && x.at <= item.finished!,
            )
            return (
              <div className="list-row stack-xs" key={id}>
                <div className="between">
                  <span className="muted small">
                    @{post.handle} · {md(post.at)} {clock(post.at)}
                  </span>
                  <b>{integer(sample?.views)} 浏览</b>
                </div>
                <p className="clamp">{post.title || post.text}</p>
                <div className="actions small">
                  <a target="_blank" rel="noreferrer" className="link" href={post.url}>
                    原帖 <ArrowUpRight size={13} />
                  </a>
                  <A to={'/insight/' + post.id + '?view=history'} onClick={close} className="link">
                    {t('查看数据')}
                  </A>
                </div>
              </div>
            )
          })}
        </div>
      </div>
    </Modal>
  )
}

export function CollectionHistory({
  recent,
  show,
}: {
  recent: CollectionRun[]
  show: (r: CollectionRun) => void
}) {
  const [expanded, toggle] = useState(false),
    [all, record] = useState<CollectionRun[]>()
  const [kind, filter] = useState(''),
    [result, select] = useState(''),
    [query, search] = useState('')
  const [page, more] = useState(20),
    [fault, failed] = useState(false)
  const latest = recent[0]?.id
  useEffect(() => {
    if (!expanded) return
    let active = true
    void request<CollectionRun[]>('collection/history')
      .then((rows) => {
        if (active) {
          record(rows)
          failed(false)
        }
      })
      .catch(() => {
        if (active) failed(true)
      })
    return () => {
      active = false
    }
  }, [expanded, latest])
  const text = query.replace(/^@/, '').trim().toLowerCase()
  const data = expanded ? all || [] : recent
  const rows = expanded
    ? data.filter(
        (r) =>
          (!kind || r.kind === kind) &&
          (!result ||
            r.status === result ||
            (result === 'issue' && !['complete', 'running'].includes(r.status))) &&
          (!text ||
            [r.target, r.detail, ...r.handles, ...r.postIds].some((s) => s.toLowerCase().includes(text))),
      )
    : data
  const subset = rows.slice(0, expanded ? page : 5)
  function exportRows() {
    const table = rows.map((r) => ({
      日期: dateKey(r.started),
      开始: clock(r.started),
      结束: r.finished ? clock(r.finished) : '',
      来源: channels[r.kind].name,
      方式: r.reason === 'auto' ? '后台' : '手动',
      目标: r.kind === 'lookup' ? '自定义查询' : r.target,
      状态: phase[r.status],
      新增: r.added,
      复采: r.updated,
      账号: r.profiles,
      过滤: r.rejected,
      公开搜索回执: r.calls,
      帖子编号: r.postIds.join(' '),
      批次: r.id,
    }))
    const csv = Papa.unparse(table, { escapeFormulae: true })
    download(
      new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8' }),
      'collection-' + dateKey() + '.csv',
    )
  }
  return (
    <Box
      title="采集记录"
      icon={History}
      id="history"
      flat
      extra={
        <button className="link small" onClick={() => toggle(!expanded)}>
          {t(expanded ? '收起' : '查看近 24 小时')}
        </button>
      }
    >
      {expanded && (
        <div className="stack-sm box-pad">
          <div className="actions">
            <select
              className="fit"
              aria-label={t('筛选来源')}
              value={kind}
              onChange={(e) => {
                filter(e.target.value)
                more(20)
              }}
            >
              <option value="">{t('全部来源')}</option>
              {Object.entries(channels).map(([key, c]) => (
                <option key={key} value={key}>
                  {t(c.name)}
                </option>
              ))}
            </select>
            <select
              className="fit"
              aria-label={t('筛选状态')}
              value={result}
              onChange={(e) => {
                select(e.target.value)
                more(20)
              }}
            >
              <option value="">{t('全部状态')}</option>
              <option value="issue">{t('需检查')}</option>
              {Object.entries(phase)
                .filter(([key]) => key !== 'running')
                .map(([key, name]) => (
                  <option value={key} key={key}>
                    {t(name)}
                  </option>
                ))}
            </select>
            <input
              type="search"
              className="grow"
              placeholder={t('账号、帖子编号或原因')}
              value={query}
              onChange={(e) => {
                search(e.target.value)
                more(20)
              }}
            />
            <Button size="sm" disabled={!rows.length} onClick={exportRows}>
              <Download />
              {t('导出记录')}
            </Button>
          </div>
          {fault ? (
            <p className="bad">暂时无法读取完整记录，请稍后重试。</p>
          ) : !all ? (
            <Busy />
          ) : (
            <span className="small muted">
              近 24 小时 · {rows.length} 批 · 其中后台执行 {rows.filter((r) => r.reason === 'auto').length}{' '}
              批 · 新增 {rows.reduce((n, r) => n + r.added, 0)} 条
            </span>
          )}
        </div>
      )}
      {subset.map((r) => (
        <button className="list-row full between left" onClick={() => show(r)} key={r.id}>
          <span className="line wrap">
            <Clock size={14} />
            <span className="small muted">
              {at(r.finished)} · {t(r.reason === 'auto' ? '后台' : '手动')}
            </span>
            <b>{feedName(r)}</b>
            <OutcomeTag run={r} />
          </span>
          <span className="line small muted">
            {r.kind === 'patterns'
              ? (r.patterns || 0) + ' 组写法'
              : r.kind === 'reports'
                ? (r.candidates || 0) + ' 条新候选'
                : r.added + ' 条新增 · ' + r.updated + ' 条复采 · ' + r.profiles + ' 位账号'}
            <ChevronRight size={14} />
          </span>
        </button>
      ))}
      {expanded && rows.length > page && (
        <div className="box-pad">
          <Button onClick={() => more(page + 20)}>再看 20 批</Button>
        </div>
      )}
      {!expanded && !recent.length && (
        <p className="empty">首次运行后，这里将显示每批的状态、原帖和统计。</p>
      )}
    </Box>
  )
}
