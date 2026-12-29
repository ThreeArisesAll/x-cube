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
  Head,
  Empty,
  Photo,
  Wrap,
  useDesk,
} from './ui.jsx'
import { words, clock, uid } from './data.js'
export const tone = (s) =>
  ({
    已发布: 'green',
    待复盘: 'gold',
    已归档: 'gray',
    待发布: 'gold',
    可引用: 'green',
    待确认: 'gold',
    需复核: 'red',
    待研究: 'gold',
    已停用: 'gray',
    归档: 'gray',
    已排队: 'ink',
    已发送: 'green',
    结果待核实: 'gold',
    部分已发布: 'red',
    未发布: 'red',
  })[s] || ''
function Drafts() {
  const { drafts, draft, selectDoc, makeDraft, open, go, updateDoc, setActive, toast } = useDesk()
  const [query, setQ] = useState(''),
    [status, set] = useState('全部'),
    [selected, choose] = useState(draft.id),
    [mobile, detail] = useState(false)
  const rows = drafts.filter(
    (d) =>
      (status === '全部' || d.status === status) &&
      (d.title + ' ' + d.text).toLowerCase().includes(query.trim().toLowerCase()),
  )
  const item = rows.find((x) => x.id === selected) || rows[0]
  const chooseRow = (d) => {
    choose(d.id)
    detail(true)
    if (window.innerWidth <= 760) document.querySelector('main')?.scrollTo(0, 0)
  }
  const resume = (to) => selectDoc(item.id, to)
  const move = () => {
    const undo = item.status === '归档'
    updateDoc(item.id, { status: undo ? '草稿' : '归档' })
    toast(undo ? '已恢复到草稿箱' : '已归档，可在「归档」中恢复')
    detail(false)
  }
  return (
    <Wrap title="草稿箱" className={'draft-list-page ' + (mobile ? 'list-detail' : '')}>
      <div className="head-tools">
        <Btn variant="mist" icon="CalendarDays" className="desktop" to="board">
          内容计划
        </Btn>
        <Btn variant="lime" icon="Plus" onClick={() => makeDraft()}>
          新建草稿
        </Btn>
      </div>
      <div className="library-split">
        <section className="frost index-sheet">
          <Search
            placeholder="按标题或正文找稿"
            value={query}
            set={(s) => {
              setQ(s)
              detail(false)
            }}
          />
          <Tabs
            kind="line-tabs"
            list={['全部', '草稿', '已发布', '归档']}
            value={status}
            set={(s) => {
              set(s)
              detail(false)
            }}
          />
          <div className="scroll-list">
            {rows.map((x) => (
              <button
                type="button"
                key={x.id}
                aria-pressed={item?.id === x.id}
                className="catalog-row"
                onClick={() => chooseRow(x)}
              >
                <div className="meta">
                  <Tag tone={tone(x.status)}>{x.status === '草稿' ? x.form : x.status}</Tag>
                  {x.fresh ? '编辑中' : x.stage}
                  <time className="right">{x.time}</time>
                </div>
                <strong className="clip2">{x.title || '未命名草稿'}</strong>
                <small className="clip">{x.text || x.intro || '还没有正文'}</small>
              </button>
            ))}
            {!rows.length && (
              <Empty title="没有匹配的稿件" desc="试试只输入标题中的一两个词。">
                <Btn
                  onClick={() => {
                    setQ('')
                    set('全部')
                  }}
                >
                  清除筛选
                </Btn>
              </Empty>
            )}
          </div>
        </section>
        {item ? (
          <section className="paper doc-detail">
            <div className="spread gapwrap">
              <IB
                variant="plain mobile"
                icon="ArrowLeft"
                label="返回稿件列表"
                onClick={() => detail(false)}
              />
              <span className="meta">
                <Icon name="FileText" size={17} />
                {item.form} · {words(item.text)} 字
              </span>
              <div className="flex">
                <Btn
                  variant="plain sm"
                  onClick={() => {
                    setActive(item.id)
                    open('actions')
                  }}
                  end="Ellipsis"
                >
                  更多
                </Btn>
                {item.status === '草稿' && (
                  <Btn variant="primary" icon="PenLine" onClick={() => resume('editor')}>
                    继续写
                  </Btn>
                )}
                {item.status === '已发布' && (
                  <Btn variant="primary" onClick={() => resume('review')}>
                    查看复盘
                  </Btn>
                )}
                {item.status === '归档' && (
                  <Btn variant="primary" onClick={move}>
                    恢复草稿
                  </Btn>
                )}
              </div>
            </div>
            <article className="manuscript">
              <h2>{item.title || '未命名草稿'}</h2>
              <div className="meta">
                <span>{item.goal}</span>
                <span>·</span>
                <span>引用 {item.refs.length} 条</span>
                <span>·</span>
                <span>{item.versions.length + 1} 个版本</span>
              </div>
              <p className="pre">{item.text || item.intro || '还没有正文，点「继续写」开始。'}</p>
              {item.attachment != null && <Photo id={item.attachment} className="detail-pic" />}
            </article>
            <div className="detail-actions">
              {item.status === '草稿' && (
                <>
                  <Btn
                    icon="Columns2"
                    variant="soft"
                    disabled={!item.versions.length && !item.base}
                    onClick={() => resume('compare')}
                  >
                    对照上一稿
                  </Btn>
                  <Btn icon="ListChecks" variant="plain" onClick={() => resume('publication')}>
                    发前检查
                  </Btn>
                </>
              )}
              <div className="grow" />
              {item.status !== '已发布' && (
                <IB
                  icon={item.status === '归档' ? 'ArchiveRestore' : 'Archive'}
                  label={item.status === '归档' ? '恢复' : '归档'}
                  onClick={move}
                />
              )}
              <IB
                icon="Copy"
                label="复制正文"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(item.text)
                    toast('正文已复制')
                  } catch {
                    open('copy', item)
                  }
                }}
              />
              {item.status === '归档' && (
                <IB icon="Trash2" label="删除示例稿" onClick={() => open('deleteDoc', item)} />
              )}
            </div>
          </section>
        ) : (
          <section className="paper doc-detail">
            <Empty title="选一篇稿子继续" desc="也可以从今天的一个问题开始。">
              <Btn to="today" variant="primary">
                挑选题
              </Btn>
            </Empty>
          </section>
        )}
      </div>
    </Wrap>
  )
}
const layers = [
  ['素材库', 'Files'],
  ['认知库', 'Brain'],
  ['表达库', 'Quote'],
  ['复盘库', 'ChartNoAxesCombined'],
]
const labels = [
  '已确认的原句和现场记录',
  '有依据、适用范围和反例的判断',
  '自己选用的措辞和写作规则',
  '可以再验证的经验和实验结论',
]
function Knowledge() {
  const { docs, open, go, drafts, makeDraft } = useDesk()
  const [layer, setLayer] = useState('素材库'),
    [query, find] = useState(''),
    [status, filter] = useState('未归档'),
    [selected, choose] = useState('interview'),
    [mobile, detail] = useState(false)
  const rows = docs.filter(
    (d) =>
      d.layer === layer &&
      (status === '未归档' ? d.state !== '已归档' : d.state === status) &&
      (d.text + d.title + d.source).toLowerCase().includes(query.trim().toLowerCase()),
  )
  const item = rows.find((d) => d.id === selected) || rows[0]
  const linked = drafts.filter((d) => d.refs.includes(item?.id))
  const reset = () => {
    filter('未归档')
    find('')
    detail(false)
  }
  return (
    <Wrap title="个人知识库" className={'knowledge ' + (mobile ? 'list-detail' : '')}>
      <div className="head-tools">
        <Btn variant="mist" icon="Compass" className="desktop" to="ideas">
          选题与素材
        </Btn>
        <Btn variant="lime" icon="Plus" onClick={() => open('newKnowledge', { layer })}>
          新建知识
        </Btn>
      </div>
      <div className="knowledge-bar frost">
        {layers.map(([l, i]) => (
          <button
            key={l}
            onClick={() => {
              setLayer(l)
              reset()
            }}
            aria-pressed={layer === l}
          >
            <Icon name={i} size={19} />
            {l}
            <span>{docs.filter((x) => x.layer === l && x.state !== '已归档').length}</span>
          </button>
        ))}
      </div>
      <div className="library-split">
        <section className="frost index-sheet">
          <div className="stack-sm">
            <p className="sub">{labels[layers.findIndex((x) => x[0] === layer)]}</p>
            <div className="flex">
              <Search value={query} set={find} placeholder="查找当前分类" />
              <MenuSelect
                value={status}
                list={['未归档', '待确认', '可引用', '需复核', '已停用', '已归档']}
                label="按状态筛选"
                set={filter}
              />
            </div>
          </div>
          <div className="scroll-list">
            {rows.map((d) => (
              <button
                key={d.id}
                aria-pressed={item?.id === d.id}
                onClick={() => {
                  choose(d.id)
                  detail(true)
                  if (window.innerWidth <= 760) document.querySelector('main')?.scrollTo(0, 0)
                }}
                className="catalog-row"
              >
                <div className="meta">
                  <Tag tone={tone(d.state)}>{d.state}</Tag>
                  <span>{d.source}</span>
                  <span className="right">v{d.version}</span>
                </div>
                <strong>{d.title}</strong>
                <small className="clip">{d.text}</small>
              </button>
            ))}
            {!rows.length && (
              <Empty title="这个分类里没有匹配内容">
                <Btn onClick={reset}>清除筛选</Btn>
              </Empty>
            )}
          </div>
        </section>
        {item ? (
          <section className="paper doc-detail">
            <div className="spread gapwrap">
              <IB className="mobile" label="返回知识列表" icon="ArrowLeft" onClick={() => detail(false)} />
              <Tag tone={tone(item.state)}>{item.state}</Tag>
              <div className="flex">
                <IB label="编辑知识" icon="Pencil" onClick={() => open('newKnowledge', item)} />
                <Btn
                  variant="primary"
                  icon={item.state === '可引用' ? 'PenLine' : 'ListChecks'}
                  onClick={() =>
                    item.state === '可引用'
                      ? makeDraft({
                          refs: [item.id],
                          materials: [item.id],
                          title: item.title,
                          contextNote: item.text,
                        })
                      : open('source', item)
                  }
                >
                  {item.state === '可引用' ? '选用并起草' : '核对资料'}
                </Btn>
              </div>
            </div>
            <div className="knowledge-body stack-lg">
              <div>
                <h2>{item.title}</h2>
                <p className="meta">
                  {item.source} · {item.time} · 第 {item.version} 版
                </p>
              </div>
              <div className="quote-block">
                {item.photo != null && <Photo id={item.photo} />}
                <blockquote>{item.text}</blockquote>
              </div>
              <div className="stack-sm">
                <h3>背景与限制</h3>
                <p>{item.detail || '尚未补充，编辑知识时可记录适用条件。'}</p>
              </div>
              {item.refs?.length > 0 && (
                <div className="stack-sm">
                  <h3>关联依据</h3>
                  {item.refs
                    .map((id) => docs.find((x) => x.id === id))
                    .filter(Boolean)
                    .map((x) => (
                      <button className="data-link" key={x.id} onClick={() => open('source', x)}>
                        {x.title}
                        <Icon name="ArrowUpRight" size={16} />
                      </button>
                    ))}
                </div>
              )}
              <div className="stack-sm">
                <h3>
                  引用去向 <small>{linked.length} 篇</small>
                </h3>
                {linked.length ? (
                  linked.map((x) => (
                    <button key={x.id} className="data-link" onClick={() => open('draftGoto', x)}>
                      <Icon name="FileText" />
                      <span className="grow">{x.title}</span>
                      <small>{x.status}</small>
                      <Icon name="ArrowRight" />
                    </button>
                  ))
                ) : (
                  <p className="sub">还没有稿件引用这条资料。</p>
                )}
              </div>
            </div>
            <div className="detail-actions">
              {layer === '素材库' && (
                <Btn
                  variant="soft"
                  icon="Brain"
                  onClick={() =>
                    open('newKnowledge', {
                      layer: '认知库',
                      refs: [item.id],
                      detail: '根据「' + item.title + '」整理。',
                    })
                  }
                  disabled={item.state !== '可引用'}
                >
                  提炼判断
                </Btn>
              )}
              <Btn variant="plain" icon="History" onClick={() => open('revision', item)}>
                修订历史
              </Btn>
              <IB label="状态管理" icon="Ellipsis" className="right" onClick={() => open('source', item)} />
            </div>
          </section>
        ) : (
          <section className="paper doc-detail">
            <Empty title="找不到可显示的资料" desc="可以换一个分类，或新增一段自己的记录。">
              <Btn variant="primary" icon="Plus" onClick={() => open('newKnowledge', { layer })}>
                新建知识
              </Btn>
            </Empty>
          </section>
        )}
      </div>
    </Wrap>
  )
}
export function Library() {
  return useDesk().route === 'knowledge' ? <Knowledge /> : <Drafts />
}
function KnowledgeForm({ d }) {
  const { setDocs, toast, close } = useDesk(),
    [v, edit] = useState({ title: '', text: '', source: '', detail: '', why: '', ...d })
  function save() {
    const row = {
      ...v,
      id: v.id || uid(),
      version: (v.version || 0) + 1,
      earlier: d.text,
      time: '今天 ' + clock(),
      editedAt: Date.now(),
      source: v.source || '亲手记录',
      state: '待确认',
    }
    setDocs((ds) => [row, ...ds.filter((x) => x.id !== v.id)])
    close()
    toast('已保存，核对后可用作引用')
  }
  return (
    <Drawer
      title={d.id ? '修订知识' : '新建知识'}
      actions={
        <>
          <Btn onClick={close}>取消</Btn>
          <Btn
            variant="primary"
            onClick={save}
            disabled={!v.title.trim() || !v.text.trim() || (!!v.id && !v.why.trim())}
          >
            保存为待确认
          </Btn>
        </>
      }
    >
      <MenuSelect
        label="知识分类"
        value={v.layer}
        set={(l) => edit({ ...v, layer: l })}
        list={layers.map((x) => x[0])}
      />
      {[
        ['title', '标题'],
        ['text', v.layer === '素材库' ? '原句或摘录' : '用自己的话写下来'],
        ['source', '来源'],
        ['detail', '背景、适用范围与限制'],
        ...(v.id ? [['why', '修订原因']] : []),
      ].map(([k, n]) => (
        <Field key={k} label={n}>
          {['text', 'detail'].includes(k) ? (
            <textarea rows={3} value={v[k] || ''} onChange={(e) => edit({ ...v, [k]: e.target.value })} />
          ) : (
            <input value={v[k] || ''} onChange={(e) => edit({ ...v, [k]: e.target.value })} />
          )}
        </Field>
      ))}
    </Drawer>
  )
}
export function LibraryDialog() {
  const {
    modal: { name, data: d },
    docs,
    setDocs,
    close,
    open,
    toast,
    go,
    makeDraft,
    selectDoc,
    drafts,
    setDrafts,
    setActive,
  } = useDesk()
  const state = (s) => {
    setDocs((rs) => rs.map((x) => (x.id === d.id ? { ...x, state: s } : x)))
    close()
    toast('状态已改为「' + s + '」')
  }
  if (name === 'draftGoto')
    return (
      <Drawer title={d.title || '新草稿'}>
        <p className="pre">{d.text}</p>
        <Btn onClick={() => selectDoc(d.id)} variant="primary">
          查看稿件
        </Btn>
      </Drawer>
    )
  if (name === 'source')
    return (
      <Drawer
        title={d.title}
        actions={
          <>
            <Btn variant="plain" onClick={() => open('newKnowledge', d)} icon="Pencil">
              编辑
            </Btn>
            <div className="grow" />
            {d.state === '可引用' ? (
              <>
                <Btn onClick={() => state('已停用')}>停用</Btn>
                <Btn
                  variant="primary"
                  onClick={() =>
                    makeDraft({
                      title: d.title,
                      contextNote: d.text,
                      materials: [d.id],
                      refs: [d.id],
                      photo: d.photo,
                    })
                  }
                >
                  选用并起草
                </Btn>
              </>
            ) : (
              <Btn variant="primary" onClick={() => state(d.state === '已归档' ? '待确认' : '可引用')}>
                {d.state === '已归档' ? '恢复' : '核对并确认'}
              </Btn>
            )}
          </>
        }
      >
        {d.photo != null && <Photo className="detail-pic" id={d.photo} />}
        <div className="meta">
          <Tag tone={tone(d.state)}>{d.state}</Tag>
          {d.source} · 第 {d.version} 版
        </div>
        <blockquote className="source-quote">{d.text}</blockquote>
        <p className="sub">{d.detail}</p>
        <time>{d.time}</time>
        <hr />
        <div className="spread">
          <Btn variant="plain" icon="History" onClick={() => open('revision', d)}>
            修订历史
          </Btn>
          {d.state !== '已归档' && (
            <Btn variant="plain" icon="Archive" onClick={() => state('已归档')}>
              归档
            </Btn>
          )}
        </div>
      </Drawer>
    )
  if (name === 'revision')
    return (
      <Drawer title="修订历史">
        <Tag>
          第 {d.version} 版 · {d.time}
        </Tag>
        <p>{d.text}</p>
        {d.earlier ? (
          <>
            <hr />
            <b>上一版</b>
            <p>{d.earlier}</p>
            <Btn
              variant="soft"
              onClick={() => open('newKnowledge', { ...d, text: d.earlier, why: '基于旧版修订' })}
            >
              以此为基础修订
            </Btn>
          </>
        ) : (
          <p className="sub">这是第一版。修订原因会和后续版本一起保留。</p>
        )}
      </Drawer>
    )
  if (name === 'newKnowledge') return <KnowledgeForm d={d} />
  if (name === 'copy')
    return (
      <Drawer title="复制正文">
        <textarea readOnly onFocus={(e) => e.target.select()} rows={8} value={d.text} />
        <p>选中后按 ⌘ C 或 Ctrl C 复制。</p>
      </Drawer>
    )
  if (name === 'deleteDoc')
    return (
      <Drawer
        title="删除这份示例稿？"
        small
        actions={
          <>
            <Btn onClick={close}>取消</Btn>
            <Btn
              variant="danger"
              onClick={() => {
                setDrafts((list) => list.filter((x) => x.id !== d.id))
                setActive(drafts.find((x) => x.id !== d.id)?.id)
                close()
                toast('已移除这份示例稿')
              }}
            >
              删除示例稿
            </Btn>
          </>
        }
      >
        <p>{d.title}</p>
        <p className="sub">只影响当前演示。刷新可以复原所有示例。</p>
      </Drawer>
    )
  return null
}
