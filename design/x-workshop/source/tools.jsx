import React, { useState, useEffect, useRef } from 'react'
import {
  ArrowRight,
  ArrowDownToLine,
  Plus,
  ChevronRight,
  Check,
  Copy,
  Trash2,
  KeyRound,
  History,
  MoveUp,
} from 'lucide-react'
import {
  languageOf,
  useX,
  t,
  Btn,
  Go,
  Panel,
  Row,
  Tag,
  Tabs,
  Field,
  Modal,
  Empty,
  cap,
  labelOf,
  time,
  id,
  blank,
  paths,
  works,
  download,
  copyText,
  example,
} from './core'
import { Display } from './app'
import { postLength, splitText } from '../../../shared/thread'
import { shortVersion, scenesOf } from '../../../shared/formats'
const choices = [
  '短推|Short post',
  '串推|Thread',
  'X 长文|X Article',
  '信息图|Infographic',
  '图文卡片|Cards',
  '小红书|RedNote',
  '短片|Video',
]
const tools = [
  ['rewrite', '按个人语气重写、去 AI 味或翻译|Rewrite, humanize or translate'],
  ['playbook', '看同一主题的不同写法|Explore different approaches'],
  ['profile', '整理你的代表作与改稿习惯|Refine your writing profile'],
  ['polyglot', '浏览器翻译与素材采集扩展|Translation and capture extension'],
  ['poster', '长图、分页与公众号排版|Long images, pages and WeChat'],
  ['card', '排版文字并制作配图|Set type and make post art'],
  ['flow', '把步骤画成海报或短片|Turn steps into a poster or video'],
]
function ToolDirectory() {
  const { go } = useX()
  return (
    <>
      <Panel className="stack">
        <div className="feature-tools">
          <div className="stack tight">
            <h2 className="display">{t('一稿多用|Repurpose')}</h2>
            <p>
              {t(
                '从一份原稿制作短推、串推、X 长文、信息图、图文卡片、小红书笔记或短片。|Turn one draft into posts, threads, articles, infographics, cards, RedNote or video.',
              )}
            </p>
            <Row>
              <Go to="formats" tone="primary">
                {t('选择原稿|Choose draft')}
                <ArrowRight />
              </Go>
            </Row>
          </div>
          <div className="specimen" aria-hidden="true">
            <span>文</span>
            <span>Aa</span>
          </div>
        </div>
      </Panel>
      <div className="halves">
        {[tools.slice(0, 4), tools.slice(4)].map((arr, i) => (
          <Panel key={i} className="stack">
            <h2>{t(i ? '排版与导出|Design & export' : '写作与素材|Writing & sources')}</h2>
            <div className="list">
              {arr.map(([to, desc]) => {
                const [title, I] = paths[to]
                return (
                  <button className="tool-line" key={to} onClick={() => go(to)}>
                    <I />
                    <span>
                      <strong>{t(title)}</strong>
                      <small>{t(desc)}</small>
                    </span>
                    <ChevronRight />
                  </button>
                )
              })}
            </div>
          </Panel>
        ))}
      </div>
    </>
  )
}
function draw(card, text, tone, face, align) {
  const font = face ? 'Manrope,"PingFang SC",sans-serif' : '"Noto Serif SC Variable",serif'
  const c = card.getContext('2d'),
    colors = [
      ['#fae9cc', '#113f39', '#c63e18'],
      ['#0d403a', '#fff3d7', '#ff9460'],
      ['#ffa678', '#2a2923', '#822b17'],
    ][tone]
  c.fillStyle = colors[0]
  c.fillRect(0, 0, 1080, 1440)
  c.fillStyle = colors[2]
  c.beginPath()
  c.arc(934, 144, 60, 0, Math.PI * 2)
  c.fill()
  c.fillStyle = colors[1]
  let size = 82,
    lines = []
  for (; size >= 22; size -= 2) {
    c.font = '660 ' + size + 'px ' + font
    lines = []
    for (const p of text.split('\n')) {
      let row = ''
      for (const s of p) {
        if (c.measureText(row + s).width > 900) {
          lines.push(row)
          row = ''
        }
        row += s
      }
      lines.push(row)
    }
    if (lines.length * size * 1.58 < 1080) break
  }
  if (size < 22) return false
  c.textAlign = align ? 'center' : 'left'
  lines.forEach((s, i) =>
    c.fillText(s, align ? 540 : 87, 720 + (i - (lines.length - 1) / 2) * size * 1.58 + size / 3),
  )
  return true
}
function Art({ text, tone, face, align }) {
  const canvas = useRef(),
    [ok, ready] = useState(false)
  useEffect(() => {
    let stale = false
    ready(false)
    const el = canvas.current
    if (text.length <= 1400)
      document.fonts
        .load('660 64px "Noto Serif SC Variable"', text)
        .catch(() => null)
        .then(() => {
          if (!stale) ready(draw(el, text, tone, face, align))
        })
    return () => {
      stale = true
    }
  }, [text, tone, face, align])
  return (
    <div className="stack tight center">
      <canvas hidden={!ok} ref={canvas} width="1080" height="1440" className="art" aria-label={text} />
      {!ok && (
        <p className="warning">
          {t('单页内容过长或字形加载中。可缩短当前页。|Loading type or too much text. Try a shorter page.')}
        </p>
      )}
      <Btn
        tone="subtle"
        icon={ArrowDownToLine}
        disabled={!ok || !text.trim()}
        onClick={() => {
          const a = document.createElement('a')
          a.href = canvas.current.toDataURL()
          a.download = 'X-workshop.png'
          a.click()
        }}
      >
        {t('下载本页 PNG|Download PNG')}
      </Btn>
    </div>
  )
}
function Formats() {
  const { db, editor, patch, go, notify, route } = useX()
  const [draft, set] = useState(editor.id),
    [f, choose] = useState({ card: 4, poster: 3, flow: 6 }[route] ?? 0)
  const [face, typeface] = useState(0),
    [align, justify] = useState(0),
    [style, layout] = useState(0)
  const [tone, tint] = useState(0),
    [page, turn] = useState(0),
    [ratio, change] = useState(0)
  const pool = [editor, ...db.drafts.filter((d) => d.id !== editor.id && !d.archived)],
    source = pool.find((d) => d.id === draft) || editor,
    key = source.id + ':' + f
  const copy =
    db.formats[key] ??
    (f === 0 ? shortVersion(source.body) : f === 6 ? scenesOf(source.body) || source.body : source.body)
  const parts =
    f === 1
      ? db.formats[key + '-parts'] || splitText(copy)
      : f === 3 && style === 1
        ? copy.split(/\n{2,}/)
        : f === 5
          ? copy.split(/\n+/).slice(0, 9)
          : f === 6
            ? copy.split(/\n+/).filter(Boolean)
            : [copy]
  const setCopy = (val) => {
    patch({ formats: { ...db.formats, [key]: val, [key + '-parts']: null } })
    turn(0)
  }
  function shift(i) {
    const p = parts.slice()
    p.splice(i - 1, 0, ...p.splice(i, 1))
    patch({ formats: { ...db.formats, [key]: p.join('\n\n'), [key + '-parts']: p } })
  }
  const visual = f >= 3 && f <= 5
  return (
    <>
      <Panel className="stack tight">
        <Row spread>
          <Field title="原稿与来源|Source draft">
            <select
              value={draft}
              onChange={(e) => {
                set(e.target.value)
                turn(0)
              }}
            >
              {pool.map((d) => (
                <option value={d.id} key={d.id}>
                  {cap(labelOf(d), 52)}
                </option>
              ))}
            </select>
          </Field>
          <Go to="tools" tone="subtle" />
        </Row>
        <Tabs
          items={choices}
          value={f}
          set={(v) => {
            choose(v)
            turn(0)
          }}
        />
      </Panel>
      <div className="halves">
        <Panel className="stack">
          <Row spread>
            <h2>{t(choices[f])}</h2>
            <Btn
              tone="link"
              onClick={() => {
                const next = { ...db.formats }
                delete next[key]
                delete next[key + '-parts']
                patch({ formats: next })
                turn(0)
              }}
            >
              {t('重新带入原文|Reload original')}
            </Btn>
          </Row>
          <Field title={f === 6 ? '每行一章 · 标题与步骤用「｜」隔开|One chapter per line' : '文案|Text'}>
            <textarea rows="9" maxLength="30000" value={copy} onChange={(e) => setCopy(e.target.value)} />
          </Field>
          {f === 3 && (
            <Tabs
              label="版面|Output"
              value={style}
              set={(i) => {
                layout(i)
                turn(0)
              }}
              items={['整篇|Full text', '按段分页|Paragraphs', '公众号|WeChat']}
            />
          )}
          {visual && !(f === 3 && style === 2) && (
            <>
              <Row>
                <Tabs
                  label="字形|Typeface"
                  items={['宋体|Serif', '黑体|Sans']}
                  value={face}
                  set={typeface}
                />
                <Tabs
                  label="排版|Text alignment"
                  value={align}
                  set={justify}
                  items={['左对齐|Left', '居中|Center']}
                />
              </Row>
              <Tabs
                label="图卡主题|Palette"
                items={['麦纸|Wheat', '松墨|Pine', '杏红|Apricot']}
                value={tone}
                set={tint}
              />
            </>
          )}
          {f === 6 && (
            <>
              <Tabs items={['9:16', '16:9', '3:4', '1:1']} value={ratio} set={change} />
              <small>
                {t(
                  '原型只预览分镜。正式版可选本机口播、字幕和视频编码。|Storyboard preview only. Local voice, captions and encoding require the live app.',
                )}
              </small>
            </>
          )}
          <details>
            <summary>{t('查看原文和实测|Review original and facts')}</summary>
            <p className="prose" lang={languageOf(source.body)}>
              {source.body}
            </p>
            <p lang={languageOf(source.fact)}>{source.fact}</p>
          </details>
          <Row>
            {f <= 2 && (
              <Btn
                tone="primary"
                disabled={!copy.trim()}
                onClick={() => {
                  const row = {
                    ...blank(),
                    title: source.title,
                    body: copy,
                    type: f === 2 ? 'article' : 'post',
                    at: time(),
                    source: source.source,
                    derivedFrom: draft,
                    format: f,
                  }
                  patch({ drafts: [row, ...db.drafts] })
                  go('drafts')
                  notify(t('已另存，原稿未变|Saved separately'))
                }}
              >
                {t('另存为草稿|Save as draft')}
              </Btn>
            )}
            <Btn icon={Copy} disabled={!copy.trim()} onClick={() => copyText(copy, notify)}>
              {t('复制|Copy')}
            </Btn>
            <Btn
              icon={ArrowDownToLine}
              disabled={!copy.trim()}
              onClick={() => download(copy, 'X-workshop.txt')}
            >
              {t('导出文案|Export text')}
            </Btn>
          </Row>
        </Panel>
        <aside className="tray stack">
          <Row spread>
            <h2>{t('成品预览|Preview')}</h2>
            <small>
              {f === 0
                ? postLength(copy) + ' / 280'
                : f === 3 && style === 2
                  ? t('公众号|WeChat')
                  : visual
                    ? '1080 × 1440'
                    : f === 1
                      ? parts.length + t(' 条| posts')
                      : ''}
            </small>
          </Row>
          {(f >= 5 || (f === 3 && style === 1)) && (
            <Tabs items={parts.map((v, i) => [i, String(i + 1)])} value={page} set={turn} />
          )}
          {f === 1 ? (
            <div className="list">
              {parts.map((s, i) => (
                <div className="stack tight" key={i}>
                  <small>
                    {i + 1}/{parts.length} · {postLength(s)}/280
                  </small>
                  <p className="prose" lang={languageOf(s)}>
                    {s}
                  </p>
                  <Row>
                    <Btn label="上移|Move up" icon={MoveUp} disabled={!i} onClick={() => shift(i)} />
                    <Btn icon={Copy} onClick={() => copyText(s, notify)}>
                      {t('复制本条|Copy post')}
                    </Btn>
                  </Row>
                </div>
              ))}
            </div>
          ) : f === 3 && style === 2 ? (
            <article className="wechat">
              <h2>{labelOf(source)}</h2>
              <p className="prose" lang={languageOf(copy)}>
                {copy}
              </p>
            </article>
          ) : visual ? (
            <Art text={parts[page] || ''} tone={tone} face={face} align={align} />
          ) : f === 6 ? (
            <div className="story-frame" style={{ aspectRatio: ['9/16', '16/9', '3/4', '1'][ratio] }}>
              <h3>{parts[page]?.split('｜')[0]}</h3>
              <ol>
                {parts[page]
                  ?.split('｜')[1]
                  ?.split('，')
                  .map((s, i) => (
                    <li key={i}>{s}</li>
                  ))}
              </ol>
            </div>
          ) : (
            <p className="prose" lang={languageOf(copy)}>
              {copy}
            </p>
          )}
          {visual && (
            <small>
              {t(
                '此处演示单页排字。分页、PDF 和图文包在正式工具中导出。|Single-page typography demo. Use live tools for pagination, PDF or ZIP.',
              )}
            </small>
          )}
        </aside>
      </div>
    </>
  )
}
export function Tools() {
  const { route, editor, open } = useX(),
    [mode, set] = useState(0),
    [body, write] = useState(editor.body)
  if (route === 'tools') return <ToolDirectory />
  if (route === 'polyglot')
    return (
      <Panel className="stack">
        <h2>{t('浏览器扩展|Browser extension')}</h2>
        <p>
          {t(
            '核对当前工作区，再从网页右键菜单采集文字或图片。公开帖子可双语阅读。私信不采集，回填前核对输入内容。|Check the workspace before collecting text or images. Read public posts side by side. Direct messages excluded.',
          )}
        </p>
        <Row>
          <Btn disabled>Chrome</Btn>
          <Btn disabled>Firefox</Btn>
          <small>{t('使用正式工作区下载安装包。|Use the live app to install.')}</small>
        </Row>
        <Go to="library" tone="subtle" />
      </Panel>
    )
  if (route === 'rewrite')
    return (
      <Panel className="stack">
        <Tabs value={mode} set={set} items={['重写文本|Rewrite', '去 AI 味|Humanize', '翻译|Translate']} />
        <Field title="待改文本|Text to revise">
          <textarea rows="10" value={body} onChange={(e) => write(e.target.value)} />
        </Field>
        <p>
          {t(
            [
              '沿用已启用的文风和偏好。|Use enabled style preferences.',
              '检查套话与没有依据的结论。|Review clichés and unverified claims.',
              '翻译需使用所选订阅。|Translation uses the chosen subscription.',
            ][mode],
          )}
        </p>
        <Row>
          <Btn tone="primary" onClick={() => open('ai')}>
            {t('查看发送范围|Review disclosure')}
          </Btn>
          <Go to="profile" />
          <Go to="write" />
        </Row>
      </Panel>
    )
  return <Formats />
}
function Profile() {
  const { db, patch, notify } = useX(),
    [profile, set] = useState(db.profile),
    [rules, edit] = useState(db.habits),
    [a, write] = useState(''),
    [selected, select] = useState(db.samples || [])
  return (
    <div className="cols">
      <Panel className="stack">
        <h2>{t('写作偏好|Writing preferences')}</h2>
        <Field
          title="关联公开用户名（选填）|Public username (optional)"
          hint="关联公开数据不等于登录或授权发布。更换后清空所选代表作。|Linking does not sign in or authorize posting. Changing it clears samples."
          value={profile.handle || ''}
          onChange={(e) => set({ ...profile, handle: e.target.value.replace(/^@/, '') })}
        />
        {Object.entries({
          bio: '账号定位|Positioning',
          audience: '目标读者|Audience',
          topics: '长期选题|Themes',
          voice: '说话方式与写作偏好|Voice and preferences',
          avoid: '禁用表达|Avoid',
        }).map(([k, l]) => (
          <Field
            key={k}
            title={l}
            value={profile[k] || ''}
            onChange={(e) => set({ ...profile, [k]: e.target.value })}
          />
        ))}
        <details>
          <summary>
            {t('代表作品|Writing samples')} · {selected.length} / 6
          </summary>
          {!db.empty &&
            works.map((w, i) => (
              <label key={i} className="check">
                <input
                  type="checkbox"
                  checked={selected.includes(i)}
                  onChange={() =>
                    select(selected.includes(i) ? selected.filter((j) => j !== i) : [...selected, i])
                  }
                />
                {w[0]}
              </label>
            ))}
        </details>
        <Btn
          tone="primary"
          disabled={!!profile.handle && !/^\w{1,15}$/.test(profile.handle)}
          onClick={() => {
            patch({ profile, habits: rules, samples: db.profile.handle === profile.handle ? selected : [] })
            notify(t('已保存示例档案与习惯|Demo profile and habits saved'))
          }}
        >
          {t('保存档案与习惯|Save profile and habits')}
        </Btn>
      </Panel>
      <aside className="tray stack">
        <h2>{t('改稿习惯|Revision habits')}</h2>
        <small>{t('只带入已启用、已保存的习惯。|Only saved, enabled rules are used.')}</small>
        {rules.map((r, i) => (
          <div key={i} className="stack mini">
            <input
              aria-label={t('习惯|Habit') + (i + 1)}
              value={r.text}
              onChange={(e) => edit(rules.map((x, j) => (i === j ? { ...x, text: e.target.value } : x)))}
            />
            <Row spread>
              <label className="check">
                <input
                  type="checkbox"
                  checked={r.active}
                  onChange={() => edit(rules.map((x, j) => (i === j ? { ...x, active: !x.active } : x)))}
                />
                {t(r.active ? '已启用|Enabled' : '已停用|Disabled')}
              </label>
              <Btn
                label="移除习惯|Remove"
                icon={Trash2}
                tone="ghost"
                onClick={() => edit(rules.filter((_, j) => j !== i))}
              />
            </Row>
          </div>
        ))}
        <Field title="添加习惯|Add a habit" value={a} onChange={(e) => write(e.target.value)} />
        <Btn
          icon={Plus}
          disabled={!a.trim() || rules.length >= 24}
          onClick={() => {
            edit([...rules, { text: a, active: true }])
            write('')
          }}
        >
          {t('添加|Add')}
        </Btn>
        <details>
          <summary>{t('从修改中学习|Learn from edits')}</summary>
          <p>
            {t(
              '只统计人工改动。正式版可先在本机提炼，或勾选 2 至 12 段样例后主动交给 AI 归纳。建议需本人采纳。|Manual edits only. In the live app, process locally or select 2–12 edits for AI. Confirm rules before use.',
            )}
          </p>
        </details>
      </aside>
    </div>
  )
}

