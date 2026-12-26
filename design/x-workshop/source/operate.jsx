import React, { useState, useEffect } from 'react'
import {
  ChevronLeft,
  ChevronRight,
  Plus,
  ArrowUpRight,
  Check,
  Clock,
  CalendarPlus,
  Bookmark,
  ArrowRight,
  ArrowDownToLine,
  LockKeyhole,
  Copy,
  NotebookPen,
} from 'lucide-react'
import {
  languageOf,
  useX,
  t,
  fmt,
  day,
  time,
  when,
  blank,
  id,
  labelOf,
  Btn,
  Go,
  Panel,
  Tabs,
  Tag,
  Modal,
  Row,
  Field,
  Empty,
  cap,
  Find,
  works,
  copyText,
} from './core'
import { makeIdea } from './discover'
const stages = [
  '灵感|Spark',
  '待研究|Research',
  '待创作|Ready',
  '写作中|Writing',
  '待发布|Scheduled',
  '已发布|Published',
  '待复盘|To review',
]
function phase(x) {
  if (x.kind) return x.stage || 0
  if (x.published) return !x.reviewed && Date.now() - x.publishedAt >= 864e5 ? 6 : 5
  return x.due || x.ready ? 4 : 3
}
function PageTabs({ routes, names }) {
  const { go, route } = useX()
  return <Tabs items={routes.map((s, i) => [s, names[i]])} value={route} set={go} />
}
function Plan() {
  const { db, route, go, patch, open, edit } = useX()
  const [date, focus] = useState(db.calendarDate || day(new Date())),
    [m, set] = useState(db.calendarDate ? new Date(db.calendarDate + 'T12:00') : new Date()),
    [drag, take] = useState()
  useEffect(() => {
    if (db.calendarDate) {
      focus(db.calendarDate)
      set(new Date(db.calendarDate + 'T12:00'))
    }
  }, [db.calendarDate, db.reminderVersion])
  const q = db.query || '',
    s = db.filter ?? -1
  const tracked = new Set(db.drafts.filter((d) => !d.archived).map((d) => d.source))
  const rows = [
    ...db.items.filter((i) => i.kind === 'idea' && !tracked.has(i.id)),
    ...db.drafts.filter((d) => !d.archived),
  ].filter((d) => labelOf(d).toLowerCase().includes(q.toLowerCase()) && (s === -1 || phase(d) === s))
  const due = (d) => (d.published ? day(new Date(d.publishedAt)) : d.due?.slice(0, 10))
  const agenda = rows.filter((x) => due(x) === date)
  const y = m.getFullYear(),
    month = m.getMonth(),
    off = (new Date(y, month, 1).getDay() + 6) % 7
  function move(step) {
    const d = new Date(y, month + step, 1)
    set(d)
    focus(day(d))
  }
  function tile(x) {
    const n = phase(x)
    return (
      <article
        className="tile stack mini"
        key={x.id}
        draggable={n < 5}
        onDragStart={() => take(x)}
        onDragEnd={() => take(null)}
      >
        <button className="text-link" onClick={() => (x.kind ? open('item', x) : edit(x))}>
          {cap(labelOf(x), 80)}
        </button>
        {x.due && <small>{x.due.replace('T', ' ')}</small>}
        {n < 5 ? (
          <Row>
            <Btn tone="link" icon={CalendarPlus} onClick={() => open('schedule', x)}>
              {t(x.due ? '改期|Edit time' : '排期|Schedule')}
            </Btn>
            <Btn
              tone="ghost"
              icon={ArrowRight}
              label="移动阶段|Move stage"
              onClick={() => open('move', x)}
            />
          </Row>
        ) : (
          <Go to="review" tone="link" />
        )}
      </article>
    )
  }
  return (
    <>
      <Panel className="stack tight">
        <Row spread>
          <PageTabs routes={['plan', 'calendar']} names={['看板|Board', '日历|Calendar']} />
          <Row>
            <Find value={q} set={(query) => patch({ query })} label="搜索内容计划|Search plans" />
            <select
              className="auto"
              aria-label={t('阶段|Stage')}
              value={s}
              onChange={(e) => patch({ filter: +e.target.value })}
            >
              <option value={-1}>{t('全部阶段|All stages')}</option>
              {stages.map((s, i) => (
                <option key={i} value={i}>
                  {t(s)}
                </option>
              ))}
            </select>
          </Row>
          <Btn icon={Plus} tone="primary" onClick={() => open('form', 'idea')}>
            {t('新建选题|New idea')}
          </Btn>
        </Row>
        <small>
          <Clock /> {t('用本机时间设置提醒，不会自动发布。|Reminders use local time and never publish.')}
        </small>
      </Panel>
      {route === 'plan' ? (
        <div className="board">
          {stages.map((v, i) => {
            const l = rows.filter((x) => phase(x) === i)
            if (s !== -1 && s !== i) return null
            return (
              <section
                className={'lane stage' + i}
                key={v}
                onDragOver={(e) => {
                  if (drag && (drag.kind ? i < 3 : i === 3 || i === 4)) e.preventDefault()
                }}
                onDrop={(e) => {
                  e.preventDefault()
                  if (drag) open('move', { ...drag, target: i })
                  take(null)
                }}
              >
                <Row spread>
                  <h3>{t(v)}</h3>
                  <span>{l.length}</span>
                </Row>
                {l.map(tile)}
                {!l.length && (
                  <small>
                    {t(
                      i < 3
                        ? '暂无选题|No ideas'
                        : i === 6
                          ? '满 24 小时后可复盘|Available after 24h'
                          : '暂无稿件|No drafts',
                    )}
                  </small>
                )}
              </section>
            )
          })}
        </div>
      ) : (
        <div className="cols">
          <Panel className="stack">
            <Row spread>
              <h2>
                {y} / {String(month + 1).padStart(2, '0')}
              </h2>
              <Row>
                <Btn label="上月|Previous month" icon={ChevronLeft} onClick={() => move(-1)} />
                <Btn
                  onClick={() => {
                    set(new Date())
                    focus(day(new Date()))
                  }}
                >
                  {t('今天|Today')}
                </Btn>
                <Btn label="下月|Next month" icon={ChevronRight} onClick={() => move(1)} />
              </Row>
            </Row>
            <div className="calendar">
              {['一|M', '二|T', '三|W', '四|T', '五|F', '六|S', '日|S'].map((v) => (
                <small key={v}>{t(v)}</small>
              ))}
              {Array.from(
                { length: Math.ceil((new Date(y, month + 1, 0).getDate() + off) / 7) * 7 },
                (_, i) => {
                  const d = new Date(y, month, 1 + i - off),
                    str = day(d),
                    l = rows.filter((x) => due(x) === str)
                  return (
                    <button
                      key={i}
                      className={d.getMonth() === month ? 'day' : 'day outside'}
                      aria-label={
                        String(d.getDate()) +
                        (l.length ? ' ' + cap(labelOf(l[0]), 7) : '') +
                        ' · ' +
                        str +
                        ' · ' +
                        l.length +
                        t(' 项| items')
                      }
                      aria-pressed={date === str}
                      onClick={() => focus(str)}
                    >
                      <span>{d.getDate()}</span>
                      {!!l.length && (
                        <>
                          <i />
                          <small>{cap(labelOf(l[0]), 7)}</small>
                        </>
                      )}
                    </button>
                  )
                },
              )}
            </div>
          </Panel>
          <aside className="tray stack">
            <h2>{date}</h2>
            {agenda.length ? agenda.map(tile) : <p>{t('当天没有安排。|Nothing scheduled.')}</p>}
            <Btn
              disabled={!rows.some((x) => !x.published) || date < day(new Date())}
              icon={Plus}
              onClick={() =>
                open('schedule', {
                  ...rows.find((x) => !x.published),
                  prefill:
                    Date.parse(date + 'T10:00') > Date.now()
                      ? date + 'T10:00'
                      : date === day(new Date()) && new Date().getHours() < 23
                        ? date + 'T' + String(new Date().getHours() + 1).padStart(2, '0') + ':00'
                        : when(),
                })
              }
            >
              {t('添加提醒|Add reminder')}
            </Btn>
          </aside>
        </div>
      )}
    </>
  )
}
const replies = [
  ['周小河', '如果错的是数量，还是先让店主对一遍吗？', '五金店的手写单', '提及我|Mention'],
  ['晴川', '能不能分享一张把责任人写清楚的报价单？', '一张报价单里的三种时间', '观察名单|Watchlist'],
  ['黎明', '我们试过录音，最后要花多久核对文字？', '记录一次现场访谈', '公开讨论|Public thread'],
]
function Engage() {
  const { route, db, open } = useX(),
    [filter, set] = useState(0)
  const reader = route === 'readers'
  const rows = replies
    .map((r, i) => [...r, i])
    .filter(
      (r) =>
        !db.empty &&
        (!filter ||
          (filter === 1 && r[4] === 0) ||
          (filter === 2 && db.notes[r[4]]?.remind) ||
          (filter === 3 && db.notes[r[4]]?.link)),
    )
  return (
    <Panel className="stack">
      <Row spread>
        <PageTabs routes={['engage', 'readers']} names={['互动跟进|Follow-ups', '读者需求|Reader needs']} />
        <Btn icon={ArrowDownToLine} onClick={() => open('csv', 'readers')}>
          {t('导入评论|Import replies')}
        </Btn>
      </Row>
      {reader ? (
        <p>
          {t(
            '回看提问者的原话，再决定是否写一篇公开回应。仅含已收录的公开回复。|Review the original question before writing publicly. Sampled public replies only.',
          )}
        </p>
      ) : (
        <Tabs
          value={filter}
          set={set}
          items={['全部|All', '提及我|Mentions', '待跟进|Follow up', '已回复|Replied']}
        />
      )}
      <div className="list">
        {rows.map(([who, q, post, kind, i]) => (
          <article key={i} className="stack tight">
            <Row>
              <span className="avatar">{who[0]}</span>
              <strong>{who}</strong>
              <Tag>{t(kind)}</Tag>
              <small>{post}</small>
            </Row>
            <h2 className="quote" lang={languageOf(q)}>
              {q}
            </h2>
            {db.notes[i]?.memo && (
              <small>
                <LockKeyhole /> {db.notes[i].memo}
              </small>
            )}
            {db.notes[i]?.remind && <small>{db.notes[i].remind}</small>}
            <Row>
              <Btn
                tone="subtle"
                icon={Bookmark}
                onClick={() => open('form', makeIdea(q, '', who + ' · ' + post, { quote: q }))}
              >
                {t('从需求建选题|Make idea')}
              </Btn>
              <Btn tone="ghost" icon={NotebookPen} onClick={() => open('follow', i)}>
                {t('记录跟进|Log follow-up')}
              </Btn>
              <Btn tone="ghost" icon={ArrowUpRight} onClick={() => open('comment', i)}>
                {t('去 X 评论|Reply on X')}
              </Btn>
            </Row>
          </article>
        ))}
        {!rows.length && (
          <Empty
            title="还没有相符的讨论|No matching threads"
            desc="可以先关注一位作者，或从自己的作品导入评论。|Watch an author or import replies."
          >
            <Go to="watch" tone="subtle" />
          </Empty>
        )}
      </div>
    </Panel>
  )
}
const scans = [
  [3200, 2260, null, 950],
  [12400, 8250, 5630, 4300],
  [22600, 16800, 12000, 6500],
  [null, 20800, 15200, 9800],
]
function Review() {
  const { db, route, open, patch, go } = useX(),
    [window, set] = useState(2)
  const trials = route === 'trials',
    nums = scans[window],
    count = nums.filter((x) => x != null).length
  return (
    <>
      <Panel>
        <Row spread>
          <PageTabs routes={['review', 'trials']} names={['作品表现|Results', '创作实验|Experiments']} />
          <Row>
            {trials ? (
              <Btn tone="primary" icon={Plus} onClick={() => open('trial')}>
                {t('新建实验|New experiment')}
              </Btn>
            ) : (
              <>
                <Btn onClick={() => open('csv', 'review')}>{t('导入个人分析|Import insights')}</Btn>
                <Btn tone="primary" icon={Plus} onClick={() => open('publish', blank())}>
                  {t('独立登记|Register post')}
                </Btn>
              </>
            )}
          </Row>
        </Row>
      </Panel>
      {trials ? (
        <Panel className="stack">
          <h2>{t('开头写现场，读者更愿意收藏吗？|Do scene openings attract more saves?')}</h2>
          <p>
            {t(
              '24 小时每千次曝光收藏 · 组内中位数 · 示例|Saves per 1K views at 24h · Group medians · Example',
            )}
          </p>
          {['A · 现场开头|A · Scene', 'B · 观点开头|B · Claim'].map((v, i) => (
            <div key={v} className="stack mini">
              <Row spread>
                <b>{t(v)}</b>
                <span>
                  {[15.2, 11.6][i]} · n = {[6, 5][i]}
                </span>
              </Row>
              <meter max={20} value={[15.2, 11.6][i]} aria-label={t(v)} />
            </div>
          ))}
          <p className="notice">
            {t(
              '现场组更高，题材与发帖时间也不同。再做一组同主题对照。|Scene openings led. Topics and timing also varied. Repeat with matched topics.',
            )}
          </p>
          <Row>
            <Btn
              onClick={() =>
                open('form', makeIdea('同一主题的两种开头', '让两组都谈现场交接，只换第一句。', '创作实验'))
              }
            >
              {t('用建议建题|Turn into idea')}
            </Btn>
          </Row>
          {db.experiments.map((x) => (
            <article className="line-top" key={x.id}>
              <h3 lang={languageOf(x.title)}>{x.title}</h3>
              <p>
                A · {x.a} / B · {x.b}
              </p>
              <small>
                {t('每组至少|Minimum per group')} {x.n}
              </small>
            </article>
          ))}
        </Panel>
      ) : db.empty && !db.drafts.some((d) => d.published) ? (
        <Panel>
          <Empty
            title="还没有登记的作品|No registered posts"
            desc="手动发布后，登记 X 原帖链接。|Register the original after posting."
          >
            <Go to="drafts" tone="subtle" />
          </Empty>
        </Panel>
      ) : (
        <div className="cols">
          <Panel className="stack">
            <Row spread>
              <h2>{t('同窗曝光|Views at the same age')}</h2>
              <Tabs
                value={window}
                set={set}
                items={['1 小时|1 h', '6 小时|6 h', '24 小时|24 h', '7 天|7 d']}
              />
            </Row>
            <small>
              {t('实测覆盖|Coverage')} {db.empty ? 0 : count} / {db.empty ? 0 : 4} ·{' '}
              {t('横线代表缺测，0 代表实测为零。|Dash means missing. Zero is observed.')}
            </small>
            <div className="list">
              {!db.empty &&
                works.slice(0, 4).map((w, i) => (
                  <button key={i} className="review-row" onClick={() => open('reviewItem', { i, window })}>
                    <Row spread>
                      <span lang={languageOf(w[0])}>{w[0]}</span>
                      <b>{fmt(nums[i])}</b>
                    </Row>
                    {nums[i] != null && <meter max={Math.max(...nums)} value={nums[i]} aria-label={w[0]} />}
                  </button>
                ))}
            </div>
            <h3>{t('已登记原帖|Registered posts')}</h3>
            {db.drafts
              .filter((x) => x.published)
              .map((x) => (
                <Row spread key={x.id}>
                  <span>{cap(labelOf(x), 55)}</span>
                  <Btn onClick={() => open('reviewNote', x)}>
                    {t(x.reviewed ? '查看记录|View note' : '记录复盘|Add review')}
                  </Btn>
                </Row>
              ))}
          </Panel>
          <aside className="tray stack">
            <h2>{t('下一篇怎么试|Next test')}</h2>
            <p>
              {t(
                '比较相同作者、同类作品、相同窗口。至少三条样本再看中位数，不能据此判断因果。|Compare like posts by the same author over matched windows. At least three samples. No causal inference.',
              )}
            </p>
            <Go to="trials" tone="subtle" />
          </aside>
        </div>
      )}
    </>
  )
}
function Ops() {
  const { open, db } = useX()
  return (
    <div className="cols">
      <Panel className="stack">
        <Row spread>
          <h2>{t('X 发布与预算|X publishing and budget')}</h2>
          <Tag tone="warm">{t('未授权|Not authorized')}</Tag>
        </Row>
        <p>
          {t(
            '默认手动发布。API 投递需要单独授权、逐稿核对并确认，可能产生费用。|Publish manually by default. API jobs require separate authorization and confirmation and may incur charges.',
          )}
        </p>
        <div className="list">
          {[
            ['今日估算|Today', '$0.000'],
            ['本月估算|This month', '$0.000'],
            ['请求次数|Requests', '0'],
            ['工作区预算|Budget', db.budget ? '$' + db.budget : '—'],
          ].map(([s, v]) => (
            <Row key={s} spread>
              <span>{t(s)}</span>
              <b className="num">{v}</b>
            </Row>
          ))}
        </div>
        <Row>
          <Btn onClick={() => open('budget')}>{t('设置示例预算|Demo budget')}</Btn>
          <Btn disabled>{t('授权 X API · 原型停用|Authorize API unavailable')}</Btn>
        </Row>
        <small>
          {t(
            '含失败与重试，不含模型订阅。估算仅供核对。|Includes failures and retries, excludes subscriptions. Estimates only.',
          )}
        </small>
      </Panel>
      <aside className="tray stack">
        <h2>{t('投递任务|Delivery jobs')}</h2>
        <p>{t('目前没有自动投递。日历只记录提醒。|No API jobs. Calendar entries are reminders.')}</p>
        <Go to="calendar" tone="subtle" />
        <Go to="drafts" />
        <Btn onClick={() => open('authorization')}>{t('查看投递确认流程|Review delivery checks')}</Btn>
      </aside>
    </div>
  )
}
export function Operate() {
  const { route } = useX()
  if (['plan', 'calendar'].includes(route)) return <Plan />
  if (['engage', 'readers'].includes(route)) return <Engage />
  if (route === 'ops') return <Ops />
  return <Review />
}

