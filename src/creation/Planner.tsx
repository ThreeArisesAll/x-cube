import { locked, deliveryLabel } from '../../shared/delivery'
import { useState } from 'react'
import { CalendarDays, ChevronLeft, ChevronRight, Clock3, Plus } from 'lucide-react'
import { columns, planItems, dayStamp, monthDays } from '../../shared/planner'
import type { PlanItem, Stage } from '../../shared/planner'
import { goals } from '../../shared/creator'
import { ideaStages } from '../../shared/ideas'
import type { Idea } from '../../shared/ideas'
import { A, useApp, t, useGo } from '../core'
import { Box, Button, Modal, Tag } from '../components/ui'
import { IdeaForm, localTime } from './IdeaForm'

function TimeForm({ item, initial, close }: { item: PlanItem; initial: number; close: () => void }) {
  const { act } = useApp()
  const [when, choose] = useState(localTime(initial))
  const due = Date.parse(when)
  const save = async (clear = false) => {
    const result = item.idea
      ? await act('idea', { id: item.id, expected: item.idea.updated, due: clear ? null : due })
      : await act('draft', { id: item.id, expected: item.draft!.updated, scheduled: clear ? null : due })
    if (result !== undefined) close()
  }
  return (
    <Modal title={item.idea ? '安排选题时间' : '设置发布提醒'} close={close}>
      <div className="stack">
        <b className="clamp">{item.title}</b>
        <label className="field">
          {t('本机时间')}
          <input type="datetime-local" value={when} onChange={(e) => choose(e.target.value)} />
        </label>
        <p className="muted">
          {t(item.idea ? '只安排创作计划。' : '到时提醒，不自动发帖。保存时间后移到待发布。')}
        </p>
        <div className="actions">
          <Button tone="primary" disabled={!(due > Date.now())} onClick={() => save()}>
            确认时间
          </Button>
          {item.at && <Button onClick={() => save(true)}>移除时间</Button>}
        </div>
      </div>
    </Modal>
  )
}
function ItemCard({
  item,
  move,
  edit,
  plan,
}: {
  item: PlanItem
  move: (s: Stage) => void
  edit: () => void
  plan: () => void
}) {
  const d = item.draft
  const i = item.idea
  const published = d?.status === '已发布',
    frozen = locked(d?.delivery)
  return (
    <article
      className="plan-card stack-sm"
      draggable={!published && !frozen}
      onDragStart={(e) => {
        e.dataTransfer.setData('text/plain', item.id)
        e.dataTransfer.effectAllowed = 'move'
      }}
    >
      <div className="line wrap">
        {i ? (
          <Tag>{i.priority + '优先级'}</Tag>
        ) : d?.brief ? (
          <Tag>{goals[d.brief.goal]}</Tag>
        ) : (
          <Tag>{item.stage}</Tag>
        )}
        {d?.selected && <small className="good">{t('已选')}</small>}
        {d?.review && <small className="good">{t('已复盘')}</small>}
      </div>
      {i ? (
        <button type="button" className="plan-title" onClick={edit}>
          {i.title}
        </button>
      ) : (
        <A className="plan-title" to={'/drafts?draft=' + item.id}>
          {item.title}
        </A>
      )}
      {d?.brief?.topic && <p className="small muted clamp">{d.text}</p>}
      {i?.angle && <p className="small muted clamp">{i.angle}</p>}
      {item.at && (
        <small className="line wrap muted">
          <Clock3 size={13} />
          {localTime(item.at).replace('T', ' ').slice(5)}
        </small>
      )}
      {frozen && d?.delivery && <small>{t(deliveryLabel[d.delivery.state])}</small>}
      {!published && !frozen && (
        <select
          aria-label={t('移动阶段')}
          value={item.stage}
          onChange={(e) => move(e.target.value as Stage)}
        >
          {(i ? ideaStages : ['写作中', '待发布']).map((s) => (
            <option value={s} key={s}>
              {t(s)}
            </option>
          ))}
        </select>
      )}
      <div className="actions">
        {i && (
          <A className="link small" to={'/studio?idea=' + i.id}>
            开始写
          </A>
        )}
        {d && (
          <A
            className="link small"
            to={published ? '/studio?tab=review&draft=' + d.id : '/drafts?draft=' + item.id}
          >
            {t(published ? '复盘' : '打开稿件')}
          </A>
        )}
        {!published && !frozen && (
          <button type="button" className="link small" onClick={plan}>
            {t(item.at ? '改期' : '排期')}
          </button>
        )}
      </div>
    </article>
  )
}
export function Planner({ calendar }: { calendar: boolean }) {
  const { w, act, toast } = useApp()
  const go = useGo()
  const [idea, edit] = useState<Partial<Idea> | null>(null)
  const [time, plan] = useState<{ item: PlanItem; initial: number } | null>(null)
  const [month, change] = useState(() => new Date())
  const [date, select] = useState(dayStamp(new Date()))
  const [view, set] = useState('全部')
  const [search, find] = useState('')
  const rows = planItems(w, Date.now()).filter((item) =>
    [item.title, item.idea?.notes, item.draft?.text].join(' ').toLowerCase().includes(search.toLowerCase()),
  )
  const byDay = Object.groupBy(rows, (r) => (r.at ? dayStamp(new Date(r.at)) : 'unscheduled'))
  function shift(n: number) {
    const d = new Date(month.getFullYear(), month.getMonth() + n, 1, 12)
    change(d)
    select(dayStamp(d))
  }
  function move(item: PlanItem, stage: Stage) {
    const { draft: d, idea: i } = item
    if (stage === item.stage) return
    if (i) {
      if (stage === '写作中') return go('/studio?idea=' + i.id)
      if (ideaStages.some((x) => x === stage))
        return act('idea', { id: i.id, expected: i.updated, stage }, '已移动选题')
    }
    if (d?.status === '草稿' && (stage === '写作中' || stage === '待发布')) {
      if (stage === '写作中' && d.scheduled && !window.confirm(t('移回写作中会取消提醒，继续吗？'))) return
      return act('draft', { id: d.id, expected: d.updated, ready: stage === '待发布' }, '已移动稿件')
    }
    if (d && stage === '已发布') return go('/drafts?draft=' + d.id + '&register=1')
    toast('请先完成起草或登记实际发布链接，复盘状态由发布记录决定。')
  }
  function handleDrop(id: string, fn: (item: PlanItem) => void) {
    const item = rows.find((r) => r.id === id)
    if (item && !locked(item.draft?.delivery) && item.draft?.status !== '已发布') fn(item)
  }
  const card = (r: PlanItem) => (
    <ItemCard
      key={r.id}
      item={r}
      edit={() => edit(r.idea!)}
      move={(s) => move(r, s)}
      plan={() =>
        plan({ item: r, initial: r.at || (calendar ? +new Date(date + 'T18:00') : Date.now() + 3600000) })
      }
    />
  )
  const today = dayStamp(new Date())
  const days = monthDays(month)
  return (
    <div className="stack">
      <div className="between">
        <div className="line studio-search">
          <input
            type="search"
            value={search}
            onChange={(e) => find(e.target.value)}
            placeholder={t('搜索选题和稿件')}
          />
          {!calendar && (
            <select aria-label={t('筛选阶段')} value={view} onChange={(e) => set(e.target.value)}>
              {['全部', ...columns].map((c) => (
                <option key={c} value={c}>
                  {t(c)}
                </option>
              ))}
            </select>
          )}
        </div>
        <div className="actions">
          <A className="btn" to={calendar ? '/studio?tab=board' : '/studio?tab=calendar'}>
            {t(calendar ? '看板视图' : '日历视图')}
          </A>
          <Button tone="primary" onClick={() => edit(calendar ? { due: +new Date(date + 'T18:00') } : {})}>
            <Plus />
            {t('新建选题')}
          </Button>
        </div>
      </div>
      {calendar && (
        <details className="inset">
          <summary>{t(w.canPublish ? '本账号已启用可选的自动发布' : '发布方式与设置')}</summary>
          <div className="stack-sm mt">
            <p>{t('日历排期只设置提醒。可随时在草稿箱打开 X 手动发布，再登记链接。')}</p>
            {w.canPublish ? (
              <p>
                {t('需要自动发送时，在草稿箱逐稿输入确认码并确认费用。排队中可取消，发送后请核对回执。')}
              </p>
            ) : (
              <p>
                {t(
                  '自动发布默认关闭。仅在可信电脑配置发布账号、用户令牌和独立确认码后，可在对应具名工作区逐稿授权。详见项目 README 的「可选自动发布」。',
                )}
              </p>
            )}
            <A className="link" to="/drafts">
              打开草稿箱
            </A>
          </div>
        </details>
      )}
      {calendar ? (
        <div className="calendar-layout">
          <Box
            icon={CalendarDays}
            title={month.getFullYear() + ' / ' + String(month.getMonth() + 1).padStart(2, '0')}
            extra={
              <div className="line">
                <Button size="sm" aria-label={t('上个月')} onClick={() => shift(-1)}>
                  <ChevronLeft />
                </Button>
                <Button
                  size="sm"
                  onClick={() => {
                    change(new Date())
                    select(today)
                  }}
                >
                  今天
                </Button>
                <Button size="sm" aria-label={t('下个月')} onClick={() => shift(1)}>
                  <ChevronRight />
                </Button>
              </div>
            }
          >
            <div className="studio-calendar">
              {['一', '二', '三', '四', '五', '六', '日'].map((s) => (
                <small key={s}>{t('周' + s)}</small>
              ))}
              {days.map((d) => {
                const key = dayStamp(d)
                const entries = byDay[key] || []
                return (
                  <button
                    type="button"
                    key={key}
                    aria-label={key + ' · ' + entries.length}
                    aria-pressed={key === date}
                    data-today={key === today}
                    data-month={d.getMonth() === month.getMonth()}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => {
                      e.preventDefault()
                      handleDrop(e.dataTransfer.getData('text/plain'), (item) => {
                        select(key)
                        plan({
                          item,
                          initial: +new Date(key + 'T' + (localTime(item.at).slice(11) || '18:00')),
                        })
                      })
                    }}
                    onClick={() => select(key)}
                  >
                    <b>{d.getDate()}</b>
                    {entries.length > 0 && <small className="day-count">{entries.length}</small>}
                    {entries.slice(0, 2).map((i) => (
                      <span key={i.id} className={'ellipsis ' + (i.draft?.url ? 'good' : 'accent')}>
                        {localTime(i.at).slice(11)} {i.title}
                      </span>
                    ))}
                  </button>
                )
              })}
            </div>
            <p className="muted small mt">
              {t('按本机时间显示。已发布优先按原帖时间，未收录时用登记时间。选择日期可查看当天计划。')}
            </p>
          </Box>
          <div className="stack">
            <Box title={date}>
              <div className="stack-sm">
                {byDay[date]?.map(card) || <span className="muted">{t('当天暂无安排')}</span>}
              </div>
            </Box>
            <Box title={t('未安排') + ' · ' + (byDay.unscheduled?.length || 0)}>
              <div className="stack-sm">
                {byDay.unscheduled?.map(card) || <span className="muted">{t('暂无待排期稿件')}</span>}
              </div>
            </Box>
          </div>
        </div>
      ) : (
        <>
          <p className="muted small">
            {t(
              '拖动卡片或用下拉框调整阶段。选定版本后隐藏同组未选稿，可在草稿箱查看。发布满 24 小时后进入待复盘。',
            )}
          </p>
          <div className={'pipeline ' + (view === '全部' ? '' : 'single')}>
            {columns
              .filter((c) => view === '全部' || view === c)
              .map((c) => {
                const items = rows.filter((r) => r.stage === c)
                return (
                  <section
                    key={c}
                    className="pipeline-column"
                    aria-label={t(c)}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => {
                      e.preventDefault()
                      handleDrop(e.dataTransfer.getData('text/plain'), (item) => move(item, c))
                    }}
                  >
                    <h2 className="between">
                      {t(c)} <span className="muted small">{items.length}</span>
                    </h2>
                    <div className="pipeline-items">{items.map(card)}</div>
                    {!items.length && <span className="small muted">{t('暂无内容')}</span>}
                    {ideaStages.some((x) => x === c) && (
                      <button className="link small" onClick={() => edit({ stage: c as Idea['stage'] })}>
                        <Plus size={14} />
                        {t('选题')}
                      </button>
                    )}
                  </section>
                )
              })}
          </div>
        </>
      )}
      {idea && <IdeaForm initial={idea} close={() => edit(null)} />}
      {time && <TimeForm {...time} close={() => plan(null)} />}
    </div>
  )
}
