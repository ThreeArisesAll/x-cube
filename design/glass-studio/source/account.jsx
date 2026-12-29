import React, { useState, useMemo, useRef, useLayoutEffect } from 'react'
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
  Toggle,
  MenuSelect,
  Empty,
  Photo,
  Wrap,
  useDesk,
} from './ui.jsx'
import { marketRows, Face } from './market.jsx'
import { fmt, topics, uid } from './data.js'
const chartData = {
  曝光: [
    [
      10, 18, 9, 15, 12, 24, 20, 21, 17, 10, 14, 9, 19, 24, 16, 26, 38, 29, 20, 34, 42, 39, 24, 30, 54, 32,
      46, 43, 61, 54,
    ],
    [
      14, 12, 15, 8, 16, 9, 14, 10, 21, 16, 22, 18, 36, 25, 19, 16, 22, 17, 15, 22, 25, 13, 18, 26, 35, 24,
      30, 35, 39, 30,
    ],
    1000,
  ],
  收藏: [
    [
      81, 95, 136, 84, 171, 96, 91, 153, 105, 142, 175, 147, 207, 120, 152, 137, 211, 364, 215, 361, 222,
      305, 164, 230, 409, 216, 337, 268, 352, 306,
    ],
    [
      130, 102, 123, 125, 122, 154, 155, 213, 202, 181, 133, 78, 99, 114, 118, 109, 192, 203, 221, 267, 115,
      120, 223, 167, 138, 123, 210, 251, 279, 253,
    ],
    1,
  ],
  回复: [
    [
      61, 55, 42, 46, 22, 33, 19, 33, 57, 55, 62, 41, 37, 64, 81, 37, 51, 82, 55, 32, 61, 38, 82, 71, 52,
      68, 66, 81, 73, 59,
    ],
    [
      26, 26, 40, 32, 26, 31, 9, 38, 40, 63, 31, 28, 51, 30, 54, 31, 45, 39, 30, 27, 25, 41, 35, 26, 31, 27,
      33, 51, 41, 43,
    ],
    1,
  ],
  净增粉丝: [
    [
      4, 8, 3, 9, 29, 29, 6, 2, 9, 12, 13, 30, 29, 7, 36, 17, 10, 8, 13, 8, 28, 16, 49, 28, 57, 15, 45, 23,
      54, 46,
    ],
    [
      11, 9, 19, 19, 11, 25, 26, 12, 20, 18, 19, 15, 29, 10, 13, 16, 19, 21, 33, 16, 24, 10, 24, 19, 34, 23,
      27, 18, 33, 24,
    ],
    1,
  ],
}
const pieces = [
  {
    id: 'quote',
    title: '报价单上没写的那一行',
    photo: 2,
    day: '12 月 16 日',
    views: 46320,
    saves: 486,
    replies: 128,
    likes: 1804,
    ratio: 10.5,
    base: 6.4,
    opening: '读者提问',
    observation: '读者追问最多的是停机那段时间怎么算。下一篇把报价单按工序拆开。',
    reads: [3860, 16440, 42100, null],
  },
  {
    id: 'window',
    title: '最后一个窗口还在用纸',
    day: '12 月 13 日',
    views: 32130,
    saves: 237,
    replies: 96,
    likes: 1395,
    ratio: 7.4,
    base: 6.1,
    opening: '现场观察',
    observation: '先写窗口里的一张纸，读者更容易指出自己办事时多走的那一步。',
    reads: [2170, 10120, 29400, null],
  },
  {
    id: 'tramwork',
    title: '我跟着一班电车走了一公里',
    photo: 1,
    day: '12 月 10 日',
    views: 29018,
    saves: 186,
    replies: 82,
    likes: 1132,
    ratio: 6.4,
    base: 6.8,
    opening: '个人实测',
    observation: '单次乘车不足以下结论。把准点的样本也留住。',
    reads: [1920, 8700, 25100, 28130],
  },
  {
    id: 'market',
    title: '那两筐橘子，算谁的损耗？',
    photo: 3,
    day: '12 月 8 日',
    views: 21345,
    saves: 152,
    replies: 72,
    likes: 934,
    ratio: 7.1,
    base: 5.9,
    opening: '读者提问',
    observation: '读者想知道每斤成本，保留原始称重记录。',
    reads: [null, 5900, 19930, 20988],
  },
  {
    id: 'tech',
    title: '一台扫描仪换下来的那天',
    photo: 2,
    day: '12 月 3 日',
    views: 18579,
    saves: 99,
    replies: 40,
    likes: 679,
    ratio: 5.3,
    base: 7,
    opening: '现场观察',
    observation: '需要补充下一次维护的记录。',
    reads: [1332, 4180, 17000, 18579],
  },
]
const total = (a) => a.reduce((s, x) => s + x, 0)
const labelDate = (n, i) => {
  const d = new Date(2026, 11, 20 - n + i)
  return d.getMonth() + 1 + '.' + String(d.getDate()).padStart(2, '0')
}
function Chart({ n }) {
  const graph = useRef(null),
    [W, setW] = useState(769),
    [H, setH] = useState(260)
  useLayoutEffect(() => {
    const node = graph.current,
      ob = new ResizeObserver(() => {
        setW(node.clientWidth || 769)
        setH(node.clientHeight || 260)
      })
    ob.observe(node)
    return () => ob.disconnect()
  }, [])
  const [metric, select] = useState('曝光'),
    [index, set] = useState(-1)
  const series = Object.entries(chartData).map(([name, [a, b, s]]) => {
    const now = a.slice(-n).map((x) => x * s),
      old = b.slice(-n).map((x) => x * s)
    return { name, now, old, sum: total(now), previous: total(old) }
  })
  const { now, old } = series.find((r) => r.name === metric)
  const active = index < 0 ? n - 1 : Math.min(n - 1, index)
  const max = Math.max(...now, ...old)
  const step = max >= 10000 ? 5000 : max > 100 ? 25 : 5
  const top = Math.ceil(max / 4 / step) * 4 * step
  const offset = W < 420 ? 33 : 46,
    limit = W - 24,
    floor = H - 33
  const x = (i) => offset + (i / (n - 1)) * (limit - offset),
    y = (v) => floor - ((floor - 18) * v) / top
  const points = (data) => data.map((v, i) => [x(i), y(v)].join(',')).join(' ')
  const labels =
    n === 7 ? [0, 1, 2, 3, 4, 5, 6] : n === 14 ? [0, 2, 4, 6, 8, 10, 13] : [0, 5, 10, 15, 20, 25, 29]
  const read = (e) => {
    const rect = e.currentTarget.getBoundingClientRect(),
      px = ((e.clientX - rect.left) * W) / rect.width
    set(Math.max(0, Math.min(n - 1, Math.round(((px - offset) * (n - 1)) / (limit - offset)))))
  }
  return (
    <div className="chart">
      <div className="metric-choice" role="group" aria-label="切换走势指标">
        {series.map((s) => {
          const delta = (s.sum / s.previous - 1) * 100
          return (
            <button key={s.name} aria-pressed={metric === s.name} onClick={() => select(s.name)}>
              <strong>{s.name}</strong>
              <b>{fmt(s.sum)}</b>
              <small>
                {delta >= 0 ? '+' : ''}
                {delta.toFixed(1)}%
              </small>
            </button>
          )
        })}
      </div>
      <div className="charthead spread gapwrap">
        <div className="legend">
          <span>近 {n} 天</span>
          <span>前 {n} 天</span>
        </div>
        <output>
          {labelDate(n, active)}　{fmt(now[active])} <span className="sub">/ {fmt(old[active])}</span>
        </output>
      </div>
      <div
        ref={graph}
        className="graph"
        tabIndex="0"
        role="slider"
        aria-label={metric + '每日对照，方向键切换日期'}
        aria-valuemin={1}
        aria-valuemax={n}
        aria-valuenow={active + 1}
        aria-valuetext={labelDate(n, active) + '，' + metric + now[active] + '，前期' + old[active]}
        onKeyDown={(e) => {
          if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) {
            e.preventDefault()
            set(
              e.key === 'Home'
                ? 0
                : e.key === 'End'
                  ? n - 1
                  : Math.min(n - 1, Math.max(0, active + (e.key === 'ArrowLeft' ? -1 : 1))),
            )
          }
        }}
        onPointerMove={read}
        onClick={read}
      >
        <svg viewBox={'0 0 ' + W + ' ' + H} aria-hidden="true" preserveAspectRatio="none">
          <defs>
            <linearGradient id="volume" x1="0" y1="0" x2="0" y2="1">
              <stop stopColor="#9264ee" stopOpacity=".31" />
              <stop offset="1" stopColor="#a088fa" stopOpacity=".025" />
            </linearGradient>
          </defs>
          {[0, 1, 2, 3, 4].map((a) => (
            <g key={a}>
              <line
                x1={offset}
                x2={limit}
                y1={y((a * top) / 4)}
                y2={y((a * top) / 4)}
                stroke="var(--line)"
                strokeDasharray={a ? '4 5' : '0'}
              />
              <text x="0" y={y((a * top) / 4) + 4}>
                {top > 1000 && a ? (a * top) / 4000 + 'k' : (a * top) / 4}
              </text>
            </g>
          ))}
          <polygon
            points={offset + ',' + floor + ' ' + points(now) + ' ' + limit + ',' + floor}
            fill="url(#volume)"
          />
          <polyline
            points={points(old)}
            fill="none"
            stroke="#ab99da"
            strokeWidth="2.2"
            strokeLinejoin="round"
            strokeDasharray="6 5"
            vectorEffect="non-scaling-stroke"
          />
          <polyline
            points={points(now)}
            fill="none"
            stroke="var(--link)"
            strokeWidth="2.9"
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
          />
          <line
            x1={x(active)}
            x2={x(active)}
            y1="13"
            y2={floor}
            stroke="var(--control)"
            strokeDasharray="4 5"
          />
          <circle cx={x(active)} cy={y(old[active])} r="4" fill="#a28ad8" />
          {now.map((v, i) => (
            <circle
              key={i}
              cx={x(i)}
              cy={y(v)}
              r={i === active ? 6 : n < 15 ? 3.2 : 1.4}
              fill="var(--link)"
            />
          ))}
          {labels.map((i, k) => (
            <text className={k % 2 ? 'even-tick' : ''} key={i} x={x(i)} y={H - 7} textAnchor="middle">
              {labelDate(n, i)}
            </text>
          ))}
        </svg>
      </div>
      <small>与前 {n} 天对比 · 截至 12 月 19 日 16:20 · 北京时间</small>
    </div>
  )
}
function ArticleList({ rows = pieces.slice(0, 3) }) {
  const { open } = useDesk()
  return (
    <div className="top-posts">
      {rows.map((p) => (
        <button key={p.id} onClick={() => open('post', p)}>
          {p.photo != null ? (
            <Photo id={p.photo} />
          ) : (
            <span className="source-icon">
              <Icon name="FileText" />
            </span>
          )}
          <span className="stack-sm">
            <b>{p.title}</b>
            <small>
              {fmt(p.views)} 曝光 · {p.saves} 收藏
            </small>
          </span>
          <Icon name="ChevronRight" size={17} />
        </button>
      ))}
    </div>
  )
}
function Overview() {
  const { go, route, open } = useDesk(),
    [n, set] = useState(7)
  return (
    <Wrap
      title={route === 'account' ? '我的 X' : '账号走势'}
      extra={<span className="heading-date">@raise_demo</span>}
    >
      <div className="head-tools">
        <Tabs
          kind="ice"
          list={[
            [7, '7 天'],
            [14, '14 天'],
            [30, '30 天'],
          ]}
          value={n}
          set={set}
          label="时间范围"
        />
      </div>
      <div className="analytics-layout">
        <section className="paper padded stack-lg">
          <div className="spread">
            <h2>作品表现</h2>
            <Btn variant="plain sm" to="review" end="ArrowUpRight">
              发布复盘
            </Btn>
          </div>
          <Chart n={n} />
        </section>
        <section className="frost padded stack-lg">
          <div className="spread">
            <h2>近期作品</h2>
            <Btn variant="plain sm" end="ChevronRight" to="posts">
              全部
            </Btn>
          </div>
          <ArticleList rows={pieces.slice(0, 4)} />
          <div className="aside-bottom">
            <Btn to="brief" variant="plain" icon="Newspaper" end="ArrowRight">
              今日简报
            </Btn>
          </div>
        </section>
      </div>
      <div className="on-glass account-nav">
        {[
          ['trend', '账号走势', 'TrendingUp'],
          ['posts', '我的帖子', 'List'],
          ['alerts', '全部提醒', 'Bell'],
        ].map(([link, label, i]) => (
          <Btn key={link} to={link} icon={i} variant="mist">
            {label}
          </Btn>
        ))}
        <Btn variant="mist" icon="LayoutGrid" end="ChevronDown" onClick={() => open('accountMore')}>
          分析与管理
        </Btn>
      </div>
      {route === 'trend' && (
        <section className="paper padded stack">
          <h2>观测明细</h2>
          <div className="tablebox">
            <table>
              <thead>
                <tr>
                  <th>观测日期</th>
                  {Object.keys(chartData).map((k) => (
                    <th key={k} className="num">
                      {k}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {Array.from({ length: n }, (_, i) => (
                  <tr key={i}>
                    <td>{labelDate(n, n - i - 1)}</td>
                    {Object.values(chartData).map(([a, b, s], j) => (
                      <td className="num" key={j}>
                        {fmt(a.at(-1 - i) * s)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </Wrap>
  )
}
function Review() {
  const { drafts, draft, makeDraft, go, options, patch, toast } = useDesk()
  const rows = [
    ...pieces,
    ...drafts
      .filter((d) => d.status === '已发布' && !pieces.some((p) => p.id === d.id))
      .map((d) => ({
        ...d,
        day: '刚刚',
        observation: '还没有实测读数。可以先记下想验证的事。',
        reads: [null, null, null, null],
      })),
  ]
  const [id, choose] = useState(
      rows.some((x) => x.id === options.reviewId)
        ? options.reviewId
        : rows.some((x) => x.id === draft.id)
          ? draft.id
          : rows[0].id,
    ),
    [axis, select] = useState('收藏'),
    [write, edit] = useState(false),
    [note, set] = useState('')
  const p = rows.find((x) => x.id === id) || rows[0]
  React.useEffect(() => {
    if (options.reviewId) patch({ reviewId: null })
  }, [])
  const vals =
    axis === '收藏'
      ? [p.ratio, p.base]
      : axis === '讨论'
        ? [p.views ? 2.8 : null, 2.3]
        : [p.views ? 3 : null, 2]
  const max = Math.max(...vals.filter((x) => x != null), 1)
  const unit = axis === '咨询' ? '条咨询' : '次' + (axis === '讨论' ? '回复' : '收藏') + ' / 千次曝光'
  const label = options['lesson_' + p.id] || p.observation
  return (
    <Wrap title="发布复盘" className="review">
      <div className="head-tools">
        <Btn variant="mist desktop" icon="MessagesSquare" to="engage">
          互动中心
        </Btn>
        <Btn variant="mist" icon="FlaskConical" to="trials">
          创作实验
        </Btn>
      </div>
      <div className="split-view review-layout">
        <section className="paper padded stack-lg">
          <div className="spread gapwrap">
            <MenuSelect
              list={rows.map((x) => [x.id, x.title])}
              value={id}
              set={(k) => {
                choose(k)
                edit(false)
              }}
              label="已登记作品"
            />
            <Tag tone="green">已发布 · {p.day}</Tag>
          </div>
          <div className="review-title">
            {p.photo != null && <Photo id={p.photo} />}
            <div>
              <h2>{p.title}</h2>
              <p className="meta">{p.opening || p.form} · 首条原帖 · @raise_demo</p>
            </div>
          </div>
          <div className="stats-row">
            {[
              ['当前曝光', p.views],
              ['收藏', p.saves],
              ['回复', p.replies],
              ['喜欢', p.likes],
            ].map(([k, v]) => (
              <div key={k}>
                <b>{fmt(v)}</b>
                <small>{k}</small>
              </div>
            ))}
          </div>
          <hr />
          <div className="spread gapwrap">
            <h3>发布后曝光</h3>
            <small>取最接近观察窗口的读数</small>
          </div>
          <div className="observation">
            {p.reads.map((x, i) => (
              <div key={i} className={x == null ? 'missed' : ''}>
                <b>{fmt(x)}</b>
                <span style={{ height: x ? Math.max(6, (x / Math.max(...p.reads)) * 105) + 'px' : 5 }} />
                <small>{['1 小时', '6 小时', '24 小时', '7 天'][i]}</small>
              </div>
            ))}
          </div>
          <p className="small">破折号表示尚无读数。未满 7 天时，保留观察位置。</p>
        </section>
        <section className="frost padded stack-lg">
          <div className="spread gapwrap">
            <h2>{axis === '咨询' ? '累计咨询' : '同一时段对照'}</h2>
            <Tabs label="复盘目标" list={['收藏', '讨论', '咨询']} value={axis} set={select} />
          </div>
          <p className="sub">
            {axis === '咨询' ? '截至 12 月 19 日，按手填记录累计' : '发布后 24 小时 · ' + unit}
          </p>
          {vals.map((v, i) => (
            <div className="versus" key={i}>
              <div className="spread">
                <span>{i ? '相近作品中位数' : '这篇作品'}</span>
                <strong>{v ?? '—'}</strong>
              </div>
              <span>
                <i style={{ width: v == null ? 0 : (v / max) * 93 + '%' }} />
              </span>
            </div>
          ))}
          <small>此前 90 天，同作者同形式的 8 篇作品。仅供对照。</small>
          <hr />
          <h3>下次可以试试</h3>
          {write ? (
            <Field label="我的复盘">
              <textarea rows={4} value={note} onChange={(e) => set(e.target.value)} />
            </Field>
          ) : (
            <p className="review-note">{label}</p>
          )}
          <div className="flex gapwrap">
            <Btn
              variant="primary"
              icon="PenLine"
              disabled={write && !note.trim()}
              onClick={() => {
                const value = write ? note.trim() : label
                if (write) patch({ ['lesson_' + id]: value })
                makeDraft({ title: '再写一次 · ' + p.title, intro: value, goal: axis })
              }}
            >
              {write ? '保存复盘并起草' : '用这条建议起草'}
            </Btn>
            <Btn
              variant="plain"
              disabled={write && !note.trim()}
              onClick={() => {
                if (write) {
                  patch({ ['lesson_' + id]: note })
                  toast('复盘已保留在示例中')
                } else set(label)
                edit(!write)
              }}
            >
              {write ? '保存复盘' : '写复盘'}
            </Btn>
          </div>
        </section>
      </div>
    </Wrap>
  )
}
function Trial() {
  const { options, patch, toast, open } = useDesk()
  return (
    <Wrap title="创作实验" back="review">
      <div className="head-tools">
        <Btn variant="lime" icon="Plus" onClick={() => open('trial')}>
          新建实验
        </Btn>
      </div>
      <div className="paper padded stack-lg">
        <h2>{options.trialTitle || '开头放一个具体问题，读者会更愿意收藏吗？'}</h2>
        <p className="sub">目标为收藏，固定在发布后 24 小时比较。每千次曝光的收藏数，排除缺测。</p>
        <div className="half trial-half">
          {['先写一个场景', '先抛一个问题'].map((s, i) => (
            <div key={s}>
              <h3>{s}</h3>
              <strong>{options.trialTitle ? '—' : i ? '9.4' : '6.8'}</strong>
              <span>每千次曝光 · {options.trialTitle ? 0 : 6} 篇</span>
              <Btn variant="soft" onClick={() => open('trialWork', { i, s })}>
                查看作品
              </Btn>
            </div>
          ))}
        </div>
        <Hint>
          {options.trialTitle
            ? '新实验尚未收录作品。'
            : '两组数据都有六篇，可作为下一轮写作的线索。试验结果只支持目前的样本。'}
        </Hint>
        <div className="flex gapwrap">
          <Btn
            variant="primary"
            disabled={!!options.trialTitle || options.adopted}
            onClick={() => {
              patch({ adopted: true })
              toast('已记录在示例写作策略中')
            }}
          >
            {options.adopted ? '已纳入写作策略' : '纳入写作策略'}
          </Btn>
          <Btn to="review">返回复盘</Btn>
        </div>
      </div>
    </Wrap>
  )
}
function Other() {
  const { route, go, open, options: o, patch, toast, makeDraft, drafts, selectDoc, fromIdea } = useDesk()
  const [q, set] = useState(''),
    [watch, enter] = useState('')
  const posts = pieces.filter((p) => p.title.includes(q))
  return (
    <Wrap back="account">
      <div className="head-tools">
        <Btn to="account" variant="mist" icon="ChartSpline">
          我的 X
        </Btn>
      </div>
      {route === 'brief' ? (
        <div className="split-view">
          <section className="paper padded stack-lg">
            <h2>今天值得写的三件事</h2>
            {topics.slice(0, 3).map((t) => (
              <button key={t.id} className="data-link" onClick={() => open('pitch', t)}>
                <Photo id={t.photo} />
                <div className="grow">
                  <h3>{t.title}</h3>
                  <p>{t.angle}</p>
                </div>
                <Icon name="ArrowUpRight" />
              </button>
            ))}
            <Btn to="today" variant="primary">
              查看今日选题
            </Btn>
          </section>
          <section className="frost padded stack-lg">
            <h2>昨日表现</h2>
            <div className="stats-row">
              <div>
                <b>61,000</b>
                <small>曝光</small>
              </div>
              <div>
                <b>352</b>
                <small>收藏</small>
              </div>
            </div>
            <hr />
            <h3>热门讨论</h3>
            <p>手工改过的数据，应该写回模型吗？</p>
            <Btn to="radar" variant="soft">
              查看热门话题
            </Btn>
            <Btn to="readers" variant="plain">
              读者需求
            </Btn>
          </section>
        </div>
      ) : (
        <section className="paper padded stack-lg capped">
          {route === 'posts' && (
            <>
              <Search placeholder="搜索已收录帖子" value={q} set={set} />
              {posts.length ? (
                <ArticleList rows={posts} />
              ) : (
                <Empty title="没有匹配的帖子">
                  <Btn onClick={() => set('')}>清除搜索</Btn>
                </Empty>
              )}
            </>
          )}
          {route === 'articles' && (
            <>
              <h2>已收录长文</h2>
              {['离开屏幕，看看订单是怎么跑完的', '我在维修台待的那两天'].map((t, i) => (
                <button
                  className="data-link"
                  key={t}
                  onClick={() => open('articleDetail', { title: t, i })}
                >
                  <Photo id={i ? 2 : 1} />
                  <div className="grow">
                    <h3>{t}</h3>
                    <p>{i ? '11 月 27 日' : '12 月 12 日'} · X 长文</p>
                  </div>
                  <Icon name="ArrowUpRight" />
                </button>
              ))}
              <Btn variant="soft" to="formats">
                从草稿制作长文
              </Btn>
            </>
          )}
          {route === 'position' && (
            <>
              <h2>写给谁看</h2>
              <p>{o.profile}</p>
              <p className="sub">{o.audience}</p>
              <Btn to="creator" variant="soft" icon="Pencil">
                编辑创作者档案
              </Btn>
              <hr />
              <h2>近 30 天的写法</h2>
              {['现场观察', '用数字开头', '回答读者'].map((k, i) => (
                <div className="versus" key={k}>
                  <div className="spread">
                    {k}
                    <b>{[46, 32, 22][i]}%</b>
                  </div>
                  <span>
                    <i style={{ width: [46, 32, 22][i] + '%' }} />
                  </span>
                </div>
              ))}
            </>
          )}
          {route === 'health' && (
            <>
              <div className="spread">
                <h2>账号体检</h2>
                <Tag tone="green">暂无明显异常</Tag>
              </div>
              <p>公开检索和平台通知只能提供线索，单篇流量变化无法证明账号受到限制。</p>
              {['最近 5 篇作品的同龄表现', '搜索可见性', '蓝标与资料变动', '公开观测覆盖'].map((v, i) => (
                <details key={v}>
                  <summary>{v}</summary>
                  <p>
                    {
                      [
                        '最近 5 篇中有 2 篇低于个人基准。',
                        '当前示例未连接外部搜索，不作实际判定。',
                        '本轮没有资料变更记录。',
                        '近 7 天均有帖子观测。',
                      ][i]
                    }
                  </p>
                </details>
              ))}
              <Btn to="guide" variant="soft">
                查看排查说明
              </Btn>
            </>
          )}
          {route === 'revenue' && (
            <>
              <h2>收益记录</h2>
              <p>公开数据无法得知实际结算金额。按你在 X 看到的记录手动核对。</p>
              {o.income ? (
                <div className="spread">
                  <b>12 月账单 · 示例</b>
                  <strong className="metric-money">USD {o.income}</strong>
                </div>
              ) : (
                <Empty title="还没有收益记录" desc="没有填写的金额留空。" icon="Wallet" />
              )}
              <Btn variant="primary" onClick={() => open('income')}>
                录入示例金额
              </Btn>
            </>
          )}
          {route === 'watch' && (
            <>
              <div className="flex gapwrap">
                <input
                  className="grow"
                  placeholder="示例用户名"
                  aria-label="示例用户名"
                  value={watch}
                  onChange={(e) => enter(e.target.value)}
                />
                <Btn
                  disabled={!watch.trim() || o.watch.includes(watch.trim())}
                  variant="primary"
                  onClick={() => {
                    patch({ watch: [...o.watch, watch.trim()] })
                    enter('')
                  }}
                >
                  加入观察
                </Btn>
              </div>
              <small>仅更新示例名单，不会在 X 上关注对方。</small>
              {o.watch.map((n, i) => (
                <div className="spread" key={n}>
                  <Face name={n} idx={i} />
                  <b className="grow">{n}</b>
                  <Btn variant="plain" onClick={() => patch({ watch: o.watch.filter((x) => x !== n) })}>
                    移除
                  </Btn>
                </div>
              ))}
            </>
          )}
          {route === 'alerts' && (
            <>
              <div className="spread">
                <h2>今日提醒</h2>
                <Btn
                  variant="soft"
                  onClick={() => {
                    patch({ read: [0, 1, 2] })
                    toast('提醒已读')
                  }}
                >
                  全部标为已读
                </Btn>
              </div>
              {[
                ['18:00 · 等一个接头的两天', '查看发布提醒', 'calendar'],
                ['报价单上没写的那一行', '已满 24 小时，查看表现', 'review'],
                ['店主原话新增了出处', '核对引用版本', 'knowledge'],
              ].map(([t, x, to], i) => (
                <button
                  className="data-link"
                  key={i}
                  onClick={() => {
                    patch({ read: [...o.read, i] })
                    go(to)
                  }}
                >
                  <div>
                    <b>{t}</b>
                    <p>{x}</p>
                  </div>
                  <Tag>{o.read.includes(i) ? '已读' : '未读'}</Tag>
                </button>
              ))}
            </>
          )}
        </section>
      )}
    </Wrap>
  )
}
export function Account() {
  const { route } = useDesk()
  if (['account', 'trend'].includes(route)) return <Overview />
  if (route === 'review') return <Review />
  if (route === 'trials') return <Trial />
  return <Other />
}
export function AccountDialog() {
  const {
      modal: { name, data: p },
      open,
      close,
      makeDraft,
      patch,
      go,
      toast,
      drafts,
      selectDoc,
      options,
    } = useDesk(),
    [t, set] = useState('')
  if (name === 'accountMore')
    return (
      <Drawer title="分析与管理" small>
        <div className="profile-list">
          {[
            ['articles', '我的长文', 'BookOpen'],
            ['position', '定位与写法', 'Fingerprint'],
            ['health', '健康与风险', 'HeartPulse'],
            ['revenue', '创作者收益', 'Wallet'],
            ['watch', '观察名单', 'Eye'],
          ].map(([k, n, i]) => (
            <Btn key={k} icon={i} end="ChevronRight" variant="plain" to={k}>
              {n}
            </Btn>
          ))}
        </div>
      </Drawer>
    )
  if (name === 'post' || name === 'pubDetail')
    return (
      <Drawer
        title="作品详情"
        actions={
          <>
            <Btn
              onClick={() => {
                patch({ reviewId: p.id })
                go('review')
              }}
            >
              查看复盘
            </Btn>
            <Btn
              variant="primary"
              onClick={() => makeDraft({ title: '再谈 · ' + p.title, intro: p.observation || p.text })}
            >
              写后续
            </Btn>
          </>
        }
      >
        {p.photo != null && <Photo id={p.photo} className="detail-pic" />}
        <h2>{p.title}</h2>
        <p className="pre">{p.text || drafts.find((d) => d.id === p.id)?.text || p.observation}</p>
        <div className="stats-row">
          <div>
            <b>{fmt(p.views)}</b>
            <small>曝光</small>
          </div>
          <div>
            <b>{fmt(p.saves)}</b>
            <small>收藏</small>
          </div>
          <div>
            <b>{fmt(p.replies)}</b>
            <small>回复</small>
          </div>
        </div>
      </Drawer>
    )
  if (name === 'trialWork')
    return (
      <Drawer title={p.s}>
        {options.trialTitle ? (
          <Empty title="等待加入作品" />
        ) : (
          <ArticleList rows={pieces.slice(p.i, p.i + 3)} />
        )}
      </Drawer>
    )
  if (name === 'trial' || name === 'income')
    return (
      <Drawer
        small
        title={name === 'trial' ? '新建实验' : '记录示例收益'}
        actions={
          <Btn
            variant="primary"
            disabled={!t.trim() || (name === 'income' && Number(t) < 0)}
            onClick={() => {
              patch(name === 'trial' ? { trialTitle: t, adopted: false } : { income: (+t).toFixed(2) })
              close()
              toast('已记录到本次预览')
            }}
          >
            保存
          </Btn>
        }
      >
        <Field label={name === 'trial' ? '要验证的问题' : '美元金额'}>
          <input
            type={name === 'trial' ? 'text' : 'number'}
            value={t}
            onChange={(e) => set(e.target.value)}
          />
        </Field>
        <Hint>
          {name === 'trial'
            ? '比较场景开头与问题开头，观察 24 小时的收藏表现。'
            : '仅用于演示，未接入平台账单。'}
        </Hint>
      </Drawer>
    )
  if (name === 'articleDetail')
    return (
      <Drawer
        title="长文摘录"
        actions={
          <Btn
            variant="primary"
            onClick={() =>
              makeDraft({
                title: p.title,
                text: p.i
                  ? '拆开机器只用了六分钟。两天过去，工单上耗时最长的那一栏还是空的。'
                  : '仓库和门店之间隔了一条街。一张订单，先在纸上走了一遍。',
                form: 'X 长文',
              })
            }
          >
            带入原文
          </Btn>
        }
      >
        <h2>{p.title}</h2>
        <Photo id={p.i ? 2 : 1} className="detail-pic" />
        <p>
          {p.i
            ? '拆开机器只用了六分钟。两天过去，工单上耗时最长的那一栏还是空的。'
            : '仓库和门店之间隔了一条街。一张订单，先在纸上走了一遍。'}
        </p>
      </Drawer>
    )
  return null
}
