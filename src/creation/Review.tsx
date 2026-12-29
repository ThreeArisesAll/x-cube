import { useCollection } from '../collection'
import { TrackingPanel, ThreadReport, Results } from './Tracking'
import { measurementGap } from '../../shared/tracking'
import { ReadPublication } from './ReadPublication'
import { useMemo, useState } from 'react'
import { ArrowRight, ArrowUpRight, ChartNoAxesCombined, NotebookPen, RefreshCw } from 'lucide-react'
import { performanceReview, nextExperiment, scorecard } from '../../shared/feedback'
import { authorOf, goalFor, goals } from '../../shared/creator'
import { imageUrl } from './MediaShelf'
import { draftName } from './draftLinks'
import { clock, integer, fmt, useApp, useQuery, A, t, request, useJob } from '../core'
import { dateKey, type Draft } from '../../shared/types'
import { Box, Button, Tag, Segments } from '../components/ui'
import { Diff } from '../components/Diff'
const stamp = (at: number) => dateKey(at) + ' ' + clock(at)
const fixed = (n: number) => Number(n.toFixed(2)).toLocaleString()

function SingleReview({ d, rows, choose }: { d: Draft; rows: Draft[]; choose: (id: string) => void }) {
  const { w, reload, toast } = useApp()
  const { post, goal, milestones } = scorecard(d, w.posts, Date.now())
  const image = d.parts?.[0]?.images[0]
  const [metric, pick] = useState(goal)
  const point = scorecard(
    { ...d, brief: { ...d.brief, goal: metric } },
    w.posts,
    Date.now(),
  ).milestones.find((r) => r.window.hours === 24)
  const actual = metric === 'leads' ? d.review?.leads : point?.actual
  const median = point?.comparison?.median
  const maximum = Math.max(1, actual || 0, median || 0)
  const peak = Math.max(1, ...milestones.map((m) => m.sample?.views || 0))
  const [note, change] = useState(d.review?.note || '')
  const [lesson, learn] = useState(d.review?.lesson || '')
  const [leads, count] = useState(d.review?.leads?.toString() || '')
  const { busy, error, run } = useJob()
  const status = w.followup?.checks[d.id]
  const save = (remove = false) =>
    run(async () => {
      await request('action/draft', {
        id: d.id,
        expected: d.updated,
        review: remove ? null : { note, lesson, leads: leads === '' ? undefined : Number(leads) },
      })
      await reload()
      toast(remove ? '已移除复盘记录' : '复盘已保存')
    })
  return (
    <>
      <div className="review-grid">
        <section className="porcelain paper-body stack">
          <div className="between">
            <select value={d.id} aria-label={t('已登记作品')} onChange={(e) => choose(e.target.value)}>
              {rows.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.review ? '✓ ' : ''}
                  {draftName(item)}
                </option>
              ))}
            </select>
            <Tag tone="good">
              {t('已发布')}
              {post ? ' · ' + dateKey(post.at) : ''}
            </Tag>
          </div>
          <div className="line gap16 review-post">
            {image && <img alt={t('配图')} src={imageUrl(image)} />}
            <div className="grow stack-xs">
              <h2>{draftName(d)}</h2>
              <span className="small muted">
                {t(goals[goal])} · @{d.publication?.handle || d.url?.split('/')[3]}
              </span>
            </div>
          </div>
          <div className="review-totals">
            {(
              [
                ['当前曝光', post?.views],
                ['收藏', post?.bookmarks],
                ['回复', post?.replies],
                ['喜欢', post?.likes],
              ] as const
            ).map(([label, value]) => (
              <div key={label}>
                <strong>{integer(value)}</strong>
                <small className="muted">{t(label)}</small>
              </div>
            ))}
          </div>
          <hr />
          <div className="between">
            <h3>{t('发布后曝光')}</h3>
            <small className="muted">{t('取最接近观察窗口的读数')}</small>
          </div>
          <div className="window-chart">
            {milestones.map(({ window: win, sample, pending }) => (
              <div key={win.hours}>
                <b>{integer(sample?.views)}</b>
                <i
                  data-empty={!sample}
                  style={{ height: sample ? Math.max(0, (sample.views / peak) * 135) : 4 }}
                />
                <small title={sample ? stamp(sample.at) : t(pending ? '等待观测' : '窗口内缺测')}>
                  {t(win.label)}
                </small>
              </div>
            ))}
          </div>
          <p className="muted small">
            {t('缺测留空')} · {t('串推按首条计算。')}
          </p>
        </section>
        <aside className="frost paper-body stack">
          <div className="between">
            <h2>{t(metric === 'leads' ? '实际咨询' : '同一时段对照')}</h2>
            <Segments<typeof goal> items={goals} value={metric} onChange={pick} />
          </div>
          <p className="muted">
            {t(metric === 'leads' ? '仅统计手工登记的咨询。' : '发布后 24 小时')}{' '}
            {metric !== 'leads' && ' · ' + t(goals[metric]) + ' / ' + t('千次曝光')}
          </p>
          <div className="stack-sm">
            <div className="between">
              <span>{t('这篇作品')}</span>
              <strong>{actual == null ? '—' : fixed(actual)}</strong>
            </div>
            <div className="review-meter">
              <i style={{ width: ((actual || 0) * 100) / maximum + '%' }} />
            </div>
          </div>
          {metric !== 'leads' && (
            <div className="stack-sm">
              <div className="between">
                <span>{t('相近作品中位数')}</span>
                <strong>{median == null ? '—' : fixed(median)}</strong>
              </div>
              <div className="review-meter prior">
                <i style={{ width: ((median || 0) * 100) / maximum + '%' }} />
              </div>
              <p className="small muted">
                {t('此前 90 天')} · {t(point?.comparison?.sameTopic ? '同题' : '同形式')} ·{' '}
                {point?.comparison?.n ?? 0} {t('条')}
                {median == null ? ' · ' + t('样本不足') : ''}
              </p>
            </div>
          )}
          <hr />
          <h3>{t('下次可以试试')}</h3>
          <p className="pre">{d.review?.lesson || t('结合实际反馈，哪些假设得到支持？哪些还要再试？')}</p>
          <div className="actions">
            {d.review?.lesson && (
              <A
                className="btn primary"
                to={'/studio?goal=' + goal + '&start=review'}
                state={{ experiment: d.review.lesson }}
              >
                {t('用这条建议起草')}
              </A>
            )}
            <a className={'btn ' + (d.review?.lesson ? 'light' : 'primary')} href="#review-notes">
              {t(d.review ? '编辑复盘' : '写复盘')}
            </a>
          </div>
        </aside>
      </div>
      <Box
        title={d.brief?.topic || d.text.slice(0, 45)}
        icon={NotebookPen}
        extra={
          <A className="link" to={'/drafts?draft=' + d.id}>
            打开稿件
          </A>
        }
      >
        <div className="stack">
          <div className="line wrap">
            <Tag>{goals[goal]}</Tag>
            {d.review && (
              <>
                <Tag tone="good">已复盘</Tag>
                <A className="link small" to={'/studio?tab=knowledge&entry=review:' + d.id}>
                  查看复盘知识
                </A>
              </>
            )}
            {d.citations?.map((r, n) => (
              <A
                key={r.id}
                className="link small"
                to={'/studio?tab=knowledge&entry=' + encodeURIComponent(r.id) + '&v=' + r.version}
              >
                {t('知识引用')} {n + 1} · v{r.version}
              </A>
            ))}
            <a className="link" href={d.url} target="_blank" rel="noreferrer">
              @{d.url?.split('/')[3]} <ArrowUpRight aria-hidden="true" size={15} />
            </a>
            <span className="small muted">
              {post ? stamp(post.at) + ' · ' + post.source : t('等待同作者同编号的公开读数')}
            </span>
          </div>
          <div className="between">
            {post && (
              <div className="stack-xs">
                <small className="muted">
                  {t('最近收录')} · {stamp(post.fetched)}
                </small>
                <span>
                  {fmt(post.views)} {t('曝光')} · {fmt(post.likes)} {t('赞')} · {fmt(post.bookmarks)}{' '}
                  {t('收藏')} · {fmt(post.replies)} {t('回复')}
                </span>
              </div>
            )}
            <ReadPublication id={d.id} />
          </div>
          <p className="pre">{d.publication?.text || d.text}</p>
          {post && <Results post={post} />}
          <ThreadReport draft={d} />
          {d.brief?.experiment && (
            <p className="inset">
              {t('本次验证')} · {d.brief.experiment}
            </p>
          )}
          {d.publication?.observed &&
            (d.publication.firstSection || d.publication.text) !== d.publication.observed.text && (
              <details>
                <summary className="link">{t('核对登记稿与收录正文的差异')}</summary>
                <Diff
                  before={d.publication.firstSection || d.publication.text}
                  after={d.publication.observed.text}
                  mode="diff"
                />
              </details>
            )}
          {status && (
            <p className="warn">
              {status.message} · {t('最早重试')} {stamp(status.next)}
            </p>
          )}
          {post?.unavailableAt && <p className="warn">{t('最近一次未读到原帖，下面保留历史观测。')}</p>}
          {post && (
            <div className="observations">
              {milestones.map(({ window: win, sample, pending, actual, comparison }) => (
                <div key={win.hours} className="stack-xs inset">
                  <b>{t(win.label)}</b>
                  {sample ? (
                    <>
                      <small className="muted">
                        {stamp(sample.at)} · {sample.source || t('历史样本')}
                      </small>
                      <strong className="reading-value">
                        {fmt(sample.views)} <small>{t('曝光')}</small>
                      </strong>
                      <small>
                        {fmt(sample.likes)} {t('赞')} · {fmt(sample.bookmarks)} {t('收藏')} ·{' '}
                        {fmt(sample.replies)} {t('回复')}
                      </small>
                      {goal !== 'leads' && (
                        <small>
                          {t('每千次曝光')}
                          {t(goals[goal])} {actual == null ? '—' : fixed(actual)}
                        </small>
                      )}
                      {comparison && (
                        <small className="muted">
                          {t(comparison.sameTopic ? '同题' : '同形式')} · {comparison.n} {t('条')}
                          {comparison.median == null
                            ? ' · ' + t('样本不足')
                            : ' · ' + t('中位数') + ' ' + fixed(comparison.median)}
                          {actual != null && comparison.median != null && (
                            <b className={actual >= comparison.median ? 'good' : 'warn'}>
                              {' '}
                              {actual > comparison.median ? '+' : ''}
                              {fixed(actual - comparison.median)}
                            </b>
                          )}
                        </small>
                      )}
                    </>
                  ) : (
                    <span className="muted">
                      {t(
                        post
                          ? measurementGap(post, win, Date.now(), w.tracking)
                          : pending
                            ? '等待观测'
                            : '窗口内缺测',
                      )}
                    </span>
                  )}
                </div>
              ))}
            </div>
          )}
          <details className="small muted">
            <summary>{t('如何比较')}</summary>
            <p>
              {t(
                '各窗口取距离目标最近的一次真实曝光观测，允许前后 15 分钟、45 分钟、2 小时、12 小时的偏差。基准使用同作者、同形式、同类型、发布前 90 天已有的同窗口样本，优先同题，少于 3 条不计算。没有读数时不补零。串推按首条计算。',
              )}
            </p>
          </details>
          {goal === 'leads' && (
            <label className="field">
              {t('实际咨询数（手动记录，未知留空）')}
              <input
                type="number"
                step="1"
                min="0"
                max="10000000"
                value={leads}
                onChange={(e) => count(e.target.value)}
              />
            </label>
          )}
          <div className="cols-2" id="review-notes">
            <label className="field">
              {t('本次观察')}
              <textarea
                value={note}
                maxLength={2000}
                placeholder={t('结合实际反馈，哪些假设得到支持？哪些还要再试？')}
                onChange={(e) => change(e.target.value)}
              />
            </label>
            <label className="field">
              {t('下次要验证的写法（选填）')}
              <textarea
                value={lesson}
                maxLength={500}
                placeholder={t('保存后可在相同目标的起草页选用，不会覆盖个人规则。')}
                onChange={(e) => learn(e.target.value)}
              />
            </label>
          </div>
          <div className="actions">
            <Button tone="primary" busy={busy} disabled={!note.trim()} onClick={() => save()}>
              保存复盘
            </Button>
            {d.review && (
              <Button tone="danger" onClick={() => window.confirm(t('删除这次复盘和建议？')) && save(true)}>
                移除复盘
              </Button>
            )}
            {error && <span className="bad">{error}</span>}
          </div>
        </div>
      </Box>
    </>
  )
}
export function Review() {
  const { status } = useCollection()
  const { w, reload } = useApp()
  const [q, patch] = useQuery()
  const rows = w.drafts
    .filter((d) => d.status === '已发布' && d.url)
    .sort((a, b) => (b.publication?.registered || b.updated) - (a.publication?.registered || a.updated))
  const focus = rows.find((d) => d.id === q.get('draft')) || rows[0]
  const goal = goalFor(q.get('goal') || focus?.brief?.goal || w.prefs.goal)
  const report = useMemo(() => performanceReview(w, goal, Date.now()), [w, goal])
  const [axis, set] = useState('')
  const { busy, run } = useJob()
  const author = authorOf(w)
  const entries = report.findings.filter((f) => !axis || f.axis === axis).slice(0, 6)
  if (!author && !focus)
    return (
      <Box flat>
        <div className="empty">
          <b>{t('在草稿箱登记原帖链接后即可复盘。')}</b>
          <div className="actions">
            <A className="btn primary sm" to="/drafts">
              打开草稿箱
            </A>
            <A className="link" to="/studio?tab=voice">
              关联公开账号
            </A>
          </div>
        </div>
      </Box>
    )
  return (
    <>
      {focus && (
        <SingleReview
          key={focus.id + ':' + focus.updated}
          d={focus}
          rows={rows}
          choose={(draft) => patch({ draft, goal: null })}
        />
      )}
      <div className="between frost tracking-tools">
        <p className="small muted">
          {t((status?.publicFeed ?? w.followup?.enabled) ? '已开启自动复查。' : '自动复查已关闭。')}{' '}
          <A className="link" to="/settings#collection">
            采集设置
          </A>
        </p>
        <Button size="sm" busy={busy} onClick={() => run(reload)}>
          <RefreshCw />
          {t('刷新本地读数')}
        </Button>
      </div>
      <TrackingPanel />
      {!focus && (
        <Box title="从已发布作品开始" sub="在草稿箱登记原帖链接后即可复盘。">
          <A to="/drafts" className="btn">
            打开草稿箱
          </A>
        </Box>
      )}
      {author && report.eligible > 0 && (
        <Box
          title="哪些写法值得再试"
          icon={ChartNoAxesCombined}
          extra={<Segments items={goals} value={goal} onChange={(v) => patch({ goal: v })} />}
          sub={
            goal === 'leads'
              ? '近 90 天本人作品，按导入或手工记录的咨询数比较。'
              : '近 90 天本人原创与引用，按发布 24 小时后每千次曝光的目标互动数比较。'
          }
        >
          <div className="stack">
            <div className="between">
              <div className="line wrap">
                <Tag>@{author}</Tag>
                {t('可用样本')} {report.measured} / {report.eligible}
              </div>
              <select
                className="dim-select"
                aria-label={t('对比维度')}
                value={axis}
                onChange={(e) => set(e.target.value)}
              >
                {['', '开头', '结构', '选题', '形式', '时段', '角度'].map((s) => (
                  <option key={s} value={s}>
                    {t(s || '所有维度')}
                  </option>
                ))}
              </select>
            </div>
            {!entries.length ? (
              <p className="muted">{t('没有满足条件的比较组。每组和对照组至少各需 3 条有效读数。')}</p>
            ) : (
              <div className="cols-2">
                {entries.map((f) => (
                  <div className="stack-sm inset" key={f.axis + f.label}>
                    <div className="line wrap">
                      <Tag>{f.axis}</Tag>
                      <b>{t(f.label)}</b>
                    </div>
                    <div className="comparison-bar">
                      {[
                        [f.median, f.n],
                        [f.other, f.otherN],
                      ].map(([value, n], i) => (
                        <div key={i}>
                          <small>
                            {t(i ? '其他' : '本组')} · {n}
                          </small>
                          <span
                            style={{ width: (100 * value) / Math.max(0.001, f.median, f.other) + '%' }}
                          />
                          <b>{fixed(value)}</b>
                        </div>
                      ))}
                    </div>
                    <div className="line wrap small">
                      {f.examples.map((s, i) => (
                        <a className="link" key={s.id} target="_blank" rel="noreferrer" href={s.url}>
                          {t('样本')} {i + 1} <ArrowUpRight aria-hidden="true" size={15} />
                        </a>
                      ))}
                    </div>
                    <A
                      className="link small"
                      to="/studio?tab=trials&trial=new"
                      state={{
                        title: '验证' + f.axis + '「' + f.label + '」的效果',
                        A: f.label,
                        metric: goal,
                      }}
                    >
                      {t('创建对照实验')} <ArrowRight aria-hidden="true" size={15} />
                    </A>
                    {f.median > f.other && (
                      <A
                        className="link"
                        to={'/studio?goal=' + goal + '&start=experiment'}
                        state={{ experiment: nextExperiment(f) }}
                      >
                        {nextExperiment(f)} <ArrowRight aria-hidden="true" size={15} />
                      </A>
                    )}
                  </div>
                ))}
              </div>
            )}
            {!!entries.length && (
              <small className="muted">
                {t('按中位数比较同维度作品，差异不代表因果。时间为北京时间。')}
              </small>
            )}
          </div>
        </Box>
      )}
    </>
  )
}