function States() {
  const { open, go } = useX(),
    [state, set] = useState(0),
    [b, toggle] = useState(false)
  return (
    <>
      <Panel className="stack">
        <Row spread>
          <h2>{t('主题与操作状态|Themes and states')}</h2>
          <Go to="write" tone="subtle" />
        </Row>
        <Display />
        <Row>
          <Btn tone="primary" onClick={() => open('context')}>
            {t('背景资料|Context')}
          </Btn>
          <Btn onClick={() => open('display')}>{t('打开弹窗|Open dialog')}</Btn>
          <Btn tone="subtle" aria-pressed={b} icon={b ? Check : Plus} onClick={() => toggle(!b)}>
            {t(b ? '已选中|Selected' : '选择|Select')}
          </Btn>
          <Btn disabled>{t('未获授权|Unauthorized')}</Btn>
          <Go to="workspace" />
        </Row>
        <Field
          title="键盘焦点|Keyboard focus"
          hint="按 Tab 逐项移动，Esc 关闭弹窗。|Tab through controls. Escape closes dialogs."
          placeholder={t('输入一段文字|Type some text')}
        />
      </Panel>
      <Panel className="stack">
        <Tabs
          items={['首次使用|First visit', '加载|Loading', '错误|Error', '空结果|Empty', '长文本|Long text']}
          value={state}
          set={set}
        />
        {!state ? (
          <Empty
            title="从一句话开始|Start with a line"
            desc="不用登录 X，先试试写一篇。|No X login required."
          >
            <Btn tone="primary" onClick={() => open('space')}>
              {t('打开空白工作区|Try blank space')}
            </Btn>
          </Empty>
        ) : state === 1 ? (
          <div role="status" className="stack skeleton">
            <p>{t('正在读取本机快照…|Reading local snapshot…')}</p>
            <i />
            <i />
            <i />
          </div>
        ) : state === 2 ? (
          <div role="alert" className="stack tight">
            <p className="error">
              {t(
                '读取失败，稿件仍在此页。请检查本机服务后重试。|Read failed. Draft retained. Check the local service and retry.',
              )}
            </p>
            <Btn
              onClick={() => {
                set(1)
                setTimeout(() => set(3), 800)
              }}
            >
              {t('重试示例|Retry demo')}
            </Btn>
          </div>
        ) : state === 3 ? (
          <Empty>
            <Btn onClick={() => set(0)}>{t('清除筛选|Reset')}</Btn>
          </Empty>
        ) : (
          <p className="prose">
            {(example.body + '\n' + 'https://example.invalid/' + 'word'.repeat(46) + '\n').repeat(3)}
          </p>
        )}
      </Panel>
    </>
  )
}
function Space() {
  const { space, swap, open } = useX()
  return (
    <div className="stack">
      <p>
        {t(
          '每个演示工作区有独立的素材、草稿与偏好。仅在当前标签页保存，关闭标签页后可清除。请勿填写真实隐私资料。|Demo spaces keep separate drafts and sources in this tab’s session. Avoid private data.',
        )}
      </p>
      {[
        ['demo', '示例工作区|Demo space'],
        ['empty', '空白工作区|Blank space'],
      ].map(([k, s]) => (
        <Row key={k} spread>
          <strong>{t(s)}</strong>
          {space === k ? (
            <Tag>{t('当前|Active')}</Tag>
          ) : (
            <Btn onClick={() => swap(k)}>{t('切换|Switch')}</Btn>
          )}
        </Row>
      ))}
      <Row>
        <Btn tone="danger" onClick={() => open('reset')}>
          {t('重置当前演示|Reset this demo')}
        </Btn>
        <Go to="workspace" />
      </Row>
    </div>
  )
}
export function SettingsPage() {
  const { route, open, db, go } = useX(),
    [tab, choose] = useState(0)
  if (route === 'states') return <States />
  if (route === 'profile') return <Profile />
  const labels = ['settings', 'workspace', 'data', 'mcp', 'help']
  return (
    <>
      <Panel className="settings-tabs">
        <Tabs
          value={route}
          set={go}
          items={labels.map((k) => [k, k === 'settings' ? '常规|General' : paths[k][0]])}
        />
      </Panel>
      {route === 'settings' ? (
        <div className="cols">
          <Panel className="stack">
            <h2>{t('语言与显示|Language & display')}</h2>
            <Display />
            <Row spread className="line-top">
              <b>{t('工作区与密码|Workspaces & password')}</b>
              <Go to="workspace" tone="subtle" />
            </Row>
            <Row spread>
              <b>{t('文风与改稿习惯|Voice & revision preferences')}</b>
              <Go to="profile" tone="subtle" />
            </Row>
          </Panel>
          <aside className="tray stack">
            <h2>{t('原型说明|Prototype')}</h2>
            <p>
              {t(
                '本机预览。所有人物、原话和读数均为虚构示例。不连接正式工作区、采集服务或模型。|Local demo. Fictional sources and data. No live account, collection or model access.',
              )}
            </p>
            <Go to="states" tone="subtle" />
            <Go to="help" />
          </aside>
        </div>
      ) : route === 'workspace' ? (
        <div className="halves">
          <Panel className="stack">
            <h2>{t('本机工作区|Local workspaces')}</h2>
            <Space />
          </Panel>
          <aside className="tray stack">
            <h2>{t('密码保护|Password protection')}</h2>
            <p>
              {t(
                '正式版匿名工作区依靠原浏览器 Cookie。登录具名工作区需密码。关联公开用户名和授权 X 发布分别进行。|Live anonymous access uses the original browser cookie. Named workspaces require passwords. Linking and publishing are separate.',
              )}
            </p>
            <Row>
              <Btn disabled>{t('设置密码|Set password')}</Btn>
              <Btn disabled>{t('具名登录|Sign in')}</Btn>
            </Row>
            <h3>{t('编辑记录与恢复|Editor recovery')}</h3>
            <p>
              {t(
                '正式版可导出编辑内容与副本，不含草稿箱、素材文件和账号设置。原型只下载当前正文。|Live editor backups exclude drafts, media and account settings. Demo exports current text only.',
              )}
            </p>
            <Btn icon={ArrowDownToLine} onClick={() => download(db.editor.body, 'workshop.txt')}>
              {t('下载当前正文|Download current text')}
            </Btn>
          </aside>
        </div>
      ) : route === 'data' ? (
        <Panel className="stack">
          <Row spread>
            <h2>{t('采集总开关|Public collection')}</h2>
            <Tag tone="warm">{t('演示暂停|Demo paused')}</Tag>
          </Row>
          <p>
            {t(
              '总开关影响所有工作区。只有本机管理员可以更改。关闭后，已发出的请求可能完成。|Affects all workspaces. Local admins only. In-flight requests may finish.',
            )}
          </p>
          <Row>
            <Btn disabled>{t('开启采集|Enable collection')}</Btn>
            <Btn disabled>{t('SuperGrok 自动采集|Auto collection')}</Btn>
          </Row>
          <Tabs
            value={tab}
            set={choose}
            items={[
              '作者池|Author pool',
              '采集记录|History',
              '检索与回补|Search & backfill',
              '导入与导出|Import & export',
            ]}
          />
          <p className="notice">
            {t(
              [
                '公开时间线、热门检索和本地索引分开计数。演示未连接作者池。|Timelines, searches and indexes are counted separately. Offline.',
                '当前没有执行中的采集任务，未读取真实历史。|No collection jobs or real history in this demo.',
                'SuperGrok 手动检索消耗订阅额度。回补遵循频率限制。|Manual searches use subscription quota. Backfills are rate limited.',
                '正式版支持 CSV、JSON、目录接收与快照。仅导入公开记录。|Live CSV, JSON, folder and snapshot imports for public data only.',
              ][tab],
            )}
          </p>
          <Go to="rank" tone="subtle" />
        </Panel>
      ) : route === 'mcp' ? (
        <Panel className="stack">
          <h2>{t('本机接入|Local connections')}</h2>
          <Tabs items={['MCP', 'CLI', 'REST', '调用记录|History']} value={tab} set={choose} />
          <p>
            {t(
              [
                '密钥与当前工作区绑定。只读与写入权限分开，请勿把密钥发到聊天里。|Keys belong to this workspace. Separate read and write scopes. Never paste keys into chat.',
                'CLI 沿用当前工作区的权限。先检查身份，再写入。|Verify the active CLI identity before writing.',
                'REST 只在本机服务上提供。原型不生成密钥或调用请求。|Local REST only. No requests or credentials here.',
                '没有演示调用。|No demo calls.',
              ][tab],
            )}
          </p>
          <Btn disabled icon={KeyRound}>
            {t('生成密钥 · 仅正式工作区|Create key in live workspace')}
          </Btn>
        </Panel>
      ) : (
        <Panel className="stack">
          <h2>{t('从原话到复盘|From quote to review')}</h2>
          {[
            ['ideas', '先收下一句原话，并核对发言人。|Save and attribute a quote.'],
            ['write', '⌘ / Ctrl + Enter 保存，Esc 退出专注。|⌘ / Ctrl + Enter saves. Esc exits focus.'],
            ['compare', '载入旧稿后，再决定是否另存修改。|Load a previous version before saving changes.'],
            ['plan', '排期只作提醒，不会发布。|Reminders never publish.'],
            ['review', '同窗比较，记录下一次想验证的事。|Review matched windows and note your next test.'],
          ].map(([k, v]) => (
            <Row spread key={k}>
              <span>{t(v)}</span>
              <Go to={k} tone="subtle" />
            </Row>
          ))}
          <details>
            <summary>{t('方法论与运营指南|Methodology and guides')}</summary>
            <p>
              {t(
                '以相同观测窗口对比，保留原帖与作者。先看样本覆盖，再比较中位数。|Match observation windows. Check coverage before comparing medians.',
              )}
            </p>
            <Row>
              <Go to="review" />
              <Go to="radar" />
            </Row>
          </details>
          <details>
            <summary>{t('隐私与使用说明|Privacy and terms')}</summary>
            <p>
              {t(
                '仅用虚构素材测试。此原型会在浏览器标签页会话里保存输入和示例附件。重置演示可清除当前工作区里的改动。|Test with fictional material only. Edits and demo attachments use tab storage. Reset removes changes in the current demo space.',
              )}
            </p>
            <Go to="workspace" />
          </details>
          <details>
            <summary>{t('更新日志与广告合作|Updates and advertising')}</summary>
            <p>
              {t(
                '原型提供两套版画与可操作的同稿对照。正式产品的更新记录及合作信息沿用原页面。广告不影响排序或推荐。|This study introduces two print series and revision comparisons. Existing update and partnership pages remain. Ads do not affect rankings.',
              )}
            </p>
          </details>
          <p>
            {t(
              '⌘ / Ctrl + K 搜索页面和作品。所有数字和账号为演示数据。|⌘ / Ctrl + K searches pages and drafts. Sample accounts and data.',
            )}
          </p>
        </Panel>
      )}
    </>
  )
}
export function OtherDialogs() {
  const {
    modal: { type },
    space,
    swap,
    pop,
  } = useX()
  if (type === 'space')
    return (
      <Modal title="切换工作区|Switch workspace">
        <Space />
      </Modal>
    )
  if (type === 'reset')
    return (
      <Modal title="重置当前演示？|Reset this demo?">
        <p>
          {t(
            '此标签页中当前演示工作区的修改将清空。正式工作区不受影响。|Clears changes in this demo space only. Live workspaces are unaffected.',
          )}
        </p>
        <Row>
          <Btn tone="danger" onClick={() => swap(space, true)}>
            {t('确认重置|Reset')}
          </Btn>
          <Btn onClick={pop}>{t('取消|Cancel')}</Btn>
        </Row>
      </Modal>
    )
  return null
}
