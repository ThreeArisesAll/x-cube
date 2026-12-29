import { useEffect, useMemo, useState } from 'react'
import {
  ArrowUpRight,
  Archive,
  ArrowLeft,
  BookOpen,
  Check,
  ChevronRight,
  History,
  Library,
  NotebookPen,
  PencilLine,
  Plus,
  Search,
  Signature,
  ChartColumn,
  type LucideIcon,
} from 'lucide-react'
import { A, clock, message, request, t, useApp, useJob, useQuery } from '../core'
import { imageUrl } from './MediaShelf'
import { Header, Button, Tag } from '../components/ui'
import { Diff } from '../components/Diff'
import { goals } from '../../shared/creator'
import { citationReport } from '../../shared/feedback'
import { dateKey } from '../../shared/types'
import {
  blankKnowledge,
  entryPath,
  knowledgeText,
  layers,
  matchKnowledge,
  ready,
  refOf,
  statuses,
  type KnowledgeItem,
  type Layer,
  type Entry,
  type Status,
  type Trace,
} from '../../shared/knowledge'
import { KnowledgeForm, newEdition, type Edition } from './KnowledgeForm'
import { useKnowledge } from './KnowledgePicker'

const icons: Record<Layer, LucideIcon> = {
  material: BookOpen,
  insight: NotebookPen,
  voice: Signature,
  review: ChartColumn,
}
const hints: Record<Layer, string> = {
  material: '选题、素材和创作记录里的实测会出现在这里。确认前请核对摘录和出处。',
  insight: '起草时的判断和问题会留在这里。确认前可关联实测、原文和反例。',
  voice: '从选用理由和不同稿件里反复出现的手工修改提取。手填写作偏好始终优先。',
  review: '登记原帖并保存复盘，或在创作实验中结案。单篇观察可作为下一次试验的起点。',
}
const links: Record<Layer, [string, string]> = {
  material: ['选题与素材', '/studio?tab=ideas'],
  insight: ['去起草', '/studio?tab=write'],
  voice: ['创作者档案', '/studio?tab=voice'],
  review: ['发布复盘', '/studio?tab=review'],
}
const filters = {
  open: '未归档',
  pending: '待确认',
  active: '可引用',
  check: '需复核',
  paused: '已停用',
  archived: '已归档',
}
function passes(i: KnowledgeItem, key: string) {
  if (key === 'open') return i.status !== 'archived'
  if (key === 'check') return i.status !== 'archived' && !!i.warnings.length
  if (key === 'active') return ready(i)
  return i.status === key
}
function StatusTag({ item }: { item: KnowledgeItem }) {
  return (
    <Tag
      tone={ready(item) ? 'good' : item.status !== 'archived' && item.warnings.length ? 'warn' : 'plain'}
    >
      {t(item.status !== 'archived' && item.warnings.length ? '需复核' : statuses[item.status])}
    </Tag>
  )
}
function Origin({ trace }: { trace: Trace }) {
  return (
    <div className="kb-origin stack-xs">
      <div className="between">
        <b className="small">{t(trace.label)}</b>
        <div className="line small wrap">
          {trace.idea && (
            <A to={'/studio?idea=' + trace.idea} className="link">
              原始选题或素材
            </A>
          )}
          {trace.draft && (
            <A to={'/drafts?draft=' + trace.draft} className="link">
              打开稿件
            </A>
          )}
          {trace.label === '发布复盘' && trace.draft && (
            <A to={'/studio?tab=review&draft=' + trace.draft} className="link">
              查看复盘
            </A>
          )}
          {trace.trial && (
            <A to={'/studio?tab=trials&trial=' + trace.trial} className="link">
              查看实验
            </A>
          )}
        </div>
      </div>
      <p className="pre small muted">{trace.quote}</p>
      {trace.links?.map((url) => (
        <a className="link small kb-url" href={url} target="_blank" rel="noreferrer" key={url}>
          {url}
        </a>
      ))}
      {trace.samples?.map((s) => (
        <div key={s.draft} className="stack-xs">
          <Diff before={s.before} after={s.after} mode="diff" />
          <A className="link small" to={'/drafts?draft=' + s.draft}>
            查看修改稿
          </A>
        </div>
      ))}
    </div>
  )
}
function PastPosts({ id }: { id: string }) {
  const { busy, error, run } = useJob()
  const [rows, save] = useState<{ text: string; at: number; url: string }[]>()
  return (
    <details
      className="kb-section"
      onToggle={(e) => {
        if (e.currentTarget.open && !rows && !busy)
          void run(async () => save(await request('knowledge/' + encodeURIComponent(id) + '/related')))
      }}
    >
      <summary>{t('查找相关旧作')}</summary>
      {busy && <span role="status">{t('加载中…')}</span>}
      {error && <span className="bad">{t(error)}</span>}
      {rows && !rows.length && <p className="muted small">{t('本地暂未找到相关的本人作品。')}</p>}
      {rows?.map((p) => (
        <div key={p.url} className="stack-xs kb-origin">
          <a className="link small" href={p.url} target="_blank" rel="noreferrer">
            {dateKey(p.at)} {clock(p.at)} <ArrowUpRight aria-hidden="true" size={15} />
          </a>
          <p>{p.text}</p>
        </div>
      ))}
    </details>
  )
}
function Previous({
  item,
  version,
  edit,
}: {
  item: KnowledgeItem
  version: number
  edit: (x: Edition) => void
}) {
  const [rows, load] = useState<Entry[]>([])
  const [error, fail] = useState('')
  useEffect(() => {
    let active = true
    request<Entry[]>('knowledge/' + encodeURIComponent(item.id))
      .then((r) => {
        if (active) load(r)
      })
      .catch((e) => {
        if (active) fail(e.message)
      })
    return () => {
      active = false
    }
  }, [item.id, item.version])
  if (error) return <span className="bad">{t(error)}</span>
  if (!rows.length) return <small>{t('加载中…')}</small>
  return (
    <div className="stack-sm">
      {rows.slice(1).map((v) => (
        <details key={v.version} open={v.version === version || undefined} className="inset">
          <summary>
            v{v.version} · {t(statuses[v.status])} · {dateKey(v.updated)} {clock(v.updated)}
          </summary>
          <div className="stack-xs">
            {v.reason && <p>{v.reason}</p>}
            <Diff before={v.body} after={item.body} mode="diff" />
            <p className="pre small muted">{knowledgeText(v)}</p>
            {v.evidence.map((e) => (
              <A className="link small" to={entryPath(e.id) + '&v=' + e.version} key={e.id}>
                {t('依据版本')} · v{e.version}
              </A>
            ))}
            {v.trace && (
              <details>
                <summary>{t('当时的原始依据')}</summary>
                <Origin trace={v.trace} />
              </details>
            )}
            <Button
              size="sm"
              onClick={() => edit({ item, initial: v, reason: message('基于第 {0} 版修订', v.version) })}
            >
              以此版修订
            </Button>
          </div>
        </details>
      ))}
    </div>
  )
}
function Detail({
  item,
  items,
  edit,
  saved,
  back,
  version,
}: {
  item: KnowledgeItem
  items: KnowledgeItem[]
  edit: (x: Edition) => void
  saved: (id: string, state?: Status) => void
  back: () => void
  version: number
}) {
  const { w, toast } = useApp()
  const { busy, run, error } = useJob()
  const referencedHistory = Number.isSafeInteger(version) && version > 0 && version < item.version
  const [past, showPast] = useState(referencedHistory)
  const { works, summaries } = useMemo(() => citationReport(w, item.id, Date.now()), [w, item.id])
  const citations =
    item.layer === 'review' && item.trace?.draft
      ? w.drafts.find((d) => d.id === item.trace?.draft)?.citations
      : undefined
  const evidence = items.filter((i) => i.evidence.some((e) => e.id === item.id))
  const original = item.trace?.sourceId || item.id
  const picture = w.ideas?.find((i) => 'idea:' + i.id === original)?.images[0]
  const source = items.find((i) => i.id === original && i.id.startsWith('idea:'))
  const excerpts =
    source &&
    items.filter(
      (i) =>
        i.status !== 'archived' &&
        i.id !== item.id &&
        (i.id === original || i.trace?.sourceId === original),
    )
  const related = useMemo(
    () =>
      matchKnowledge(items, item.topic || item.title)
        .filter(
          (h) =>
            h.rank &&
            h.item.id !== item.id &&
            (h.item.trace?.sourceId || h.item.id) !== original &&
            !item.evidence.some((e) => e.id === h.item.id) &&
            !h.item.evidence.some((e) => e.id === item.id),
        )
        .slice(0, 4),
    [items, item, original],
  )
  const status = (s: Status) =>
    run(async () => {
      await request('knowledge', {
        id: item.id,
        expected: item.version,
        stamp: item.trace?.stamp,
        status: s,
      })
      toast(s === 'archived' ? '已归档，可在已归档中恢复' : s === 'paused' ? '已停用' : '已移回待确认')
      saved(item.id, s)
    })
  const archived = item.status === 'archived'
  return (
    <section className="box kb-detail" aria-label={t('知识详情')}>
      <div className="stack">
        <div className="between">
          <button type="button" className="link kb-back" onClick={back}>
            <ArrowLeft size={14} />
            {t('返回列表')}
          </button>
          <div className="line wrap small">
            <StatusTag item={item} />
            <span className="muted">
              {t(layers[item.layer])} · {item.version ? 'v' + item.version + ' · ' : ''}
              {dateKey(item.updated)} {clock(item.updated)}
            </span>
          </div>
          {ready(item) && (
            <Button size="sm" onClick={() => edit({ item, initial: item })}>
              <PencilLine />
              {t('编辑')}
            </Button>
          )}
        </div>
        {referencedHistory && (
          <div className="kb-warn stack-xs">
            <b>{message('当时引用的是 v{0}，当前为 v{1}', version, item.version)}</b>
            <span>{t('下方编辑与起草使用当前版本。')}</span>
          </div>
        )}
        {referencedHistory && past && <Previous item={item} version={version} edit={edit} />}
        <h2>{item.title}</h2>
        {item.conflicts?.map((id) => (
          <A className="link" key={id} to={entryPath(id)}>
            {t('对照判断')} · {items.find((i) => i.id === id)?.body}
          </A>
        ))}
        {!!item.warnings.length && (
          <div className="kb-warn stack-xs">
            {item.warnings.map((s) => (
              <p key={s}>{t(s)}</p>
            ))}
            {item.latest && <Origin trace={item.latest} />}
          </div>
        )}
        <div className="line wrap small muted">
          {item.layer === 'material' && <Tag>{t(item.role)}</Tag>}
          {item.topic && item.topic !== item.title && <span>{item.topic}</span>}
          {item.goal && <span>{t(goals[item.goal])}</span>}
          {item.by && <span>{item.by}</span>}
          {item.date && <span>{item.date}</span>}
          {item.until && (
            <span>
              {t('有效至')} {item.until}
            </span>
          )}
        </div>
        {((item.body && item.title !== item.body) || picture) && (
          <div className="kb-fragment">
            {picture && (
              <a href={imageUrl(picture)} target="_blank" rel="noreferrer">
                <img src={imageUrl(picture)} alt={t('来源配图')} />
              </a>
            )}
            {item.body && item.title !== item.body && <p className="kb-body pre">{item.body}</p>}
          </div>
        )}
        {item.question && (
          <div className="stack-xs inset">
            <b className="small muted">{t('未回答的问题')}</b>
            <p className="pre">{item.question}</p>
          </div>
        )}
        {item.scope && (
          <div className="stack-xs">
            <b className="small muted">{t('适用范围')}</b>
            <p className="pre">{item.layer === 'review' ? t(item.scope) : item.scope}</p>
          </div>
        )}
        {item.limits && (
          <div className="stack-xs">
            <b className="small muted">{t('限制与反例')}</b>
            <p className="pre">{item.limits}</p>
          </div>
        )}
        {item.reason && (
          <p className="muted small pre">
            {t('修订原因')} · {item.reason}
          </p>
        )}
        {!!item.links.length && (
          <div className="stack-xs">
            <b className="small muted">{t('来源链接')}</b>
            {item.links.map((url, i) => (
              <a key={url} href={url} target="_blank" rel="noreferrer" className="link small kb-url">
                {i + 1}. {url}
              </a>
            ))}
          </div>
        )}
        {item.trace && (item.trace.quote !== item.body || item.trace.trial) && (
          <details className="kb-section" open={!!item.trace.samples || !!item.trace.trial || undefined}>
            <summary>
              {t('原始依据')} · {t(item.trace.label)}
            </summary>
            <Origin trace={item.trace} />
          </details>
        )}
        {item.trace && !item.trace.trial && item.trace.quote === item.body && (
          <div className="line wrap small">
            {item.trace.idea && (
              <A className="link" to={'/studio?idea=' + item.trace.idea}>
                原始选题或素材
              </A>
            )}
            {item.trace.draft && (
              <A className="link" to={'/drafts?draft=' + item.trace.draft}>
                打开稿件
              </A>
            )}
          </div>
        )}
        {!!item.evidence.length && (
          <div className="stack-xs">
            <b className="small muted">{t('关联素材')}</b>
            {item.evidence.map((e) => (
              <A className="link" key={e.id} to={entryPath(e.id) + '&v=' + e.version}>
                {items.find((i) => i.id === e.id)?.title} · v{e.version}
              </A>
            ))}
          </div>
        )}
        <div className="actions">
          {archived ? (
            <Button busy={busy} onClick={() => status('pending')}>
              恢复到待确认
            </Button>
          ) : (
            <>
              {ready(item) ? (
                <>
                  <A
                    className="btn primary sm"
                    to={'/studio?tab=write' + (item.goal ? '&goal=' + item.goal : '')}
                    state={{ workspace: w.me.id, knowledge: refOf(item) }}
                  >
                    {t('选用并起草')} <ChevronRight size={14} />
                  </A>
                  {item.layer === 'material' && (
                    <Button size="sm" onClick={() => edit(newEdition('insight', item))}>
                      提炼判断
                    </Button>
                  )}
                </>
              ) : (
                <Button tone="primary" size="sm" onClick={() => edit({ item, initial: item })}>
                  <Check />
                  {t(
                    item.warnings.length
                      ? '重新核对'
                      : !item.body && item.question
                        ? '补充判断'
                        : item.status === 'paused'
                          ? '重新启用'
                          : '核对并确认',
                  )}
                </Button>
              )}
              {source && !source.blocked && source.status !== 'archived' && (
                <Button
                  size="sm"
                  onClick={() =>
                    edit({
                      excerpt: source,
                      initial: {
                        ...blankKnowledge('material'),
                        title: source.latest?.title || source.title,
                        topic: source.topic,
                        role: source.role,
                        by: source.by,
                        date: source.date,
                        links: (source.latest || source.trace)?.links || source.links,
                      },
                    })
                  }
                >
                  另存摘录
                </Button>
              )}
              {item.status === 'active' && (
                <Button size="sm" busy={busy} onClick={() => status('paused')}>
                  停用
                </Button>
              )}
              <Button size="sm" busy={busy} onClick={() => status('archived')}>
                <Archive />
                {t('归档')}
              </Button>
            </>
          )}
          {item.version > 1 && (
            <Button size="sm" aria-expanded={past} onClick={() => showPast(!past)}>
              <History />
              {t('修订历史')} · {item.version - 1}
            </Button>
          )}
        </div>
        {error && (
          <span role="alert" className="bad">
            {t(error)}
          </span>
        )}
        {!referencedHistory && past && item.version > 1 && (
          <Previous item={item} version={version} edit={edit} />
        )}
        {!!excerpts?.length && (
          <div className="kb-section stack-xs">
            <b>{t('同源摘录')}</b>
            {excerpts.map((i) => (
              <A className="link small kb-preview" key={i.id} to={entryPath(i.id)}>
                {i.id === original ? t('原始选题或素材') : i.title} · {i.body}
              </A>
            ))}
          </div>
        )}
        {!!citations?.length && (
          <div className="kb-section stack-xs">
            <b>{t('本篇采用的知识')}</b>
            {citations.map((r) => {
              const target = items.find((i) => i.id === r.id)
              return (
                <A key={r.id} className="link small" to={entryPath(r.id) + '&v=' + r.version}>
                  {target ? t(layers[target.layer]) + ' · ' + target.title : t('知识引用')} · v{r.version}
                </A>
              )
            })}
          </div>
        )}
        {!!summaries.length && (
          <div className="kb-section stack-sm">
            <b>{t('引用表现')}</b>
            {summaries.map((s) => (
              <div key={[s.owner, s.version, s.label].join('/')} className="stack-xs inset small">
                <div className="between">
                  <span>
                    v{s.version} · {t(s.label)}
                  </span>
                  <span className="muted">@{s.owner}</span>
                </div>
                <span>
                  {message('已登记 {0} 篇，实测 {1} 篇', s.total, s.measured)} ·{' '}
                  {s.median == null
                    ? t('不足 3 篇，暂不计算中位数')
                    : message('中位数 {0}', Number(s.median.toFixed(2)))}
                </span>
              </div>
            ))}
            <p className="small muted">
              {t('按引用版本、作者和指标分别统计。表现差异还可能受题材、时段等因素影响。')}
            </p>
            <A className="link small" to="/studio?tab=trials&trial=new">
              {t('设计创作实验')}
            </A>
          </div>
        )}
        {!!(works.length + evidence.length) && (
          <div className="kb-section stack-xs">
            <b>{t('引用去向')}</b>
            {evidence.map((e) => (
              <A key={e.id} className="link small" to={entryPath(e.id)}>
                {t(layers[e.layer])} · {e.title}
              </A>
            ))}
            {works.map(({ draft: d, version, reading }) => {
              return (
                <div className="between small" key={d.id}>
                  <A className="link" to={'/drafts?draft=' + d.id}>
                    {d.brief?.topic || d.text.slice(0, 60)} · v{version}
                  </A>
                  {reading ? (
                    <div className="line wrap">
                      <span className="muted">
                        {reading.value == null
                          ? t('暂无可比读数')
                          : t(reading.label) + ' ' + Number(reading.value.toFixed(2))}
                      </span>
                      <A className="link" to={'/studio?tab=review&draft=' + d.id}>
                        查看复盘
                      </A>
                    </div>
                  ) : (
                    <span>{t(d.status)}</span>
                  )}
                </div>
              )
            })}
          </div>
        )}
        <PastPosts id={item.id} />
        {!!related.length && (
          <div className="kb-section stack-xs">
            <b>{t('相关知识')}</b>
            {related.map(({ item: r }) => (
              <A className="link small" key={r.id} to={entryPath(r.id)}>
                {t(layers[r.layer])} · {r.title}
              </A>
            ))}
          </div>
        )}
      </div>
    </section>
  )
}