export function OperationsDialogs() {
  const {
    modal: { type: k, value: v },
    db,
    patch,
    changeDraft,
    go,
    open,
    pop,
    notify,
  } = useX()
  const [data, set] = useState(() =>
    k === 'schedule'
      ? { date: v.prefill || v.due || when(), row: v.id }
      : k === 'follow'
        ? db.notes[v] || {}
        : k === 'move'
          ? { stage: v.target ?? phase(v) }
          : k === 'reviewNote'
            ? v.reviewData || {}
            : {},
  )
  const update = (o) => set((s) => ({ ...s, ...o })),
    bind = (name) => ({ value: data[name] ?? '', onChange: (e) => update({ [name]: e.target.value }) })
  const exit = (s) => {
    pop()
    notify(t(s))
  }
  const planChange = (x, newValues) => {
    if (x.kind) patch({ items: db.items.map((i) => (x.id === i.id ? { ...i, ...newValues } : i)) })
    else changeDraft(x, newValues)
  }
  switch (k) {
    case 'schedule': {
      const list = [
        ...db.drafts.filter((x) => !x.archived && !x.published),
        ...db.items.filter(
          (i) => i.kind === 'idea' && !db.drafts.some((d) => !d.archived && d.source === i.id),
        ),
      ]
      const row = list.find((i) => i.id === data.row) || v,
        invalid = !(Date.parse(data.date) > Date.now())
      return (
        <Modal title="设置提醒|Schedule reminder">
          {v.prefill ? (
            <Field title="选择作品|Choose work">
              <select {...bind('row')}>
                {list.map((x) => (
                  <option key={x.id} value={x.id}>
                    {cap(labelOf(x), 39)}
                  </option>
                ))}
              </select>
            </Field>
          ) : (
            <h3>{cap(labelOf(row))}</h3>
          )}
          <Field title="本机时间|Local time">
            <input type="datetime-local" {...bind('date')} />
          </Field>
          {invalid && (
            <p role="alert" className="error">
              {t('请选择未来的时间。|Choose a future time.')}
            </p>
          )}
          <p className="notice">
            {t('仅设置提醒，不会自动发送到 X。|Reminder only. No automatic publishing.')}
          </p>
          <Row>
            <Btn
              tone="primary"
              disabled={invalid}
              onClick={() => {
                planChange(row, { due: data.date })
                patch({ calendarDate: data.date.slice(0, 10), reminderVersion: id() })
                exit('提醒已加入日历|Reminder added')
              }}
            >
              {t('确认时间|Set time')}
            </Btn>
            {row.due && (
              <Btn
                onClick={() => {
                  planChange(row, { due: null, ready: false })
                  exit('已移除时间|Reminder removed')
                }}
              >
                {t('移除时间|Remove time')}
              </Btn>
            )}
          </Row>
        </Modal>
      )
    }
    case 'move':
      return (
        <Modal title="移动阶段|Move stage">
          <h3>{cap(labelOf(v))}</h3>
          <Tabs
            items={stages.map((s, i) => [i, s]).slice(...(v.kind ? [0, 3] : [3, 5]))}
            value={data.stage}
            set={(stage) => update({ stage })}
          />
          <p>
            {t(
              '移动不会发布作品。回到写作中会取消已有提醒。|Moving will not publish. Returning to writing removes the reminder.',
            )}
          </p>
          <Btn
            tone="primary"
            onClick={() => {
              planChange(
                v,
                v.kind
                  ? { stage: data.stage }
                  : { ready: data.stage === 4, due: data.stage === 3 ? null : v.due },
              )
              exit('阶段已更新|Stage changed')
            }}
          >
            {t('确认移动|Move')}
          </Btn>
        </Modal>
      )
    case 'publish': {
      const link = data.url
        ?.trim()
        .match(/^https:\/\/(?:www\.)?(?:x|twitter)\.com\/([A-Za-z0-9_]{1,15})\/status\/(\d+)(?:\?.*)?$/i)
      const valid =
        link &&
        (!db.profile.handle || link[1].toLowerCase() === db.profile.handle.toLowerCase()) &&
        !db.drafts.some((x) => x.published?.match(/status\/(\d+)/)?.[1] === link[2])
      return (
        <Modal title="手动发布与登记|Manual publishing">
          {v.body ? (
            <>
              <p>{cap(v.body, 150)}</p>
              <Row>
                <Btn
                  icon={Copy}
                  onClick={() => {
                    copyText(v.body, (s) => update({ copied: s }))
                  }}
                >
                  {t('复制正文|Copy text')}
                </Btn>
                <Btn disabled icon={ArrowUpRight}>
                  {t('打开 X 撰写框 · 原型停用|Open X unavailable')}
                </Btn>
              </Row>
              {data.copied && <small>{data.copied}</small>}
            </>
          ) : (
            <Field title="作品标题|Title" {...bind('title')} />
          )}
          <p className="notice">
            {t(
              '仅在演示中登记，不联网、不发送。请核对账号、配图和串推顺序。|Demo registration only. No network or publishing. Check account, media and thread order.',
            )}
          </p>
          <Field
            title="已发布原帖链接|Published URL"
            placeholder={'https://x.com/' + (db.profile.handle || 'name') + '/status/123'}
            {...bind('url')}
          />
          {data.url && !valid && (
            <p className="error" role="alert">
              {t('检查完整链接、账号和重复编号。|Check link, account or duplicate ID.')}
            </p>
          )}
          <label className="check">
            <input
              type="checkbox"
              checked={!!data.confirm}
              onChange={(e) => update({ confirm: e.target.checked })}
            />
            {t('已人工核对原帖|I have checked the post')}
          </label>
          <Btn
            tone="primary"
            disabled={!valid || !data.confirm || (!v.body && !data.title?.trim())}
            onClick={() => {
              const d = {
                ...(db.drafts.find((z) => z.id === v.id) || v),
                title: data.title || v.title,
                published: data.url,
                publishedAt: Date.now(),
                due: null,
              }
              patch({
                drafts: [d, ...db.drafts.filter((x) => x.id !== d.id)],
                editor: db.editor.id === d.id ? blank() : db.editor,
              })
              go('review')
              notify(t('已模拟登记，未发布|Registered in demo only'))
            }}
          >
            {t('标记已发布|Mark published')}
          </Btn>
        </Modal>
      )
    }
    case 'authorization':
      return (
        <Modal title="通过 X API 发布|Publish via X API">
          <Row spread>
            <strong>{t('发布账号|Publishing account')}</strong>
            <Tag tone="warm">{t('未授权|Not authorized')}</Tag>
          </Row>
          <p>
            {t(
              '逐稿核对账号、正文、配图与时间。身份确认、上传媒体和发帖都可能产生费用。长文请到 X 文章编辑器手动发布。|Check account, text, media and time for every post. Verification, uploads and posts can cost money. Publish articles manually.',
            )}
          </p>
          <p className="warning">
            {t(
              '若结果不确定，请先核对 X。已发送的串推片段不得重复投递。|Check X first if the result is uncertain. Never resend successful parts.',
            )}
          </p>
          <Field
            title="本机发布确认码|Local confirmation code"
            type="password"
            disabled
            placeholder={t('原型不接收凭据|Credentials disabled')}
          />
          <label className="check">
            <input type="checkbox" disabled />
            {t('已核对本次作品和费用|I checked this post and its costs')}
          </label>
          <Row>
            <Btn disabled>{t('确认发送|Confirm send')}</Btn>
            <Btn onClick={pop}>{t('取消|Cancel')}</Btn>
          </Row>
        </Modal>
      )
    case 'budget':
      return (
        <Modal title="预算演示|Demo budget">
          <Field title="每月上限（美元）|Monthly limit (USD)" type="number" min="0" {...bind('budget')} />
          <small>
            {t('仅修改展示值，不影响 X 费用或授权。|Display only. No change to X billing or permissions.')}
          </small>
          <Btn
            tone="primary"
            disabled={!data.budget || +data.budget < 0}
            onClick={() => {
              patch({ budget: data.budget })
              exit('已更新示例预算|Sample updated')
            }}
          >
            {t('保存|Save')}
          </Btn>
        </Modal>
      )
    case 'follow':
      return (
        <Modal title="记录跟进|Record follow-up">
          <h3 lang={languageOf(replies[v][1])}>{replies[v][1]}</h3>
          <Field title="私有备注|Private note">
            <textarea {...bind('memo')} />
          </Field>
          <Field
            title="回复链接（选填）|Reply URL (optional)"
            placeholder="https://x.com/…"
            {...bind('link')}
          />
          <Field title="下次提醒|Next reminder" type="datetime-local" {...bind('remind')} />
          <Field title="互动结果|Outcome">
            <select {...bind('result')}>
              {['未确认|Unknown', '咨询|Enquiry', '成交|Sale'].map((s, i) => (
                <option value={i} key={s}>
                  {t(s)}
                </option>
              ))}
            </select>
          </Field>
          <Btn
            tone="primary"
            disabled={!!data.link && !/^https:\/\/x\.com\/\w+\/status\/\d+/.test(data.link)}
            onClick={() => {
              patch({ notes: { ...db.notes, [v]: data } })
              exit('已保存跟进|Follow-up saved')
            }}
          >
            {t('保存跟进|Save follow-up')}
          </Btn>
        </Modal>
      )
    case 'comment':
      return (
        <Modal title="去 X 评论|Reply on X">
          <p lang={languageOf(replies[v][1])}>{replies[v][1]}</p>
          <p>
            {t(
              '正式版打开公开讨论，不自动发送，也不会标为已回复。原型不打开外部页面。|The live app opens the thread without sending or marking a reply. No external page here.',
            )}
          </p>
          <Btn tone="primary" onClick={() => open('follow', v)}>
            {t('记录跟进|Log follow-up')}
          </Btn>
        </Modal>
      )
    case 'trial':
      return (
        <Modal title="新建实验|New experiment">
          <Field title="假设|Hypothesis" {...bind('title')} />
          <Field title="A 组写法|Variant A" {...bind('a')} />
          <Field title="B 组写法|Variant B" {...bind('b')} />
          <Field title="最低样本数|Minimum per group" type="number" min="3" {...bind('n')} />
          <Field title="可能的干扰因素|Confounders" {...bind('risk')} />
          <Btn
            tone="primary"
            disabled={!data.title?.trim() || !data.a || !data.b || !(+data.n >= 3)}
            onClick={() => {
              patch({ experiments: [{ ...data, id: id() }, ...db.experiments] })
              exit('实验已记录|Experiment saved')
            }}
          >
            {t('记录实验|Save experiment')}
          </Btn>
        </Modal>
      )
    case 'csv':
      return (
        <Modal title="导入预览|Import preview">
          <p>
            {t(
              '正式版只读入当前工作区。缺测留空，确认没有才填 0。原型不读取真实分析文件。|Live imports stay in the workspace. Leave missing values blank. The demo does not read real analytics files.',
            )}
          </p>
          <p className="notice">
            {v === 'review'
              ? 'Post ID, Impressions, Profile visits, URL clicks, New follows, Engagements, 咨询, 成交'
              : 'url, parent, text'}
          </p>
          <Btn onClick={pop}>{t('返回|Back')}</Btn>
        </Modal>
      )
    case 'reviewItem':
      return (
        <Modal title="作品观测|Observation">
          <h3 lang={languageOf(works[v.i][0])}>{works[v.i][0]}</h3>
          <div className="list">
            {scans.map((s, j) => (
              <Row spread key={j}>
                <span>{[1, 6, 24, 168][j]} h</span>
                <b>{fmt(s[v.i])}</b>
              </Row>
            ))}
          </div>
          <small>
            {t(
              '单篇基准看此前 90 天同作者、同形式、同类型的作品。此例未提供完整基准。|Baseline uses matching posts by this author in the previous 90 days. Full baseline unavailable here.',
            )}
          </small>
          <Btn
            tone="primary"
            onClick={() => open('form', makeIdea('再写一次：' + works[v.i][0], '', '发布复盘'))}
          >
            {t('从复盘建题|Create idea')}
          </Btn>
        </Modal>
      )
    case 'reviewNote':
      return (
        <Modal title="记录复盘|Review notes">
          <h3>{cap(labelOf(v))}</h3>
          <small>{v.published}</small>
          <Field
            title="咨询人数|Enquiries"
            hint="未知留空，实测为零填 0。|Blank if unknown. Enter 0 only when observed."
            type="number"
            min="0"
            {...bind('count')}
          />
          <Field title="下一次想验证什么？|What will you test next?">
            <textarea {...bind('test')} />
          </Field>
          <Btn
            tone="primary"
            disabled={!data.test?.trim() || +data.count < 0}
            onClick={() => {
              changeDraft(v, { reviewData: data, reviewed: true })
              exit('复盘已保存|Review saved')
            }}
          >
            {t('保存复盘|Save review')}
          </Btn>
        </Modal>
      )
    default:
      return null
  }
}
