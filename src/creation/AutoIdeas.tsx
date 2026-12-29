import { useEffect, useState } from 'react'
import {
  ArrowRight,
  ArrowUpRight,
  CalendarClock,
  History,
  LoaderCircle,
  Play,
  SlidersHorizontal,
} from 'lucide-react'
import { A, lang, message, request, t, useApp, useJob } from '../core'
import { Box, Button, Modal, Tag } from '../components/ui'
import { WriterSelect } from '../components/WriterSelect'
import { goals } from '../../shared/creator'
import { entryPath } from '../../shared/knowledge'
import {
  channelKeys,
  ideaChannels,
  runLabels,
  scoreNames,
  type TopicOrigin,
  type TopicPlan,
  type TopicRun,
  type TopicStatus,
} from '../../shared/autoIdeas'
import type { Idea } from '../../shared/ideas'
import './auto-ideas.css'

const writer = (name?: string) => (name === 'codex' ? 'Codex' : 'SuperGrok')
const format = (at: number, zone: string) =>
  new Intl.DateTimeFormat(lang, {
    timeZone: zone,
    month: 'numeric',
    day: 'numeric',
    hourCycle: 'h23',
    hour: '2-digit',
    minute: '2-digit',
  }).format(at)
const profilePath = '/studio?tab=voice'
const sourceNotes = {
  hot: '最近 24 小时多人讨论的公开帖子',
  material: '未使用素材的标题、话题与角度，以及已确认的摘录',
  insight: '已确认的个人判断、条件与未决问题',
  reader: '读者尚未解决的问题，移除账号与链接',
  review: '已确认复盘、采纳的实验结论与历史作品表现',
}

