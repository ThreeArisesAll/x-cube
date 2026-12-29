import { useRef, useState } from 'react'
import {
  ArrowRight,
  ArrowUpRight,
  BookmarkCheck,
  BookmarkPlus,
  CalendarDays,
  ChartNoAxesCombined,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Compass,
  History,
  Images,
  Inbox,
  Library,
  ListOrdered,
  NotebookPen,
  Paperclip,
  PenLine,
  Plus,
  Radar,
  Target,
} from 'lucide-react'
import type { Idea, Suggestion } from '../../shared/ideas'
import { ideaChannels } from '../../shared/autoIdeas'
import { goalFor, goals, type Goal } from '../../shared/creator'
import { HOUR, dateKey } from '../../shared/types'
import { A, clock, dateName, message, relative, t, useApp, useQuery } from '../core'
import { Button, Header } from '../components/ui'
import { useUnfinished } from '../editorState'
import { draftName } from './draftLinks'
import { IdeaForm } from './IdeaForm'
import { candidate, IdeaDetails, ideaLink, startPick, SuggestionDetails } from './IdeaDetails'
import { imageUrl } from './MediaShelf'
import './discover.css'

type Story = {
  key: string
  title: string
  angle: string
  channel: string
  caption: string
  excerpt: string
  at: number
  photo?: string
  score?: number
  item?: Idea
  pick?: Suggestion
  material?: Idea
}
function excerpt(text: string) {
  const value = text.trim()
  const line = value.match(/^.{10,48}?[。！？”?！!…](?:[”’」])?/u)?.[0] || value.split('\n')[0]
  return line.length >= 10 && line.length < value.length ? line : value
}
function story(item: Idea): Story {
  const channel = item.auto
    ? [...new Set(item.auto.origins.map((o) => t(ideaChannels[o.kind])))].join(' · ')
    : t(item.kind)
  const text = item.angle || item.reason
  const quote = [item.notes, item.reason, item.auto?.reader, item.topic].find(
    (v) => v && v !== item.title && v !== text,
  )
  const lead = quote ? excerpt(quote) : ''
  const angle = text || (quote === item.notes ? item.notes.trim().slice(lead.length).trim() : item.notes)
  return {
    key: item.id,
    item,
    channel: channel || t(item.kind),
    photo: item.images[0],
    title: item.title,
    angle: angle !== item.title ? angle : '',
    caption:
      quote === item.notes
        ? t('素材与笔记')
        : quote === item.reason
          ? t('选题理由')
          : quote === item.auto?.reader
            ? t('目标读者')
            : t('话题'),
    excerpt: lead,
    at: item.updated,
    score: item.auto?.score,
  }
}
function suggestion(s: Suggestion, items: Idea[]): Story {
  const material = items.find((i) => i.id === s.materialId)
  return {
    key: 'pick:' + s.topic,
    pick: s,
    material,
    channel: t(s.rising ? '升温' : '公开讨论'),
    photo: material?.images[0],
    title: s.topic,
    angle: s.angle,
    caption: s.signal ? t('参考帖中的问题') : s.sources.length ? '@' + s.sources[0].handle : t('参考帖'),
    excerpt: excerpt(s.signal || s.highlight || s.sources[0]?.text || ''),
    at: s.latest,
    score: s.score,
  }
}

function Cover({ row, show }: { row: Story; show: () => void }) {
  const { w } = useApp()
  const [failed, fail] = useState(false)
  const photos = (row.item || row.material)?.images || []
  const quote = row.excerpt
  if ((!row.photo || failed) && !quote)
    return (
      <button className="lead-pic empty-cover" aria-label={t('参考与依据')} onClick={show}>
        <span className="photo-meta">
          {row.channel}
          <ChevronRight size={15} />
        </span>
      </button>
    )
  if (!row.photo || failed)
    return (
      <button className="lead-pic no-pic" onClick={show} aria-label={t('参考与依据')}>
        <span className="line">
          <NotebookPen size={19} />
          {quote ? row.caption : row.channel}
        </span>
        <p className="clamp">{quote || row.title}</p>
      </button>
    )
  return (
    <button className="lead-pic" onClick={show} aria-label={t('查看素材')}>
      <img
        className="photo"
        src={imageUrl(row.photo)}
        alt={w.media?.find((m) => m.id === row.photo)?.name || t('配图')}
        onError={() => fail(true)}
      />
      <span className="photo-meta">
        <Images size={16} />
        {message('{0} 张配图', photos.length)}
      </span>
    </button>
  )
}

