import React, { useMemo, useState } from 'react'
import {
  Btn,
  IB,
  Icon,
  Drawer,
  Wrap,
  Tabs,
  Field,
  Search,
  Toggle,
  MenuSelect,
  Tag,
  Hint,
  Empty,
  Photo,
  useDesk,
} from './ui.jsx'
import { fmt, uid, topics } from './data.js'
const records = [
  [
    '陆知行',
    '把工单交给 AI 之前，先问清楚谁有权签字',
    238604,
    3982,
    1741,
    309,
    '工程',
    '拆开三个签字节点，看看哪一步卡在权限上。',
    2,
  ],
  [
    '阿禾',
    '一间面包店是怎么决定明天烤多少的？',
    186241,
    3573,
    2046,
    252,
    '生意',
    '把备货表上的数字和店主划掉的那一笔放在一起。',
    0,
  ],
  [
    '陈牧',
    '我把每天的通勤时间记了半年，地图漏掉了等车',
    162803,
    2091,
    1463,
    201,
    '城市',
    '用实际到站时间重新算一次时间成本。',
    1,
  ],
  [
    '林岑',
    '我给一台旧电脑算了算，最贵的一笔是停机',
    149380,
    1826,
    1241,
    173,
    '工程',
    '找出账面上没有出现的等待成本。',
    2,
  ],
  [
    '方塘',
    '为什么这家小店只记坏掉的水果？',
    132037,
    2846,
    1158,
    328,
    '生意',
    '用一整天的损耗和售出记录复盘。',
    3,
  ],
  [
    '许意',
    '换了三个模型，最后改的是那张表格',
    117320,
    2179,
    972,
    181,
    'AI',
    '先展示流程，再解释冗余字段。',
  ],
  [
    '白木',
    '合同里写着两小时，客户等了三天',
    99842,
    1424,
    1180,
    103,
    '工程',
    '追溯两个计时口径之间的差异。',
  ],
  ['叶庭', '这段公交线路，步行竟然更快', 89231, 1190, 657, 161, '城市', '在同一时段实走一次。', 1],
  [
    '南风',
    '一个人做售后，我只留下了三封邮件模板',
    77043,
    961,
    723,
    82,
    '生意',
    '找出最值得保留的例外处理。',
  ],
  [
    '周弥',
    '读完 43 份现场记录，我删掉了总结里的第一段',
    69884,
    1184,
    682,
    165,
    'AI',
    '对照一次改稿前后的句子。',
  ],
  ['沈凡', '工作流里最贵的一行，是“请稍候”', 62355, 764, 571, 62, '工程', '把排队等待按工序拆分。'],
  [
    '唐棠',
    '我用了一周时间，记录菜场几点开始降价',
    53970,
    846,
    530,
    94,
    '生意',
    '按水果种类对比一天内的变化。',
    3,
  ],
]
export const marketRows = records.map(
  ([author, title, views, likes, saves, replies, group, angle, photo], n) => ({
    id: 'market' + n,
    author,
    title,
    views,
    likes,
    saves,
    replies,
    group,
    angle,
    photo,
    time:
      [
        '12 分钟',
        '35 分钟',
        '56 分钟',
        '1 小时',
        '2 小时',
        '3 小时',
        '4 小时',
        '5 小时',
        '8 小时',
        '11 小时',
        '14 小时',
        '18 小时',
      ][n] + '前',
    growth: [142, 87, 102, 198, 69, 46, 77, 120, 38, 95, 61, 116][n],
    posts: [21, 34, 14, 17, 22, 42, 11, 32, 24, 19, 22, 12][n],
    follows: [327, 316, 168, 137, 177, 258, 81, 145, 151, 241, 231, 84][n],
  }),
)
const hues = ['#e5ddff', '#ffddba', '#cae7ff', '#f2c5da', '#cef1d5', '#dce3c2']
export function Face({ name, idx = 0 }) {
  return (
    <span className="person-face" style={{ backgroundColor: hues[idx % hues.length] }} aria-hidden="true">
      {name[0]}
    </span>
  )
}
const names = {
  views: '曝光',
  likes: '喜欢',
  saves: '收藏',
  replies: '回复',
  growth: '增速',
  follows: '涨粉',
  posts: '发帖',
}
function Ranking() {
  const { open, options, patch } = useDesk()
  const [board, set] = useState('推文榜'),
    [q, query] = useState(''),
    [window, range] = useState('24 小时'),
    [sort, order] = useState('views'),
    [up, asc] = useState(false),
    [filter, refine] = useState(false),
    [domain, choose] = useState('全部领域'),
    [scope, pick] = useState('本地增强榜'),
    [start, skip] = useState(1)
  const accounts = board === '账号榜',
    history = board === '历史榜',
    special = board === '风控与收益'
  const stats = accounts
    ? ['follows', 'posts', 'views']
    : sort === 'growth'
      ? ['growth', 'views', 'saves']
      : ['views', 'likes', 'saves', 'replies']
  const base = marketRows.slice(0, { '1 小时': 3, '6 小时': 8, '24 小时': 12, '7 天': 12 }[window] || 12)
  const rows = base
    .filter(
      (x, i) =>
        (board !== '长文榜' || [0, 2, 3, 5, 8, 9].includes(i)) &&
        (!history || window === '日榜' || i % 3 !== 0) &&
        (domain === '全部领域' || domain === x.group) &&
        (scope !== 'AI 赛道' || x.group === 'AI') &&
        (scope !== '千赞对照' || x.likes >= 1000) &&
        (scope !== '跟踪池与热搜' || i % 2 < 1) &&
        (!q || [x.title, x.author, x.group].join(' ').toLowerCase().includes(q.trim().toLowerCase())),
    )
    .sort((a, b) => (b[sort] - a[sort]) * (up ? -1 : 1))
  const reset = () => {
    choose('全部领域')
    query('')
    skip(1)
    range(history ? '日榜' : '24 小时')
    pick('本地增强榜')
  }
  const select = (b) => {
    set(b)
    order(b === '账号榜' ? 'follows' : 'views')
    range(b === '历史榜' ? '日榜' : '24 小时')
    asc(false)
    skip(1)
  }
  return (
    <Wrap title="榜单" extra={<span className="heading-date">16:20 更新 · 北京时间</span>}>
      <div className="head-tools">
        <Btn variant="mist" icon="Eye" to="watch" className="desktop">
          观察名单
        </Btn>
        <Btn variant="lime" icon="Radar" to="radar">
          范式雷达
        </Btn>
      </div>
      <div className="paper padded ranks stack">
        <div className="spread gapwrap">
          <Tabs
            list={['推文榜', '账号榜', '长文榜', '风控与收益', '历史榜']}
            value={board}
            set={select}
            label="榜单分类"
            kind="line-tabs"
          />
          <div className="flex rank-search">
            <Search
              placeholder="搜索作者或正文"
              value={q}
              set={(v) => {
                query(v)
                skip(1)
              }}
            />
            <IB
              icon="SlidersHorizontal"
              variant={filter ? 'primary' : 'soft'}
              label="筛选与排序"
              aria-expanded={filter}
              onClick={() => refine(!filter)}
            />
          </div>
        </div>
        {!special && (
          <>
            <div className="rank-filters spread gapwrap">
              {accounts ? (
                <b>公开账号排名</b>
              ) : history ? (
                <b>12 月 18 日 · 已定格</b>
              ) : (
                <Tabs
                  list={['全网热帖', '极速飙升']}
                  value={sort === 'growth' ? '极速飙升' : '全网热帖'}
                  set={(k) => {
                    order(k === '全网热帖' ? 'views' : 'growth')
                    asc(false)
                  }}
                />
              )}
              <Tabs
                list={history ? ['日榜', '周榜'] : ['1 小时', '6 小时', '24 小时', '7 天']}
                value={window}
                set={(w) => {
                  range(w)
                  skip(1)
                }}
                label="统计窗口"
                kind="time-tabs"
              />
            </div>
            {filter && (
              <div className="filter-panel flex gapwrap">
                <MenuSelect
                  label="榜单范围"
                  value={scope}
                  list={['本地增强榜', '跟踪池与热搜', '千赞对照', 'AI 赛道', '扩展库']}
                  set={(s) => {
                    pick(s)
                    skip(1)
                  }}
                />
                <MenuSelect
                  label="领域"
                  value={domain}
                  list={['全部领域', '工程', '生意', 'AI', '城市']}
                  set={(s) => {
                    choose(s)
                    skip(1)
                  }}
                />
                <MenuSelect
                  label="排序指标"
                  value={sort}
                  list={stats.map((x) => [x, names[x]])}
                  set={order}
                />
                <label className="flex small">
                  起始名次
                  <input
                    aria-label="起始名次"
                    min="1"
                    type="number"
                    max={rows.length || 1}
                    value={start}
                    onChange={(e) => skip(Math.max(1, Number(e.target.value)))}
                  />
                </label>
                <Btn variant="plain sm" icon="RotateCcw" onClick={reset}>
                  重置
                </Btn>
              </div>
            )}
            <div className="rank-table">
              <table>
                <thead>
                  <tr>
                    <th>名次</th>
                    <th>
                      {accounts ? '账号' : '作品与作者'}{' '}
                      <span className="meta-inline">· {rows.length} 条</span>
                    </th>
                    {stats.map((k) => (
                      <th
                        key={k}
                        className={'num ' + (k === sort ? 'sort' : '')}
                        aria-sort={sort === k ? (up ? 'ascending' : 'descending') : 'none'}
                      >
                        <button
                          onClick={() => {
                            asc(sort === k ? !up : false)
                            order(k)
                          }}
                        >
                          {names[k]}
                          <Icon
                            name={sort === k ? (up ? 'ArrowUp' : 'ArrowDown') : 'ChevronsUpDown'}
                            size={14}
                          />
                        </button>
                      </th>
                    ))}
                    <th className="num">操作</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.slice(start - 1).map((x, i) => (
                    <tr key={x.id}>
                      <td>
                        <span className={'rank-no ' + (i + start <= 3 ? 'high' : '')}>
                          {String(i + start).padStart(2, '0')}
                        </span>
                      </td>
                      <td>
                        <button className="entry" onClick={() => open('breakdown', x)}>
                          <Face name={x.author} idx={marketRows.indexOf(x)} />
                          <span className="stack-sm">
                            <b className="clip2">{accounts ? x.author : x.title}</b>
                            <span className="meta">
                              {accounts ? x.group : x.author + ' · ' + x.group + ' · ' + x.time}
                            </span>
                          </span>
                        </button>
                        <div className="mob-stats">
                          {stats.map((k) => (
                            <span key={k}>
                              {names[k]} {fmt(x[k])}
                              {k === 'growth' ? '%' : ''}
                            </span>
                          ))}
                        </div>
                      </td>
                      {stats.map((k) => (
                        <td className={'num ' + (k === sort ? 'sort' : '')} key={k}>
                          {k === 'growth' ? '+' : ''}
                          {fmt(x[k])}
                          {k === 'growth' ? '%' : ''}
                        </td>
                      ))}
                      <td className="num">
                        {accounts ? (
                          <Btn
                            variant="soft sm"
                            onClick={() =>
                              patch({
                                watch: options.watch.includes(x.author)
                                  ? options.watch.filter((a) => a !== x.author)
                                  : [x.author, ...options.watch],
                              })
                            }
                          >
                            {options.watch.includes(x.author) ? '已观察' : '观察'}
                          </Btn>
                        ) : (
                          <Btn variant="soft sm" onClick={() => open('breakdown', x)}>
                            拆解
                          </Btn>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {rows.length < start && (
              <Empty title="没有匹配的帖子" desc="换个时间范围，或清除搜索和名次限制。">
                <Btn onClick={reset}>清除筛选</Btn>
              </Empty>
            )}
            <div className="spread gapwrap">
              <small>示例快照 · {scope} · 只反映已采集样本</small>
              <button className="link" onClick={() => open('basis')}>
                排名依据
                <Icon name="Info" size={16} />
              </button>
            </div>
          </>
        )}
        {special && <Signals query={q} />}
      </div>
    </Wrap>
  )
}
function Signals({ query }) {
  const [tab, set] = useState('冻结监测'),
    { go } = useDesk()
  return (
    <>
      <Tabs list={['冻结监测', '掉蓝标监测', '疑似停分成', '收益晒单']} value={tab} set={set} />
      <Empty
        icon="ShieldCheck"
        title={'没有匹配的' + tab + '记录'}
        desc="这里仅展示公开样本，账号状态请回到平台核对。"
      >
        <Btn to="health">查看我的账号健康</Btn>
      </Empty>
    </>
  )
}
const hotTopics = [
  ['AI 进小店', 27, 13, '从一个人工修正说起', 1],
  ['算清隐性成本', 22, 15, '对照两张报价单', 3],
  ['表单自动化', 16, 19, '记录同一栏要写几次', 5],
  ['城市数据', 13, 7, '在同一时段走一遍', 2],
  ['生鲜零售', 9, 6, '跟一天收摊记录', 4],
  ['售后流程', 7, 3, '还原一通追问', 8],
]
function Radar() {
  const { open, makeDraft } = useDesk()
  const [time, period] = useState('7 天'),
    [focus, select] = useState(0),
    [kind, setKind] = useState('话题')
  const factor = time === '7 天' ? 1 : time === '72 小时' ? 0.72 : 0.43
  const words = ['从结果倒叙', '用账单开场', '拆成三个步骤', '前后对比', '用原话破题', '把问题留到结尾']
  const rows = hotTopics.map(([topic, now, then, n, id], i) => [
    kind === '话题' ? topic : words[i],
    Math.round(now * factor),
    Math.round(then * factor),
    n,
    id,
  ])
  const [label, current, prior, story, k] = rows[focus]
  return (
    <Wrap title="范式雷达" extra={<span className="heading-date">近 {time} · 按作者数</span>}>
      <div className="head-tools">
        <Btn variant="mist" icon="ListOrdered" to="ranks">
          榜单
        </Btn>
        <Btn variant="lime desktop" onClick={() => open('basis')} icon="Info">
          查看口径
        </Btn>
      </div>
      <div className="split-view radar">
        <section className="paper padded stack-lg">
          <div className="spread gapwrap">
            <Tabs list={['话题', '写法']} value={kind} set={setKind} />
            <Tabs list={['24 小时', '72 小时', '7 天']} value={time} set={period} />
          </div>
          <div className="spread gapwrap">
            <h2>哪些{kind}在升温</h2>
            <div className="legend">
              <span>本期</span>
              <span>上一期</span>
            </div>
          </div>
          <div className="radar-bars">
            {rows.map(([name, num, prev], i) => (
              <button key={name} aria-pressed={focus === i} onClick={() => select(i)}>
                <b>{name}</b>
                <span className="bar-twins">
                  <i style={{ width: (num / rows[0][1]) * 96 + '%' }} />
                  <i style={{ width: (prev / rows[0][1]) * 96 + '%' }} />
                </span>
                <span className="num">
                  {num}
                  <small> / {prev}</small>
                </span>
              </button>
            ))}
          </div>
          <small>同一时长的两个窗口，每位作者在同一{kind}内只计一次。示例样本。</small>
        </section>
        <section className="frost padded stack-lg">
          <h2>{label}</h2>
          <div className="flex gapwrap">
            <Tag tone={current > prior ? 'green' : 'gold'}>
              {current > prior ? '新增 ' : '减少 '}
              {Math.abs(current - prior)} 位作者
            </Tag>
            <span className="sub small">与上一个 {time} 相比</span>
          </div>
          {marketRows[k].photo != null && <Photo id={marketRows[k].photo} className="detail-pic" />}
          <h3>{story}</h3>
          <button className="data-link" onClick={() => open('breakdown', marketRows[k])}>
            <span>
              <b>{marketRows[k].title}</b>
              <p className="sub">
                {marketRows[k].author} · {fmt(marketRows[k].views)} 曝光
              </p>
            </span>
            <Icon name="ArrowUpRight" />
          </button>
          <div className="flex gapwrap">
            <Btn
              variant="primary"
              icon="PenLine"
              onClick={() =>
                makeDraft({ title: label, intro: marketRows[k].angle, photo: marketRows[k].photo })
              }
            >
              带入起草
            </Btn>
            <Btn
              variant="plain"
              onClick={() => open('idea', { title: label, line: story, angle: marketRows[k].angle })}
            >
              存为选题
            </Btn>
          </div>
        </section>
      </div>
      <div className="paper padded stack more-analysis">
        <h2>本周公式与分项榜</h2>
        <div className="four-cols">
          {['公式', '开头与钩子', '格式', '话题'].map((name, i) => (
            <section className="stack" key={name}>
              <h3>{name}</h3>
              {rows.slice(i, i + 3).map(([n, v, , s, id], j) => (
                <button key={n} onClick={() => open('breakdown', marketRows[id])}>
                  {[s, words[i + j], ['短帖', '串推', '长文'][j], hotTopics[i + j][0]][i]}
                  <small>{v} 人</small>
                </button>
              ))}
            </section>
          ))}
        </div>
      </div>
    </Wrap>
  )
}
export function Market() {
  return useDesk().route === 'ranks' ? <Ranking /> : <Radar />
}
export function MarketDialog() {
  const {
    modal: { name, data: x },
    open,
    options,
    patch,
    makeDraft,
    go,
  } = useDesk()
  if (name === 'basis')
    return (
      <Drawer title="排名依据">
        <p>
          默认按所选时段内的公开曝光排序。点击列头可切到喜欢、收藏、回复或涨粉。飙升依据同一帖两次观测间的变化率。
        </p>
        <Hint>读数是示例。样本外、缺测、时间范围以外的内容都不能据此判断。</Hint>
        <Btn to="guide" variant="soft" end="ArrowRight">
          统计口径与来源
        </Btn>
      </Drawer>
    )
  if (name !== 'breakdown') return null
  const watch = options.watch.includes(x.author)
  return (
    <Drawer
      title="帖子拆解"
      actions={
        <>
          <Btn
            variant="plain"
            icon="BookmarkPlus"
            onClick={() =>
              open('idea', { title: x.title, line: x.angle, angle: x.angle, source: x.author })
            }
          >
            存为选题
          </Btn>
          <Btn
            variant="primary"
            icon="PenLine"
            onClick={() =>
              makeDraft({
                title: x.title,
                intro: x.angle,
                explicitRef: x.author + '《' + x.title + '》',
                photo: x.photo,
              })
            }
          >
            带入起草
          </Btn>
        </>
      }
    >
      <div className="flex">
        <Face name={x.author} idx={marketRows.indexOf(x)} />
        <strong>{x.author}</strong>
        <time>{x.time}</time>
        <Btn
          className="right"
          variant="sm soft"
          onClick={() =>
            patch({
              watch: watch ? options.watch.filter((a) => a !== x.author) : [x.author, ...options.watch],
            })
          }
        >
          {watch ? '已观察' : '加入观察'}
        </Btn>
      </div>
      <h2>{x.title}</h2>
      {x.photo != null && <Photo className="detail-pic" id={x.photo} />}
      <div className="stats-row">
        {['views', 'likes', 'saves', 'replies'].map((k) => (
          <div key={k}>
            <b>{fmt(x[k])}</b>
            <small>{names[k]}</small>
          </div>
        ))}
      </div>
      <hr />
      <h3>可以从哪里切入</h3>
      <p>{x.angle}</p>
      <details>
        <summary>为什么排在这</summary>
        <p>
          近 24 小时本地样本，按曝光排序第 {marketRows.findIndex((a) => a.id === x.id) + 1}。最近观测为
          16:20 北京时间。示例数据不对应真实账号。
        </p>
      </details>
    </Drawer>
  )
}
