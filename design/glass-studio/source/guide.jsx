import React, { useState, useEffect, useLayoutEffect, useRef } from 'react'
import {
  Icon,
  Btn,
  IB,
  Toggle,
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
import { navGroups, routeNames, allRoutes } from './data.js'
import { Display } from './settings.jsx'
const palette = [
  ['葡萄紫', '#331572', '背景与品牌'],
  ['紫罗兰', '#7853D8', '折面透光'],
  ['青柠', '#D7FF71', '新增与主行动'],
  ['瓷白', '#FFFEFB', '手写稿面'],
  ['墨紫', '#241638', '正文'],
  ['丁香', '#F1EEFF', '只读面基色'],
  ['深紫', '#43208C', '纸面主按钮'],
  ['校样紫', '#CFBAFA', '旧稿删词'],
  ['松绿', '#166348', '已确认'],
  ['琥珀', '#85500E', '待核对'],
  ['莓红', '#A62C45', '失败'],
  ['焦点黄', '#FFDE83', '键盘焦点'],
]
const samples = [
  ['今天，写哪件事？', '界面标题', '33 / 41 · 665', 'type-head'],
  ['最后三只可颂', '稿件标题', '30 / 42 · 660', 'type-title'],
  ['她朝街对面一指：“明天，学校放假。”', '编辑正文', '20 / 37.2 · 400', 'type-body'],
  ['她说，你给我留个能改的地方就行。', '宋体备选', '20 / 37.2 · 500', 'type-serif'],
  ['Funnel Sans   12,986   40.6%', '数字与英文', '28 / 36 · 620', 'type-num'],
  ['本次引用 · 2 份材料', '操作标签', '14 / 22 · 560', 'type-action'],
  ['12 月 19 日 16:20 · 北京时间', '时间与口径', '13 / 20 · 430', 'type-small'],
]
const previewTitles = [
  [
    'today',
    '从今天的题目开写',
    '换一条选题，左边跟着更新角度、信息来源和配图。点「直接起草」进入空白稿面。',
  ],
  [
    'compare',
    '对照上一稿',
    '旧句保留删除线，新词落在青柠色底上。两栏按段对齐。窄屏切换稿面，保留正在核对的位置。',
  ],
  ['focus', '只留一份正在写的稿子', '收起导航与旧稿，正文保持适合阅读的宽度。按 Esc 回到改稿。'],
  ['first', '写第一句话', '空稿也能直接输入，保存按钮在有正文后启用。'],
  ['long', '长文与长标题', '题目过长可以点开编辑。两边联动滚动，跳到下一处变化时直接回到相应句子。'],
  ['ideas', '看素材，存选题', '按类型和关键词查找。选题保留角度与依据，图片充当记忆线索。'],
  ['drafts', '找到中途停下的稿件', '先扫题目、首句和状态，再决定续写、对照或核对发布。'],
  ['knowledge', '检查一句话的来路', '素材、认知、表达、复盘分开管理，引用链接回到稿件。'],
  ['ranks', '看清排名依据', '时间和范围紧贴榜单，选中指标右对齐。窄屏改为逐条读数。'],
  ['radar', '对照两个观察窗口', '用同一条刻度比较作者数，点开条形可追到具体作品。'],
  ['media', '图片跟着段落走', '重新排序、换图，在旁边检查拆分后的阅读顺序。'],
  ['card', '给一段文字排版', '换配色、字号、对齐和图片，稿件留在正中。'],
  ['calendar', '排期只提醒', '在日历上选日期，再核对当天的稿件和本机时间。'],
  ['publish', '看清是否已经发出', '区分手动登记和 API 授权。未定价保留未知，结果不明时优先核实。'],
  ['account', '对照账号表现', '选择指标和天数。键盘方向键也能检查图上每一天。'],
  ['review', '把读者反馈带回选题', '区分当前读数和固定观察窗口。缺测留空，下一步回到一份新稿。'],
]
export function Showcase() {
  const { go, open, selectDoc } = useDesk(),
    [screen, change] = useState('today'),
    [mode, size] = useState('1440'),
    [w, measure] = useState(0)
  const box = useRef(null)
  const heights = { 1440: 900, 1280: 800, 1024: 768, 768: 1024, 390: 844, 320: 720 }
  const effective = +mode,
    h = heights[mode]
  useLayoutEffect(() => {
    const el = box.current
    let ob = new ResizeObserver(() => measure(el.clientWidth))
    measure(el.clientWidth)
    ob.observe(el)
    return () => ob.disconnect()
  }, [])
  const scale = Math.min((w || 790) / effective, mode === '1440' ? 1 : 660 / h, 1)
  const [, title, body] = previewTitles.find(([k]) => k === screen)
  const visit = () => {
    if (['compare', 'focus'].includes(screen)) selectDoc('croissant', screen)
    else go(screen)
  }
  return (
    <Wrap className="showcase" title="设计导览">
      <div className="head-tools">
        <Btn variant="mist" to="system">
          设计系统
        </Btn>
        <Btn variant="lime" to="states">
          组件状态
        </Btn>
      </div>
      <section className="paper proofing">
        <div className="proofing-top">
          <MenuSelect
            list={previewTitles.map(([k]) => [k, routeNames[k]])}
            value={screen}
            set={change}
            label="预览页面"
          />
          <Tabs
            list={Object.keys(heights)
              .reverse()
              .map((k) => [k, k + ' px'])}
            value={mode}
            set={size}
            label="视口宽度"
          />
          <Btn variant="primary" end="ArrowUpRight" onClick={visit}>
            进入原型
          </Btn>
        </div>
        <div className="viewport-stage" ref={box}>
          <div
            style={{
              position: 'relative',
              width: Math.floor(scale * effective),
              height: Math.floor(scale * h),
              overflow: 'hidden',
            }}
          >
            <iframe
              title="响应式实景"
              tabIndex="-1"
              loading="eager"
              src={'./index.html?preview=1#' + screen}
              style={{ width: effective, height: h, transform: 'scale(' + scale + ')' }}
            />
          </div>
        </div>
        <div className="proofing-caption">
          <h2>{title}</h2>
          <p>{body}</p>
          <small>
            {effective} × {h}
          </small>
        </div>
      </section>
      <section className="paper padded stack-lg">
        <h2>全部页面</h2>
        <div className="site-map">
          {[...navGroups, ['其他视图', allRoutes.slice(navGroups.flatMap((x) => x[1]).length)]].map(
            ([label, links]) => (
              <div key={label}>
                <b>{label}</b>
                <div>
                  {links.map(([k, t]) => (
                    <Btn variant="plain sm" to={k} key={k}>
                      {t}
                    </Btn>
                  ))}
                </div>
              </div>
            ),
          )}
        </div>
      </section>
    </Wrap>
  )
}
function System() {
  const { go, open, toast } = useDesk()
  return (
    <Wrap className="system-page" title="琉璃合稿">
      <div className="head-tools">
        <Btn variant="mist" to="screens">
          设计导览
        </Btn>
        <Btn variant="lime" to="states">
          组件状态
        </Btn>
      </div>
      <section className="manifest">
        <div className="frost padded stack-lg">
          <h2>把改过的那句话留在眼前</h2>
          <p>
            写作台上的两片玻璃，从工坊标志里相向的两个折角长出来。一片装现场记录和过去的版本，另一片留给你落笔。
          </p>
          <p>
            打开时，照片帮你认出一条线索。开始改稿，色彩只提示哪里动过。需要从头读到尾时，合上两片，只看今天这一稿。
          </p>
          <div className="flex gapwrap">
            <Btn variant="primary" to="compare">
              对照上一稿
            </Btn>
            <Btn variant="plain" to="today" end="ArrowRight">
              查看今日选题
            </Btn>
          </div>
        </div>
        <div className="material-pair">
          <div>
            <small>上一稿</small>
            <p>
              <del>她告诉我</del>：
            </p>
            <p>“明天，学校放假。”</p>
          </div>
          <div>
            <small>当前稿</small>
            <p>
              <ins>她朝街对面一指</ins>：
            </p>
            <p>“明天，学校放假。”</p>
          </div>
        </div>
      </section>
      <section className="paper padded stack-lg">
        <h2>颜色与角色</h2>
        <div className="palette-grid">
          {palette.map(([n, c, m]) => (
            <div key={n}>
              <span style={{ backgroundColor: c }} />
              <div>
                <b>{n}</b>
                <small>{m}</small>
              </div>
              <code>{c}</code>
            </div>
          ))}
        </div>
      </section>
      <section className="paper padded stack-lg">
        <h2>中文、英文与数字</h2>
        <div className="type-rack">
          {samples.map(([sample, role, scale, key]) => (
            <div key={role}>
              <small>{role}</small>
              <span className={key}>{sample}</span>
              <code>{scale}</code>
            </div>
          ))}
        </div>
        <p className="sub">
          标题用 Noto Sans SC 可变字体的本地子集。正文优先苹方，宋体可在写作台中选用。Funnel Sans
          负责英文和等宽数字。
        </p>
      </section>
      <div className="half">
        <section className="paper padded stack-lg">
          <h2>圆角与间距</h2>
          <div className="radii">
            {[8, 12, 16, 23].map((x) => (
              <span key={x} style={{ borderRadius: x }}>
                {x}
              </span>
            ))}
          </div>
          <p>高亮和标记用小圆角，按钮 12，照片 16，双稿外角 23。窄屏稿面缩到 18。</p>
          <div className="spacebars">
            {[4, 8, 12, 16, 20, 24, 32, 44].map((x) => (
              <span key={x}>
                <i style={{ height: x }} />
                {x}
              </span>
            ))}
          </div>
          <p className="sub">按 4 像素递进。1440 宽时，两边各留 54，稿件内距 44，稿间留 16。</p>
        </section>
        <section className="frost padded stack-lg">
          <h2>材质和边界</h2>
          {[
            ['顶栏', '葡萄紫 60% · 模糊 22 px · 饱和 125%'],
            ['只读稿', '丁香色 87.5% · 模糊 38 px · 饱和 115%'],
            ['手写稿', '不透明瓷白 · 1 px 亮边'],
            ['操作', '暗紫 56% · 模糊 14 px'],
          ].map(([k, n]) => (
            <div className="stack-sm" key={k}>
              <b>{k}</b>
              <p>{n}</p>
            </div>
          ))}
          <p className="sub">键盘焦点使用底色和边框。失去模糊支持后，纯色表面继续承接信息。</p>
        </section>
      </div>
      <section className="paper padded stack-lg">
        <h2>图标与动作</h2>
        <div className="icon-spec">
          {[
            'PenLine',
            'LibraryBig',
            'Inbox',
            'ListOrdered',
            'Radar',
            'CalendarDays',
            'BookOpenText',
            'Scan',
            'History',
            'Images',
            'Send',
            'ChartSpline',
          ].map((n) => (
            <Icon name={n} key={n} size={23} />
          ))}
        </div>
        <p>
          Lucide 线性图标以 18 像素为主，笔画 1.75。颜色过渡 150 毫秒，收起对照与弹窗 220
          毫秒。开启减少动态效果时直接切换。
        </p>
      </section>
      <section className="paper padded stack-lg">
        <h2>宽度改变时</h2>
        {[
          ['1440 / 1280', '两稿对齐，工具和计数固定在稿面两端。'],
          ['1024', '收紧外边距和工具间距，继续并排核对。'],
          ['768', '一次读一稿，上一稿和当前稿按标签切换。'],
          ['390 / 320', '先看题目和起草。手机底部承接主导航，编辑时让位给逐处对照。'],
        ].map(([w, t]) => (
          <div className="break-row" key={w}>
            <b>{w}</b>
            <p>{t}</p>
          </div>
        ))}
        <Btn to="screens" variant="soft" end="ArrowRight">
          试不同尺寸
        </Btn>
      </section>
    </Wrap>
  )
}
function States() {
  const { toast, open, go } = useDesk()
  const [value, edit] = useState('https://x.com/'),
    [state, choose] = useState('正常'),
    [done, save] = useState(false),
    [f, focus] = useState(false),
    [q, search] = useState(''),
    [sel, set] = useState('本次引用')
  const invalid = !/^https:\/\/x\.com\/[a-zA-Z0-9_]+\/status\/\d+$/.test(value)
  return (
    <Wrap title="组件状态" className="system-page">
      <div className="head-tools">
        <Btn variant="mist" to="screens">
          设计导览
        </Btn>
        <Btn variant="lime" to="system">
          设计系统
        </Btn>
      </div>
      <section className="paper padded stack-lg">
        <h2>同一个保存动作</h2>
        <div className="state-rack">
          {[
            ['常规', 'primary'],
            ['悬停', 'primary hover-demo'],
            ['键盘聚焦', 'primary demo-focus'],
            ['按下', 'primary pressed-demo'],
            ['禁用', 'primary off'],
            ['已完成', 'soft'],
          ].map(([s, c]) => (
            <div key={s}>
              <small>{s}</small>
              <Btn
                icon={s === '已完成' ? 'Check' : 'Save'}
                variant={c}
                disabled={s === '禁用'}
                onClick={() => toast('这是「' + s + '」的样式示例')}
              >
                {s === '已完成' ? '已保存' : '保存草稿'}
              </Btn>
            </div>
          ))}
        </div>
        <hr />
        <div className="spread gapwrap">
          <Tabs list={['本次引用', '最近内容']} value={sel} set={set} />
          <Toggle checked={f} onChange={focus}>
            显示改动
          </Toggle>
          <Check checked={done} onChange={save}>
            已核对出处
          </Check>
          <Btn
            variant="soft"
            onClick={() => open('versions', { which: 0, choose: () => go('compare') })}
            icon="History"
          >
            打开版本记录
          </Btn>
        </div>
        <div className="state-example">
          <div className="stack-sm">
            <b>{sel}</b>
            <p>{sel === '本次引用' ? '店主原话 · 第 1 版' : '最后三只可颂 · 今天 16:24'}</p>
          </div>
          <p>
            {f && <del>她告诉我</del>} <ins className={f ? '' : 'off'}>她朝街对面一指</ins>
            ：“明天，学校放假。”
          </p>
          <Tag tone={done ? 'green' : 'gold'}>{done ? '可引用' : '待确认'}</Tag>
        </div>
      </section>
      <div className="half">
        <section className="paper padded stack-lg">
          <div className="spread gapwrap">
            <h2>素材列表</h2>
            <Tabs list={['正常', '加载', '空白', '错误']} value={state} set={choose} />
          </div>
          <Search placeholder="搜索素材" value={q} set={search} />
          {state === '加载' ? (
            <div className="skeleton" role="status" aria-label="正在加载">
              <i />
              <i />
              <i />
            </div>
          ) : state === '错误' ? (
            <div className="stack">
              <Hint tone="error" icon="CircleAlert">
                没能读取素材。已输入的文字还在，可以重新加载。
              </Hint>
              <Btn onClick={() => choose('正常')}>重新加载</Btn>
            </div>
          ) : state === '空白' || (q && !'最后三只可颂'.includes(q)) ? (
            <Empty title="没有匹配的素材" desc="试试只输入标题中的一两个词。">
              <Btn
                variant="soft"
                onClick={() => {
                  search('')
                  choose('正常')
                }}
              >
                清除筛选
              </Btn>
            </Empty>
          ) : (
            <button className="data-link" onClick={() => go('ideas')}>
              <Photo id={0} />
              <span>最后三只可颂</span>
              <span className="grow" />
              <Icon name="ArrowRight" />
            </button>
          )}
        </section>
        <section className="frost padded stack-lg">
          <h2>链接核对</h2>
          <Field label="原帖链接" error={invalid ? '链接还缺用户名或帖子编号。补全后就能核对。' : ''}>
            <input aria-invalid={invalid} value={value} onChange={(e) => edit(e.target.value)} />
          </Field>
          <Btn onClick={() => edit('https://x.com/raise_demo/status/1234567890')} variant="plain">
            填入示例链接
          </Btn>
          <Btn variant="primary" disabled={invalid} onClick={() => toast('格式正确，未向 X 请求验证')}>
            检查链接格式
          </Btn>
          <hr />
          <div className="flex gapwrap">
            <Tag tone="green">已发送</Tag>
            <Tag tone="gold">结果待核实</Tag>
            <Tag tone="red">未发布</Tag>
            <Tag>已排队</Tag>
          </div>
        </section>
      </div>
      <section className="paper padded stack-lg">
        <Display />
      </section>
    </Wrap>
  )
}
export function Guide() {
  const { route } = useDesk()
  return route === 'system' ? <System /> : route === 'states' ? <States /> : <Showcase />
}
