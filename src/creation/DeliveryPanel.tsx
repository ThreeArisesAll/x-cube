import { useState } from 'react'
import { Send } from 'lucide-react'
import { request, useJob, useApp, t } from '../core'
import { Input, Modal, Button, Tag } from '../components/ui'
import type { Draft } from '../../shared/types'
import { deliveryLabel } from '../../shared/delivery'
import { asSections, threadIssues } from '../../shared/thread'
import { PreviewVideo } from './Footage'
import { Estimate } from './Operations'
import { Images } from './MediaShelf'
import { localTime } from './IdeaForm'
import { articleTitle } from '../../shared/editorial'

export function DeliveryPanel({ draft: d }: { draft: Draft }) {
  const { w, reload, toast } = useApp()
  const [active, open] = useState(false)
  const [when, set] = useState(localTime(d.planned))
  const [consent, accept] = useState(false)
  const [approval, code] = useState('')
  const [url, link] = useState('')
  const { busy, run, error } = useJob()
  const job = d.delivery
  const parts = asSections(d)
  const issues = active ? threadIssues(parts) : []
  const submit = (action: 'queue' | 'resolve' | 'cancel', data: object = {}) =>
    run(async () => {
      await request('publish/' + d.id, { action, ...data, expected: d.updated })
      code('')
      accept(false)
      open(false)
      await reload()
      toast(action === 'queue' ? '已加入发布队列' : action === 'cancel' ? '已取消排期' : '已保存核对结果')
    })
  if (articleTitle(d) !== undefined) return null
  if (!job && (!w.canPublish || d.status !== '草稿')) return null
  return (
    <>
      {job && (
        <div className="inset stack-xs">
          <div className="between">
            <Tag>{deliveryLabel[job.state]}</Tag>
            <small>
              @{job.handle} · {localTime(job.due).replace('T', ' ')}
            </small>
          </div>
          <p>{job.message}</p>
          {!!job.ids.length && (
            <div className="line wrap">
              {job.ids.map((id, i) => (
                <a
                  className="link"
                  href={'https://x.com/' + job.handle + '/status/' + id}
                  target="_blank"
                  rel="noreferrer"
                  key={id}
                >
                  {t('回执')} {i + 1} ↗
                </a>
              ))}
            </div>
          )}
          {job.state === 'queued' && (
            <div>
              {!w.canPublish && <p className="warn">{t('发布配置不可用，任务暂不会执行。')}</p>}
              <Button size="sm" busy={busy} onClick={() => submit('cancel')}>
                取消自动发布
              </Button>
            </div>
          )}
          {(job.state === 'uncertain' || job.state === 'partial') && (
            <div className="actions">
              <Button size="sm" onClick={() => open(true)}>
                核对发送结果
              </Button>
            </div>
          )}
          {error && !active && <p className="bad">{error}</p>}
        </div>
      )}
      {d.status === '草稿' && w.canPublish && (!job || job.state === 'rejected') && (
        <div>
          <Button size="sm" onClick={() => open(true)}>
            <Send />
            {t('确认自动发布')}
          </Button>
        </div>
      )}
      {active && (
        <Modal
          title={job && job.state !== 'rejected' ? '核对发送结果' : '确认通过 X API 发布'}
          close={() => {
            if (!busy) {
              code('')
              accept(false)
              open(false)
            }
          }}
        >
          <div className="stack">
            {job && (job.state === 'uncertain' || job.state === 'partial') ? (
              <>
                <p>
                  {t('请先到 X 查看所有已经发出的内容。本机不会续发或重发。若已发出，请粘贴首条链接。')}
                </p>
                <Input
                  type="url"
                  value={url}
                  aria-label={t('首条链接')}
                  onChange={(e) => link(e.target.value)}
                  placeholder={'https://x.com/' + job.handle + '/status/…'}
                />
                <Button
                  tone="primary"
                  busy={busy}
                  disabled={!url}
                  onClick={() => submit('resolve', { url })}
                >
                  登记首条链接
                </Button>
                {!job.ids.length && (
                  <Button
                    busy={busy}
                    onClick={() =>
                      window.confirm(t('请确认已到 X 核查，确实没有任何一条发出。')) &&
                      submit('resolve', { notPosted: true })
                    }
                  >
                    已核实全部未发出
                  </Button>
                )}
              </>
            ) : (
              <>
                <b>
                  @{w.me.handle} · {parts.length} {t('条推文')}
                </b>
                {parts.map((s, i) => (
                  <div className="inset stack-xs" key={i}>
                    <small>
                      {i + 1} / {parts.length}
                    </small>
                    <p className="pre">{s.text}</p>
                    <Images ids={s.images} />
                    {s.video && <PreviewVideo id={s.video} />}
                    {!i && d.quote && (
                      <p>
                        {t('引用')} · {d.quote}
                      </p>
                    )}
                  </div>
                ))}
                <Estimate draft={d} />
                {issues.map((s) => (
                  <p className="bad" key={s}>
                    {s}
                  </p>
                ))}
                <label className="field">
                  {t('本机发送时间（留空立即排队）')}
                  <Input type="datetime-local" value={when} onChange={(e) => set(e.target.value)} />
                </label>
                <p className="warn">
                  {t(
                    '此操作会使用已授权的 X 账号，核对身份、上传媒体和发帖可能产生 API 费用。需保持本机服务运行，超过预定时间 15 分钟会停止。',
                  )}
                </p>
                <label className="field">
                  {t('本机发布确认码')}
                  <Input
                    type="password"
                    autoComplete="off"
                    value={approval}
                    onChange={(e) => code(e.target.value)}
                  />
                </label>
                <label className="line">
                  <input type="checkbox" checked={consent} onChange={(e) => accept(e.target.checked)} />
                  {t('已核对账号、正文、配图和时间，同意本次发布及可能的费用')}
                </label>
                <Button
                  tone="primary"
                  busy={busy}
                  disabled={
                    !consent || !approval || !!issues.length || (!!when && !(Date.parse(when) > Date.now()))
                  }
                  onClick={() =>
                    submit('queue', { approval, confirm: true, due: when ? Date.parse(when) : undefined })
                  }
                >
                  {when ? '确认排期并发送' : '确认立即发送'}
                </Button>
              </>
            )}
            {error && <span className="bad">{error}</span>}
          </div>
        </Modal>
      )}
    </>
  )
}