function Lead({
  row,
  goal,
  show,
  edit,
}: {
  row: Story
  goal: Goal
  show: () => void
  edit: (form: Partial<Idea>) => void
}) {
  const { item, pick, material } = row
  const start = item ? { to: ideaLink(item) } : startPick(pick!, goal)
  const saved = item?.kind === '选题'
  return (
    <article className="lead porcelain" aria-live="polite">
      <Cover row={row} show={show} />
      <div className="lead-text">
        <h2 className="clamp" title={row.title}>
          {row.title}
        </h2>
        {row.angle && <p className="clamp">{row.angle}</p>}
        <div className="lead-signals">
          {pick ? (
            <span>
              <ChartNoAxesCombined size={16} />
              {pick.authors} {t('位作者')} · {pick.count} {t('条帖子')}
            </span>
          ) : (
            <span>
              <NotebookPen size={16} />
              {item?.auto ? 'AI · ' : ''}
              {row.channel}
            </span>
          )}
          <span>
            <Target size={15} />
            {item?.topic && item.topic !== row.title ? (
              <span className="ellipsis">{item.topic}</span>
            ) : (
              t(goals[item?.goal || goal])
            )}
          </span>
          <span>
            <Clock3 size={15} />
            {relative(row.at)}
          </span>
        </div>
        <div className="line wrap topic-actions">
          <A className="btn primary big" {...start}>
            <PenLine />
            {t('直接起草')}
          </A>
          <Button
            className="saveIdea"
            tone={saved ? 'light' : ''}
            onClick={() => {
              if (saved) return show()
              if (pick) return edit(candidate(pick, goal, material))
              if (item)
                edit({
                  kind: '选题',
                  title: item.title,
                  topic: item.topic,
                  angle: item.angle,
                  reason: item.reason,
                  notes: item.notes,
                  images: item.images,
                  links: item.links,
                  goal: item.goal,
                })
            }}
          >
            {saved ? <BookmarkCheck /> : <BookmarkPlus />}
            {t(saved ? '已存选题' : '存为选题')}
          </Button>
          <Button tone="ghost" className="basis" onClick={show}>
            {t('参考与依据')}
            <ChevronRight />
          </Button>
        </div>
      </div>
    </article>
  )
}

