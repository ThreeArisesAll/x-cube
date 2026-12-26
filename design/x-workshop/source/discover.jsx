import React, { useState } from 'react'
import {
  Bookmark,
  BookmarkCheck,
  ArrowUpRight,
  ArrowRight,
  ArrowDown,
  Plus,
  PenLine,
  SlidersHorizontal,
  Search,
  LibraryBig,
  ChevronRight,
  Feather,
  Mic,
  Scissors,
} from 'lucide-react'
import {
  languageOf,
  useX,
  t,
  Btn,
  Go,
  Row,
  Panel,
  Tag,
  Field,
  Find,
  Empty,
  Tabs,
  Modal,
  cap,
  ranking,
  id,
  fmt,
} from './core'
const goals = ['收藏|Saves', '讨论|Discussion', '咨询|Leads']
const ideaSet = [
  [
    '把那张错单放在演示的第一页',
    '读者想知道错了怎么办。用十张实测账单，示范人该在哪一步介入。',
    '现场实测 · 店主访谈',
  ],
  ['小店需要多少自动化？', '写一个你主动拿掉的功能，邀请读者说说自己还在手写什么。', '读者原话 · 公开讨论'],
  ['一张报价单，到底谁来签？', '把供应商、承包方与店主的核对步骤画在同一页。', '工程笔记 · 手写单'],
]
export const makeIdea = (title, body, from, extra = {}) => ({
  id: id(),
  title,
  body,
  from,
  kind: 'idea',
  stage: 0,
  ...extra,
})
export function PickIdea({ goal = 0 }) {
  const { open, db, patch, notify, start, go } = useX(),
    v = ideaSet[goal],
    existing = db.items.find((i) => i.title === v[0])
  const save = () => {
    const i = makeIdea(...v)
    patch({ items: [i, ...db.items] })
    notify(t('已存入创作库|Saved to library'))
  }
  if (db.empty)
    return (
      <Empty
        title="还没有跨作者的公开样本|No cross-author samples"
        desc="先记下一条自己的发现，也可以导入公开数据。|Start with a note or import public data."
      >
        <Btn tone="primary" onClick={() => open('form', 'idea')}>
          {t('新建选题|New idea')}
        </Btn>
        <Go to="data" />
      </Empty>
    )
  return (
    <div className="featured">
      <div className="stack tight">
        <h2 className="display" lang="zh-CN">
          {v[0]}
        </h2>
        <p lang="zh-CN">{v[1]}</p>
        <small lang="zh-CN">{v[2]}</small>
        <Row>
          {existing ? (
            <Btn tone="primary" icon={Feather} onClick={() => start(existing)}>
              {t('带入起草|Write')}
            </Btn>
          ) : (
            <Btn tone="primary" icon={Bookmark} onClick={save}>
              {t('收藏选题|Save idea')}
            </Btn>
          )}
          <Btn
            tone="link"
            onClick={() => {
              open('rationale', goal)
            }}
          >
            {t('为什么推荐|Why this idea')}
            <ChevronRight />
          </Btn>
        </Row>
      </div>
    </div>
  )
}
function Ideas() {
  const { db, open, route, start } = useX(),
    [g, set] = useState(0),
    [filter, show] = useState(0),
    [q, search] = useState(''),
    [sort, order] = useState('new')
  const rows = db.items.filter(
    (i) =>
      (!filter || i.kind === ['', 'idea', 'source'][filter]) &&
      (i.title + i.body + i.from).toLowerCase().includes(q.toLowerCase()),
  )
  if (sort === 'due') rows.sort((a, b) => (a.due || 'z').localeCompare(b.due || 'z'))
  if (sort === 'priority') rows.sort((a, b) => (b.priority || 0) - (a.priority || 0))
  return (
    <>
      <Panel className="stack">
        <Row spread>
          <Row>
            <Btn icon={Plus} tone="primary" onClick={() => open('form', 'source')}>
              {t('添加素材|Add source')}
            </Btn>
            <Btn icon={PenLine} onClick={() => open('form', 'idea')}>
              {t('新建选题|New idea')}
            </Btn>
          </Row>
          <Go to={route === 'ideas' ? 'library' : 'ideas'} icon={LibraryBig} />
        </Row>
        {route === 'ideas' && (
          <>
            <Row spread className="line-top">
              <h2>{t('今日选题|Today’s ideas')}</h2>
              <Tabs items={goals} value={g} set={set} />
            </Row>
            <PickIdea goal={g} />
          </>
        )}
      </Panel>
      <Panel className="stack">
        <Row spread>
          <h2>
            {t('创作库|Library')} <small>{db.items.length}</small>
          </h2>
          <Find label="搜索笔记或来源|Search notes or sources" value={q} set={search} />
        </Row>
        <Row spread>
          <Tabs items={['全部|All', '选题|Ideas', '素材|Sources']} value={filter} set={show} />
          <select
            className="auto"
            aria-label={t('排序|Sort')}
            value={sort}
            onChange={(e) => order(e.target.value)}
          >
            <option value="new">{t('最近编辑|Latest')}</option>
            <option value="priority">{t('优先级|Priority')}</option>
            <option value="due">{t('计划时间|Scheduled')}</option>
          </select>
        </Row>
        <div className="list">
          {rows.map((i) => (
            <article key={i.id} className="library-row">
              <Tag tone={i.kind === 'idea' ? '' : 'warm'}>
                {t(i.kind === 'idea' ? '选题|Idea' : '素材|Source')}
              </Tag>
              <div className="stack mini">
                <button className="text-link" onClick={() => open('item', i)}>
                  <h3 lang={languageOf(i.title)}>{i.title}</h3>
                </button>
                <p>{cap(i.body, 112)}</p>
                <small>
                  {i.from} {i.priority > 0 && t('· 高优先级|· Priority')}
                </small>
              </div>
              <Row>
                <Btn tone="ghost" icon={PenLine} label="编辑|Edit" onClick={() => open('form', i)} />
                {i.kind === 'source' && (
                  <Btn tone="ghost" onClick={() => open('extract', i)}>
                    {t('提炼选题|Extract')}
                  </Btn>
                )}
                <Btn tone="subtle" onClick={() => start(i)}>
                  {t('带入起草|Write')}
                  <ArrowRight />
                </Btn>
              </Row>
            </article>
          ))}
          {!rows.length && (
            <Empty
              title={db.items.length ? undefined : '先记下一句原话|Start with a quote'}
              desc={
                db.items.length ? undefined : '笔记、实测与来源一起保留。|Keep notes and sources together.'
              }
            >
              <Btn
                onClick={() => {
                  if (db.items.length) {
                    search('')
                    show(0)
                  } else open('form', 'source')
                }}
              >
                {t(db.items.length ? '清除筛选|Clear filters' : '添加素材|Add source')}
              </Btn>
            </Empty>
          )}
        </div>
      </Panel>
    </>
  )
}
const ranges = [
  '本地增强榜|Local index',
  '跟踪池与热搜|Tracked & trending',
  '千赞对照|1K likes',
  'AI 赛道|AI',
  '扩展库|Extended',
]
function scopeName(db) {
  const o = db.ranking || {}
  return [
    o.kind === 4 ? '12/25' : t(times[o.window ?? 2]),
    t(ranges[o.scope ?? 0]),
    t(o.stage ? '极速飙升|Rising' : ['曝光|Views', '收藏|Saves', '回复|Replies'][(o.metric ?? 3) - 3]),
  ].join(' · ')
}
export function Star({ i }) {
  const { db, patch, notify } = useX(),
    selected = db.items.find((v) => v.rank === i),
    a = ranking[i]
  function press() {
    if (selected) {
      patch({ items: db.items.map((v) => (v === selected ? { ...v, rank: null, rankOrigin: i } : v)) })
      notify(t('已取消收藏，保留创作库记录|Unstarred. Library entry retained.'))
    } else {
      const old = db.items.find((v) => v.rankOrigin === i)
      patch({
        items: [
          old
            ? { ...old, rank: i }
            : makeIdea(a[0], a[6], a[2] + ' · ' + scopeName(db), { rank: i, quote: a[0] }),
          ...db.items.filter((v) => v !== old),
        ],
      })
      notify(t('已收藏到选题与素材|Saved to ideas'))
    }
  }
  return (
    <Btn
      tone="ghost"
      className="star"
      aria-pressed={!!selected}
      icon={selected ? BookmarkCheck : Bookmark}
      onClick={press}
      label={selected ? '取消收藏|Unstar' : '收藏选题|Save idea'}
    />
  )
}
const sections = [
  '推文榜|Posts',
  '账号榜|Accounts',
  '长文榜|Articles',
  '风控与收益|Signals',
  '历史榜|Archive',
]
const times = ['1 小时|1 hour', '6 小时|6 hours', '24 小时|24 hours', '7 天|7 days']
const stages = ['全网热帖|Top posts', '极速飙升|Rising']
function Rank() {
  const { route, open, db, index, go } = useX()
  const [opt, set] = useState(
    db.ranking || { kind: 0, metric: 3, window: 2, stage: 0, scope: 0, q: '', signal: 0 },
  )
  const { kind, metric, window: w, stage, q, scope, signal } = opt
  const { patch } = useX()
  function change(f) {
    set({ ...opt, ...f })
    patch({ ranking: { ...opt, ...f } })
  }
  const score = stage === 1 && kind === 0 ? 8 : metric

  const rows = ranking
    .map((r, i) => [...r, [210, 670, 840, 560, 179, 440, 510, 211][i], i])
    .filter(
      (r, i) =>
        !db.empty &&
        r.join(' ').toLowerCase().includes(q.toLowerCase()) &&
        (scope !== 3 || r[7] === 'AI') &&
        (scope !== 2 || [0, 1, 2, 3, 5].includes(i)) &&
        (scope !== 1 || i < 6) &&
        (kind !== 2 || [1, 3, 4].includes(i)) &&
        (kind === 4 || w === 3 || i < [2, 4, 7][w]),
    )
    .sort((a, b) => b[score] - a[score])
  const to = (i) => {
    index(i)
    go('breakdown')
  }
  return (
    <Panel className="stack ranking-panel">
      {route !== 'playbook' && (
        <Row spread>
          <select
            value={kind}
            aria-label={t('榜单类别|Board')}
            className="board-select auto"
            onChange={(e) => change({ kind: +e.target.value, stage: 0 })}
          >
            {sections.map((s, i) => (
              <option key={s} value={i}>
                {t(s)}
              </option>
            ))}
          </select>
          <Tabs value={kind} set={(kind) => change({ kind, stage: 0 })} items={sections} />
          <small>{t('示例 · 12/26 10:30 北京时间|Sample · Dec 26 10:30 CST')}</small>
        </Row>
      )}
      {kind === 3 ? (
        <>
          <Tabs
            value={signal}
            set={(signal) => change({ signal })}
            items={[
              '冻结监测|Suspension',
              '掉蓝标监测|Verification',
              '疑似停分成|Monetization',
              '收益晒单|Earnings',
            ]}
          />
          <Empty
            title="暂无可复核的样本|No verifiable samples"
            desc="仅展示公开线索，无法判定账号实际状态。|Public signals cannot prove account status."
          >
            <Go to="health" tone="subtle" />
          </Empty>
        </>
      ) : (
        <>
          <Row spread>
            {kind === 0 ? (
              <Tabs items={stages} value={stage} set={(stage) => change({ stage })} />
            ) : (
              <h2>{kind === 4 ? t('12 月 25 日 · 定格榜|Dec 25 · Snapshot') : t(sections[kind])}</h2>
            )}
            {kind !== 4 && <Tabs items={times} value={w} set={(window) => change({ window })} />}
          </Row>
          <Row className="rank-filters">
            <Find value={q} set={(q) => change({ q })} label="搜索话题、作者|Search topic or author" />
            <select
              className="auto"
              value={scope}
              aria-label={t('样本范围|Scope')}
              onChange={(e) => change({ scope: +e.target.value })}
            >
              {ranges.map((v, i) => (
                <option key={v} value={i}>
                  {t(v)}
                </option>
              ))}
            </select>
            <Btn
              tone="ghost"
              label="样本口径|Coverage"
              icon={SlidersHorizontal}
              onClick={() => open('coverage')}
            >
              <span>{t('样本口径|Coverage')}</span>
            </Btn>
          </Row>
          <div className="ranks">
            <div className="rank-row rank-head">
              <small>#</small>
              <small>{t(kind === 1 ? '作者与代表作|Author and post' : '作品与作者|Work and author')}</small>
              {[stage ? '增量|Gain' : '曝光|Views', '收藏|Saves', '回复|Replies'].map((v, i) => (
                <Btn
                  key={i}
                  tone="ghost"
                  aria-pressed={score === 3 + i || (i === 0 && stage === 1)}
                  onClick={() => change({ metric: 3 + i, stage: i ? 0 : stage })}
                >
                  {t(v)}
                  {(score === 3 + i || (i === 0 && stage === 1)) && <ArrowDown />}
                </Btn>
              ))}
              <span />
            </div>
            {rows.map((a, j) => (
              <article className="rank-row" key={a[9]}>
                <b className="rank-no">{String(j + 1).padStart(2, '0')}</b>
                <button
                  className="rank-copy"
                  lang="zh-CN"
                  onClick={() => (kind === 1 ? open('author', a[9]) : to(a[9]))}
                >
                  <h3>{kind === 1 ? a[1] + '  ' + a[2] : a[0]}</h3>
                  <small>{kind === 1 ? a[0] : a[1] + '  ' + a[2] + '  ·  ' + a[7]}</small>
                </button>
                {[stage ? 8 : 3, 4, 5].map((m, i) => (
                  <span className={'num ' + (score === m ? 'emphasis' : '')} key={m}>
                    <small>
                      {t([stage ? '增量|Gain' : '曝光|Views', '收藏|Saves', '回复|Replies'][i])}
                    </small>
                    {fmt(a[m])}
                  </span>
                ))}
                <Row className="rank-actions">
                  <Star i={a[9]} />
                  <Btn tone="link" onClick={() => to(a[9])}>
                    {t('拆解|Analyze')}
                    <ChevronRight />
                  </Btn>
                </Row>
              </article>
            ))}
            {!rows.length && (
              <Empty
                title="这个范围内没有作品|No posts in range"
                desc="调整窗口或导入公开样本。|Adjust time or import samples."
              >
                <Go to="data" tone="subtle" />
                <Btn onClick={() => change({ q: '', scope: 0, window: 3 })}>{t('重置筛选|Reset')}</Btn>
              </Empty>
            )}
          </div>
          <small>
            {t(
              '演示窗口筛选样本，读数为示例快照。排名不代表 X 全站。|Sample window with illustrative readings. Not platform-wide.',
            )}
          </small>
        </>
      )}
    </Panel>
  )
}
const formulas = [
  ['现场提问', '一句原话', '现场细节', '你的回答', [0, 2, 6]],
  ['反过来做', '惯常做法', '相反选择', '实际代价', [4, 2, 5]],
  ['小样本实测', '限定场景', '可核数字', '适用范围', [1, 3, 5]],
  ['删掉一步', '多余环节', '删改经过', '验证结果', [5, 7, 6]],
]
function Radar() {
  const { db, open, index, go } = useX(),
    [selection, choose] = useState(0),
    [mode, set] = useState(0),
    [period, change] = useState(1)
  const a = formulas[selection]
  return (
    <>
      <Panel className="stack">
        <Row spread>
          <Tabs
            value={mode}
            set={set}
            items={['本周公式|Patterns', '四个榜|Breakdowns', '热门话题|Topics', '写法证据|Evidence']}
          />
          <Tabs value={period} set={change} items={['24 小时|24 hours', '7 天|7 days']} />
        </Row>
        <small>
          {t(
            '跨作者公开样本 · 截至 12 月 26 日 10:30 · 示例|Public examples across authors · Dec 26 10:30',
          )}
        </small>
      </Panel>
      {db.empty ? (
        <Panel>
          <Empty
            title="尚无趋势样本|No patterns yet"
            desc="有公开样本后可比较不同作者的写法。|Import posts to compare approaches."
          >
            <Go to="data" />
          </Empty>
        </Panel>
      ) : (
        <div className="pair">
          <Panel className="stack">
            <h2>
              {t(['本周公式|Patterns', '写作维度|Dimensions', '话题|Topics', '证据分组|Groups'][mode])}
            </h2>
            <div className="pattern-list">
              {formulas.map((f, i) => (
                <Btn key={i} tone="ghost" aria-pressed={selection === i} onClick={() => choose(i)}>
                  <span>
                    {
                      [
                        f[0],
                        t(['开头|Opening', '结构|Structure', '形式|Format', '选题|Topic'][i]),
                        ['AI 落地', '门店经营', '现场采访', '内容创作'][i],
                        f[0],
                      ][mode]
                    }
                  </span>
                  <span>{(period ? [38, 31, 26, 19] : [9, 7, 6, 4])[i]}</span>
                  <ChevronRight />
                </Btn>
              ))}
            </div>
            <small>{t('按参与作者数统计|Distinct authors')}</small>
          </Panel>
          <Panel className="stack">
            <Row spread>
              <h2 className="display" lang="zh-CN">
                {a[0]}
              </h2>
              <Tag>{t('样本写法|Observed pattern')}</Tag>
            </Row>
            <div className="steps" lang="zh-CN">
              {a.slice(1, 4).map((v, i) => (
                <React.Fragment key={i}>
                  {i > 0 && <ArrowRight />}
                  <span>{v}</span>
                </React.Fragment>
              ))}
            </div>
            <p>
              {t(
                '从自己的经历填入这三个位置。下方原帖只供核对，不复制作者措辞。|Use your own experience. Examples are for checking, not copying.',
              )}
            </p>
            <Row spread>
              <h3>{t('代表原帖|Examples')}</h3>
              <Btn
                tone="primary"
                icon={Plus}
                onClick={() =>
                  open('form', makeIdea(a[0], a.slice(1, 4).join(' → '), '范式雷达 · ' + a[0]))
                }
              >
                {t('用此写法建题|Create idea')}
              </Btn>
            </Row>
            <div className="list">
              {a[4].map((i) => (
                <button
                  className="recent-row"
                  key={i}
                  onClick={() => {
                    index(i)
                    go('breakdown')
                  }}
                >
                  <span lang="zh-CN">{ranking[i][0]}</span>
                  <small>{ranking[i][1]}</small>
                  <ArrowUpRight />
                </button>
              ))}
            </div>
          </Panel>
        </div>
      )}
    </>
  )
}
function Breakdown() {
  const { pick, open, db, start } = useX(),
    a = ranking[pick],
    saved = db.items.find((i) => i.rank === pick)
  return (
    <div className="cols">
      <Panel className="stack">
        <Row spread>
          <Go to="rank" tone="link">
            {t('返回榜单|Back to rankings')}
          </Go>
          <Star i={pick} />
        </Row>
        <button className="row text-link" onClick={() => open('author', pick)}>
          <span className="avatar">{a[1][0]}</span>
          {a[1]} <small lang={languageOf(a[2])}>{a[2]}</small>
          <ArrowUpRight />
        </button>
        <h2 className="display" lang="zh-CN">
          {a[0]}
        </h2>
        <Row>
          {[3, 4, 5].map((i) => (
            <Tag key={i}>
              {t(['曝光|Views', '收藏|Saves', '回复|Replies'][i - 3])} {fmt(a[i])}
            </Tag>
          ))}
        </Row>
        <h3 className="line-top">{t('这条为什么值得读|Why it’s worth reading')}</h3>
        <p className="prose" lang={languageOf(a[6])}>
          {a[6]}
        </p>
        <small>{scopeName(db)}</small>
        <details>
          <summary>{t('为什么排在这 · 入榜依据与历史名次|Rank evidence and history')}</summary>
          <p>
            {t('按已收录的中文原创和引用帖排序。示例曝光|Sampled original posts and quotes. Views')}{' '}
            {fmt(a[3])} · {t('12 月 26 日 10:30，上一时点未观测。|Dec 26 10:30. No previous observation.')}
          </p>
        </details>
        <details>
          <summary>{t('核对原帖|Verify source')}</summary>
          <p>
            {t(
              '此处为合成示例。正式版按帖子编号打开对应 X 原帖。|Synthetic sample. Live product links to the post by ID.',
            )}
          </p>
        </details>
      </Panel>
      <aside className="tray stack">
        <h2>{t('换成自己的角度|Your own angle')}</h2>
        <p>
          {t(
            '读者会问你哪一个细节？写下你亲手试过的部分。|What detail would readers ask about? Add what you personally tried.',
          )}
        </p>
        <Btn
          tone="primary"
          onClick={() =>
            saved
              ? start(saved)
              : open('form', makeIdea('', a[6], a[2] + ' · ' + scopeName(db), { quote: a[0], rank: pick }))
          }
        >
          {t(saved ? '带入起草|Write' : '从原帖建选题|Create from post')}
        </Btn>
        <Go to="radar" tone="subtle" />
      </aside>
    </div>
  )
}
export function Discover() {
  const { route } = useX()
  return route === 'radar' ? (
    <Radar />
  ) : route === 'breakdown' ? (
    <Breakdown />
  ) : ['rank', 'playbook'].includes(route) ? (
    <Rank />
  ) : (
    <Ideas />
  )
}

