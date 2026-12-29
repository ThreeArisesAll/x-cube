import React, { useState, useEffect } from 'react'
import {
  Icon,
  Btn,
  IB,
  Tabs,
  Field,
  Search,
  Drawer,
  Tag,
  Hint,
  Check,
  MenuSelect,
  Empty,
  Photo,
  Wrap,
  useDesk,
} from './ui.jsx'
import { tone } from './library.jsx'
import { uid } from './data.js'
const two = (n) => String(n).padStart(2, '0')
const weekday = ['一', '二', '三', '四', '五', '六', '日']
const fixed = [
  {
    id: 'archive_a',
    title: '一条街上有三块不同的站牌',
    status: '已发布',
    due: 3,
    stage: '已发布',
    at: '08:40',
  },
  { id: 'archive_b', title: '电表读数差在哪一位', status: '已发布', due: 8, stage: '已发布', at: '19:00' },
  { id: 'archive_c', title: 'AI 录入漏了一个号', status: '已发布', due: 10, stage: '已发布', at: '12:00' },
]
const days = [
  ['14', '等一条公交数据'],
  ['22', '商场发票上的一行字'],
  ['24', '盘点今年改过的报价单'],
  ['28', '回看三个月的反馈'],
  ['31', '给下一年留个问题'],
]
const calendarRows = days.map(([day, title], i) => ({
  id: 'p' + i,
  title,
  due: +day,
  at: ['16:00', '09:20', '11:00', '13:40', '14:30'][i],
  stage: '待创作',
  kind: '选题',
}))
function calendarItems(drafts, options) {
  return [...drafts.filter((x) => x.status !== '归档' && x.due), ...calendarRows, ...fixed]
    .map((x) => ({
      ...x,
      day: x.day || '2026-12-' + two(x.due),
      at: x.at || '18:00',
      ...options.savedPlans[x.id],
    }))
    .filter((x) => x.day)
    .sort((a, b) => (a.day + a.at).localeCompare(b.day + b.at))
}
const showTime = (d) => d.day?.slice(5).replace('-', ' 月 ') + ' 日 ' + d.at
function PlanTabs({ mode }) {
  const { go } = useDesk()
  return (
    <Tabs
      kind="ice"
      label="切换计划"
      list={['看板', '日历']}
      value={mode}
      set={(x) => go(x === '看板' ? 'board' : 'calendar')}
    />
  )
}
function Calendar() {
  const { drafts, options, open, selectDoc, go } = useDesk(),
    [date, change] = useState(new Date(2026, 11, 19))
  const y = date.getFullYear(),
    m = date.getMonth(),
    d = date.getDate()
  const first = new Date(y, m, 1),
    offset = (first.getDay() + 6) % 7,
    count = new Date(y, m + 1, 0).getDate(),
    n = Math.ceil((offset + count) / 7) * 7
  const entries = calendarItems(drafts, options)
  const month = y + '-' + two(m + 1) + '-',
    stamp = month + two(d),
    current = entries.filter((e) => e.day === stamp)
  const stage = (x) => (x.status === '已发布' ? 'published' : x.kind ? 'planned' : 'remind')
  const purpose = { published: '已发布', planned: '选题计划', remind: '发布提醒' }
  return (
    <Wrap title="内容计划" className="calendar" extra={<PlanTabs mode="日历" />}>
      <div className="head-tools">
        <Btn variant="mist" to="publish" icon="Send" className="desktop">
          发布管理
        </Btn>
        <Btn variant="lime desktop" icon="Plus" onClick={() => open('schedule', { day: stamp })}>
          添加提醒
        </Btn>
        <Btn
          className="mobile compact-new"
          variant="lime"
          icon="Plus"
          aria-label="添加提醒"
          onClick={() => open('schedule', { day: stamp })}
        >
          提醒
        </Btn>
      </div>
      <div className="plan-grid">
        <section className="paper month">
          <div className="spread month-top">
            <h2>
              {y} 年 {m + 1} 月
            </h2>
            <div className="flex tiny">
              <IB label="上个月" icon="ChevronLeft" onClick={() => change(new Date(y, m - 1, 1))} />
              <Btn variant="soft sm" onClick={() => change(new Date(2026, 11, 19))}>
                今天
              </Btn>
              <IB label="下个月" icon="ChevronRight" onClick={() => change(new Date(y, m + 1, 1))} />
            </div>
          </div>
          <div className="dow">
            {weekday.map((x) => (
              <span key={x}>周{x}</span>
            ))}
          </div>
          <div className="month-days">
            {Array.from({ length: n }, (_, i) => {
              const day = i - offset + 1,
                dt = new Date(y, m, day),
                curr = dt.getMonth() === m,
                s = month + two(day),
                list = curr ? entries.filter((a) => a.day === s) : []
              return (
                <button
                  key={i}
                  className={'day ' + (!curr ? 'faint-day' : '')}
                  aria-label={
                    dt.getMonth() +
                    1 +
                    ' 月 ' +
                    dt.getDate() +
                    ' 日，' +
                    list.length +
                    ' 项' +
                    list.map((x) => '，' + purpose[stage(x)] + ' ' + x.title).join('')
                  }
                  aria-pressed={curr && day === d}
                  onClick={() => change(dt)}
                >
                  <span className="day-no">
                    {dt.getDate()}
                    {s === '2026-12-19' && <small>今天</small>}
                  </span>
                  <span className="day-dots">
                    {list.slice(0, 2).map((a) => (
                      <span
                        title={purpose[stage(a)] + ' · ' + a.title}
                        key={a.id}
                        className={'event ' + stage(a)}
                      >
                        <span>{a.title}</span>
                      </span>
                    ))}
                    {list.length > 2 && <small>+{list.length - 2}</small>}
                  </span>
                </button>
              )
            })}
          </div>
          <div className="cal-legend">
            <span className="remind">发布提醒</span>
            <span className="planned">选题计划</span>
            <span className="published">已发布</span>
          </div>
        </section>
        <section className="frost agenda padded stack-lg">
          <div className="spread">
            <h2>
              {m + 1} 月 {d} 日
            </h2>
            <b>星期{weekday[(date.getDay() + 6) % 7]}</b>
          </div>
          <Hint icon="AlarmClock">按本机时间提醒，不会自动发帖。</Hint>
          {current.length ? (
            current.map((x) => (
              <div key={x.id} className="agenda-item stack">
                <div className="spread">
                  <b className="event-time">{x.at}</b>
                  <Tag tone={tone(x.stage)}>{x.stage}</Tag>
                </div>
                <h3>{x.title}</h3>
                <p className="clip3 sub">
                  {x.text || (x.kind && '查看选题，补充待核实的细节。') || '已登记原帖，可在复盘查看。'}
                </p>
                <div className="flex gapwrap">
                  {x.status !== '已发布' && (
                    <Btn variant="soft sm" icon="CalendarClock" onClick={() => open('schedule', x)}>
                      调整时间
                    </Btn>
                  )}
                  <Btn
                    variant="plain sm"
                    end="ArrowRight"
                    onClick={() =>
                      drafts.some((a) => a.id === x.id)
                        ? selectDoc(x.id, x.status === '已发布' ? 'review' : 'editor')
                        : go(x.kind ? 'ideas' : 'posts')
                    }
                  >
                    {x.status === '已发布' ? '查看作品' : x.kind ? '选题与素材' : '查看稿件'}
                  </Btn>
                </div>
              </div>
            ))
          ) : (
            <Empty icon="CalendarDays" title="这天没有安排">
              <Btn icon="Plus" onClick={() => open('schedule', { day: stamp })}>
                安排稿件
              </Btn>
            </Empty>
          )}
          <div className="aside-bottom">
            <Btn variant="plain" end="ArrowRight" to="publish">
              发布管理
            </Btn>
          </div>
        </section>
      </div>
    </Wrap>
  )
}
function Board() {
  const { ideas, setIdeas, drafts, options, open, selectDoc, updateDoc, toast } = useDesk(),
    [q, set] = useState('')
  const [activeGroup, view] = useState('全部阶段')
  const groups = ['灵感', '待研究', '待创作', '写作中', '待发布', '已发布', '待复盘']
  const ids = drafts.filter((x) => x.status !== '归档').map((d) => d.topic)
  const items = [
    ...ideas
      .filter((t) => !ids.includes(t.id))
      .map((x, i) => ({ ...x, kind: '选题', stage: x.stage || groups[(i + 1) % 3] })),
    ...drafts.filter((x) => x.status !== '归档'),
  ].filter((d) => (d.title + (d.text || '') + (d.angle || '')).includes(q.trim()))
  function move(x, s) {
    if (!x || x.status === '已发布') return
    if (x.kind) {
      if (['灵感', '待研究', '待创作'].includes(s))
        setIdeas((ds) => ds.map((d) => (d.id === x.id ? { ...d, stage: s } : d)))
      else toast('先从选题起草，再移动稿件', 'warning')
    } else if (['写作中', '待发布'].includes(s))
      updateDoc(x.id, { stage: s, ...(s === '写作中' ? { due: null, day: null } : {}) })
    else toast('请在稿件中核对发布链接。', 'warning')
  }
  return (
    <Wrap title="内容计划" extra={<PlanTabs mode="看板" />} className="board">
      <div className="head-tools">
        <Btn variant="mist desktop" to="publish" icon="Send">
          发布管理
        </Btn>
        <Btn variant="lime desktop" icon="Plus" onClick={() => open('idea')}>
          新建选题
        </Btn>
        <Btn
          className="mobile compact-new"
          variant="lime"
          icon="Plus"
          aria-label="新建选题"
          onClick={() => open('idea')}
        >
          选题
        </Btn>
      </div>
      <div className="board-surface stack">
        <div className="frost board-options spread gapwrap">
          <Search value={q} set={set} placeholder="搜索选题和稿件" />
          <div className="flex gapwrap">
            <span className="small desktop">拖动或选择阶段，发布后另行登记原帖</span>
            <MenuSelect label="显示阶段" list={['全部阶段', ...groups]} value={activeGroup} set={view} />
          </div>
        </div>
        <div className={'board-screen ' + (activeGroup !== '全部阶段' ? 'by-stage' : '')}>
          {groups
            .filter((g) => activeGroup === '全部阶段' || g === activeGroup)
            .map((g) => (
              <section
                key={g}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault()
                  move(
                    items.find((x) => x.id === e.dataTransfer.getData('text/plain')),
                    g,
                  )
                }}
              >
                <h3>
                  {g}
                  <small>{items.filter((x) => x.stage === g).length}</small>
                </h3>
                {items
                  .filter((x) => x.stage === g)
                  .map((x) => (
                    <div
                      className="board-item"
                      draggable={x.status !== '已发布'}
                      onDragStart={(e) => e.dataTransfer.setData('text/plain', x.id)}
                      key={x.id}
                    >
                      <button
                        onClick={() =>
                          x.kind
                            ? open('pitch', x)
                            : selectDoc(x.id, x.status === '已发布' ? 'review' : undefined)
                        }
                      >
                        {x.title || '未命名草稿'}
                      </button>
                      <small className="clip2">{x.line || x.text}</small>
                      {x.status !== '已发布' && (
                        <div className="spread">
                          <MenuSelect
                            label={'移动阶段 ' + x.title}
                            list={x.kind ? groups.slice(0, 3) : groups.slice(3, 5)}
                            value={x.stage}
                            set={(s) => move(x, s)}
                          />
                          {!x.kind && (
                            <IB
                              icon="CalendarPlus"
                              label="安排时间"
                              size={16}
                              variant="plain sm"
                              onClick={() => open('schedule', x)}
                            />
                          )}
                        </div>
                      )}
                    </div>
                  ))}
                {!items.some((x) => x.stage === g) && <p className="small">暂无内容</p>}
              </section>
            ))}
        </div>
      </div>
    </Wrap>
  )
}
function Schedule({ data }) {
  const { drafts, open, updateDoc, options, patch, close, toast } = useDesk()
  const can = drafts.filter((x) => x.status === '草稿' && x.text.trim())
  const [id, set] = useState(data.id || can[0]?.id),
    [day, pick] = useState(data.day || '2026-12-' + two(data.due || 19)),
    [at, time] = useState(data.at || '18:00')
  const item = data.kind ? data : can.find((d) => d.id === id)
  const apply = (clear) => {
    const v = { day: clear ? null : day, due: clear ? null : +day.slice(-2), at }
    if (data.kind) patch({ savedPlans: { ...options.savedPlans, [id]: v } })
    else updateDoc(id, { ...v, stage: clear ? '写作中' : '待发布' })
    close()
    toast(clear ? '已移除示例提醒' : '已安排提醒，不会自动发送')
  }
  const past = day + 'T' + at <= '2026-12-19T16:24'
  return (
    <Drawer
      title={data.kind ? '安排选题时间' : '设置发布提醒'}
      small
      actions={
        <>
          {(item?.due || item?.day) && (
            <Btn variant="plain" onClick={() => apply(true)}>
              移除时间
            </Btn>
          )}
          <Btn variant="primary" disabled={!item || !day || !at || past} onClick={() => apply(false)}>
            确认时间
          </Btn>
        </>
      }
    >
      {!data.id ? (
        <Field label="选择稿件">
          <MenuSelect list={can.map((d) => [d.id, d.title])} value={id} set={set} />
        </Field>
      ) : (
        <b>{item?.title}</b>
      )}
      <div className="half">
        <Field label="日期">
          <input type="date" value={day} onChange={(e) => pick(e.target.value)} />
        </Field>
        <Field label="本机时间">
          <input type="time" value={at} onChange={(e) => time(e.target.value)} />
        </Field>
      </div>
      {past ? (
        <Hint tone="error">请选择示例时钟 12 月 19 日 16:24 之后的时间。</Hint>
      ) : (
        <Hint icon="AlarmClock">演示仅更新本页计划。正式使用时，日历只会提醒，不会发送到 X。</Hint>
      )}
    </Drawer>
  )
}
function Publish() {
  const { options, patch, open, drafts } = useDesk()
  const entries = calendarItems(drafts, options).filter((x) => x.stage === '待发布')
  return (
    <Wrap title="发布管理" extra={<span className="heading-date">示例工作区</span>}>
      <div className="head-tools">
        <Btn variant="mist" to="calendar" icon="CalendarDays">
          内容日历
        </Btn>
      </div>
      <div className="split-view delivery">
        <section className="paper padded stack-lg">
          <div className="spread">
            <h2>手动发布</h2>
            <Tag tone="green">默认方式</Tag>
          </div>
          <p className="sub">提醒到点后，由你核对账号和配图。发布完成后，回来登记第一条原帖的链接。</p>
          {entries.map((x) => (
            <div className="send-item" key={x.id}>
              <time>{showTime(x)}</time>
              <b>{x.title}</b>
              <div className="flex">
                <IB label="修改提醒" icon="AlarmClock" onClick={() => open('schedule', x)} />
                <Btn variant="primary sm" onClick={() => open('publishManual', x)}>
                  核对稿件
                </Btn>
              </div>
            </div>
          ))}
          {!entries.length && (
            <Empty title="当前没有待发布稿件">
              <Btn to="drafts">去草稿箱</Btn>
            </Empty>
          )}
          <div className="spread">
            <h3>投递记录</h3>
            <Btn variant="plain sm" end="ChevronRight" onClick={() => open('deliveryStates')}>
              全部状态
            </Btn>
          </div>
          <div className="stack">
            {[...options.tasks, ...drafts.filter((x) => x.status === '已发布')].map((x) => (
              <div className="spread" key={x.id}>
                <span className="clip">{x.title}</span>
                <Tag tone={tone(x.status)}>{x.status}</Tag>
              </div>
            ))}
          </div>
        </section>
        <section className="frost padded stack-lg">
          <div className="spread">
            <h2>X API 发布</h2>
            <Tag tone="gold">未授权</Tag>
          </div>
          <p>登录工坊和安排日历都不会授权发帖。正式发送需要对每份稿件单独确认。</p>
          <hr />
          <h3>费用与预算</h3>
          {['核验账号', '创建帖子', '媒体请求上界', '每日上限', '每月上限'].map((x, i) => (
            <div className="spread" key={x}>
              <span className="sub">{x}</span>
              <b>{options.prices?.[i] ? '$' + options.prices[i] : '未设置'}</b>
            </div>
          ))}
          <Hint tone="warn" icon="TriangleAlert">
            X API 可能按量收费。未定价请求不能按免费处理。
          </Hint>
          <Btn variant="soft" onClick={() => open('rates')}>
            查看单价设置
          </Btn>
          <Btn disabled icon="LockKeyhole">
            确认自动发布
          </Btn>
        </section>
      </div>
    </Wrap>
  )
}
const feedback = [
  ['小陆', '如果我没有一整年的记录，先收集哪几列数据？', '报价单上没写的那一行', '14:28'],
  ['七月', '能把你们把关权限的清单也发出来吗？', '最后一个窗口还在用纸', '11:05'],
  ['吴岑', '算维修成本的时候，租机顶班的钱也要算吗？', '等一个接头的两天', '昨天'],
  ['林安', '我们店门口的学校周三提前放学，周三比周五卖得还快。', '门口的放学时间', '昨天'],
]
function Engagement() {
  const { route, go, open, options } = useDesk(),
    [i, select] = useState(0),
    [q, find] = useState('')
  const readers = route === 'readers',
    list = feedback.filter((x) => (!readers || x[1].endsWith('？')) && x.join('').includes(q)),
    row = list.includes(feedback[i]) ? feedback[i] : list[0],
    selectedIndex = feedback.indexOf(row)
  return (
    <Wrap title="互动中心">
      <div className="head-tools">
        <Tabs
          list={['互动跟进', '读者需求']}
          kind="ice"
          value={readers ? '读者需求' : '互动跟进'}
          set={(s) => go(s === '读者需求' ? 'readers' : 'engage')}
        />
      </div>
      <div className="library-split">
        <section className="frost padded stack">
          <Search value={q} set={find} placeholder="搜索读者或原话" />
          {list.length ? (
            list.map((x) => (
              <button
                className="catalog-row"
                key={x[0]}
                aria-pressed={selectedIndex === feedback.indexOf(x)}
                onClick={() => {
                  select(feedback.indexOf(x))
                  if (window.innerWidth < 761)
                    requestAnimationFrame(() =>
                      document.querySelector('.reader-detail')?.scrollIntoView({ block: 'start' }),
                    )
                }}
              >
                <span className="spread">
                  <b>{x[0]}</b>
                  <time>{x[3]}</time>
                </span>
                <span>{x[1]}</span>
              </button>
            ))
          ) : (
            <Empty title="没有匹配的读者">
              <Btn onClick={() => find('')}>清空搜索</Btn>
            </Empty>
          )}
        </section>
        {row ? (
          <section className="paper padded stack-lg reader-detail">
            <div className="meta">
              来自《{row[2]}》 · {row[3]}
            </div>
            <h2>
              {row[0]}
              {row[1].endsWith('？') ? '问' : '说'}
            </h2>
            <blockquote className="source-quote">{row[1]}</blockquote>
            <div className="flex gapwrap">
              <Btn
                variant="primary"
                icon="Paperclip"
                onClick={() =>
                  open('material', { text: row[1], title: row[2] + ' · 读者提问', source: row[0] })
                }
              >
                存为素材
              </Btn>
              <Btn
                variant="soft"
                onClick={() => open('idea', { title: row[1], line: row[1], source: '读者需求' })}
              >
                存为选题
              </Btn>
            </div>
            <hr />
            <h3>仅本机备注</h3>
            <p className="sub">
              {options.messages[selectedIndex]?.note ||
                '写下后续安排。私有备注不会带入选题、作品或模型请求。'}
            </p>
            <Btn onClick={() => open('note', { i: selectedIndex, row })} icon="NotebookPen">
              {options.messages[selectedIndex]?.done ? '已记录跟进' : '记录跟进'}
            </Btn>
          </section>
        ) : (
          <div className="paper padded">
            <Empty title="选中一条反馈查看原话" />
          </div>
        )}
      </div>
    </Wrap>
  )
}
export function Publishing() {
  const { route } = useDesk()
  return route === 'calendar' ? (
    <Calendar />
  ) : route === 'board' ? (
    <Board />
  ) : route === 'publish' ? (
    <Publish />
  ) : (
    <Engagement />
  )
}
function Manual({ d }) {
  const { close, toast, updateDoc, open, go } = useDesk()
  const [link, set] = useState(''),
    [seen, verify] = useState(false)
  return (
    <Drawer
      title="手动发布与登记"
      actions={
        <Btn
          variant="primary"
          disabled={!seen || !/^https:\/\/x\.com\/raise_demo\/status\/\d+$/.test(link)}
          onClick={() => {
            updateDoc(d.id, {
              stage: '已发布',
              status: '已发布',
              due: 19,
              day: '2026-12-19',
              at: '16:24',
              url: link,
            })
            go('publish')
            toast('已登记示例链接，未真实发帖')
          }}
        >
          标记已发布
        </Btn>
      }
    >
      <h3>{d.title}</h3>
      <p className="pre">{d.text}</p>
      <Hint>演示不连接 X。正式操作先打开 X 撰写框，手动发送后再回来登记。串推只登记首条。</Hint>
      <Btn icon="ExternalLink" onClick={() => verify(true)} variant="soft">
        预览去 X 发布
      </Btn>
      {seen && (
        <>
          <p>
            演示账号 <b>@raise_demo</b> · 请核对正文和配图
          </p>
          <button className="link" onClick={() => set('https://x.com/raise_demo/status/1234567890')}>
            填入示例原帖链接
          </button>
          <Field
            label="原帖链接"
            error={
              link && !/^https:\/\/x\.com\/raise_demo\/status\/\d+$/.test(link)
                ? '请核对当前示例账号及原帖编号。'
                : ''
            }
          >
            <input value={link} onChange={(e) => set(e.target.value)} />
          </Field>
        </>
      )}
    </Drawer>
  )
}
export function PublishingDialog() {
  const {
    modal: { name, data: d },
    open,
    options,
    patch,
    close,
    toast,
  } = useDesk()
  const [note, edit] = useState(options.messages[d.i]?.note || ''),
    [rates, set] = useState(options.prices || [])
  if (name === 'schedule') return <Schedule data={d} />
  if (name === 'publishManual') return <Manual d={d} />
  if (name === 'deliveryStates')
    return (
      <Drawer title="投递状态">
        {[
          ['已排队', '发送前可以取消。'],
          ['正在发布', '任务已开始，请等待结果。'],
          ['未发布', '查看拒绝原因后重新核对。'],
          ['结果待核实', '回到 X 核查，避免重复发帖。'],
          ['部分已发布', '核对串推首条与分段回执。'],
          ['已发送', '保留原帖链接与发送回执。'],
        ].map(([s, t]) => (
          <div className="spread" key={s}>
            <Tag tone={tone(s)}>{s}</Tag>
            <p className="small">{t}</p>
          </div>
        ))}
      </Drawer>
    )
  if (name === 'rates')
    return (
      <Drawer
        title="单价与预算"
        actions={
          <Btn
            variant="primary"
            disabled={rates.some((x) => Number(x) < 0)}
            onClick={() => {
              patch({ prices: rates })
              close()
              toast('已更新示例估算')
            }}
          >
            保存示例单价
          </Btn>
        }
      >
        <p>单位为美元。留空表示尚未定价。本机估算与外部实际账单可能不同。</p>
        {['核验账号', '创建帖子', '媒体请求上界', '每日上限', '每月上限'].map((x, i) => (
          <Field key={x} label={x}>
            <input
              type="number"
              min="0"
              step="0.001"
              placeholder="未设置"
              value={rates[i] || ''}
              onChange={(e) => {
                const v = [...rates]
                v[i] = e.target.value
                set(v)
              }}
            />
          </Field>
        ))}
      </Drawer>
    )
  if (name === 'note')
    return (
      <Drawer
        title="记录跟进"
        actions={
          <Btn
            variant="primary"
            onClick={() => {
              const arr = [...options.messages]
              arr[d.i] = { note, done: true }
              patch({ messages: arr })
              close()
              toast('跟进已记录到本次演示')
            }}
          >
            保存跟进
          </Btn>
        }
      >
        <b>{d.row[0]}</b>
        <p>{d.row[1]}</p>
        <Field label="仅本机备注" help="只用于演示，不要在这里填写私人信息。">
          <textarea rows={5} value={note} onChange={(e) => edit(e.target.value)} />
        </Field>
      </Drawer>
    )
  return null
}