export function Knowledge() {
  const { items, error, reload, loading } = useKnowledge()
  const [params, patch] = useQuery()
  const [search, query] = useState('')
  const [edition, edit] = useState<Edition>()
  const [limit, more] = useState(50)
  const [filter, setFilter] = useState('open')
  const id = params.get('entry')
  const focus = items?.find((i) => i.id === id)
  const raw = params.get('layer') || ''
  const layer = focus?.layer || (Object.hasOwn(layers, raw) ? (raw as Layer) : 'material')
  const [label, to] = links[layer]
  const needle = search.toLowerCase().trim()
  const rows = (items || []).filter(
    (i) =>
      i.layer === layer &&
      (i.id === id ||
        (passes(i, filter) &&
          (!needle ||
            [i.title, i.body, i.topic, i.scope, i.limits, i.question, i.by, i.trace?.quote, ...i.links]
              .join(' ')
              .toLowerCase()
              .includes(needle)))),
  )
  const item = id ? focus : rows[0]
  const select = (layer: Layer, key?: string) => {
    patch({ layer, entry: key, v: null }, true)
    more(50)
  }
  const saved = (key: string, state?: Status) => {
    const current = items?.find((i) => i.id === key)
    setFilter(state === 'archived' ? 'archived' : 'open')
    query('')
    select(edition?.initial.layer || current?.layer || layer, key)
    edit(undefined)
    reload()
  }
  const review = (items || []).filter((i) => i.status !== 'archived' && i.warnings.length)
  return (
    <div className="stack kb">
      <Header
        title="个人知识库"
        side={
          <>
            <A className="btn" to={to} aria-label={t(label)}>
              <Library />
              <span>{t(label)}</span>
            </A>
            <Button tone="primary" onClick={() => edit(newEdition(layer))}>
              <Plus />
              {t('新建知识')}
            </Button>
          </>
        }
      />
      <div className="kb-rail" role="group" aria-label={t('知识分类')}>
        {(Object.keys(layers) as Layer[]).map((k) => {
          const Icon = icons[k]
          const visible = (items || []).filter((i) => i.layer === k && i.status !== 'archived')
          return (
            <button
              type="button"
              key={k}
              aria-pressed={layer === k}
              onClick={() => {
                query('')
                setFilter('open')
                select(k)
              }}
            >
              <Icon size={17} />
              <span>{t(layers[k])}</span>
              <small>{visible.length}</small>
            </button>
          )
        })}
      </div>
      {error && (
        <div className="between bad inset">
          <span>{t(error)}</span>
          <Button size="sm" onClick={reload}>
            重新加载
          </Button>
        </div>
      )}
      {!items && !error && (
        <p className="inset" role="status">
          {t('加载中…')}
        </p>
      )}
      {items && (
        <>
          {!!review.length && (
            <details className="kb-warn">
              <summary>{message('有 {0} 条知识需要复核', review.length)}</summary>
              <div className="stack-xs">
                {review.map((i) => (
                  <button
                    type="button"
                    className="link"
                    key={i.id}
                    onClick={() => {
                      query('')
                      setFilter('check')
                      select(i.layer, i.id)
                    }}
                  >
                    {i.title} · {t(i.warnings[0])}
                  </button>
                ))}
              </div>
            </details>
          )}
          {id && !focus && !loading && !error && (
            <span className="warn inset">{t('这条知识暂不可用，请核对原记录。')}</span>
          )}
          <div className="kb-layout" data-detail={!!focus} data-empty={!item}>
            <section className="box kb-index">
              <p className="kb-hint muted">{t(hints[layer])}</p>
              <div className="kb-tools">
                <label className="knowledge-search grow">
                  <Search size={15} />
                  <input
                    type="search"
                    value={search}
                    aria-label={t('搜索当前分类')}
                    placeholder={t('搜索当前分类')}
                    onChange={(e) => {
                      query(e.target.value)
                      if (id) select(layer)
                    }}
                  />
                </label>
                <select
                  aria-label={t('按状态筛选')}
                  value={filter}
                  onChange={(e) => {
                    setFilter(e.target.value)
                    select(layer)
                  }}
                >
                  {Object.entries(filters).map(([k, v]) => (
                    <option key={k} value={k}>
                      {t(v)}
                    </option>
                  ))}
                </select>
              </div>
              {!rows.length && (
                <div className="empty">
                  <Library />
                  <b>{t('暂无符合条件的知识')}</b>
                  <A className="link" to={to}>
                    {label}
                  </A>
                </div>
              )}
              {rows.slice(0, limit).map((i) => (
                <button
                  key={i.id}
                  type="button"
                  className="kb-row"
                  aria-current={item?.id === i.id ? 'true' : undefined}
                  onClick={() => select(layer, i.id)}
                >
                  <span className="between small muted">
                    <span>{i.trace ? t(i.trace.label) : t('手动添加')}</span>
                    <StatusTag item={i} />
                  </span>
                  <b>{i.title}</b>
                  {i.body !== i.title && (
                    <span className="kb-preview muted small">{i.body || i.question}</span>
                  )}
                </button>
              ))}
              {rows.length > limit && (
                <Button className="full" onClick={() => more(limit + 50)}>
                  加载更多
                </Button>
              )}
            </section>
            {item && (
              <Detail
                key={item.id + ':' + item.version + ':' + params.get('v')}
                item={item}
                items={items}
                edit={edit}
                saved={saved}
                back={() => select(layer)}
                version={Number(params.get('v'))}
              />
            )}
          </div>
        </>
      )}
      {edition && (
        <KnowledgeForm edition={edition} items={items || []} close={() => edit(undefined)} done={saved} />
      )}
    </div>
  )
}
