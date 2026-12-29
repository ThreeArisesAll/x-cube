import React, { useState, useMemo, useEffect } from 'react'
import {
  useDesk,
  Wrap,
  Icon,
  Btn,
  IB,
  Check,
  Field,
  Search,
  Tabs,
  MenuSelect,
  Tag,
  Drawer,
  Toggle,
  Hint,
  Empty,
  Photo,
} from './ui.jsx'
import { topics, uid, clock } from './data.js'
function TopicActions({ topic: t, detail = false }) {
  const { fromIdea, bookmarks, toggleBookmark, open, toast, close } = useDesk()
  const inBook = bookmarks.includes(t.id)
  return (
    <div className="topic-actions flex gapwrap">
      <Btn icon="PenLine" variant="primary lg" onClick={() => fromIdea(t)}>
        直接起草
      </Btn>
      <Btn
        variant="saveIdea"
        icon={inBook ? 'BookmarkCheck' : 'BookmarkPlus'}
        aria-pressed={inBook}
        onClick={() => {
          toggleBookmark(t.id)
          if (detail) close()
          toast(inBook ? '已取消收藏，原素材保留' : '已存入创作库')
        }}
      >
        {inBook ? '已存选题' : '存为选题'}
      </Btn>
      {!detail && (
        <Btn
          variant="plain"
          className="basis"
          end="ChevronRight"
          size={16}
          onClick={() => open('pitch', t)}
        >
          参考与依据
        </Btn>
      )}
    </div>
  )
}
function Lead({ t }) {
  const { open, docs } = useDesk()
  return (
    <section className="paper lead" aria-live="polite" aria-label="当前选题">
      {t.photo != null ? (
        <button className="lead-pic" aria-label={'查看素材，' + t.title} onClick={() => open('pitch', t)}>
          <Photo id={t.photo} />
          <span className="photo-meta">
            <Icon name="Images" size={16} />
            {t.refs.length} 份素材
          </span>
        </button>
      ) : (
        <div className="lead-pic no-pic">
          <Icon name="Quote" size={34} />
          <p>{docs.find((x) => x.id === t.refs[0])?.text || t.line}</p>
        </div>
      )}
      <div className="lead-text">
        <h2>{t.title}</h2>
        <p>{t.line}</p>
        <div className="signals">
          <span>
            <Icon name="ChartNoAxesCombined" size={16} />
            {t.authors} 位作者 · {t.count} 条帖子
          </span>
          <span>
            <Icon name="Target" size={16} />
            {t.group}
          </span>
          <span>
            <Icon name="Clock3" size={15} />
            {t.age}
          </span>
        </div>
        <TopicActions topic={t} />
      </div>
    </section>
  )
}
function Today() {
  const { ideas, open, go, docs, makeDraft, options, recent, setRecent, draft, drafts, selectDoc, patch } =
    useDesk()
  const [tab, choose] = useState(options.homeTab || '推荐选题'),
    [goal, setGoal] = useState('全部目标')
  useEffect(() => {
    if (options.homePosition) {
      requestAnimationFrame(() => {
        const main = document.querySelector('main')
        ;(window.innerWidth <= 700 ? main : window).scrollTo(0, options.homePosition)
        patch({ homePosition: 0 })
      })
    }
  }, [])
  const rows = topics
    .map((t) => ideas.find((x) => x.id === t.id) || t)
    .filter((t) => goal === '全部目标' || t.goal === goal)
  const current = rows.find((t) => t.id === recent) || rows[0] || topics[0]
  const active = drafts
    .filter((d) => d.status === '草稿' && d.text.trim())
    .sort((a, b) => (b.editedAt || 0) - (a.editedAt || 0))[0]
  const selectPitch = (id) => {
    setRecent(id)
    if (window.innerWidth <= 700)
      document.querySelector('main')?.scrollTo({
        top: 0,
        behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
      })
  }
  const pick = (g) => {
    setGoal(g)
    setRecent(topics.find((t) => g === '全部目标' || t.goal === g).id)
  }
  const materials = docs
    .filter((x) => x.layer === '素材库' && x.state !== '已停用' && x.state !== '已归档')
    .slice(0, 5)
  return (
    <Wrap
      className="home"
      title="今日选题"
      extra={<span className="heading-date">12 月 19 日 · 周六</span>}
    >
      <div className="home-actions head-tools">
        <Btn variant="mist" to="drafts" icon="Inbox" className="desktop">
          草稿箱
        </Btn>
        <Btn variant="mist" icon="Paperclip" onClick={() => open('material')}>
          添加素材
        </Btn>
        <Btn className="desktop" variant="mist" icon="Plus" onClick={() => makeDraft()}>
          新建草稿
        </Btn>
        <Btn
          className="mobile compact-new"
          variant="lime"
          icon="Plus"
          aria-label="新建草稿"
          onClick={() => makeDraft()}
        >
          写稿
        </Btn>
      </div>
      <div className="home-grid">
        <Lead t={current} key={current.id} />
        <section className="frost pitch-list">
          <div className="spread pitch-heading">
            <Tabs
              list={['推荐选题', '我的素材']}
              kind="line-tabs"
              label="选题或素材"
              value={tab}
              set={(t) => {
                choose(t)
                patch({ homeTab: t })
              }}
            />
            {tab === '推荐选题' ? (
              <MenuSelect
                value={goal}
                list={['全部目标', '收藏', '讨论', '咨询']}
                set={pick}
                label="选择创作目标"
                className="goal"
              />
            ) : (
              <IB label="添加素材" icon="Plus" onClick={() => open('material')} />
            )}
          </div>
          <div className="pitch-list-body">
            {tab === '推荐选题'
              ? rows.map((t, i) => (
                  <button
                    className="pitch"
                    key={t.id}
                    onClick={() => selectPitch(t.id)}
                    aria-pressed={t.id === current.id}
                  >
                    <span className="pitch-index">{String(i + 1).padStart(2, '0')}</span>
                    <span className="pitch-words">
                      <strong>{t.title}</strong>
                      <small>
                        {t.source} · {t.topic}
                      </small>
                    </span>
                    <span className="score">
                      {t.score}
                      <small>分</small>
                    </span>
                  </button>
                ))
              : materials.map((t) => (
                  <button className="pitch ref-row" onClick={() => open('source', t)} key={t.id}>
                    {t.photo !== undefined ? (
                      <Photo id={t.photo} />
                    ) : (
                      <span className="source-icon">
                        <Icon name="FileText" size={21} />
                      </span>
                    )}
                    <span className="pitch-words">
                      <strong>{t.title}</strong>
                      <small className="clip">{t.text}</small>
                    </span>
                    <Icon name="ChevronRight" size={16} />
                  </button>
                ))}
            {rows.length < 3 && tab === '推荐选题' && (
              <button type="button" className="clear filter-clear" onClick={() => pick('全部目标')}>
                显示全部选题 <Icon name="RotateCcw" size={15} />
              </button>
            )}
          </div>
          <div className="spread pitch-bottom">
            <span className="sub">
              {tab === '推荐选题' ? '近 24 小时 · 16:20 北京时间' : '只展示最近的素材'}
            </span>
            <Btn
              variant="plain sm"
              to={tab === '推荐选题' ? 'auto' : 'ideas?kind=materials'}
              onClick={() => {
                if (tab === '我的素材')
                  patch({ homePosition: document.querySelector('main')?.scrollTop || window.scrollY })
              }}
              end="ArrowUpRight"
              size={16}
            >
              {tab === '推荐选题' ? '每日 AI 选题' : '全部素材'}
            </Btn>
          </div>
        </section>
      </div>
      <div className="home-foot on-glass">
        {active ? (
          <button className="resume" onClick={() => selectDoc(active.id)}>
            <Icon name="History" size={19} />
            <span>{active.fresh || active.base !== undefined ? '继续写 · 未存' : '继续改稿'}</span>
            <b className="clip">
              {active.title || active.text.split('\n')[0].slice(0, 30) || '未命名草稿'}
            </b>
            {active.versions.length > 0 && <span className="resume-action">对照上一稿</span>}
            <Icon name="ArrowRight" size={16} />
          </button>
        ) : (
          <Btn variant="plain" icon="PenLine" onClick={() => makeDraft()}>
            写下第一句话
          </Btn>
        )}
        <div className="grow" />
        <div className="quick-links">
          <Btn variant="plain" icon="ListOrdered" to="ranks">
            榜单
          </Btn>
          <Btn variant="plain" icon="Radar" to="radar">
            范式雷达
          </Btn>
          <Btn variant="plain" icon="LibraryBig" to="knowledge">
            知识库
          </Btn>
          <Btn variant="plain" icon="CalendarDays" to="calendar">
            内容计划
          </Btn>
        </div>
      </div>
    </Wrap>
  )
}
function LibraryIdeas() {
  const { ideas, bookmarks, open, docs, fromIdea, options } = useDesk()
  const [tab, set] = useState(location.hash.includes('kind=materials') ? '素材' : '全部'),
    [sort, order] = useState('最近编辑'),
    [query, search] = useState('')
  const entries = [
    ...ideas.map((t) => ({ ...t, kind: t.auto ? 'AI 选题' : '选题' })),
    ...docs
      .filter((d) => d.layer === '素材库' && d.state !== '已归档')
      .map((d) => ({ ...d, kind: '素材', line: d.text, refs: [d.id], angle: d.detail })),
  ]
  useEffect(() => {
    if (options.justAdded && !location.hash.includes('kind=materials')) {
      set('全部')
      search('')
      order('最近编辑')
    }
  }, [options.justAdded])
  const visible = entries.filter(
    (t) =>
      (tab === '全部' ||
        t.kind === tab ||
        (tab === '已收藏' && bookmarks.includes(t.id)) ||
        (tab === '选题' && t.auto)) &&
      [t.title, t.line, t.source, t.angle, t.link]
        .join(' ')
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  )
  if (sort === '最近编辑') visible.sort((a, b) => (b.editedAt || 0) - (a.editedAt || 0))
  if (sort === '评分优先') visible.sort((a, b) => (b.score || 0) - (a.score || 0))
  if (sort === '优先级')
    visible.sort((a, b) => Number(bookmarks.includes(b.id)) - Number(bookmarks.includes(a.id)))
  return (
    <Wrap title="选题与素材" className="library-page">
      <div className="head-tools">
        <Btn to="auto" className="desktop" variant="mist" icon="Clock3">
          每日 AI 选题
        </Btn>
        <Btn variant="mist" icon="Paperclip" onClick={() => open('material')}>
          添加素材
        </Btn>
        <Btn className="desktop" variant="lime" icon="Plus" onClick={() => open('idea')}>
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
      <section className="paper padded stack-lg">
        <div className="lib-filter spread gapwrap">
          <Tabs list={['全部', '选题', '素材', 'AI 选题', '已收藏']} value={tab} set={set} />
          <div className="flex">
            <Search placeholder="搜索选题、笔记或来源" value={query} set={search} />
            <MenuSelect list={['最近编辑', '评分优先', '优先级']} value={sort} set={order} label="排序" />
          </div>
        </div>
        <div className="spread">
          <h2>
            创作库 <small>{visible.length} 条</small>
          </h2>
          <Btn variant="plain sm" end="ArrowRight" to="knowledge">
            个人知识库
          </Btn>
        </div>
        <div className="idea-grid">
          {visible.map((t) => {
            const mat = t.kind === '素材'
            const pending = mat && t.state !== '可引用'
            return (
              <article key={t.id} className="idea-item">
                <button
                  className="idea-cover"
                  onClick={() => open(mat ? 'source' : 'pitch', t)}
                  aria-label={'查看' + t.title}
                >
                  {t.photo != null ? (
                    <Photo id={t.photo} />
                  ) : (
                    <div className="quote-sample">
                      <Icon name={mat ? 'Quote' : 'NotebookPen'} size={20} />
                      <span className="clip3">{t.line}</span>
                    </div>
                  )}
                </button>
                <div className="meta">
                  <Tag>{t.kind}</Tag>
                  {mat ? t.source : t.group}
                  <span className="grow" />
                  {mat && <Tag tone={pending ? 'gold' : 'green'}>{t.state}</Tag>}
                  {t.score && <span className="violet">{t.score} 分</span>}
                </div>
                <button className="idea-title" onClick={() => open(mat ? 'source' : 'pitch', t)}>
                  {t.title}
                </button>
                <p className="sub clip2">{t.line}</p>
                <div className="flex gapwrap">
                  <Btn variant="soft sm" onClick={() => fromIdea(t, mat && !pending)} icon="PenLine">
                    {pending ? '仅作笔记起草' : '带入起草'}
                  </Btn>
                  <Btn variant="plain sm" onClick={() => open(mat ? 'source' : 'pitch', t)}>
                    {pending ? '核对后引用' : mat ? '核对原句' : '查看依据'}
                  </Btn>
                  <IB
                    label="编辑"
                    variant="plain sm"
                    className="right"
                    icon="Pencil"
                    onClick={() => open(mat ? 'material' : 'idea', t)}
                  />
                </div>
              </article>
            )
          })}
        </div>
        {!visible.length && (
          <Empty
            title={tab === 'AI 选题' ? '还没有 AI 选题' : '没有找到匹配内容'}
            desc={
              tab === 'AI 选题'
                ? '选择来源并预览一次筛选，或继续手工记录。'
                : '清除筛选条件，或记下一个新选题。'
            }
          >
            {tab === 'AI 选题' ? (
              <Btn variant="primary" to="auto">
                查看每日选题
              </Btn>
            ) : (
              <Btn
                onClick={() => {
                  set('全部')
                  search('')
                }}
              >
                清除筛选
              </Btn>
            )}
          </Empty>
        )}
      </section>
    </Wrap>
  )
}
const channels = ['热点', '素材', '认知', '读者需求', '复盘']
function Automate() {
  const { options: o, patch, open, go, toast, ideas, setIdeas } = useDesk()
  const [busy, run] = useState(false)
  const valid = o.channels.length && o.audience.trim() && o.profile.trim()
  const simulate = () => {
    run(true)
    const example = 89 >= Number(o.minimum) && o.channels.includes('素材')
    setTimeout(() => {
      run(false)
      const exists = ideas.some((x) => x.auto)
      if (example && !exists)
        setIdeas((list) => [
          {
            ...topics[2],
            id: uid(),
            title: '一张维修单里，谁来付等待的成本？',
            auto: true,
            source: '个人实测',
            score: 89,
          },
          ...list,
        ])
      patch({ aiTopics: example && !exists ? 'saved' : exists ? 'repeat' : 'none' })
      toast('筛选示例已完成，未调用模型')
    }, 750)
  }
  return (
    <Wrap title="每日 AI 选题" back="ideas">
      <div className="head-tools">
        <Btn variant="mist" icon="SlidersHorizontal" onClick={() => open('autoConfig')}>
          设置
        </Btn>
      </div>
      <div className="split-view">
        <section className="paper padded stack-lg">
          <div className="spread">
            <h2>自动选题</h2>
            <Toggle
              checked={o.schedule}
              disabled={!valid}
              onChange={(x) => {
                patch({ schedule: x })
                toast(x ? '示例已启用，未安排真实任务' : '示例已暂停')
              }}
            >
              {o.schedule ? '已开启' : '已关闭'}
            </Toggle>
          </div>
          <div className="run-at">
            <b>{o.time}</b>
            <span>
              每天 · 本机时间
              <br />
              {o.provider} 订阅
            </span>
          </div>
          <div className="flex gapwrap">
            <Tag>至少 {o.minimum} 分</Tag>
            <Tag>最多 {o.max} 条</Tag>
            <Tag>按题匹配</Tag>
          </div>
          <hr />
          <div className="stack-sm">
            <h3>参与筛选的来源</h3>
            <p className="sub">未勾选的来源不参加这一轮。</p>
          </div>
          <div className="check-grid">
            {channels.map((c) => (
              <Check
                key={c}
                checked={o.channels.includes(c)}
                onChange={(x) =>
                  patch({ channels: x ? [...o.channels, c] : o.channels.filter((y) => y !== c) })
                }
              >
                {c}
              </Check>
            ))}
          </div>
          {!valid && <Hint tone="error">至少选择一种来源，并填写账号定位和目标读者。</Hint>}
          <Hint icon="ShieldCheck">
            正式筛选会发送所选来源的摘要、定位、读者、长期选题与去重片段，使用订阅额度。演示不会联网。
          </Hint>
          <div className="flex gapwrap">
            <Btn icon="ListFilter" variant="primary" disabled={!valid || busy} onClick={simulate}>
              {busy ? '正在筛选…' : '模拟立即筛选'}
            </Btn>
            <Btn to="creator" variant="plain" end="ChevronRight">
              创作者档案
            </Btn>
          </div>
        </section>
        <section className="frost padded stack-lg">
          <h2>筛选记录</h2>
          {busy ? (
            <div className="skeleton" role="status" aria-label="正在加载">
              <i />
              <i />
              <i />
            </div>
          ) : o.aiTopics === 'saved' ? (
            <div className="stack">
              <div className="spread">
                <b>今天 · 手动筛选</b>
                <Tag tone="green">已入库</Tag>
              </div>
              <p>一张维修单里，谁来付等待的成本？</p>
              <small>示例评分 89 分 · 待研究</small>
              <Btn variant="primary" to="ideas">
                查看创作库
              </Btn>
            </div>
          ) : o.aiTopics ? (
            <Empty
              title="没有新增选题"
              desc={
                o.aiTopics === 'repeat'
                  ? '示例题目已在创作库，去重后没有新内容。'
                  : '这条示例来自素材，评分 89 分。它不符合当前的来源或最低分条件。'
              }
            >
              <Btn variant="soft" to="ideas">
                查看创作库
              </Btn>
            </Empty>
          ) : (
            <Empty
              icon="CalendarClock"
              title="今天还没开始"
              desc="手动筛选不需要打开每日计划。选题通过后只进入待研究列表。"
            />
          )}
          <hr />
          <h3>评分怎么来？</h3>
          {['定位契合', '读者需求', '实用价值', '新颖度', '依据充分度'].map((n, i) => (
            <div className="spread" key={n}>
              {n}
              <b>{[25, 25, 20, 15, 15][i]}%</b>
            </div>
          ))}
        </section>
      </div>
    </Wrap>
  )
}
export function Discovery() {
  const { route } = useDesk()
  return route === 'today' ? <Today /> : route === 'auto' ? <Automate /> : <LibraryIdeas />
}
function CreateIdea({ mat, d }) {
  const { setIdeas, setDocs, close, toast, go, toggleBookmark, bookmarks, patch } = useDesk()
  const [name, setName] = useState(d.title || ''),
    [line, setLine] = useState(d.text || d.line || ''),
    [note, setNote] = useState(d.detail || d.angle || ''),
    [src, setSrc] = useState(d.source || ''),
    [error, setError] = useState('')
  function save() {
    if (!name.trim() || !line.trim()) {
      setError('标题和内容都需要填写。')
      return
    }
    const id = d.id || uid()
    const row = mat
      ? {
          ...d,
          id,
          title: name,
          text: line,
          detail: note,
          source: src || '手写笔记',
          layer: '素材库',
          state: '待确认',
          version: (d.version || 0) + 1,
          time: '今天 ' + clock(),
        }
      : {
          ...d,
          id,
          title: name,
          line,
          angle: note || line,
          refs: d.refs || [],
          group: d.group || '个人选题',
          source: d.source || '手写',
          age: '刚刚',
          goal: d.goal || '收藏',
        }
    const setter = mat ? setDocs : setIdeas
    const editedAt = Date.now()
    setter((x) => [{ ...row, editedAt }, ...x.filter((a) => a.id !== id)])
    patch({ justAdded: editedAt })
    if (!mat && !bookmarks.includes(id)) toggleBookmark(id)
    go('ideas')
    toast(mat ? '素材已保存，核对后可引用' : '已存入创作库')
  }
  return (
    <Drawer
      title={(d.id ? '编辑' : mat ? '添加' : '新建') + (mat ? '素材' : '选题')}
      actions={
        <>
          <Btn onClick={close}>取消</Btn>
          <Btn variant="primary" onClick={save}>
            保存{mat ? '素材' : '选题'}
          </Btn>
        </>
      }
    >
      <Field label="标题">
        <input
          data-first=""
          maxLength={100}
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={mat ? '一条能帮你找回原话的标题' : '你想回答什么问题？'}
        />
      </Field>
      <Field label={mat ? '原话或笔记' : '选题内容'}>
        <textarea
          rows={4}
          value={line}
          onChange={(e) => setLine(e.target.value)}
          placeholder={mat ? '保留原来的措辞。' : '记录一个具体的场景。'}
        />
      </Field>
      {mat && (
        <Field label="出处">
          <input
            value={src}
            onChange={(e) => setSrc(e.target.value)}
            placeholder="采访对象、日期或来源链接"
          />
        </Field>
      )}
      <Field label={mat ? '背景与限制' : '切入角度'}>
        <textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
      </Field>
      {error && <Hint tone="error">{error}</Hint>}
    </Drawer>
  )
}
function Config() {
  const { options: o, patch, toast, close } = useDesk(),
    [v, edit] = useState(o)
  return (
    <Drawer
      title="自动选题设置"
      actions={
        <Btn
          variant="primary"
          disabled={!v.time || +v.max < 1 || +v.max > 8 || +v.minimum < 1 || +v.minimum > 100}
          onClick={() => {
            patch(v)
            close()
            toast('已更新示例设置')
          }}
        >
          保存设置
        </Btn>
      }
    >
      <Field label="写作服务">
        <MenuSelect
          list={['Codex', 'SuperGrok']}
          value={v.provider}
          set={(x) => edit({ ...v, provider: x })}
        />
      </Field>
      {[
        ['time', '本机时间', 0, 0],
        ['max', '每日上限', 1, 8],
        ['minimum', '最低分', 1, 100],
      ].map(([k, label, min, max]) => (
        <Field key={k} label={label} help={max ? min + ' – ' + max : '运行服务的电脑所在时区'}>
          <input
            type={k === 'time' ? 'time' : 'number'}
            min={min || undefined}
            max={max || undefined}
            value={v[k]}
            onChange={(e) => edit({ ...v, [k]: e.target.value })}
          />
        </Field>
      ))}
    </Drawer>
  )
}
export function IdeasDialog() {
  const {
    modal: { name, data: t },
    open,
    docs,
  } = useDesk()
  if (name === 'material' || name === 'idea') return <CreateIdea mat={name === 'material'} d={t} />
  if (name === 'autoConfig') return <Config />
  if (name !== 'pitch') return null
  return (
    <Drawer title="参考与依据" actions={<TopicActions topic={t} detail />}>
      {t.photo != null && <Photo id={t.photo} className="detail-pic" />}
      <h2>{t.title}</h2>
      <p>{t.angle || t.line}</p>
      {t.score && (
        <Hint icon="Target">
          推荐 {t.score} 分 · {t.authors} 位作者参加讨论，近 24 小时共 {t.count} 条。评分只帮助选题。
        </Hint>
      )}
      {t.refs
        ?.map((id) => docs.find((x) => x.id === id))
        .filter(Boolean)
        .map((d) => (
          <button className="data-link" key={d.id} onClick={() => open('source', d)}>
            <div>
              <strong>{d.title}</strong>
              <p className="sub">{d.text}</p>
            </div>
            <Icon name="ArrowRight" />
          </button>
        ))}
      {t.need && (
        <div className="stack-sm">
          <b>动笔前要核对</b>
          <p>{t.need}</p>
        </div>
      )}
      <Btn variant="plain" to="ranks" end="ArrowUpRight">
        查看同期榜单
      </Btn>
    </Drawer>
  )
}