export function DiscoveryDialogs() {
  const {
    modal: { type: k, value: v },
    open,
    db,
    patch,
    pop,
    start,
    notify,
    go,
  } = useX()
  const [draft, edit] = useState(() =>
    k === 'form' ? (typeof v === 'string' ? { ...makeIdea('', '', ''), kind: v } : v) : {},
  )
  const [speaker, select] = useState(''),
    [quote, take] = useState(''),
    [err, error] = useState('')
  const change = (key, val) => edit((d) => ({ ...d, [key]: val }))
  const save = (extract) => {
    const d = { ...draft, title: draft.title.trim(), from: draft.from || t('手动录入|Manual entry') }
    patch({ items: [d, ...db.items.filter((i) => i.id !== d.id)] })
    if (extract) open('extract', d)
    else {
      pop()
      notify(t('已保存到创作库|Saved to library'))
      if (!['library', 'ideas', 'plan', 'calendar'].includes(location.hash.slice(1))) go('library')
    }
  }
  const source = draft.kind === 'source',
    valid = draft.title?.trim() && (!source || draft.body.trim())
  if (k === 'form')
    return (
      <Modal title={source ? '添加或编辑素材|Edit source' : '选题详情|Idea details'}>
        <Field
          title="标题|Title"
          value={draft.title}
          maxLength={180}
          onChange={(e) => change('title', e.target.value)}
          placeholder={t('一句话概括|In one sentence')}
        />
        {draft.quote && <blockquote className="notice">{draft.quote}</blockquote>}
        <Field
          title={source ? '素材与笔记|Note or transcript' : '切入角度与个人实测|Angle and evidence'}
          hint={source ? fmt(draft.body.length) + ' / 30,000' : ''}
        >
          <textarea
            rows={4}
            maxLength={30000}
            value={draft.body}
            onChange={(e) => change('body', e.target.value)}
          />
        </Field>
        <Field
          title="出处或来源链接|Source or link"
          value={draft.from}
          onChange={(e) => change('from', e.target.value)}
        />
        {source ? (
          <details>
            <summary>{t('追加文本、录音转写与配图|Files, transcription and images')}</summary>
            <Field title="导入 UTF-8 文字|Import UTF-8 text">
              <input
                type="file"
                accept=".md,.txt,.vtt,.srt"
                onChange={async (e) => {
                  const f = e.target.files?.[0]
                  if (!f) return
                  const data = (draft.body + '\n' + (await f.text())).trim()
                  if (data.length > 30000)
                    return error(t('超过 30,000 字，未追加。|Over 30,000 characters. File not added.'))
                  change('body', data)
                  error('')
                }}
              />
            </Field>
            <small>
              {t(
                '录音、本地转写和附件在正式工作区处理，原型不请求麦克风权限。|Recording, transcription and attachments require the live workspace. No microphone access here.',
              )}
            </small>
            <Row>
              <Btn disabled icon={Mic}>
                {t('录音|Record')}
              </Btn>
              <Btn disabled>{t('添加图片|Add image')}</Btn>
            </Row>
          </details>
        ) : (
          <label className="check">
            <input
              type="checkbox"
              checked={!!draft.priority}
              onChange={(e) => change('priority', +e.target.checked)}
            />
            {t('高优先级|High priority')}
          </label>
        )}
        {err && (
          <p role="alert" className="error">
            {err}
          </p>
        )}
        <Row>
          <Btn tone="primary" disabled={!valid} onClick={() => save(false)}>
            {t('保存到创作库|Save to library')}
          </Btn>
          {source && (
            <Btn disabled={!valid} onClick={() => save(true)}>
              {t('保存并提炼选题|Save and extract')}
            </Btn>
          )}
        </Row>
      </Modal>
    )
  if (k === 'extract') {
    const lines = v.body.split('\n').filter(Boolean),
      getName = (s) => s.match(/^([^：:]{1,14})[：:]/)?.[1],
      names = [...new Set(lines.map(getName).filter(Boolean))]
    const actual = lines
      .filter((s) => speaker === 'all' || getName(s) === speaker)
      .map((s) => (speaker === 'all' ? s : s.replace(/^[^：:]+[：:]/, '').trim()))
      .filter(Boolean)
    return (
      <Modal title="从原话提选题|Extract a quote">
        <h3 lang={languageOf(v.title)}>{v.title}</h3>
        <Field title="哪些是你的原话？|Which words are yours?">
          <select
            value={speaker}
            onChange={(e) => {
              select(e.target.value)
              take('')
            }}
          >
            <option value="">{t('请选择归属|Choose a speaker')}</option>
            <option value="all">{t('我确认全文都是我的原话|All words are mine')}</option>
            {names.map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        </Field>
        <Btn icon={Scissors} disabled={!speaker || !actual.length} onClick={() => take(actual[0])}>
          {t('本地摘句|Extract locally')}
        </Btn>
        {quote && (
          <>
            <Field title="核对原文|Verify exact text">
              <select value={quote} onChange={(e) => take(e.target.value)}>
                {actual.map((s, i) => (
                  <option key={i} value={s}>
                    {cap(s, 45)}
                  </option>
                ))}
              </select>
            </Field>
            <p lang={languageOf(quote)}>{quote}</p>
            <Btn
              tone="primary"
              disabled={db.items.some((i) => i.origin === v.id && i.quote === quote)}
              onClick={() =>
                open('form', makeIdea(cap(quote, 48), '', v.title, { quote, origin: v.id, speaker }))
              }
            >
              {t('从这句建题|Use quote')}
            </Btn>
          </>
        )}
      </Modal>
    )
  }
  if (k === 'item')
    return (
      <Modal title={v.kind === 'idea' ? '选题详情|Idea' : '素材原文|Source'}>
        <h3 lang={languageOf(v.title)}>{v.title}</h3>
        <small>{v.from}</small>
        {v.quote && (
          <blockquote className="notice" lang={languageOf(v.quote)}>
            {v.quote}
          </blockquote>
        )}
        <p className="prose" lang={languageOf(v.body)}>
          {v.body}
        </p>
        {v.origin && !db.items.find((z) => z.id === v.origin)?.body.includes(v.quote) && (
          <p className="warning">
            {t('原素材已变动，保留的是当时摘录。|Source changed. Original quote retained.')}
          </p>
        )}
        <Row>
          <Btn icon={Feather} tone="primary" onClick={() => start(v)}>
            {t('带入起草|Write')}
          </Btn>
          <Btn onClick={() => open('form', v)}>{t('编辑|Edit')}</Btn>
          {v.kind === 'source' && <Btn onClick={() => open('extract', v)}>{t('提炼选题|Extract')}</Btn>}
        </Row>
      </Modal>
    )
  if (k === 'rationale')
    return (
      <Modal title="为什么推荐|Why this idea">
        <h3>{ideaSet[v][0]}</h3>
        <p>{ideaSet[v][1]}</p>
        <p>
          {t(
            '推荐看最近与之前两个 24 小时，至少两位作者。综合读者匹配、时效、个人素材与角度空间。示例未实际计算分值。|Two consecutive 24-hour windows, at least two authors, plus audience fit, recency, sources and room for an angle. Scores are not computed here.',
          )}
        </p>
        <Go to="profile" tone="subtle" />
      </Modal>
    )
  if (k === 'coverage')
    return (
      <Modal title="入榜依据|Coverage">
        <strong>{scopeName(db)}</strong>
        <p>
          {t(
            '示例时间固定在北京时间 12 月 26 日 10:30。默认范围为近 24 小时收录的中文原创和引用。热度按所选指标排序，飙升看增量。|Demo snapshot at Dec 26 10:30 CST. Chinese originals and quotes for the last 24 hours. Rising uses change in views.',
          )}
        </p>
        <p>
          {t(
            '公开作者池、检索与本地索引覆盖不完整。历史榜在定格后保留当时读数。|Tracked authors, search and the local index are partial. Archived snapshots keep historical readings.',
          )}
        </p>
        <Go to="data" tone="primary" />
      </Modal>
    )
  if (k === 'author')
    return (
      <Modal title="账号详情|Author">
        <h2>
          {ranking[v][1]} {ranking[v][2]}
        </h2>
        <p lang={languageOf(ranking[v][0])}>{ranking[v][0]}</p>
        <Btn
          tone="primary"
          onClick={() => {
            patch({ watch: db.watch.includes(v) ? db.watch.filter((x) => x !== v) : [...db.watch, v] })
            pop()
            go('watch')
          }}
        >
          {t(db.watch.includes(v) ? '移出观察名单|Remove from watchlist' : '加入观察名单|Watch author')}
        </Btn>
      </Modal>
    )
  return null
}
