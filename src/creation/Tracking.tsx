import { useState, useMemo } from 'react'
import { attributed } from '../../shared/attribution'
import { ArrowRight, Activity, ArrowUpRight, FileSpreadsheet } from 'lucide-react'
import { useApp, useQuery, t, fmt, useJob, A } from '../core'
import { Box, Button, Tag, Meter } from '../components/ui'
import { dateKey, type Post, type Draft } from '../../shared/types'
import { authorOf } from '../../shared/creator'
import {
  conversionFields,
  mine,
  coverage,
  measurementGap,
  matchDrafts,
  publicationIds,
  type ResultKey,
} from '../../shared/tracking'
import { windows, reading } from '../../shared/feedback'

export function Results({ post }: { post: Post }) {
  const { w, act } = useApp()
  const item = w.results?.[post.id]
  const linked = attributed(w, post.id)
  if (!item && !linked.readers) return null
  return (
    <div className="inset stack-xs">
      {linked.readers > 0 && (
        <small>
          {t('互动归因')} · {t('确认咨询或成交')} {linked.readers} · {t('成交读者')} {linked.customers} ·{' '}
          {t('单列去重人数，不叠加总量')}
        </small>
      )}
      {item && (
        <>
          <div className="between">
            <b>
              {t('个人分析')} · {dateKey(item.at)} {t('导入')}
            </b>
            <button
              className="link small"
              onClick={() =>
                window.confirm(t('移除这篇作品的个人分析数据？')) &&
                act('results-remove', { id: post.id }, '已移除')
              }
            >
              {t('移除')}
            </button>
          </div>
          <div className="line wrap">
            {(Object.keys(conversionFields) as ResultKey[]).map(
              (k) =>
                item[k] != null && (
                  <span key={k}>
                    {t(conversionFields[k])} <b>{fmt(item[k]!)}</b>
                  </span>
                ),
            )}
          </div>
        </>
      )}
    </div>
  )
}
function Candidate({ p, open }: { p: Post; open: (id: string) => void }) {
  const { w, act } = useApp()
  const matches = useMemo(() => matchDrafts(p, w.drafts).slice(0, 3), [p, w.drafts])
  const { busy, run } = useJob()
  const register = (d?: Draft) =>
    run(async () => {
      const result = d
        ? await act<Draft>('draft', { id: d.id, expected: d.updated, url: p.url }, '已关联作品')
        : await act<Draft>('discovered', { id: p.id }, '已登记作品')
      if (result) open(result.id)
    })
  return (
    <div className="growth-row stack-sm">
      <div className="between">
        <a className="link" href={p.url} target="_blank" rel="noreferrer">
          {dateKey(p.at)} · {p.text.slice(0, 72) || p.id} <ArrowUpRight size={13} />
        </a>
        <Button busy={busy} size="sm" onClick={() => register()}>
          独立登记
        </Button>
      </div>
      <div className="line wrap small">
        {windows.map((v) => {
          const s = reading(p, v, Date.now())
          return (
            <span key={v.hours}>
              {t(v.label)} · {s ? fmt(s.views) : t(measurementGap(p, v, Date.now(), w.tracking))}
            </span>
          )
        })}
      </div>
      {matches.map(({ d, score, exact }) => (
        <div className="inset between" key={d.id}>
          <div className="grow stack-xs">
            <div className="line wrap">
              <Tag tone={exact ? 'good' : ''}>
                {exact ? t('正文一致') : t('措辞重合') + ' ' + score + '%'}
              </Tag>{' '}
              {t(d.mode)} {d.brief?.topic} {d.selected && t('已选用')}
            </div>
            <span className="small">{d.text.slice(0, 120)}</span>
          </div>
          <Button busy={busy} size="sm" onClick={() => register(d)}>
            确认关联
          </Button>
        </div>
      ))}
      <Results post={p} />
    </div>
  )
}
export function TrackingPanel() {
  const { w, act } = useApp()
  const [, patch] = useQuery()
  const [days, change] = useState(7)
  const [limit, more] = useState(5)
  const [filter, query] = useState('')
  const now = Date.now()
  const posts = mine(w, now, days)
  const seen = new Set(w.drafts.flatMap(publicationIds))
  const available = posts.filter((p) => !seen.has(p.id) && !p.unavailableAt)
  const results = available.filter((p) =>
    (p.text + ' ' + p.id).toLowerCase().includes(filter.trim().toLowerCase()),
  )
  const saved = posts.filter((p) => w.results?.[p.id])
  const [csv, edit] = useState('')
  const { busy, error, run } = useJob()
  const author = authorOf(w)
  if (!author)
    return (
      <Box title="本人作品追踪">
        <A to="/studio?tab=voice" className="link">
          {t('关联公开账号，查看已收录的作品')} <ArrowRight aria-hidden="true" size={15} />
        </A>
      </Box>
    )
  return (
    <Box
      title="本人作品追踪"
      icon={Activity}
      sub={'@' + author + ' · ' + posts.length + ' ' + t('篇原创及引用，按发布时间统计')}
      extra={
        <select
          aria-label={t('追踪周期')}
          value={days}
          onChange={(e) => {
            change(+e.target.value)
            more(5)
          }}
        >
          {[7, 30, 90].map((d) => (
            <option key={d} value={d}>
              {t('近')} {d} {t('天')}
            </option>
          ))}
        </select>
      }
    >
      <div className="stack">
        <div className="growth-metrics">
          {coverage(posts, now).map((c) => (
            <div key={c.window.hours} className="stack-xs">
              <span className="small muted">
                {t(c.window.label)} · {t('已测 / 已到期')}
              </span>
              <b>
                {c.measured} / {c.due}
              </b>
              <Meter value={c.measured} max={c.due || 1} />
              <small className="muted">
                {t('收藏和回复均可比较')} {c.usable}
              </small>
            </div>
          ))}
        </div>
        {(w.me.browserOnly || (!w.me.owner && !w.prefs.autoRefresh)) && (
          <label className="line small">
            <input
              type="checkbox"
              checked={!!w.prefs.trackWorks}
              onChange={(e) => act('prefs', { trackWorks: e.target.checked }, '已更新追踪设置')}
            />
            {t('公开采集开启时，主动跟踪此账号的公开时间线。收录的公开帖子对本机其他工作区可见。')}
          </label>
        )}
        <details className="growth-expand">
          <summary>
            {t('未关联的作品')} · {available.length}
          </summary>
          <div className="stack-sm">
            <p className="muted small">
              {t('比较首段与草稿，确认后沿用原选题和版本。直接在 X 发布的作品可独立登记。')}
            </p>
            <input
              type="search"
              placeholder={t('搜索正文或帖子编号')}
              value={filter}
              onChange={(e) => {
                query(e.target.value)
                more(5)
              }}
            />
            {results.slice(0, limit).map((p) => (
              <Candidate key={p.id} p={p} open={(id) => patch({ draft: id, goal: null })} />
            ))}
            {!results.length && <p className="muted">{t('这个范围内没有未关联作品。')}</p>}
            {results.length > limit && <Button onClick={() => more(limit + 10)}>显示更多</Button>}
          </div>
        </details>
        <details className="growth-expand">
          <summary>
            <FileSpreadsheet size={15} /> {t('导入 X 个人分析')} · {saved.length}
          </summary>
          <div className="stack-sm">
            <small className="muted">
              {t(
                '先收录本人作品，再导入按帖汇总的 CSV。仅存于当前工作区，空白保留原值。累计数据单独展示，不回填历史窗口。',
              )}
            </small>
            <input
              type="file"
              accept=".csv,text/csv"
              aria-label={t('个人分析表格')}
              onChange={(e) => {
                const f = e.target.files?.[0]
                if (f)
                  void run(async () => {
                    if (f.size > 8000000) throw Error('请将文件缩小至 8 MB 以内')
                    edit(await f.text())
                  })
                e.target.value = ''
              }}
            />
            <textarea
              rows={3}
              value={csv}
              onChange={(e) => edit(e.target.value)}
              placeholder={
                'Post ID,Impressions,Profile visits,URL clicks,New follows,Engagements,咨询,成交\n' +
                (posts[0]?.id || '帖子编号') +
                ',1000,30,12,5,48,2,1'
              }
            />
            <div className="line wrap">
              <Button
                busy={busy}
                disabled={!csv.trim()}
                onClick={() =>
                  run(async () => {
                    if (await act('results-import', { csv }, '已导入个人分析')) edit('')
                  })
                }
              >
                导入个人指标
              </Button>
              {error && <small>{error}</small>}
            </div>
            {saved.length > 0 && (
              <div className="inset stack-xs">
                <b>
                  {t('本周期累计')} · {saved.length} {t('篇')}
                </b>
                <div className="line wrap small">
                  {(Object.keys(conversionFields) as ResultKey[]).map((k) => {
                    const values = saved
                      .map((p) => w.results?.[p.id]?.[k])
                      .filter((n): n is number => n != null)
                    return values.length ? (
                      <span key={k}>
                        {t(conversionFields[k])} {fmt(values.reduce((a, b) => a + b, 0))} · {values.length}{' '}
                        {t('篇')}
                      </span>
                    ) : null
                  })}
                </div>
              </div>
            )}
          </div>
        </details>
      </div>
    </Box>
  )
}
export function ThreadReport({ draft: d }: { draft: Draft }) {
  const { w, act } = useApp()
  const ids = publicationIds(d)
  const author = d.publication?.handle || d.url?.split('/')[3]
  const [text, set] = useState(
    ids
      .slice(1)
      .map((id) => 'https://x.com/' + author + '/status/' + id)
      .join('\n'),
  )
  if (!d.publication) return null
  return (
    <details className="growth-expand" open={ids.length > 1 || !!(d.parts && d.parts.length > 1)}>
      <summary>
        {t('串推分段表现')} · {ids.length}
      </summary>
      {ids.map((id, i) => {
        const p = w.posts.find((p) => p.id === id && p.handle.toLowerCase() === author?.toLowerCase())
        const s = p && reading(p, windows[2], Date.now())
        return (
          <div className="between growth-row small" key={id}>
            <a
              className="link"
              href={'https://x.com/' + author + '/status/' + id}
              target="_blank"
              rel="noreferrer"
            >
              #{i + 1} · {p?.text.slice(0, 32) || id} <ArrowUpRight aria-hidden="true" size={15} />
            </a>
            {p ? (
              <span>
                {t('当前曝光')} {fmt(p.views)} · {t('回复')} {fmt(p.replies)} · {t('收藏')}{' '}
                {fmt(p.bookmarks)} · {t('24 小时曝光')} {s ? fmt(s.views) : '—'}
              </span>
            ) : (
              t('等待收录')
            )}
          </div>
        )
      })}
      <label className="field">
        {t('首条之后的原帖链接，按顺序每行一条')}
        <textarea rows={2} value={text} onChange={(e) => set(e.target.value)} />
      </label>
      <Button
        size="sm"
        onClick={() =>
          act(
            'draft',
            { id: d.id, expected: d.updated, sections: text.split(/\s+/).filter(Boolean) },
            '已保存分段链接',
          )
        }
      >
        保存分段链接
      </Button>
    </details>
  )
}