function ScheduleForm({
  status,
  close,
  saved,
}: {
  status: TopicStatus
  close: () => void
  saved: (s: TopicStatus) => void
}) {
  const { w } = useApp()
  const [plan, change] = useState(status.plan)
  const { busy, error, run } = useJob()
  const set = (fields: Partial<TopicPlan>) => change((current) => ({ ...current, ...fields }))
  const profile = w.creator
  const invalid =
    !plan.channels.length ||
    !plan.time ||
    !Number.isInteger(plan.limit) ||
    plan.limit < 1 ||
    plan.limit > 8 ||
    !Number.isInteger(plan.minimum) ||
    plan.minimum < 1 ||
    plan.minimum > 100 ||
    (plan.enabled && status.missingProfile)
  return (
    <Modal
      title="自动选题设置"
      close={() => {
        if (!busy) close()
      }}
      wide
      className="topics-modal"
    >
      <div className="stack">
        <div className="between">
          <label className="line">
            <input
              type="checkbox"
              checked={plan.enabled}
              onChange={(e) => set({ enabled: e.target.checked })}
            />
            <b>{t('每天自动选题')}</b>
          </label>
          <WriterSelect />
        </div>
        <div className="topic-plan-fields">
          <label className="field">
            {t('本机时间')}
            <input type="time" value={plan.time} onChange={(e) => set({ time: e.target.value })} />
          </label>
          <label className="field">
            {t('创作目标')}
            <select value={plan.goal} onChange={(e) => set({ goal: e.target.value as TopicPlan['goal'] })}>
              <option value="auto">{t('按题匹配')}</option>
              {Object.entries(goals).map(([k, v]) => (
                <option key={k} value={k}>
                  {t(v)}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            {t('每日上限（1–8）')}
            <input
              type="number"
              min={1}
              max={8}
              value={plan.limit || ''}
              onChange={(e) => set({ limit: Number(e.target.value) })}
            />
          </label>
          <label className="field">
            {t('最低分（1–100）')}
            <input
              type="number"
              min={1}
              max={100}
              value={plan.minimum || ''}
              onChange={(e) => set({ minimum: Number(e.target.value) })}
            />
          </label>
        </div>
        <p className="small muted">
          {status.timezone} · {t('服务开启时执行。错过时间后只补今天，手动入库也计入今天。')}
        </p>
        <div className="stack-xs inset">
          <div className="between">
            <b>{t('创作者档案')}</b>
            <A className="link small" to={profilePath}>
              编辑档案
            </A>
          </div>
          {status.missingProfile ? (
            <p className="warn">{t('请先在创作者档案填写账号定位和目标读者')}</p>
          ) : (
            <>
              <p className="small pre">
                {t('账号定位')} · {profile?.positioning}
              </p>
              <p className="small pre">
                {t('目标读者')} · {profile?.audience}
              </p>
            </>
          )}
        </div>
        <fieldset className="topic-channels">
          <legend>{t('参与筛选的来源')}</legend>
          {channelKeys.map((k) => (
            <label key={k}>
              <input
                type="checkbox"
                checked={plan.channels.includes(k)}
                onChange={(e) =>
                  set({
                    channels: e.target.checked
                      ? [...plan.channels, k]
                      : plan.channels.filter((v) => v !== k),
                  })
                }
              />
              <b>{t(ideaChannels[k])}</b>
              <span className="small muted">{t(sourceNotes[k])}</span>
            </label>
          ))}
        </fieldset>
        <p className="small muted">
          {t(
            '所选来源的摘要、定位、目标读者、长期选题和去重用的已有标题与旧作片段会发给写作服务，使用订阅额度。不会发送完整素材笔记、私密跟进备注或草稿正文。',
          )}
        </p>
        {error && (
          <span role="alert" className="bad">
            {t(error)}
          </span>
        )}
        {status.runs[0]?.status === 'running' && (
          <span className="warn">{t('保存新设置会取消当前批次的入库。')}</span>
        )}
        <div className="actions topic-save">
          <Button
            tone="primary"
            busy={busy}
            disabled={invalid}
            onClick={() =>
              run(async () => {
                const result = await request<TopicStatus>('auto-ideas', { version: status.version, plan })
                saved(result)
                close()
              })
            }
          >
            保存设置
          </Button>
          <Button disabled={busy} onClick={close}>
            取消
          </Button>
        </div>
      </div>
    </Modal>
  )
}

function RunRow({ row, zone }: { row: TopicRun; zone: string }) {
  return (
    <div className="stack-xs topic-run">
      <div className="between">
        <div className="line wrap small">
          {row.status === 'running' && <LoaderCircle className="spin" size={15} />}
          <Tag tone={row.status === 'complete' ? 'good' : row.status === 'failed' ? 'bad' : ''}>
            {runLabels[row.status]}
          </Tag>
          <span>
            {format(row.started, zone)} · {writer(row.provider)} · {t(row.manual ? '手动' : '定时')}
          </span>
        </div>
        {!!row.saved.length && (
          <A className="link" to={'/studio?tab=ideas&batch=' + row.id + '#library'}>
            {message('查看本批 {0} 条选题', row.saved.length)} <ArrowRight aria-hidden="true" size={15} />
          </A>
        )}
      </div>
      <div className="line wrap muted small">
        {channelKeys.map((key) =>
          row.unavailable.includes(key) ? (
            <span className="warn" key={key}>
              {t(ideaChannels[key])} · {t('读取失败')}
            </span>
          ) : (
            row.counts[key] != null && (
              <span key={key}>
                {t(ideaChannels[key])} {row.counts[key]}
              </span>
            )
          ),
        )}
        {row.excluded && (
          <span className="topic-result">
            {message(
              'AI 提名 {0} · 重复 {1} · 不匹配 {2} · 低分或依据不足 {3}',
              row.evaluated,
              row.duplicates + row.excluded.duplicate,
              row.excluded.unrelated,
              row.below + row.excluded.weak,
            )}
          </span>
        )}
      </div>
      {row.stale && <small className="warn">{t('公开数据超过 3 小时，本轮跳过热点。')}</small>}
      {row.message && <small className={row.status === 'failed' ? 'bad' : 'muted'}>{t(row.message)}</small>}
    </div>
  )
}

export function AutoIdeas() {
  const { w, reload, toast } = useApp()
  const [status, setStatus] = useState<TopicStatus>()
  const [settings, show] = useState(false)
  const [readError, fail] = useState('')
  const { busy, error, run } = useJob()
  const latest = status?.runs[0]
  const pending = latest?.status === 'running'
  const [attempt, refresh] = useState(0)
  useEffect(() => {
    let ignore = false
    let fetching = false
    const sync = async () => {
      if (fetching || document.hidden) return
      fetching = true
      try {
        const next = await request<TopicStatus>('auto-ideas')
        if (ignore) return
        fail('')
        setStatus(next)
        if (
          next.runs[0]?.saved.length &&
          (latest?.id !== next.runs[0].id || pending) &&
          next.runs[0].saved.some((id) => !w.ideas?.some((i) => i.id === id))
        )
          await reload()
      } catch (e) {
        if (!ignore) fail((e as Error).message)
      } finally {
        fetching = false
      }
    }
    void sync()
    const timer = window.setInterval(sync, pending ? 3000 : 60000)
    window.addEventListener('focus', sync)
    document.addEventListener('visibilitychange', sync)
    return () => {
      ignore = true
      window.clearInterval(timer)
      window.removeEventListener('focus', sync)
      document.removeEventListener('visibilitychange', sync)
    }
  }, [w.me.id, w.ideas, latest?.id, pending, attempt, reload])
  if (!status)
    return readError ? (
      <div className="between bad">
        <span>{t(readError)}</span>
        <Button onClick={() => refresh((n) => n + 1)}>重新加载</Button>
      </div>
    ) : null
  const { plan, timezone, canRun } = status
  const update = (s: TopicStatus) => {
    setStatus(s)
    refresh((n) => n + 1)
    toast('已保存自动选题设置')
  }
  return (
    <Box
      title="每日 AI 选题"
      className="topic-auto"
      icon={CalendarClock}
      sub={[
        writer(w.prefs.writer),
        plan.enabled ? message('每天 {0}', plan.time) + ' · ' + timezone : t('定时已关闭'),
        message('最低 {0} 分 · 最多 {1} 条', plan.minimum, plan.limit),
      ].join(' · ')}
      extra={
        <div className="actions">
          <Button size="sm" onClick={() => show(true)}>
            <SlidersHorizontal />
            {t('自动选题设置')}
          </Button>
          {plan.enabled && (
            <Button
              size="sm"
              disabled={busy}
              onClick={() =>
                run(async () =>
                  update(
                    await request<TopicStatus>('auto-ideas', {
                      version: status.version,
                      plan: { ...plan, enabled: false },
                    }),
                  ),
                )
              }
            >
              暂停定时
            </Button>
          )}
          <Button
            size="sm"
            tone="primary"
            busy={pending || busy}
            disabled={!canRun}
            onClick={() =>
              run(async () => {
                if (
                  !window.confirm(
                    t(
                      '使用当前写作服务，将所选来源摘要、档案定位和读者、已有标题和旧作片段用于 AI 筛选。符合条件的选题会直接入库，不起草或发布。现在运行？',
                    ),
                  )
                )
                  return
                setStatus(await request<TopicStatus>('auto-ideas/run', { version: status.version }))
              })
            }
          >
            <Play />
            {t(
              pending
                ? '正在筛选'
                : latest?.day === status.today && latest.status === 'complete'
                  ? '今日已入库'
                  : '立即筛选',
            )}
          </Button>
        </div>
      }
    >
      <div className="stack-sm">
        {status.missingProfile ? (
          <p className="warn">
            {t('请先在创作者档案填写账号定位和目标读者')}{' '}
            <A className="link" to={profilePath}>
              编辑档案
            </A>
          </p>
        ) : status.accountChanged ? (
          <p className="warn">{t('关联账号已变更，请核对并保存选题设置')}</p>
        ) : (
          <div className="between small muted">
            <span>
              {status.next
                ? message('下次执行 {0}', format(status.next, timezone))
                : status.paused && plan.enabled
                  ? t('采集总开关已关闭，定时选题暂停。')
                  : plan.channels.map((k) => t(ideaChannels[k])).join(' · ')}
            </span>
            <A className="link" to={profilePath}>
              创作者档案
            </A>
          </div>
        )}
        {latest && (
          <div aria-live="polite">
            <RunRow row={latest} zone={timezone} />
          </div>
        )}
        {(error || readError) && (
          <p className="bad" role="alert">
            {t(error || readError)}
          </p>
        )}
        {status.runs.length > 1 && (
          <details className="small">
            <summary>
              <History size={14} /> {t('运行记录')} · {status.runs.length - 1}
            </summary>
            {status.runs.slice(1).map((r) => (
              <RunRow key={r.id} row={r} zone={timezone} />
            ))}
          </details>
        )}
      </div>
      {settings && <ScheduleForm status={status} saved={update} close={() => show(false)} />}
    </Box>
  )
}

function originLink(o: TopicOrigin) {
  if (o.knowledge) return entryPath(o.knowledge.id) + '&v=' + o.knowledge.version
  if (o.idea) return '/studio?idea=' + o.idea
  if (o.trial) return '/studio?tab=trials&trial=' + o.trial
  if (o.kind === 'reader') return '/studio?tab=engage&view=readers'
  if (o.kind === 'review') return '/studio?tab=review'
}
export function AutoEvidence({ idea }: { idea: Idea }) {
  const auto = idea.auto
  if (!auto) return null
  return (
    <details className="topic-evidence">
      <summary className="link small">
        {t('评分与选题依据')} · {auto.day}
      </summary>
      <div className="stack-xs small">
        <div className="line wrap">
          {Object.entries(scoreNames).map(([key, label]) => (
            <span key={key}>
              {t(label)} {auto.scores[key as keyof typeof scoreNames]}
            </span>
          ))}
        </div>
        <p className="muted">{t('依次按 25%、25%、20%、15%、15% 加权，分数只用于筛选。')}</p>
        <p>{idea.reason}</p>
        <p>
          {t('目标读者')} · {auto.reader}
        </p>
        <p>
          {t('写作前核对')} · {auto.verify}
        </p>
        <div className="line wrap muted">
          <span>
            {writer(auto.provider)} · {t('档案')} v{auto.profileVersion}
          </span>
          {auto.origins.map((o) => {
            const to = originLink(o)
            return to ? (
              <A key={o.key} className="link" to={to}>
                {t(ideaChannels[o.kind])} <ArrowUpRight aria-hidden="true" size={15} />
              </A>
            ) : null
          })}
        </div>
      </div>
    </details>
  )
}