const shortcuts = [
  ['榜单', '/rankings', ListOrdered],
  ['范式雷达', '/radar', Radar],
  ['知识库', '/studio?tab=knowledge', Library],
  ['内容计划', '/studio?tab=board', CalendarDays],
] as const
export function Today() {
  const { w } = useApp()
  const [q, patch] = useQuery()
  const [initial, open] = useState<Partial<Idea>>()
  const [detail, show] = useState<Story>()
  const [selected, choose] = useState('')
  const [batch, turn] = useState(0)
  const lead = useRef<HTMLDivElement>(null)
  const goal = goalFor(q.get('goal') || w.prefs.goal)
  const filter = q.get('goal')
  const items = w.ideas || []
  const onShelf = q.get('view') === 'materials'
  const unused = items.filter(
    (i) =>
      i.kind === '选题' && (!filter || i.goal === goal) && !w.drafts.some((d) => d.brief?.ideaId === i.id),
  )
  const recent = unused
    .filter((i) => Date.now() - i.updated < 24 * HOUR || (i.due && dateKey(i.due) === dateKey(Date.now())))
    .sort((a, b) => (b.auto?.score || 0) - (a.auto?.score || 0) || b.updated - a.updated)
  const personal = unused.filter((i) => !recent.includes(i)).sort((a, b) => b.updated - a.updated)
  const picks = (w.suggestions || []).map((s) => suggestion(s, items))
  const materials = items
    .filter((i) => i.kind === '素材')
    .sort((a, b) => b.updated - a.updated)
    .map(story)
  const stories = onShelf ? materials : [...recent.map(story), ...picks, ...personal.map(story)]
  const pages = Math.ceil(stories.length / 5)
  const page = Math.min(batch, Math.max(0, pages - 1))
  const displayed = stories.slice(page * 5, page * 5 + 5)
  const current = displayed.find((s) => s.key === selected) || displayed[0]
  function change(n: number) {
    turn(n)
    choose('')
  }
  const [latest] = useUnfinished()
  const draft = w.drafts.filter((d) => d.status === '草稿').sort((a, b) => b.updated - a.updated)[0]
  const stale = Date.now() - w.dataAt > 3 * HOUR
  const edit = (data: Partial<Idea>) => {
    show(undefined)
    open(data)
  }
  function toggle(materials: boolean) {
    patch({ tab: 'today', view: materials ? 'materials' : null }, true)
    change(0)
  }
  function select(row: Story) {
    choose(row.key)
    if (window.matchMedia('(max-width:700px)').matches) {
      lead.current?.scrollIntoView({
        block: 'start',
        behavior: window.matchMedia('(prefers-reduced-motion:reduce)').matches ? 'instant' : 'smooth',
      })
      lead.current?.focus({ preventScroll: true })
    }
  }
  return (
    <div className="home">
      <Header
        title="今日选题"
        sub={
          <span className="stamp">{dateName(Date.now()).replace(/(\d+)月(\d+)日/, '$1 月 $2 日 · ')}</span>
        }
        side={
          <>
            <A className="btn" aria-label={t('草稿箱')} to="/drafts">
              <Inbox />
              <span>{t('草稿箱')}</span>
            </A>
            <Button aria-label={t('添加素材')} onClick={() => open({ kind: '素材' })}>
              <Paperclip />
              <span>{t('添加素材')}</span>
            </Button>
            <A className="btn" to="/studio?tab=write&start=blank">
              <Plus />
              {t('新建草稿')}
            </A>
          </>
        }
      />
      <div className="home-grid" ref={lead} tabIndex={-1}>
        {current ? (
          <Lead key={current.key} row={current} show={() => show(current)} goal={goal} edit={edit} />
        ) : (
          <article className="lead porcelain">
            <div className="lead-pic no-pic empty-cover" role="img" aria-label={t('X 工坊')} />
            <div className="lead-text">
              <h2>
                {t(
                  filter && !onShelf
                    ? '这个目标下还没有选题'
                    : onShelf
                      ? '记下第一份素材'
                      : '今天想写点什么？',
                )}
              </h2>
              <p>
                {t(
                  onShelf
                    ? '把原话、照片或链接放在一起。'
                    : materials.length
                      ? '素材库里还有值得展开的记录。'
                      : '从一条观察、一段对话，或一个还没想明白的问题写起。',
                )}
              </p>
              <div className="actions topic-actions">
                {filter && !onShelf ? (
                  <Button tone="primary" onClick={() => patch({ goal: null })}>
                    清除筛选
                  </Button>
                ) : !onShelf && materials.length ? (
                  <Button tone="primary" onClick={() => toggle(true)}>
                    我的素材
                  </Button>
                ) : (
                  <Button tone="primary" onClick={() => open({ kind: onShelf ? '素材' : '选题' })}>
                    <Plus />
                    {t(onShelf ? '添加素材' : '新建选题')}
                  </Button>
                )}
                <A className="btn light" to="/studio?tab=write">
                  <PenLine />
                  {t('直接起草')}
                </A>
              </div>
            </div>
          </article>
        )}
        <section className="pitch-list frost">
          <div className="pitch-heading line">
            <div className="tabs line-tabs line grow">
              <button aria-pressed={!onShelf} onClick={() => toggle(false)}>
                {t('推荐选题')}
              </button>
              <button aria-pressed={onShelf} onClick={() => toggle(true)}>
                {t('我的素材')}
              </button>
            </div>
            {onShelf ? (
              <A className="link small" to="/studio?tab=ideas&kind=materials">
                {t('全部素材')} <ArrowUpRight aria-hidden="true" size={15} />
              </A>
            ) : (
              <label className="goal">
                <select
                  value={filter || ''}
                  aria-label={t('创作目标')}
                  onChange={(e) => {
                    change(0)
                    patch({ tab: 'today', goal: e.target.value })
                  }}
                >
                  <option value="">{t('全部目标')}</option>
                  {Object.entries(goals).map(([key, name]) => (
                    <option key={key} value={key}>
                      {t(name)}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>
          <div className="pitch-list-body">
            {displayed.map((row, i) => (
              <button
                key={row.key}
                className="pitch"
                aria-pressed={current.key === row.key}
                onClick={() => select(row)}
              >
                <span className="pitch-index">{String(page * 5 + i + 1).padStart(2, '0')}</span>
                <span className="pitch-words left">
                  <strong className="clamp" title={row.title}>
                    {row.title}
                  </strong>
                  <small className="ellipsis muted">
                    {[
                      row.item?.auto ? 'AI' : '',
                      row.channel,
                      row.item?.topic !== row.title ? row.item?.topic : '',
                      row.pick ? t(row.pick.need) : '',
                      onShelf ? relative(row.at) : '',
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </small>
                </span>
                {row.score !== undefined ? (
                  <span className="pitch-score">
                    {row.score}
                    <small>{t('分')}</small>
                  </span>
                ) : (
                  <ChevronRight size={16} className="muted" />
                )}
              </button>
            ))}
            {!stories.length && (
              <div className="shelf-guide">
                <h2>{t(onShelf ? '收集素材' : '寻找选题')}</h2>
                {onShelf ? (
                  <button onClick={() => open({ kind: '素材' })}>
                    <Paperclip />
                    {t('添加素材')}
                    <ChevronRight />
                  </button>
                ) : (
                  <A to="/rankings">
                    <ListOrdered />
                    {t('从榜单找一条参考帖')}
                    <ChevronRight />
                  </A>
                )}
                <A to="/radar">
                  <Radar />
                  {t('看看正在升温的话题')}
                  <ChevronRight />
                </A>
                <A to="/studio?tab=ideas">
                  <Compass />
                  {t('打开选题与素材')}
                  <ChevronRight />
                </A>
                <A to="/settings#data">
                  <Library />
                  {t('更新或导入数据')}
                  <ChevronRight />
                </A>
              </div>
            )}
          </div>
          <div className="pitch-bottom between">
            {pages > 1 && (
              <div className="line flip">
                <button aria-label={t('上一页')} disabled={!page} onClick={() => change(page - 1)}>
                  <ChevronLeft size={16} />
                </button>
                <span>
                  {page + 1} / {pages}
                </span>
                <button
                  aria-label={t('下一页')}
                  disabled={page === pages - 1}
                  onClick={() => change(page + 1)}
                >
                  <ChevronRight size={16} />
                </button>
              </div>
            )}
            {onShelf ? (
              <span className="muted">{message('共 {0} 份素材', materials.length)}</span>
            ) : picks.length ? (
              <A className={stale ? 'warn' : 'muted'} to="/settings#collection">
                {stale ? t('历史数据') + ' · ' + dateKey(w.dataAt) : t('近 24 小时')} · {clock(w.dataAt)}{' '}
                {t('北京时间')}
              </A>
            ) : (
              <A className="muted" to="/studio?tab=ideas">
                {t('查看创作库')} · {items.length}
              </A>
            )}
            <A className="link line gap4 auto-link" to="/studio?tab=ideas#auto">
              <b>{t('每日 AI 选题')}</b>
              <ArrowUpRight size={15} />
            </A>
          </div>
        </section>
      </div>
      <footer className="home-foot">
        {latest ? (
          <A className="resume" to={latest.to} state={latest.state}>
            <History size={18} />
            <span>{t('继续上次写作')}</span>
            <b className="ellipsis">{latest.text}</b>
            <ArrowRight size={16} />
          </A>
        ) : draft ? (
          <A className="resume" to={'/drafts?draft=' + draft.id + '&edit=1'}>
            <History size={18} />
            <span>{t('继续改稿')}</span>
            <b className="ellipsis">{draftName(draft)}</b>
            <span className="resume-action">{t(draft.versions?.length ? '对照上一稿' : '继续写')}</span>
            <ArrowRight size={16} />
          </A>
        ) : (
          <A className="resume" to="/studio?tab=write">
            <History size={18} />
            {t('回到写作台')}
            <ArrowRight size={16} />
          </A>
        )}
        <div className="grow" />
        <nav className="quick-links" aria-label={t('常用功能')}>
          {shortcuts.map(([label, to, Icon]) => (
            <A className="btn" key={to} to={to}>
              <Icon />
              {t(label)}
            </A>
          ))}
        </nav>
      </footer>
      {initial && <IdeaForm initial={initial} close={() => open(undefined)} />}
      {detail?.item && <IdeaDetails item={detail.item} close={() => show(undefined)} edit={edit} />}
      {detail?.pick && (
        <SuggestionDetails pick={detail.pick} goal={goal} close={() => show(undefined)} edit={edit} />
      )}
    </div>
  )
}
