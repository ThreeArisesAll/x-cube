import React, { useMemo, useState } from 'react'
import parseTweet from 'twitter-text/dist/esm/parseTweet.js'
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
  Logo,
} from './ui.jsx'
import { marketRows } from './market.jsx'
import { copy, topics, words, uid, photos } from './data.js'
const excerpt = (t, max = 55) => {
  const line = t.split(/\n+/).filter(Boolean)[0] || ''
  if (line.length <= max) return line
  const part = line.slice(0, max).split(/(?<=[。！？])/)[0]
  return /[。！？]$/.test(part) ? part : part.slice(0, -1) + '…'
}
const links = [
  ['rewrite', '文本改写', '调整措辞、翻译或去 AI 味', 'TextCursorInput'],
  ['hot', '热门写法', '按话题查找高互动帖子', 'Flame'],
  ['creator', '创作者档案', '维护受众、文风与代表作', 'Fingerprint'],
  ['extension', 'X 双语阅读', '阅读翻译和收集网页素材', 'Languages'],
  ['formats', '一稿多用', '把原稿另存为不同形式', 'Layers'],
  ['article', '文章转图', '排成长图、分页卡或公众号文章', 'FileImage'],
  ['card', '文字卡片', '逐页调整字形、留白和配色', 'Type'],
  ['video', '蜡笔流程图', '让步骤依次出现，预览无声短片', 'Workflow'],
]
const styles = [
  ['#331572', '#f8f5ff', '#d7ff71'],
  ['#ffefd4', '#432615', '#98203c'],
  ['#d7ff71', '#331572', '#5822bc'],
  ['#0c3d42', '#eff9ef', '#ffeab1'],
]
const names = ['紫晶', '杏纸', '青柠', '松石']
function Directory() {
  const { draft, go } = useDesk()
  return (
    <Wrap title="创作工具">
      <div className="head-tools">
        <Btn variant="lime" icon="Rows3" to="media">
          串推与配图
        </Btn>
      </div>
      <div className="tools-grid">
        <section className="paper padded">
          <div className="stack-lg">
            {['写作与素材', '排版与导出'].map((h, i) => (
              <div key={h}>
                <h2>{h}</h2>
                <div className="tool-rows">
                  {links.slice(i * 4, i * 4 + 4).map(([id, n, p, ic]) => (
                    <button key={id} className="tool-row" onClick={() => go(id)}>
                      <Icon name={ic} size={21} />
                      <b>{n}</b>
                      <small>{p}</small>
                      <Icon name="ChevronRight" size={17} />
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </section>
        <section className="frost padded stack">
          <div className="spread">
            <h2>最近的稿件</h2>
            <Btn variant="plain sm" to="drafts" end="ChevronRight">
              换一篇
            </Btn>
          </div>
          <Book title={draft.title} body={excerpt(draft.text)} photo={draft.photo ?? 0} />
          <Btn to="formats" variant="primary" icon="Layers">
            从这篇开始排版
          </Btn>
        </section>
      </div>
    </Wrap>
  )
}
function Book({ title, body, photo, s = 0, scale = 1, align = 'left', author = 'Raise', compact = false }) {
  const [bg, fg, accent] = styles[s]
  return (
    <article
      className={'book ' + (compact ? 'book-small' : '')}
      style={{
        '--book-bg': bg,
        '--book-fg': fg,
        '--book-accent': accent,
        '--book-scale': scale,
        textAlign: align,
      }}
    >
      <div className="book-title">{title || '未命名草稿'}</div>
      {photo != null && <Photo id={photo} />}
      <p>{body}</p>
      <footer>
        <b>{author}</b>
        <span>12 / 19</span>
      </footer>
    </article>
  )
}
function SourceSelect() {
  const { drafts, draft, setActive } = useDesk()
  return (
    <MenuSelect
      label="来源稿件"
      value={draft.id}
      set={setActive}
      list={drafts
        .filter((d) => d.status !== '归档' || d.id === draft.id)
        .map((d) => [d.id, d.title || '未命名草稿'])}
    />
  )
}
const formats = ['短帖', '串推', 'X 长文', '信息图', '图文卡片', '短片']
function Formats() {
  const { draft: d, makeDraft, go, open } = useDesk(),
    [f, choose] = useState('图文卡片')
  const text = d.text || d.intro || d.title
  const target = { 图文卡片: 'card', 短片: 'video', 信息图: 'article', 串推: 'media' }[f]
  return (
    <Wrap title="一稿多用" back="tools">
      <div className="head-tools">
        <Btn variant="mist" to="write" icon="PenLine">
          回到原稿
        </Btn>
      </div>
      <div className="formats-grid">
        <section className="paper padded stack-lg">
          <div className="spread gapwrap">
            <h2>原稿与来源</h2>
            <SourceSelect />
          </div>
          <p className="pre source-text">{text}</p>
          <div className="spread">
            <span className="small">
              {words(text)} 字 · 引用 {d.refs.length} 条
            </span>
            <Btn variant="plain sm" icon="BookOpenText" onClick={() => open('refs')}>
              本次引用
            </Btn>
          </div>
          <hr />
          <h3>选择成品形式</h3>
          <div className="form-picker">
            {formats.map((v, i) => (
              <button aria-pressed={v === f} key={v} onClick={() => choose(v)}>
                <Icon
                  name={['FilePenLine', 'Rows3', 'BookOpen', 'ChartSpline', 'Images', 'Film'][i]}
                  size={19}
                />
                {v}
              </button>
            ))}
          </div>
          <p className="sub">衍生版本保留原稿引用，原稿和选稿记录不变。</p>
        </section>
        <section className="frost padded stack">
          <h2>{f}预览</h2>
          {['图文卡片', '信息图'].includes(f) ? (
            <Book
              title={d.title}
              photo={f === '图文卡片' ? (d.photo ?? 0) : null}
              body={f === '图文卡片' ? excerpt(text) : text.split(/\n+/).slice(0, 3).join('\n')}
              s={f === '图文卡片' ? 0 : 2}
            />
          ) : f === '短片' ? (
            <div className="movie-frame">
              <Photo id={d.photo ?? 0} />
              <b>{d.title}</b>
            </div>
          ) : (
            <div className="output-note pre">
              {f === '串推'
                ? text.split('\n\n').map((t, i) => (
                    <p key={i}>
                      {i + 1} · {t}
                    </p>
                  ))
                : text}
            </div>
          )}
          <Btn
            variant="primary"
            end="ArrowRight"
            onClick={() =>
              target
                ? go(target)
                : makeDraft({
                    ...inheritDraft(d),
                    title: d.title + ' · ' + f,
                    form: f,
                    text,
                    derived: d.id,
                  })
            }
          >
            {target ? '继续制作' : '另存为' + f}
          </Btn>
        </section>
      </div>
    </Wrap>
  )
}
const splitText = (text) => {
  const rows = text.split(/\n{2,}/).filter(Boolean)
  return rows.length < 4
    ? rows
    : [rows.slice(0, 2).join('\n\n'), rows.slice(2, 4).join('\n\n'), rows.slice(4).join('\n\n')].filter(
        Boolean,
      )
}
function Thread() {
  const { draft: d, open, update, toast } = useDesk()
  const initial =
    d.parts ||
    splitText(d.text || d.intro || '').map((text, i) => ({
      id: uid(),
      text,
      photo: i === 0 ? (d.attachment ?? d.photo) : null,
    }))
  const [list, set] = useState(initial.length ? initial : [{ id: uid(), text: '' }]),
    [active, pick] = useState(0)
  const edit = (i, x) => set((a) => a.map((r, n) => (i === n ? { ...r, ...x } : r)))
  const move = (i, k) => {
    const next = list.slice(),
      [row] = next.splice(i, 1)
    next.splice(k, 0, row)
    set(next)
    pick(k)
  }
  const safe = list.every((x) => x.text.trim() && parseTweet(x.text).weightedLength <= 280)
  const store = () => {
    update({ parts: list, form: '串推' })
    toast('已保存分段与配图，原文保留')
  }
  return (
    <Wrap title="串推与配图" back="write">
      <div className="head-tools">
        <Btn variant="mist desktop" to="publication" icon="ListChecks">
          发前检查
        </Btn>
        <Btn variant="lime" icon="Save" onClick={store} disabled={!safe}>
          保存分段
        </Btn>
      </div>
      <div className="formats-grid thread">
        <section className="paper padded stack-lg">
          <div className="spread">
            <h2>分段编辑</h2>
            <small>{list.length} 条 · 图片随段移动</small>
          </div>
          {list.map((r, i) => {
            const total = parseTweet(r.text).weightedLength
            return (
              <div
                key={r.id}
                className="segment"
                draggable
                onDragOver={(e) => e.preventDefault()}
                onDragStart={(e) => e.dataTransfer.setData('text/plain', String(i))}
                onDrop={(e) => {
                  e.preventDefault()
                  const j = Number(e.dataTransfer.getData('text/plain'))
                  if (list[j]) move(j, i)
                }}
              >
                <div className="flex">
                  <Icon name="GripVertical" size={17} />
                  <b>第 {i + 1} 条</b>
                  <span className={'small ' + (total > 280 ? 'error' : '')}>{total} / 280</span>
                  <span className="grow" />
                  <IB
                    variant="plain sm"
                    label="上移"
                    icon="ArrowUp"
                    disabled={i === 0}
                    onClick={() => move(i, i - 1)}
                  />
                  <IB
                    variant="plain sm"
                    label="下移"
                    icon="ArrowDown"
                    disabled={i === list.length - 1}
                    onClick={() => move(i, i + 1)}
                  />
                  <IB
                    variant="plain sm"
                    label="移除一段"
                    icon="Trash2"
                    disabled={list.length === 1}
                    onClick={() => {
                      set((a) => a.filter((x) => x.id !== r.id))
                      pick(0)
                    }}
                  />
                </div>
                <textarea
                  aria-label={'第 ' + (i + 1) + ' 条正文'}
                  rows={Math.min(6, Math.max(2, r.text.split('\n').length))}
                  value={r.text}
                  onChange={(e) => edit(i, { text: e.target.value })}
                  onFocus={() => pick(i)}
                />
                <div className="flex gapwrap">
                  <Btn
                    variant="soft sm"
                    icon="ImagePlus"
                    onClick={() => open('artPick', { apply: (v) => edit(i, { photo: v }) })}
                  >
                    {r.photo == null ? '添加配图' : '更换配图'}
                  </Btn>
                  {r.photo != null && (
                    <Btn variant="plain sm" onClick={() => edit(i, { photo: null })}>
                      移除图片
                    </Btn>
                  )}
                  {total > 280 && <span className="error small">超过短帖上限，请继续拆分。</span>}
                </div>
              </div>
            )
          })}
          <Btn
            icon="Plus"
            onClick={() => {
              set((a) => [...a, { id: uid(), text: '' }])
              pick(list.length)
            }}
          >
            增加一段
          </Btn>
        </section>
        <section className="frost padded stack-lg social">
          <h2>串推预览</h2>
          {list.map((x, i) => (
            <div className={'post-preview ' + (i === active ? 'active' : '')} key={x.id}>
              <div className="flex">
                <span className="social-initial">R</span>
                <b>Raise</b>
                <span className="small">@raise_demo</span>
                <span className="right small">
                  {i + 1} / {list.length}
                </span>
              </div>
              <p className="pre">{x.text || '还没有正文'}</p>
              {x.photo != null && <Photo id={x.photo} />}
            </div>
          ))}
        </section>
      </div>
    </Wrap>
  )
}
function Styler({ value, set }) {
  return (
    <div className="palette-row">
      {styles.map(([bg, fg], i) => (
        <button
          key={i}
          aria-label={names[i]}
          aria-pressed={value === i}
          style={{ background: bg, color: fg }}
          onClick={() => set(i)}
        >
          {value === i && <Icon name="Check" size={20} />}
        </button>
      ))}
    </div>
  )
}
function Card() {
  const { draft: d, go, toast, open, options, patch } = useDesk()
  const [pages, set] = useState(
      options['pages' + d.id] || [
        {
          title: d.title,
          body: excerpt(d.text || d.intro || ''),
          photo: d.attachment ?? d.photo ?? 0,
          s: 0,
        },
        { title: '现场记录', body: d.text.split(/\n+/).slice(1, 4).join('\n'), s: 1 },
        {
          title: '接下来呢？',
          body: d.text?.split(/\n+/).slice(4).join('\n') || '还有哪个细节没被记进表格？',
          s: 2,
        },
      ],
    ),
    [i, pick] = useState(0),
    [past, remember] = useState([]),
    [future, redo] = useState([])
  const item = pages[i],
    change = (next) => {
      remember((a) => [...a.slice(-24), pages])
      redo([])
      set(next)
      patch({ ['pages' + d.id]: next })
    }
  const edit = (obj) => change(pages.map((x, k) => (i === k ? { ...x, ...obj } : x)))
  const jump = (a, b, c) => {
    c((x) => [...x, pages])
    b(a.slice(0, -1))
    const group = a.at(-1)
    set(group)
    pick(Math.min(group.length - 1, i))
    patch({ ['pages' + d.id]: group })
  }
  return (
    <main id="main" className="card-page">
      <div className="cardbar on-glass">
        <IB variant="mist" label="返回创作工具" icon="ArrowLeft" to="tools" />
        <h1>文字卡片</h1>
        <span className="desktop">3:4</span>
        <div className="grow" />
        <IB icon="Undo2" label="撤销" disabled={!past.length} onClick={() => jump(past, remember, redo)} />
        <IB
          icon="Redo2"
          label="重做"
          disabled={!future.length}
          onClick={() => jump(future, redo, remember)}
        />
        <Btn variant="lime" icon="Download" onClick={() => open('export', { item, pages })}>
          导出预览
        </Btn>
      </div>
      <div className="card-work">
        <aside className="frost page-index">
          <div className="spread">
            <b>页面</b>
            <small>
              {i + 1} / {pages.length}
            </small>
          </div>
          <div className="page-stack">
            {pages.map((x, k) => (
              <button
                key={k}
                aria-pressed={i === k}
                aria-label={'第 ' + (k + 1) + ' 页'}
                onClick={() => pick(k)}
              >
                <Book {...x} compact />
                <small>
                  {k + 1} · {k === 0 ? '封面' : k === pages.length - 1 ? '结尾' : '正文'}
                </small>
              </button>
            ))}
          </div>
          <IB
            label="新增页面"
            icon="Plus"
            onClick={() => {
              change([...pages, { title: '新的一页', body: '在右边输入正文。', s: item.s }])
              pick(pages.length)
            }}
          />
        </aside>
        <section className="card-stage">
          <Book {...item} />
        </section>
        <aside className="paper inspector stack">
          <div className="spread">
            <h2>排版</h2>
            <IB
              icon="Trash2"
              label="删除当前页"
              disabled={pages.length === 1}
              onClick={() => {
                change(pages.filter((_, k) => k !== i))
                pick(Math.max(0, i - 1))
              }}
            />
          </div>
          <Field label="标题">
            <input value={item.title} maxLength={40} onChange={(e) => edit({ title: e.target.value })} />
          </Field>
          <Field label="正文">
            <textarea
              value={item.body}
              maxLength={130}
              rows={4}
              onChange={(e) => edit({ body: e.target.value })}
            />
          </Field>
          <div className="stack-sm">
            <b>配色 · {names[item.s]}</b>
            <Styler value={item.s} set={(s) => edit({ s })} />
          </div>
          <Field label="字号">
            <input
              type="range"
              min=".74"
              max="1.25"
              step=".05"
              value={item.scale || 1}
              onChange={(e) => edit({ scale: +e.target.value })}
            />
          </Field>
          <Tabs
            list={[
              ['left', '左对齐', 'AlignLeft'],
              ['center', '居中', 'AlignCenter'],
              ['right', '右对齐', 'AlignRight'],
            ]}
            value={item.align || 'left'}
            set={(align) => edit({ align })}
          />
          <Btn
            variant="soft"
            icon="Images"
            onClick={() => open('artPick', { apply: (photo) => edit({ photo }) })}
          >
            选择配图
          </Btn>
          {item.photo != null && (
            <Btn variant="plain" onClick={() => edit({ photo: null })}>
              移除配图
            </Btn>
          )}
          <Btn variant="plain" to="templates" end="ArrowRight">
            全部模板
          </Btn>
        </aside>
      </div>
    </main>
  )
}
function Templates() {
  const { draft, options, patch, go } = useDesk()
  return (
    <Wrap title="卡片模板" back="card">
      <section className="paper padded">
        <div className="templates">
          {names.map((n, i) => (
            <button
              key={n}
              onClick={() => {
                const group = options['pages' + draft.id] || [
                  { title: draft.title, body: excerpt(draft.text), photo: draft.photo },
                ]
                patch({ ['pages' + draft.id]: group.map((x) => ({ ...x, s: i })) })
                go('card')
              }}
            >
              <Book title={draft.title} photo={i % 2 ? null : i} body={excerpt(draft.text)} s={i} />
              <b>{n}</b>
            </button>
          ))}
        </div>
      </section>
    </Wrap>
  )
}
import { inheritDraft, needsReview } from './data.js'
function CheckDraft() {
  const { draft: d, docs, go, open } = useDesk()
  const cited = d.cites || [],
    numbers = [...new Set(d.text.match(/\d+(?:\.\d+)?/g) || [])]
  const matches = numbers.map((n) => cited.some((x) => x.text.match(/\d+(?:\.\d+)?/g)?.includes(n)))
  const errors = cited.some((x) => needsReview(x, docs))
  const size = parseTweet(d.text).weightedLength
  return (
    <Wrap title="发前检查" back="write">
      <div className="head-tools">
        <Btn variant="mist" icon="Rows3" to="media">
          串推与配图
        </Btn>
      </div>
      <div className="split-view">
        <section className="paper padded stack-lg">
          <h2>{d.title || '未命名草稿'}</h2>
          <p className="pre proof">
            {d.text.split(/(\d+(?:\.\d+)?)/).map((v, i) =>
              numbers.includes(v) ? (
                <mark className={matches[numbers.indexOf(v)] ? 'verified' : ''} key={i}>
                  {v}
                </mark>
              ) : (
                v
              ),
            )}
          </p>
        </section>
        <section className="frost padded stack">
          <h2>逐项核对</h2>
          <div className="spread">
            <b>篇幅</b>
            <Tag tone={d.form === '短帖' && size > 280 ? 'gold' : 'green'}>
              {d.form === '短帖' ? size + ' / 280' : d.form + ' · ' + words(d.text) + ' 字'}
            </Tag>
          </div>
          <p className="small">
            {d.form !== '短帖'
              ? '按作品形式分别检查。'
              : size > 280
                ? '单条超过 280，检查串推或长文格式。'
                : '按 X 标准短帖计数。'}
          </p>
          <hr />
          <h3>数字和依据</h3>
          {numbers.map((n, i) => (
            <div className="spread" key={n}>
              <b>{n}</b>
              <Tag tone={matches[i] ? 'green' : 'gold'}>{matches[i] ? '已选来源中出现' : '需核对推算'}</Tag>
            </div>
          ))}
          {!numbers.length && <p className="sub">未发现阿拉伯数字。</p>}
          <Hint tone={errors ? 'error' : 'warn'}>
            {errors
              ? '有引用已变更，请对照原话再确认。'
              : '即使数字相同，也要核对语境、单位和时间。相似度与链接需查看原帖。'}
          </Hint>
          <Btn onClick={() => open('refs')} variant="soft" icon="BookOpenText">
            查看引用 · {d.refs.length}
          </Btn>
          <Btn
            variant="primary"
            disabled={!d.text.trim() || errors}
            onClick={() => open('publishManual', d)}
          >
            手动发布与登记
          </Btn>
        </section>
      </div>
    </Wrap>
  )
}
function Make() {
  const { route, draft: d, open, go, makeDraft } = useDesk()
  const [mode, set] = useState({ video: '流程图', article: '长图', rewrite: '重写文本' }[route] || ''),
    [value, type] = useState(d.text || d.intro || ''),
    [s, choose] = useState(0),
    [step, setStep] = useState(0),
    [running, play] = useState(false)
  const cuts = value.split(/\n+/).filter(Boolean).slice(0, 5)
  React.useEffect(() => {
    if (!running) return
    const id = setTimeout(() => {
      if (step >= cuts.length) {
        play(false)
        return
      }
      setStep(step + 1)
    }, 900)
    return () => clearTimeout(id)
  }, [running, step, cuts.length])
  const article = route === 'article',
    film = route === 'video',
    groups = film
      ? ['流程图', '无声短片']
      : article
        ? ['长图', '分页卡片', '公众号文章']
        : ['重写文本', '去 AI 味', '翻译']
  const output =
    mode === '去 AI 味'
      ? value.replace(/值得注意的是，|毫无疑问，|众所周知，/g, '')
      : mode === '翻译'
        ? 'Just before closing, three croissants were left at the corner bakery.'
        : '打烊时还剩三只可颂。我问老板，明天要烤多少？'
  return (
    <Wrap back="tools">
      <div className="head-tools">
        <Btn variant="mist desktop" to="formats">
          一稿多用
        </Btn>
      </div>
      <div className="formats-grid">
        <section className="paper padded stack">
          <Tabs value={mode} set={set} list={groups} />
          <Field label={film ? '步骤 · 每段一个场景' : '原文'}>
            <textarea rows={13} value={value} onChange={(e) => type(e.target.value)} />
          </Field>
          {article ? (
            <Styler value={s} set={choose} />
          ) : film ? (
            <Btn
              variant="primary"
              disabled={!cuts.length}
              onClick={() => {
                if (!running) setStep(0)
                play(!running)
              }}
            >
              {running ? '暂停' : '预览步骤'}
            </Btn>
          ) : (
            <Hint>示例对照使用预写片段，不会请求写作服务。</Hint>
          )}
        </section>
        <section className="frost padded stack">
          <h2>{mode}预览</h2>
          {film ? (
            <div className="scene-seq">
              {cuts.slice(0, step || (!running ? 5 : 0)).map((x, i) => (
                <div className="flow-step" key={i}>
                  {i > 0 && <Icon name="ArrowDown" />}
                  <span>{x}</span>
                </div>
              ))}
            </div>
          ) : article ? (
            <>
              <Book title={d.title} body={value.slice(0, 110)} s={s} />
              <Btn onClick={() => open('export', { item: { title: d.title, body: value, s } })}>
                导出预览
              </Btn>
            </>
          ) : (
            <>
              <p className="pre">{output}</p>
              <Btn
                variant="primary"
                disabled={!value}
                onClick={() =>
                  makeDraft(
                    {
                      title: d.title + ' · ' + mode,
                      text: output,
                      versions: [{ text: value, when: '原稿' }],
                    },
                    'compare',
                  )
                }
              >
                另存并对照
              </Btn>
            </>
          )}
        </section>
      </div>
    </Wrap>
  )
}
function Reading() {
  const { route, open, go } = useDesk(),
    [q, set] = useState('')
  const ext = route === 'extension'
  return (
    <Wrap back="tools">
      <div className="paper padded stack-lg capped">
        {ext ? (
          <>
            <h2>在网页上留住一段原话</h2>
            <p>
              选中文字、网页、图片或已加载的串推，先核对来源，再存为素材。连接本机工坊时，需要单独的创作写入权限。
            </p>
            <div className="quote-block">
              <Photo id={1} />
              <blockquote>
                Which stop is next?
                <br />
                下一站在哪儿？
              </blockquote>
            </div>
            <div className="flex gapwrap">
              <Btn to="mcp" variant="primary">
                查看接入方式
              </Btn>
              <Btn
                variant="soft"
                onClick={() =>
                  open('material', { text: '下一站在哪儿？', source: '网页选区', title: '乘客在等什么' })
                }
              >
                模拟收集选区
              </Btn>
            </div>
          </>
        ) : (
          <>
            <Search value={q} set={set} placeholder="按主题寻找写法" />
            {marketRows
              .filter((x) => (x.title + x.group).includes(q))
              .slice(0, 6)
              .map((x) => (
                <button key={x.id} className="data-link" onClick={() => open('breakdown', x)}>
                  <div>
                    <h3>{x.title}</h3>
                    <p>{x.angle}</p>
                  </div>
                  <Icon name="ArrowRight" />
                </button>
              ))}
            {!marketRows.some((x) => (x.title + x.group).includes(q)) && (
              <Empty title="没有相关写法">
                <Btn onClick={() => set('')}>清空搜索</Btn>
              </Empty>
            )}
          </>
        )}
      </div>
    </Wrap>
  )
}
export function Tools() {
  const { route } = useDesk()
  const Section =
    {
      tools: Directory,
      formats: Formats,
      media: Thread,
      card: Card,
      templates: Templates,
      hot: Reading,
      extension: Reading,
      publication: CheckDraft,
    }[route] || Make
  return <Section />
}
export function ToolDialog() {
  const {
      modal: { name, data },
      close,
    } = useDesk(),
    [kind, set] = useState('PNG')
  if (name === 'artPick')
    return (
      <Drawer title="选择一张示例配图">
        <div className="half picture-grid">
          {photos.map((t, i) => (
            <button
              key={i}
              onClick={() => {
                data.apply(i)
                close()
              }}
            >
              <Photo id={i} />
              {t}
            </button>
          ))}
        </div>
      </Drawer>
    )
  if (name === 'export')
    return (
      <Drawer
        title="导出预览"
        actions={
          <Btn variant="primary" onClick={close}>
            完成预览
          </Btn>
        }
      >
        <Tabs list={['PNG', 'ZIP', 'PDF']} value={kind} set={set} />
        <Book {...data.item} />
        <Hint>
          {kind === 'PNG' ? '当前页' : (data.pages?.length || 1) + ' 页'} · {kind}
          。此处仅演示版式和导出选项，不生成正式文件。
        </Hint>
      </Drawer>
    )
  return null
}
