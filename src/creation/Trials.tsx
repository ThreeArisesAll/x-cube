import { useState } from 'react'
import { useLocation } from 'react-router-dom'
import { ArrowRight, ArrowUpRight, FlaskConical, Plus } from 'lucide-react'
import { criteria, goalForTrial, trialReport, type Arm, type Trial } from '../../shared/trials'
import { authorOf } from '../../shared/creator'
import { same, dateKey } from '../../shared/types'
import { mine } from '../../shared/tracking'
import { useApp, useQuery, A, t, useJob } from '../core'
import { Box, Button, Tag } from '../components/ui'

function NewTrial({ done }: { done: (key: string) => void }) {
  const { act } = useApp()
  const { state } = useLocation()
  const [fields, edit] = useState({
    title: state?.title || '',
    A: state?.A || '',
    B: '',
    metric: state?.metric || 'bookmarks',
    minimum: '5',
    target: '0',
    factors: '',
  })
  const { run, busy } = useJob()
  const field = (k: keyof typeof fields) => ({
    value: fields[k],
    onChange: (e: { target: { value: string } }) => edit({ ...fields, [k]: e.target.value }),
  })
  return (
    <Box title="新建实验">
      <div className="stack">
        <label className="field">
          {t('想验证的假设')}
          <input {...field('title')} maxLength={160} placeholder={t('例如，先展示实测结果会提高收藏率')} />
        </label>
        <div className="cols-2">
          <label className="field">
            {t('A · 实验组')}
            <input {...field('A')} maxLength={160} placeholder={t('开头直接展示结果')} />
          </label>
          <label className="field">
            {t('B · 对照组')}
            <input {...field('B')} maxLength={160} placeholder={t('先讲背景再展示结果')} />
          </label>
        </div>
        <div className="cols-3">
          <label className="field">
            {t('主要指标')}
            <select {...field('metric')}>
              {Object.entries(criteria).map(([k, label]) => (
                <option key={k} value={k}>
                  {t(label)}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            {t('每组至少几篇')}
            <input type="number" min={3} max={500} {...field('minimum')} />
          </label>
          <label className="field">
            {t('目标提升（绝对值）')}
            <input type="number" min={0} step="any" {...field('target')} />
          </label>
        </div>
        <label className="field">
          {t('控制条件与干扰因素')}
          <textarea
            {...field('factors')}
            rows={2}
            maxLength={1000}
            placeholder={t('尽量统一话题、时段和配图，记录突发热点或大号转发。')}
          />
        </label>
        <div className="line wrap">
          <Button
            tone="primary"
            disabled={
              !fields.title.trim() ||
              !fields.A.trim() ||
              !fields.B.trim() ||
              fields.A.trim() === fields.B.trim() ||
              +fields.minimum < 3 ||
              +fields.target < 0
            }
            busy={busy}
            onClick={() =>
              run(async () => {
                const trial = await act<Trial>(
                  'trial',
                  { ...fields, minimum: +fields.minimum, target: +fields.target },
                  '实验已建立',
                )
                if (trial) done(trial.id)
              })
            }
          >
            建立实验
          </Button>
        </div>
      </div>
    </Box>
  )
}
const value = (n: number | null) => (n == null ? '—' : Number(n.toFixed(3)).toLocaleString())
function Comparison({ trial: x }: { trial: Trial }) {
  const { w, act } = useApp()
  const [key, choose] = useState('')
  const [search, filter] = useState('')
  const [note, record] = useState(x.note)
  const [lesson, learn] = useState(x.decision?.lesson || '')
  const [adopt, select] = useState(false)
  const report = trialReport(w, x, Date.now())
  const rows = mine(w, Date.now(), 3650)
  const ids = new Set(report.evidence.map((e) => e.id))
  const options = rows
    .filter((p) => !ids.has(p.id) && (p.text + ' ' + p.id).includes(search.trim()))
    .slice(0, 120)
  const chosen = options.find((p) => p.id === key) || options[0]
  const update = (action: string, body: object = {}) =>
    act('trial', { id: x.id, expected: x.updated, action, ...body }, '已更新实验')
  const decision = x.decision
  const goal = goalForTrial(x.metric)
  return (
    <Box
      title={x.title}
      icon={FlaskConical}
      extra={
        <Tag tone={decision?.adopted ? 'good' : ''}>
          {decision?.adopted ? '已纳入策略' : decision ? '已结案' : '进行中'}
        </Tag>
      }
    >
      <div className="stack">
        <div className="line wrap small">
          <b>{t(criteria[x.metric])}</b> · {t('每组至少')} {x.minimum} {t('篇')} · {t('目标提升')}{' '}
          {x.target}
          {decision && (
            <A className="link" to={'/studio?tab=knowledge&entry=trial:' + x.id}>
              查看实验结论
            </A>
          )}
        </div>
        {x.factors && <p className="small muted pre">{x.factors}</p>}
        <div className="cols-2">
          {(['A', 'B'] as Arm[]).map((arm) => {
            const group = report[arm]
            return (
              <div className="inset stack-sm" key={arm}>
                <b>
                  {arm} · {x[arm]}
                </b>
                <div className="between">
                  <span>
                    {t('中位数')} <b className="reading-value">{value(group.median)}</b>
                  </span>
                  <small>
                    {t('有效')} {group.n} / {group.total}
                  </small>
                </div>
                {report.evidence
                  .filter((row) => row.arm === arm)
                  .map((row) => {
                    const p = rows.find((o) => o.id === row.id)
                    return (
                      <div className="between growth-row small" key={row.id}>
                        <a
                          className="link grow"
                          href={'https://x.com/' + x.author + '/status/' + row.id}
                          target="_blank"
                          rel="noreferrer"
                        >
                          {p ? dateKey(p.at) + ' · ' + p.text.slice(0, 44) : row.id}{' '}
                          <ArrowUpRight aria-hidden="true" size={15} />
                        </a>
                        <b>{value(row.value)}</b>
                        {!decision && (
                          <button
                            className="link"
                            onClick={() => update('sample', { post: row.id, arm: 'skip' })}
                          >
                            {t('移出')}
                          </button>
                        )}
                      </div>
                    )
                  })}
                {!decision && (
                  <A className="link" to={'/studio?trial=' + x.id + '&arm=' + arm + '&goal=' + goal}>
                    {t('按这组写法起草')} <ArrowRight aria-hidden="true" size={15} />
                  </A>
                )}
              </div>
            )
          })}
        </div>
        <div className="stack-xs">
          <div className="line wrap">
            <b>
              {t('当前结果')} · {t(report.verdict)}
            </b>{' '}
            <span>
              {t('中位数差值')} A − B　{value(report.delta)}
            </span>
          </div>
          <small className="muted">
            {t('缺测不计入比较。累计指标取导入或手动记录，需留意发布时间差异。组间差值不能证明因果。')}
          </small>
        </div>
        {!decision && (
          <div className="stack-sm">
            <div className="cols-2">
              <input
                type="search"
                value={search}
                onChange={(e) => filter(e.target.value)}
                placeholder={t('按正文或帖子编号筛选作品')}
              />
              <select
                value={chosen?.id || ''}
                aria-label={t('加入实验的作品')}
                onChange={(e) => choose(e.target.value)}
              >
                {!options.length && <option value="">{t('没有可用的本人作品')}</option>}
                {options.map((p) => (
                  <option key={p.id} value={p.id}>
                    {dateKey(p.at)} · {p.text.slice(0, 55)}
                  </option>
                ))}
              </select>
            </div>
            <div className="line wrap">
              {(['A', 'B'] as Arm[]).map((a) => (
                <Button
                  key={a}
                  size="sm"
                  disabled={!chosen}
                  onClick={() => update('sample', { post: chosen.id, arm: a })}
                >
                  {t('加入')} {a} {t('组')}
                </Button>
              ))}
            </div>
          </div>
        )}
        <label className="field">
          {t('实验记录')}
          <textarea value={note} onChange={(e) => record(e.target.value)} maxLength={2000} rows={2} />
        </label>
        <div className="line wrap">
          <Button size="sm" disabled={note === x.note} onClick={() => update('note', { note })}>
            保存记录
          </Button>
          <Button
            size="sm"
            tone="danger"
            onClick={() => window.confirm(t('删除实验？保留所有作品。')) && update('delete')}
          >
            删除实验
          </Button>
        </div>
        {decision ? (
          <div className="inset stack-sm">
            <strong>
              {dateKey(decision.at)} · {t('结案时')} · {t(decision.verdict)}
            </strong>
            <p className="pre">{decision.lesson}</p>
            <details>
              <summary>
                {t('结案证据')} · {decision.evidence.length}
              </summary>
              {decision.evidence.map((e) => (
                <div key={e.id}>
                  {e.arm} · {e.id} · {value(e.value)}
                </div>
              ))}
            </details>
            <Button
              size="sm"
              onClick={() =>
                window.confirm(t('重新验证会撤下已采用的策略及本次结案快照，保留分组和实验记录。')) &&
                update('reopen')
              }
            >
              重新验证
            </Button>
          </div>
        ) : (
          <details className="growth-expand">
            <summary>{t('记录结论并结案')}</summary>
            <div className="stack-sm">
              <label className="field">
                {t('结论与应用方法')}
                <textarea rows={2} maxLength={500} value={lesson} onChange={(e) => learn(e.target.value)} />
              </label>
              <label className="line">
                <input
                  type="checkbox"
                  checked={adopt}
                  disabled={report.verdict !== '支持假设'}
                  onChange={(e) => select(e.target.checked)}
                />
                {t('达到目标后，在起草页推荐这条个人策略')}
              </label>
              <Button
                disabled={note !== x.note || (adopt && (!lesson.trim() || report.verdict !== '支持假设'))}
                onClick={() => update('decide', { lesson, adopted: adopt })}
              >
                保存结论
              </Button>
              {note !== x.note && <small>{t('请先保存实验记录')}</small>}
            </div>
          </details>
        )}
      </div>
    </Box>
  )
}
export function Trials() {
  const { w } = useApp()
  const [q, patch] = useQuery()
  const author = authorOf(w)
  const list = w.trials?.filter((x) => same(author, x.author)) || []
  const current =
    q.get('trial') === 'new' ? undefined : list.find((x) => x.id === q.get('trial')) || list[0]
  if (!author)
    return (
      <Box title="创作实验">
        <A to="/studio?tab=voice" className="link">
          {t('先在档案中关联本人公开账号')} <ArrowRight aria-hidden="true" size={15} />
        </A>
      </Box>
    )
  return (
    <div className="stack">
      {!!list.length && (
        <div className="between">
          <select
            className="grow"
            aria-label={t('选择实验')}
            value={current?.id || 'new'}
            onChange={(e) => patch({ trial: e.target.value })}
          >
            {!current && <option value="new">{t('新建实验')}</option>}
            {list.map((x) => (
              <option key={x.id} value={x.id}>
                {t(x.decision ? '已结案' : '进行中')} · {x.title}
              </option>
            ))}
          </select>
          <Button size="sm" disabled={!current} onClick={() => patch({ trial: 'new' })}>
            <Plus />
            {t('新建实验')}
          </Button>
        </div>
      )}
      {current ? (
        <Comparison key={current.id + ':' + !!current.decision} trial={current} />
      ) : (
        <NewTrial done={(trial) => patch({ trial })} />
      )}
    </div>
  )
}
