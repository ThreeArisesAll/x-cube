import { useState } from 'react'
import { Gauge, History } from 'lucide-react'
import { A, useApp, useQuery, t } from '../core'
import { dollars, estimate, defaultRates, type Rates, type Usage } from '../../shared/spending'
import { deliveryLabel } from '../../shared/delivery'
import { Input, Box, Button, Tag, Meter } from '../components/ui'
import { DAY } from '../../shared/types'
import type { Draft } from '../../shared/types'
import { localTime } from './IdeaForm'
const labels: Record<keyof Rates, string> = {
  identity: '核验账号',
  post: '普通推文',
  link: '含链接或引用',
  media: '每次媒体请求上界',
  day: '每日上限',
  month: '每月上限',
}
function UsageBox({ name, stats, max }: { name: string; stats: Usage; max: number | null }) {
  return (
    <div className="stack-xs inset">
      <small>
        {t(name)} · {stats.requests} {t('次请求')}
      </small>
      <b className="reading-value">
        {dollars(stats.cost)} {max != null ? ' / $' + max : ''}
      </b>
      {max != null && <Meter value={stats.cost} max={max * 1e6 || 1} />}
      {stats.unknown > 0 && (
        <span className="warn">
          {t('另有未定价请求')} {stats.unknown}
        </span>
      )}
    </div>
  )
}
export function Estimate({ draft }: { draft: Draft }) {
  const { w } = useApp()
  const prices = w.publishing?.rates || defaultRates
  const summary = estimate(draft, w.videos, prices)
  return (
    <div className="inset stack-xs small">
      <div className="between">
        <b>
          {t('单次尝试估算')}　{dollars(summary.cost)} {summary.unknown ? ' + ' + t('媒体待定价') : ''}
        </b>
        <A to="/studio?tab=ops" className="link">
          单价与预算 →
        </A>
      </div>
      <span>
        {Object.entries(summary.calls)
          .filter(([, n]) => n)
          .map(([k, n]) => t(labels[k as keyof Rates]) + ' × ' + n)
          .join(' · ')}
      </span>
      <small>{t('按本机单价估算。视频按最多 20 次处理查询预留，实际结算请核对 X 开发者控制台。')}</small>
    </div>
  )
}
export function Operations() {
  const { w, act, reload } = useApp()
  const config = w.publishing
  const [q, patch] = useQuery()
  const [limit, more] = useState(24)
  const [form, set] = useState(
    Object.fromEntries(
      Object.entries(config?.rates || defaultRates).map(([k, v]) => [k, v == null ? '' : String(v)]),
    ),
  )
  if (!config) return null
  const { access, rates, day, month, events } = config
  const jobs = w.drafts.filter((d) => d.delivery).sort((a, b) => b.delivery!.changed - a.delivery!.changed)
  const focus = q.get('draft')
  const visible = events.filter((e) => !focus || focus === e.draft)
  const expired = access.expires && access.expires < Date.now() + DAY
  const state = {
    none: '未配置发布账号',
    manual: '固定授权',
    renewable: '可续期授权',
    invalid: '授权文件不可用',
  }[access.state]
  return (
    <div className="stack">
      <Box
        title="X 发布与预算"
        icon={Gauge}
        extra={
          <Button size="sm" onClick={() => reload()}>
            刷新状态
          </Button>
        }
      >
        <div className="stack">
          <div className="line wrap">
            <Tag tone={expired || access.state === 'invalid' ? 'bad' : ''}>{t(state)}</Tag>
            {access.expires ? (
              <span>
                {t('当前令牌到期')} · {localTime(access.expires).replace('T', ' ')}{' '}
                {expired &&
                  t(
                    access.state === 'renewable'
                      ? '将在执行时尝试续期'
                      : '已过期或将在一天内到期，请更换授权',
                  )}
              </span>
            ) : access.state === 'manual' ? (
              t('未提供到期时间')
            ) : null}
            <span className="muted small">{t('仅检查本机配置，真实权限在发送前核验。')}</span>
          </div>
          <div className="cols-2">
            <UsageBox stats={day} name="今日估算" max={rates.day} />
            <UsageBox stats={month} name="本月估算" max={rates.month} />
          </div>
          <details className="growth-expand">
            <summary>{t('设置预算与单价（美元）')}</summary>
            <form
              className="stack"
              onSubmit={async (e) => {
                e.preventDefault()
                await act(
                  'publish-rates',
                  Object.fromEntries(
                    Object.entries(form).map(([k, v]) => [k, v === '' ? null : Number(v)]),
                  ),
                  '已保存预算与单价',
                )
              }}
            >
              <div className="cols-2">
                {(Object.keys(labels) as (keyof Rates)[]).map((k) => (
                  <label key={k} className="field">
                    {t(labels[k])}
                    <Input
                      value={form[k]}
                      type="number"
                      min={0}
                      max={1e6}
                      step="0.000001"
                      required={defaultRates[k] != null}
                      placeholder={t(k === 'media' ? '未定价' : '留空不限制')}
                      onChange={(e) => set({ ...form, [k]: e.target.value })}
                    />
                  </label>
                ))}
              </div>
              <small className="muted">
                {t(
                  '预算按本地自然日和月累计。零表示暂停有费用的请求。媒体按每次上传、分片、完成或进度查询计算，留空时若启用预算则阻止未定价任务。',
                )}
              </small>
              <div>
                <Button tone="primary" type="submit">
                  保存费用设置
                </Button>
              </div>
            </form>
          </details>
          <small className="muted">
            {t(
              '只统计此工作区的 X 发布 API 尝试，含失败与重试。不含订阅、公开采集和外部客户端。估算不等于账单。',
            )}{' '}
            <a
              href="https://docs.x.com/x-api/getting-started/pricing"
              className="link"
              target="_blank"
              rel="noreferrer"
            >
              {t('核对费率')} ↗
            </a>
          </small>
        </div>
      </Box>
      <Box title="投递任务" sub="在草稿箱逐稿确认。休眠或停机超过排期 15 分钟会提示重新确认。">
        {!jobs.length && (
          <A className="link" to="/drafts">
            前往草稿箱 →
          </A>
        )}
        {jobs.map((d) => (
          <div className="between growth-row" key={d.id}>
            <div className="grow stack-xs">
              <A className="link" to={'/drafts?draft=' + d.id}>
                {d.text.slice(0, 55)} ↗
              </A>
              <small className="muted">
                {localTime(d.delivery!.due).replace('T', ' ')} · {d.delivery!.message}
              </small>
            </div>
            <Tag>{deliveryLabel[d.delivery!.state]}</Tag>
            <Button size="sm" onClick={() => patch({ draft: d.id })}>
              查看记录
            </Button>
          </div>
        ))}
      </Box>
      {(events.length > 0 || focus) && (
        <Box
          title="执行记录"
          icon={History}
          extra={focus && <Button onClick={() => patch({ draft: null })}>查看全部</Button>}
        >
          {!visible.length && <p className="muted">{t('暂无执行事件。')}</p>}
          {visible.slice(0, limit).map((e, i) => (
            <div className="between growth-row small" key={i}>
              <span className="muted">
                {new Date(e.at).toLocaleString()} · {e.job.slice(0, 7)}
              </span>
              <b>{e.message}</b>
              {e.request && <span>{e.cost != null ? dollars(e.cost) : t('未定价')}</span>}
            </div>
          ))}
          {visible.length > limit && <Button onClick={() => more(limit + 40)}>显示更多</Button>}
        </Box>
      )}
    </div>
  )
}
