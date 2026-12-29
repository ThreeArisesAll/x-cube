import React, { useState } from 'react'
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
  Wrap,
  Logo,
  useDesk,
} from './ui.jsx'
const appearance = [
  ['glass', '琉璃', '#6730cd'],
  ['mist', '雾蓝', '#335583'],
  ['leaf', '护眼', '#25645e'],
  ['white', '极简白', '#4c4661'],
  ['night', '夜幕', '#241338'],
]
export function Display() {
  const { dense, setDense, dark, setDark, theme, setTheme, options, patch } = useDesk()
  const lang = options.locale || '简体中文'
  return (
    <div className="stack-lg">
      <h2>显示设置</h2>
      <div className="themes">
        {appearance.map(([id, text, hex]) => (
          <button
            key={id}
            aria-pressed={dark ? id === 'night' : id === theme}
            onClick={() => {
              setDark(id === 'night')
              setTheme(id === 'night' ? 'glass' : id)
            }}
          >
            <span style={{ backgroundColor: hex }}>
              {(dark ? id === 'night' : id === theme) && <Icon name="Check" size={16} />}
            </span>
            {text}
          </button>
        ))}
      </div>
      <hr />
      <div className="settingrow">
        <div>
          <h3>信息密度</h3>
          <p>列表可显示更多条目，稿件保留原行距。</p>
        </div>
        <Tabs value={dense ? '紧凑' : '舒适'} list={['紧凑', '舒适']} set={(x) => setDense(x === '紧凑')} />
      </div>
      <hr />
      <div className="settingrow">
        <div>
          <h3>语言预览</h3>
          <p>查看同一条目在三种语言下的排版。</p>
        </div>
        <MenuSelect
          label="语言预览"
          list={['简体中文', '繁體中文', 'English']}
          value={lang}
          set={(x) => patch({ locale: x })}
        />
      </div>
      <div className="data-link">
        <Icon name="PenLine" />
        <div className="grow">
          {lang === 'English'
            ? 'The last three croissants'
            : lang === '繁體中文'
              ? '最後三隻可頌'
              : '最后三只可颂'}
          <p>
            {lang === 'English'
              ? 'Handwritten draft · 2 sources'
              : lang === '繁體中文'
                ? '手寫草稿 · 2 份引用'
                : '手写草稿 · 2 份引用'}
          </p>
        </div>
        <Icon name="ChevronRight" />
      </div>
    </div>
  )
}
function Creator() {
  const { options: o, patch, toast } = useDesk(),
    [v, edit] = useState({
      ...o,
      pillars: o.pillars || 'AI 工程与落地 40%\n小店与具体生意 40%\n城市观察 20%',
      voice: o.voice || '开头留一个现场细节。短句。数字要能回到记录。',
      avoid: o.avoid || '颠覆行业、彻底改变、赋能千行百业',
    })
  return (
    <Wrap title="创作者档案" back="tools">
      <div className="head-tools">
        <Btn
          variant="lime"
          icon="Save"
          disabled={!v.profile.trim() || !v.audience.trim()}
          onClick={() => {
            patch({
              profile: v.profile,
              audience: v.audience,
              pillars: v.pillars,
              voice: v.voice,
              avoid: v.avoid,
            })
            toast('已更新示例档案')
          }}
        >
          保存档案
        </Btn>
      </div>
      <div className="split-view">
        <section className="paper padded stack-lg">
          <h2>写给谁，为什么写</h2>
          {[
            ['profile', '账号定位'],
            ['audience', '目标读者'],
            ['pillars', '长期选题与目标占比'],
          ].map(([id, n]) => (
            <Field key={id} label={n}>
              <textarea
                rows={id === 'pillars' ? 4 : 2}
                value={v[id]}
                onChange={(e) => edit({ ...v, [id]: e.target.value })}
              />
            </Field>
          ))}
          <Hint>个人资料只在本次预览中生效。可从每日选题查看哪些信息会发给写作服务。</Hint>
        </section>
        <section className="frost padded stack">
          <h2>保留自己的写法</h2>
          <Field label="文风偏好">
            <textarea rows={3} value={v.voice} onChange={(e) => edit({ ...v, voice: e.target.value })} />
          </Field>
          <Field label="尽量避免的表达">
            <textarea rows={2} value={v.avoid} onChange={(e) => edit({ ...v, avoid: e.target.value })} />
          </Field>
          <h3>代表作</h3>
          {['报价单上没写的那一行', '最后一个窗口还在用纸'].map((x, i) => (
            <Check
              key={x}
              checked={o['example' + i] ?? true}
              onChange={(c) => patch({ ['example' + i]: c })}
            >
              {x}
            </Check>
          ))}
          <Btn variant="plain" to="position" end="ArrowRight">
            查看写法分布
          </Btn>
        </section>
      </div>
    </Wrap>
  )
}
const guides = [
  [
    '使用指南',
    '从一条记录写到下一篇',
    '先从今日选题挑一个身边发生过的问题，展开参考与依据。也可以在「我的素材」里存一条原话，核对后带入起草。',
    '改到第二稿时，点「对照上一稿」。青柠色表示新写的词，划线的词只留在旧稿里。保存草稿不会发帖。',
    'today',
    '从选题开始',
  ],
  [
    '统计口径',
    '先看观察窗口，再看读数',
    '榜单依据可见公开样本。实时显示最近一次写入，历史榜只使用当时的快照。各个时段可能缺测。',
    '复盘将发布后的 1 小时、6 小时、24 小时和 7 天分开显示。两组表现只有在观察时长一致时才便于对照。',
    'review',
    '打开复盘',
  ],
  [
    '隐私说明',
    '出处和私有备注分别保留',
    '素材、草稿、历史记录和媒体归各自的工作区。启用订阅服务前，请确认要交给模型的正文、资料和样本。',
    '原型不读取本机账号、密钥、Cookie 或正式草稿。刷新页面会清空本次演示输入。',
    'settings',
    '工作区设置',
  ],
  [
    '使用说明',
    '先核对再发布',
    '日历设置的是提醒。去 X 发布只打开撰写框。人工登记必须和原帖作者、编号一致。',
    '自动发布需要另行授权，可能使用付费 API。结果待核实时请先查看原帖，避免重复。',
    'publish',
    '发布管理',
  ],
  [
    '更新日志',
    '这一版的创作路径',
    '可从个人知识库核对素材、认知、表达、复盘四层资料。改动历史能回到原来的引用版本。',
    '每日 AI 选题可以单独启停。选题通过筛选后进入待研究，不会自动写稿、排期或发布。',
    'auto',
    '每日 AI 选题',
  ],
  [
    '广告合作',
    '保存合作信息之前',
    '把对方给出的公开信息、实际体验和待核对的问题分开。未经确认的数字留在草稿检查中。',
    '合作信息仅供整理和核查，正式工作区仍由本人决定如何署名与发布。',
    'ideas',
    '查看素材',
  ],
]
function Docs() {
  const [i, set] = useState(0)
  const [label, title, p, p2, to, act] = guides[i]
  return (
    <Wrap title="帮助与说明" back="settings">
      <div className="setting-grid">
        <section className="frost padded setting-index">
          {guides.map(([n], k) => (
            <button key={n} aria-pressed={k === i} onClick={() => set(k)}>
              {n}
              <Icon name="ChevronRight" size={17} />
            </button>
          ))}
        </section>
        <article className="paper docs-body">
          <h2>{title}</h2>
          <p>{p}</p>
          <p>{p2}</p>
          <Btn to={to} variant="primary" end="ArrowRight">
            {act}
          </Btn>
        </article>
      </div>
    </Wrap>
  )
}
function Login() {
  const { go, toast } = useDesk(),
    [mode, set] = useState('登录工作区')
  return (
    <Wrap title="登录与切换" back="settings">
      <div className="access-grid">
        <section className="paper padded stack-lg">
          <Tabs list={['登录工作区', '新建工作区', '首次设置']} value={mode} set={set} />
          <h2>{mode}</h2>
          <Field label="X 用户名">
            <input disabled placeholder="@raise_demo" autoComplete="off" />
          </Field>
          {mode === '首次设置' && (
            <Field label="一次性设置码">
              <input disabled placeholder="仅在本机生成" />
            </Field>
          )}
          <Field label="工坊密码" help="工坊账户独立于 X 平台。">
            <input disabled placeholder="演示不接收真实密码" autoComplete="off" />
          </Field>
          {mode !== '登录工作区' && (
            <Field label="再次输入">
              <input disabled placeholder="再次输入工坊密码" />
            </Field>
          )}
          <Btn variant="primary" disabled>
            {mode}
          </Btn>
          <Btn variant="soft" to="today">
            使用示例工作区
          </Btn>
        </section>
        <section className="frost padded stack-lg">
          <Logo />
          <h2>在本机继续创作</h2>
          <p>匿名资料跟随当前浏览器。要给它设置密码，请从原浏览器的设置进入，保留已经写下的草稿和素材。</p>
          <p className="sub">这是登录状态的视觉预览。密码与设置码输入已停用。</p>
          <Btn to="guide" end="ArrowRight" variant="plain">
            使用说明
          </Btn>
        </section>
      </div>
    </Wrap>
  )
}
const settings = [
  ['个人工作区', 'CircleUserRound'],
  ['显示设置', 'SlidersHorizontal'],
  ['后台采集', 'Database'],
  ['创作数据', 'FolderOpen'],
  ['MCP / CLI', 'Cable'],
  ['帮助与说明', 'BookOpenText'],
]
function SettingsMain() {
  const { route, options: o, patch, open, go, toast, drafts, docs } = useDesk(),
    [key, pick] = useState(route === 'mcp' ? 4 : 0),
    [name, set] = useState(o.mine),
    [provider, select] = useState('Codex')
  return (
    <Wrap title="设置">
      <div className="head-tools">
        <Btn variant="mist" to="screens" end="ArrowUpRight">
          设计导览
        </Btn>
      </div>
      <div className="setting-grid">
        <nav className="frost padded setting-index" aria-label="设置分类">
          {settings.map(([n, i], k) => (
            <button key={i} aria-pressed={key === k} onClick={() => (k === 5 ? go('guide') : pick(k))}>
              <Icon name={i} />
              {n}
            </button>
          ))}
        </nav>
        <section className="paper padded stack-lg">
          {key === 0 && (
            <>
              <h2>个人工作区</h2>
              <div className="flex">
                <span className="social-initial">R</span>
                <b>{o.mine}</b>
                <Tag>示例工作区</Tag>
              </div>
              <Field label="显示名称">
                <input maxLength={36} value={name} onChange={(e) => set(e.target.value)} />
              </Field>
              <div className="flex gapwrap">
                <Btn
                  variant="primary"
                  onClick={() => {
                    patch({ mine: name.trim() })
                    toast('已更新示例名称')
                  }}
                  disabled={!name.trim()}
                >
                  保存名称
                </Btn>
                <Btn variant="plain" icon="ChevronsUpDown" to="access">
                  切换或添加账号
                </Btn>
              </div>
              <hr />
              <div className="settingrow">
                <div>
                  <h3>密码保护</h3>
                  <p>仅用于本机工作区，不会授予发帖权限。</p>
                </div>
                <Btn variant="soft" to="access">
                  查看登录页
                </Btn>
              </div>
              <div className="settingrow">
                <div>
                  <h3>写作服务</h3>
                  <p>使用你选择的订阅。原型不会连接外部服务。</p>
                </div>
                <MenuSelect
                  list={['Codex', 'SuperGrok']}
                  value={o.provider}
                  set={(v) => patch({ provider: v })}
                />
              </div>
              <Btn to="creator" variant="plain" icon="Fingerprint" end="ArrowRight">
                创作者档案
              </Btn>
            </>
          )}
          {key === 1 && <Display />}
          {key === 2 && (
            <>
              <h2>后台采集</h2>
              <Hint icon="Database">下列开关只演示状态，不会启动采集。</Hint>
              {['采集总开关', '公开作者池', 'SuperGrok 自动采集', '历史回补', '文件接收'].map((n, i) => (
                <div key={n} className="settingrow">
                  <div>
                    <h3>{n}</h3>
                    <p>
                      {
                        [
                          '控制所有工作区的在线采集。',
                          '公开时间线与账号观测。',
                          '补充检索使用订阅额度。',
                          '按用户名和时间范围补齐缺口。',
                          '从本机指定目录接收文件。',
                        ][i]
                      }
                    </p>
                  </div>
                  <Toggle
                    title={n}
                    checked={o['track' + i] || false}
                    disabled={i > 0 && i < 4 && !o.track0}
                    onChange={(v) => patch({ ['track' + i]: v })}
                  >
                    {o['track' + i] ? '已开启' : '已关闭'}
                  </Toggle>
                </div>
              ))}
              <Btn variant="plain" to="auto">
                每日选题设置
              </Btn>
            </>
          )}
          {key === 3 && (
            <>
              <h2>创作数据</h2>
              <p>
                本次预览里有 {drafts.length} 份稿件，{docs.length} 条个人知识。所有演示改动只留在当前页面。
              </p>
              <hr />
              {['导入公开样本', '导出编辑内容与副本', '恢复冲突副本'].map((n, i) => (
                <div className="settingrow" key={n}>
                  <div>
                    <h3>{n}</h3>
                    <p>
                      {
                        [
                          'CSV、JSON 或分卷 ZIP',
                          '仅含编辑器内容，完整备份要保留工作区目录。',
                          '先比较内容，再选择要恢复的版本。',
                        ][i]
                      }
                    </p>
                  </div>
                  <Btn variant="soft" onClick={() => open('dataInfo', { i, n })}>
                    查看说明
                  </Btn>
                </div>
              ))}
            </>
          )}
          {key === 4 && (
            <>
              <h2>MCP / CLI</h2>
              <p className="sub">本机客户端通过独立密钥连接。登录工作区不会自动授予读写权限。</p>
              <Tabs value={provider} set={select} list={['Codex', 'CLI', '浏览器扩展']} />
              <div className="connect-guide">
                <b>{provider} · 本机接入</b>
                <p>
                  {provider === 'CLI'
                    ? '先用 whoami 核对当前工作区，再浏览榜单或素材。'
                    : provider === 'Codex'
                      ? '在客户端连接 xworkmind，核对工作区后按需要分别授权读取或写入。'
                      : '只填写工坊的本地密钥，收藏素材需要单独的创作写入权限。'}
                </p>
              </div>
              <Field label="本地密钥">
                <input disabled placeholder="示例中不显示或生成凭据" />
              </Field>
              <Check checked={o.grant || false} onChange={(v) => patch({ grant: v })}>
                允许写入创作库（状态预览）
              </Check>
              <Btn disabled variant="primary">
                生成本地密钥
              </Btn>
            </>
          )}
        </section>
      </div>
    </Wrap>
  )
}
export function Settings() {
  const { route } = useDesk()
  return route === 'creator' ? (
    <Creator />
  ) : route === 'guide' ? (
    <Docs />
  ) : route === 'access' ? (
    <Login />
  ) : (
    <SettingsMain />
  )
}
export function SettingsDialog() {
  const {
    modal: { name, data },
    close,
  } = useDesk()
  if (name !== 'dataInfo') return null
  return (
    <Drawer
      title={data.n}
      small
      actions={
        <Btn onClick={close} variant="primary">
          知道了
        </Btn>
      }
    >
      <p>
        {
          [
            '导入前核对文件来源和覆盖范围。私人稿件不包含在公开榜单样本里。',
            '导出的编辑内容只覆盖当前工作区。它不包含完整知识库、媒体或所有账号。',
            '正式环境先比较两个版本。选择恢复后仍保留副本，便于回看。',
          ][data.i]
        }
      </p>
      <Hint>静态原型不访问实际数据目录。</Hint>
    </Drawer>
  )
}
