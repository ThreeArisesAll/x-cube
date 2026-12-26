import React, { useState } from 'react'
import { ArrowUpRight, Check, UserPlus, Plus, ChevronRight, MessagesSquare } from 'lucide-react'
import {
  languageOf,
  useX,
  Btn,
  Row,
  Go,
  Panel,
  Tag,
  Tabs,
  Modal,
  Find,
  Empty,
  fmt,
  t,
  accounts,
  paths,
  ranking,
  works,
} from './core'
import { PickIdea, makeIdea } from './discover'
const data = [
  [
    6, 12, 14, 9, 16, 11, 15, 21, 12, 15, 23, 18, 22, 26, 16, 21, 19, 29, 24, 18, 27, 28, 19, 26, 33, 23,
    27, 42, 31, 38,
  ],
  [
    14, 10, 22, 23, 48, 32, 42, 26, 44, 34, 68, 52, 25, 47, 61, 59, 48, 70, 60, 32, 51, 71, 76, 53, 66, 59,
    66, 87, 55, 82,
  ],
  [1, 4, 3, 0, 6, 10, 3, 9, 5, 4, 1, 8, 12, 13, 4, 5, 9, 13, 7, 14, 11, 24, 14, 16, 12, 11, 20, 23, 17, 26],
]
const notes = [
  '近 7 天，关于报价单的帖子获收藏最多。',
  '《一张报价单里的三种时间》有 435 次收藏。',
  '同一天有两篇作品发布，不能确定读者由哪一篇带来。',
]
const measures = ['曝光|Views', '收藏|Saves', '新增关注|Follows']
function Trend() {
  const { ui } = useX(),
    [window, set] = useState(0),
    [metric, choose] = useState(0),
    [idx, aim] = useState(null)
  const n = window ? 30 : 7,
    series = data[metric].slice(-n).map((x) => x * [1350, 7, 1][metric]),
    peak = Math.max(...series)
  const value = idx == null ? series.reduce((a, b) => a + b, 0) : series[idx]
  function date(i) {
    const d = new Date(2026, 11, 26 - (n - 1) + i)
    return d.getMonth() + 1 + '/' + d.getDate()
  }
  const points = series.map((v, i) => [(i * 660) / (n - 1), 193 - (166 * v) / peak])
  const line = points.map((p) => p.join(',')).join(' ')
  return (
    <Panel className="stack chart">
      <Row spread>
        <Tabs
          items={measures}
          value={metric}
          set={(v) => {
            aim(null)
            choose(v)
          }}
        />
        <Tabs
          items={['7 天|7 d', '30 天|30 d']}
          value={window}
          set={(v) => {
            aim(null)
            set(v)
          }}
        />
      </Row>
      <Row spread>
        <div aria-live="polite">
          <strong className="figure">{fmt(value)}</strong> <span>{t(measures[metric])}</span>
        </div>
        <small>
          {idx == null ? date(0) + ' – ' + date(n - 1) : date(idx)} · {t('示例|Sample')}
        </small>
      </Row>
      <div className="plot">
        <div className="trace">
          <svg
            viewBox="0 0 660 200"
            role="img"
            aria-label={t(measures[metric]) + ' ' + series.join(', ')}
            preserveAspectRatio="none"
          >
            {[26, 82, 138, 193].map((y) => (
              <line key={y} x1="0" x2="660" y1={y} y2={y} stroke="var(--line)" strokeDasharray="4 6" />
            ))}
            <polygon fill="var(--wash)" fillOpacity=".7" points={'0,193 ' + line + ' 660,193'} />
            <polyline
              fill="none"
              stroke="var(--action)"
              strokeWidth="3"
              strokeLinejoin="round"
              points={line}
            />
          </svg>
          <div className={'plot-points ' + (window ? 'long' : '')}>
            {points.map(([x, y], i) => (
              <button
                key={i}
                style={{
                  left: 'calc(' + x / 6.6 + '% + ' + (14 - (x * 28) / 660) + 'px)',
                  top: y / 2 + '%',
                }}
                onMouseEnter={() => aim(i)}
                onFocus={() => aim(i)}
                onClick={() => aim(i)}
                aria-label={date(i) + ' · ' + fmt(series[i])}
                aria-pressed={idx === i}
                className={i === series.indexOf(peak) ? 'high' : ''}
              />
            ))}
          </div>
        </div>
        <Row spread className="axis">
          {series.map((x, i) =>
            !window || [0, 6, 12, 18, 24, 29].includes(i) ? <small key={i}>{date(i)}</small> : null,
          )}
        </Row>
      </div>
      <Row spread>
        <small>
          {t('最高|Peak')} {date(series.indexOf(peak))} · {fmt(peak)}
        </small>
        <Btn tone="link" disabled={idx == null} onClick={() => aim(null)}>
          {t('查看合计|View total')}
        </Btn>
      </Row>
      <details>
        <summary>{t('逐日读数|Daily values')}</summary>
        <div className="list">
          {series.map((v, i) => (
            <Row key={i} spread>
              <span>{date(i)}</span>
              <span>{fmt(v)}</span>
            </Row>
          ))}
        </div>
      </details>
    </Panel>
  )
}
function WorkList({ limit = 20 }) {
  const { route, open } = useX()
  const [q, set] = useState(''),
    [m, sort] = useState(1)
  const list = works
    .map((w, i) => [...w, i])
    .filter(
      (x) =>
        (route === 'articles' ? x[4] === 'X 长文' : route === 'posts' ? x[4] === '帖子' : true) &&
        x[0].toLowerCase().includes(q.toLowerCase()),
    )
    .sort((a, b) => b[m] - a[m])
    .slice(0, limit)
  return (
    <Panel className="stack">
      <Row spread>
        <h2>{t('作品表现|Performance')}</h2>
        {limit === 20 && <Find value={q} set={set} />}
        <Tabs
          items={[
            [1, '曝光|Views'],
            [2, '收藏|Saves'],
            [3, '回复|Replies'],
          ]}
          value={m}
          set={sort}
        />
      </Row>
      <div className="list">
        {list.map((x) => (
          <button key={x[0]} className="recent-row" onClick={() => open('work', x[6])}>
            <small lang={languageOf(x[5])}>{x[5]}</small>
            <span lang={languageOf(x[0])}>{x[0]}</span>
            <b className="num">{fmt(x[m])}</b>
            <ChevronRight />
          </button>
        ))}
        {!list.length && <Empty />}
      </div>
      <small>{t('累计读数，非定窗曝光 · 截至 12/26 10:30|Cumulative values as of Dec 26 10:30')}</small>
    </Panel>
  )
}
const alerts = [
  ['今天有 1 篇草稿待核对', 'drafts'],
  ['观察名单里的小野发了新作品', 'watch'],
  ['一张报价单里的三种时间 · 已到 24 小时观察点', 'review'],
]
export function Account() {
  const { db, route, go, patch, open } = useX(),
    [g, set] = useState(0)
  const nav = (
    <Panel className="account-nav">
      <Row spread>
        <Row>
          <span className="avatar">{db.profile.handle?.[0] || '林'}</span>
          <b>{db.profile.handle ? '@' + db.profile.handle : t('未关联账号|Unlinked')}</b>
          <Tag>{t('示例快照|Sample')}</Tag>
        </Row>
        <select
          className="auto"
          value={route}
          onChange={(e) => go(e.target.value)}
          aria-label={t('我的 X 页面|Account page')}
        >
          {accounts.map((a) => (
            <option key={a} value={a}>
              {a === 'account' ? t('账号总览|Overview') : t(paths[a][0])}
            </option>
          ))}
        </select>
      </Row>
    </Panel>
  )
  if ((db.empty || !db.profile.handle) && route !== 'watch')
    return (
      <>
        {nav}
        <Panel>
          <Empty
            title="还没有账号快照|No account data"
            desc="先关联公开用户名并导入样本。不影响本机写作，也不会授权发布。|Link a public handle and import data. Writing stays available. Publishing stays off."
          >
            <Go to="profile" tone="primary" />
            <Go to="data" />
          </Empty>
        </Panel>
      </>
    )
  if (route === 'account' || route === 'trend')
    return (
      <>
        {nav}
        <div className="cols">
          <Trend />
          <aside className="tray stack">
            <Row spread>
              <h2>{t('近 7 天回顾|Seven-day recap')}</h2>
              <Go to="brief" tone="link">
                {t('简报|Brief')}
                <ChevronRight />
              </Go>
            </Row>
            <h3 className="quote" lang={languageOf(notes[0])}>
              {notes[0]}
            </h3>
            <p lang={languageOf(notes[1])}>{notes[1]}</p>
            <p className="muted" lang="zh-CN">
              {notes[2]}
            </p>
            <div className="line-top stack tight">
              <h3>{t('读者追问|Reader question')}</h3>
              <p lang="zh-CN">能不能分享一张把责任人写清楚的报价单？</p>
              <Go to="readers" tone="subtle" />
            </div>
          </aside>
        </div>
        <WorkList limit={3} />
      </>
    )
  if (route === 'brief')
    return (
      <>
        <div className="cols">
          <Panel className="stack">
            <Row spread>
              <h2>{t('今日选题|Today’s ideas')}</h2>
              <Tabs items={['收藏|Saves', '讨论|Discussion', '咨询|Leads']} value={g} set={set} />
            </Row>
            <PickIdea goal={g} />
          </Panel>
          <aside className="tray stack">
            <h2>{t('昨日表现|Yesterday')}</h2>
            <div className="list">
              {[
                ['曝光|Views', '41,850'],
                ['收藏|Saves', '385'],
                ['关注变化|New followers', '+17'],
              ].map(([l, v]) => (
                <Row key={l} spread>
                  <span>{t(l)}</span>
                  <b className="num">{v}</b>
                </Row>
              ))}
            </div>
            <Go to="trend" tone="subtle" />
          </aside>
        </div>
        <Panel className="stack">
          <Row spread>
            <h2>{t('热门讨论|Conversations')}</h2>
            <Go to="rank" />
          </Row>
          {ranking.slice(0, 3).map((r, i) => (
            <button className="recent-row line-top" onClick={() => open('author', i)} key={i}>
              <MessagesSquare />
              <span lang={languageOf(r[0])}>{r[0]}</span>
              <small lang={languageOf(r[1])}>{r[1]}</small>
              <ArrowUpRight />
            </button>
          ))}
        </Panel>
      </>
    )
  if (['posts', 'articles'].includes(route))
    return (
      <>
        {nav}
        <WorkList />
      </>
    )
  if (route === 'watch')
    return (
      <>
        {nav}
        <Panel className="stack">
          <Row spread>
            <h2>{t('正在观察|Watching')}</h2>
            <Btn tone="primary" icon={UserPlus} onClick={() => open('watch')}>
              {t('添加作者|Add author')}
            </Btn>
          </Row>
          <div className="list">
            {db.watch.map((i) => (
              <Row key={i} spread>
                <button className="row text-link" onClick={() => open('author', i)}>
                  <span className="avatar">{ranking[i][1][0]}</span>
                  <strong>{ranking[i][1]}</strong>
                  <small>{ranking[i][2]}</small>
                </button>
                <span className="flex-copy">{ranking[i][0]}</span>
                <Btn onClick={() => patch({ watch: db.watch.filter((x) => x !== i) })}>
                  {t('移除|Remove')}
                </Btn>
              </Row>
            ))}
            {!db.watch.length && (
              <Empty
                title="从榜单挑一位作者|Find an author"
                desc="只记录公开作品，不读取私信。|Public posts only."
              >
                <Go to="rank" />
              </Empty>
            )}
          </div>
        </Panel>
      </>
    )
  if (route === 'alerts')
    return (
      <>
        {nav}
        <Panel className="list">
          {alerts.map(([title, to], i) => (
            <Row spread key={i}>
              <button className="text-link flex-copy" onClick={() => go(to)}>
                {title} <ArrowUpRight />
              </button>
              {db.read.includes(i) ? (
                <small>{t('已读|Read')}</small>
              ) : (
                <Btn icon={Check} onClick={() => patch({ read: [...db.read, i] })}>
                  {t('标为已读|Mark read')}
                </Btn>
              )}
            </Row>
          ))}
        </Panel>
      </>
    )
  const [question, values, explain, cta] = {
    position: [
      '现场观察是最常见的开头。',
      [
        ['现场观察|Scene', '9 / 18'],
        ['直接提问|Question', '5 / 18'],
        ['观点先行|Claim', '4 / 18'],
      ],
      '只看本人原创样本。留作参考，采纳后再写进创作者档案。',
      'profile',
    ],
    health: [
      '有 2 个时点缺少读数。',
      [
        ['采集覆盖|Coverage', '28 / 30'],
        ['公开可见性|Visibility', '—'],
        ['确认的限制|Confirmed restrictions', '0'],
      ],
      '缺少读数不能说明账号被限制。先看采集记录和公开证据。',
      'data',
    ],
    revenue: [
      '本周还没有可核对的分成。',
      [
        ['已确认收入|Verified earnings', '—'],
        ['自述样本|Self-reports', '0'],
        ['结算周期|Period', '—'],
      ],
      '公开自述与已确认收入分开。无法读取 X 私有结算信息。',
      'rank',
    ],
  }[route]
  return (
    <>
      {nav}
      <div className="cols">
        <Panel className="stack">
          <h2 className="display" lang={languageOf(question)}>
            {question}
          </h2>
          <div className="list">
            {values.map(([key, value]) => (
              <Row key={key} spread>
                <span>{t(key)}</span>
                <b className="num">{value}</b>
              </Row>
            ))}
          </div>
        </Panel>
        <aside className="tray stack">
          <h2>{t('如何理解|Interpretation')}</h2>
          <p lang={languageOf(explain)}>{explain}</p>
          <Go to={cta} tone="subtle" />
        </aside>
      </div>
    </>
  )
}
export function AccountDialogs() {
  const {
    modal: { type: k, value: i },
    open,
    db,
    patch,
    pop,
    notify,
  } = useX()
  if (k === 'watch')
    return (
      <Modal title="添加示例作者|Add sample author">
        <div className="list">
          {ranking.map((r, j) => (
            <Row key={j} spread>
              <span>
                {r[1]} {r[2]}
              </span>
              <Btn
                disabled={db.watch.includes(j)}
                icon={Plus}
                onClick={() => {
                  patch({ watch: [...db.watch, j] })
                  pop()
                  notify(t('已加入观察名单|Added to watchlist'))
                }}
              >
                {t(db.watch.includes(j) ? '已添加|Added' : '观察|Watch')}
              </Btn>
            </Row>
          ))}
        </div>
      </Modal>
    )
  if (k === 'work') {
    const w = works[i]
    return (
      <Modal title="作品详情|Post details">
        <h2 className="display" lang={languageOf(w[0])}>
          {w[0]}
        </h2>
        <p>
          {w[4]} · {w[5]}
        </p>
        <div className="list">
          {['累计曝光|Views', '收藏|Saves', '回复|Replies'].map((a, j) => (
            <Row key={a} spread>
              <span>{t(a)}</span>
              <b>{fmt(w[j + 1])}</b>
            </Row>
          ))}
        </div>
        <Row>
          <Btn tone="primary" onClick={() => open('form', makeIdea(w[0], '', '我的 X · ' + w[5]))}>
            {t('从作品建题|Use as idea')}
          </Btn>
          <Go to="review" />
        </Row>
      </Modal>
    )
  }
  return null
}
