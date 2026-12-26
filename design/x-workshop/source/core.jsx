import React, { createContext, useContext, useRef } from 'react'
import { Converter } from 'opencc-js/cn2t'
import {
  X,
  Search,
  FileText,
  Feather,
  NotebookTabs,
  Archive,
  ChartNoAxesColumn,
  Compass,
  LibraryBig,
  Radio,
  Shapes,
  CalendarDays,
  Send,
  MessagesSquare,
  ChartSpline,
  Users,
  UserRoundPen,
  Settings2,
  LayoutGrid,
  Newspaper,
  BookOpen,
  Activity,
  Coins,
  Eye,
  Bell,
  PenLine,
  Columns2,
  ChartColumnIncreasing,
  Map,
  Files,
  BookOpenText,
  FlaskConical,
  Image,
  Album,
  Bookmark,
  SquarePen,
} from 'lucide-react'
export const Context = createContext({})
export const useX = () => useContext(Context)
let convert, locale
export const setLocale = (l) => {
  locale = l
  document.documentElement.lang = l
}
export const t = (s, en) => {
  if (typeof s != 'string') return s
  const [cn, eng] = s.split('|')
  if (locale === 'en') return en || eng || cn
  if (locale === 'zh-TW') return (convert ??= Converter({ from: 'cn', to: 'tw' }))(cn)
  return cn
}
export const paths = {
  write: ['写作台|Studio', Feather],
  drafts: ['草稿箱|Drafts', Archive],
  ideas: ['选题与素材|Ideas & sources', Compass],
  library: ['创作库|Library', LibraryBig],
  rank: ['榜单|Rankings', ChartNoAxesColumn],
  radar: ['范式雷达|Pattern radar', Radio],
  tools: ['创作工具|Tools', Shapes],
  formats: ['一稿多用|Repurpose', Files],
  plan: ['内容计划|Planner', CalendarDays],
  calendar: ['日历|Calendar', CalendarDays],
  ops: ['发布管理|Publishing', Send],
  engage: ['互动中心|Conversations', MessagesSquare],
  readers: ['读者需求|Readers', Users],
  review: ['发布复盘|Post review', ChartSpline],
  trials: ['创作实验|Experiments', FlaskConical],
  account: ['我的 X|My X', LayoutGrid],
  brief: ['今日简报|Daily brief', Newspaper],
  posts: ['我的帖子|My posts', NotebookTabs],
  articles: ['我的长文|My articles', BookOpen],
  trend: ['账号走势|Trends', ChartColumnIncreasing],
  position: ['定位与写法|Writing style', PenLine],
  health: ['健康与风险|Account health', Activity],
  revenue: ['创作者收益|Earnings', Coins],
  watch: ['观察名单|Watchlist', Eye],
  alerts: ['全部提醒|Alerts', Bell],
  profile: ['创作者档案|Creator profile', UserRoundPen],
  settings: ['设置|Settings', Settings2],
  compare: ['版本比较|Compare drafts', Columns2],
  breakdown: ['爆款拆解|Post analysis', BookOpenText],
  rewrite: ['文本改写|Rewrite', SquarePen],
  playbook: ['热门写法|Playbook', Map],
  card: ['文字卡片|Text card', Album],
  poster: ['文章转图|Article art', Image],
  flow: ['蜡笔流程图|Flow poster', ChartSpline],
  polyglot: ['X 双语阅读|Bilingual X', BookOpen],
  states: ['组件与状态|UI states', Shapes],
  workspace: ['工作区管理|Workspaces', Users],
  data: ['采集与导入|Collection', LibraryBig],
  mcp: ['MCP / CLI', Settings2],
  help: ['使用说明|Help', FileText],
}
export const accounts = [
  'account',
  'brief',
  'posts',
  'articles',
  'trend',
  'position',
  'health',
  'revenue',
  'watch',
  'alerts',
]
export const groups = [
  ['创作|Create', 'write', 'drafts', 'ideas', 'tools'],
  ['发现|Explore', 'rank', 'radar'],
  ['运营|Manage', 'plan', 'ops', 'engage', 'review'],
]
export const id = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6)
export const day = (d) =>
  [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join(
    '-',
  )
export const when = (offset = 1) => day(new Date(Date.now() + offset * 864e5)) + 'T10:00'
export const time = () => new Date().toTimeString().slice(0, 5)
const title = '五金店里，AI 要过哪一关？'
const body =
  '我带着 AI 去了一趟五金店。老板没问模型有多快，只从抽屉里摸出一沓手写单。\n\n“它认错了，谁来复核？”\n\n我们摊开十张单子。有一张，螺丝的单价从 0.8 元变成了 8 元。小数点正好落在折痕上。\n\n后来，我们把演示的顺序倒了过来。先给他看那张错单。'
export const example = {
  id: 'a',
  title,
  body,
  type: 'article',
  source: 'quote',
  note: '发稿前隐去店名。',
  fact: '十张手写单，一处小数点误读。',
  history: [
    { title, body: body.replace(/^.+/, '一家五金店的老板，问了我一个关于 AI 准确率的问题。'), at: '09:15' },
  ],
  comments: [{ part: '十张单子', text: '注明样本只来自这家店。' }],
  at: '10:32',
  goal: 1,
}
export const ranking = [
  [
    'AI 识别了 99% 的单据，剩下的 1% 谁来签字？',
    '林可',
    '@lin_lab',
    186400,
    2842,
    326,
    '一个真实的交接问题，比一串准确率更有用。',
    'AI',
  ],
  [
    '我把小店里最费时间的三件事，写在了收银台后面',
    '南巷商记',
    '@shop_note',
    152800,
    1890,
    258,
    '把问题放到读者能看到的具体位置。',
    '生意',
  ],
  [
    '在悉尼做了六年工程，我越来越喜欢没写满的报价单',
    '乔木',
    '@jo_builds',
    128600,
    2120,
    182,
    '用反常识的选择开头，补上行业经验。',
    '工程',
  ],
  [
    '一份可复用的现场采访清单，只有五个问题',
    '小野',
    '@fieldnotes',
    97600,
    2310,
    112,
    '具体范围让读者知道能立即拿走什么。',
    '写作',
  ],
  [
    '先教新人处理退货，再让他学怎么卖东西',
    '西街店长',
    '@westside',
    81300,
    961,
    217,
    '用相反的做法带出判断。',
    '生意',
  ],
  [
    '让 AI 做会议记录之前，我先关掉了一个功能',
    '陈言',
    '@chenworks',
    72500,
    1422,
    98,
    '先说决定，再交代隐私边界。',
    'AI',
  ],
  ['客户只看了方案的最后一页', '罗川', '@riverpage', 48300, 713, 94, '从一次真实反馈倒推表达。', '工程'],
  [
    '写下第一句之前，翻一翻被删掉的那段话',
    '南风',
    '@nfsays',
    45500,
    615,
    75,
    '把写作动作拆成可复现的一步。',
    '写作',
  ],
]
export const works = [
  ['一张报价单里的三种时间', 28400, 435, 79, '帖子', '12.24'],
  ['我给现场记录加了一列「谁来确认」', 19120, 304, 50, '帖子', '12.22'],
  ['小店的第一套自动化，我花了半天把它拆掉', 13600, 216, 45, 'X 长文', '12.18'],
  ['一条读者留言改了我的演示稿', 9200, 116, 38, '帖子', '12.14'],
  ['为什么工程师要到柜台后面站一小时', 8010, 94, 26, 'X 长文', '12.10'],
  ['那个被我删掉的流程图', 6100, 72, 19, '帖子', '12.08'],
]
export const topics = [
  {
    title: '小店老板为什么要留着纸质底单？',
    body: '如果突然断网，收银台还能做什么？从一张底单写系统的退路。',
    from: '读者提问 · 柜台观察',
    kind: 'idea',
    id: 'paper',
    stage: 1,
  },
  {
    title: '店主访谈',
    body: '它认错了，谁来复核？',
    from: '店主访谈 · 03:18',
    kind: 'source',
    id: 'quote',
  },
  {
    title: '一份没人读完的 AI 试点报告',
    body: '工地负责人直接翻到了最后一页，问了两次出错该找谁。',
    from: '实地笔记 · 悉尼',
    kind: 'source',
    id: 'site',
  },
  {
    title: '工程报价里的隐形成本',
    body: '等待材料、协调工序、重复确认，谁在为这三段时间付钱？',
    from: '个人实测 · 复盘',
    kind: 'idea',
    id: 'cost',
    stage: 2,
  },
  {
    title: '交接班时，最值得写进清单的一行字',
    body: '把异常和处理人写在同一行。',
    from: '读者留言',
    kind: 'idea',
    id: 'shift',
    stage: 0,
  },
]
export const blank = () => ({
  id: id(),
  title: '',
  body: '',
  type: 'post',
  comments: [],
  history: [],
  fact: '',
  note: '',
  goal: 0,
})
export function fixture(empty = false) {
  const drafts = empty
    ? []
    : [
        example,
        {
          ...blank(),
          title: '别急着给每个流程都装上 AI',
          body: '我在白板上划掉了三个节点。剩下的两个，都要和客户重新确认。',
          at: '09:05',
          due: when(1),
        },
        {
          ...blank(),
          title: '把一次返工写成一份清单',
          body: '最后一个离开工地的人，在纸上画了个圈。',
          at: '12.23',
        },
        ...works.slice(0, 2).map(([title], i) => ({
          ...blank(),
          title,
          body: title,
          at: '12.2' + (4 - 2 * i),
          published: 'https://x.com/studio_sample/status/' + (101 + i),
          publishedAt: Date.now() - 864e5 * (2 + i),
          reviewed: i === 1,
        })),
      ]
  return {
    empty,
    drafts,
    editor: empty ? blank() : example,
    items: empty ? [] : topics,
    labels: {},
    saved: [],
    reminders: [],
    notes: {},
    read: [],
    experiments: [],
    profile: empty
      ? {}
      : {
          audience: '小企业主、一线工程师和正在试用 AI 的团队',
          bio: '记录澳洲工程现场与小生意里的 AI 实践。',
          topics: '实体生意、项目交付、AI 实测',
          voice: '从亲眼看到的细节写起，给出可以复核的数字。',
          avoid: '颠覆、赋能、遥遥领先',
          handle: 'studio_sample',
        },
    habits: empty
      ? []
      : [
          { text: '先写现场，再说结论。', active: true },
          { text: '保留读者提问时的原话。', active: true },
        ],
    watch: empty ? [] : [0, 3],
    images: {},
    formats: {},
    briefs: [],
    provider: 'Codex',
  }
}
export function Btn({ icon: I, label, children, tone = '', className = '', ...props }) {
  const name = t(label)
  return (
    <button
      type="button"
      className={('btn ' + tone + ' ' + className).trim()}
      aria-label={name}
      title={name}
      {...props}
    >
      {I && <I aria-hidden="true" />}
      {children}
    </button>
  )
}
export function Go({ to, children, tone = 'ghost', icon, ...props }) {
  const { go } = useX()
  return (
    <Btn tone={tone} icon={icon} onClick={() => go(to)} {...props}>
      {children ?? t(paths[to][0])}
    </Btn>
  )
}
export function Tabs({ items, value, set, label = '视图|Views', className = '' }) {
  return (
    <div className={'tabs ' + className} role="group" aria-label={t(label)}>
      {items.map((s, i) => {
        let [v, title] = Array.isArray(s) ? s : [i, s]
        return (
          <Btn key={v} tone="ghost" aria-pressed={value === v} onClick={() => set(v)}>
            {t(title)}
          </Btn>
        )
      })}
    </div>
  )
}
export function Row({ children, spread = false, className = '' }) {
  return <div className={'row ' + (spread ? 'spread ' : '') + className}>{children}</div>
}
export function Panel({ children, className = '', ...props }) {
  return (
    <section className={'panel ' + className} {...props}>
      {children}
    </section>
  )
}
export function Field({ title, hint, children, ...props }) {
  const field = React.useId()
  const node = children || <input {...props} />
  const input = typeof node.type === 'string'
  return (
    <div className="field">
      {input ? <label htmlFor={field}>{t(title)}</label> : <span>{t(title)}</span>}
      {input
        ? React.cloneElement(node, { id: field, 'aria-describedby': hint ? field + '-hint' : undefined })
        : node}
      {hint && <small id={field + '-hint'}>{t(hint)}</small>}
    </div>
  )
}
export function Find({ value, set, label = '搜索|Search' }) {
  return (
    <label className="find">
      <Search />
      <input
        type="search"
        aria-label={t(label)}
        placeholder={t(label)}
        value={value}
        onChange={(e) => set(e.target.value)}
      />
    </label>
  )
}
export function Tag({ children, tone = '' }) {
  return <span className={'tag ' + tone}>{children}</span>
}
export function Empty({
  title = '没有匹配结果|No matches',
  desc = '换个关键词，或清除筛选条件。|Try another keyword or clear the filters.',
  children,
}) {
  return (
    <div className="empty">
      <Bookmark />
      <h3>{t(title)}</h3>
      <p>{t(desc)}</p>
      {children}
    </div>
  )
}
export function Modal({ title, children, wide = false, close, cls = '', tools }) {
  const ref = useRef()
  const { pop } = useX()
  const done = close || pop
  React.useLayoutEffect(() => {
    const d = ref.current
    d.showModal()
    d.querySelector('input[type=search]')?.focus({ preventScroll: true })
    return () => d.close()
  }, [])
  return (
    <dialog
      ref={ref}
      className={(wide ? 'wide ' : '') + cls}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && !e.nativeEvent.isComposing && e.target.type === 'search') {
          e.preventDefault()
          e.stopPropagation()
          done()
        }
      }}
      onCancel={(e) => {
        e.preventDefault()
        done()
      }}
      aria-labelledby="dialog-name"
      onClick={(e) => {
        if (e.target === ref.current) done()
      }}
    >
      <div className="dialog-inner">
        <Row spread>
          <h2 id="dialog-name">{t(title)}</h2>
          {tools}
          <Btn icon={X} label="关闭|Close" tone="ghost" onClick={done} />
        </Row>
        {children}
      </div>
    </dialog>
  )
}
export const labelOf = (d) => d.title || d.body.trim().split('\n')[0]?.slice(0, 68) || t('无标题|Untitled')
export const cap = (s, n = 70) => (s?.length > n ? s.slice(0, n) + '…' : s)
export function copyText(str, msg) {
  navigator.clipboard
    ?.writeText(str)
    .then(() => msg(t('已复制|Copied')))
    .catch(() => msg(t('请选中文字手动复制|Select the text and copy manually'))) ??
    msg(t('请选中文字手动复制|Select the text and copy manually'))
}
export const fmt = (n) => (n == null ? '—' : n.toLocaleString('en-US'))
export function download(text, name, mime = 'text/plain') {
  const url = URL.createObjectURL(new Blob([text], { type: mime }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 3000)
}

export function languageOf(value) {
  if (typeof value !== 'string' || !value.trim()) return undefined
  if (/\p{Script=Hiragana}|\p{Script=Katakana}/u.test(value)) return 'ja'
  if (/[體這臺話與開實資題給參讀樣書]/u.test(value)) return 'zh-TW'
  if (/\p{Script=Han}/u.test(value)) return 'zh-CN'
  if (/^[\x00-\x7f]+$/.test(value) && /[a-z]/i.test(value)) return 'en'
  return undefined
}
