import { useDeferredValue, useEffect, useMemo, useState } from 'react'
import { ArrowUpRight, BookOpen, ExternalLink, Search, X } from 'lucide-react'
import type { Goal } from '../../shared/creator'
import {
  entryPath,
  citedEntries,
  knowledgeContext,
  knowledgeText,
  layers,
  matchKnowledge,
  maxContext,
  maxSelections,
  ready,
  recommendations,
  refOf,
  type Entry,
  type KnowledgeItem,
  type Reference,
} from '../../shared/knowledge'
import { Diff } from '../components/Diff'
import { A, message, request, t, useApp } from '../core'
import { Button, Tag } from '../components/ui'
import './knowledge.css'

export function useKnowledge(enabled = true) {
  const { w } = useApp()
  const [list, setList] = useState<{ owner: string; version: number; items: KnowledgeItem[] }>()
  const [error, fail] = useState('')
  const [version, refresh] = useState(0)
  useEffect(() => {
    if (!enabled) return
    const sync = () => refresh((n) => n + 1)
    window.addEventListener('focus', sync)
    return () => window.removeEventListener('focus', sync)
  }, [enabled])
  useEffect(() => {
    if (!enabled) return
    let ignore = false
    fail('')
    request<KnowledgeItem[]>('knowledge')
      .then((items) => {
        if (!ignore) setList({ owner: w.me.id, version, items })
      })
      .catch((e) => {
        if (!ignore) fail(e.message)
      })
    return () => {
      ignore = true
    }
  }, [w.me.id, version, enabled])
  const items = list?.owner === w.me.id ? list.items : undefined
  return {
    items,
    error,
    loading: enabled && version !== list?.version && !error,
    reload: () => refresh((n) => n + 1),
  }
}

function PreviousQuote({
  reference,
  item,
  choose,
}: {
  reference: Reference
  item?: KnowledgeItem
  choose?: () => void
}) {
  const [old, set] = useState<Entry>()
  const [error, fail] = useState('')
  useEffect(() => {
    let alive = true
    request<Entry[]>('knowledge/' + encodeURIComponent(reference.id))
      .then((history) => {
        if (alive) set(history.find((v) => v.version === reference.version))
      })
      .catch((e) => {
        if (alive) fail(e.message)
      })
    return () => {
      alive = false
    }
  }, [reference.id, reference.version])
  return (
    <div className="stack-xs mt">
      {error && <small className="bad">{t(error)}</small>}
      {old && (
        <>
          <details>
            <summary>
              {t('保存时引用的原文')} · v{reference.version}
            </summary>
            <p className="inset pre">{knowledgeText(old)}</p>
          </details>
          {item && item.version !== old.version && (
            <details>
              <summary>
                {t('核对最新改动')} · v{item.version}
              </summary>
              <Diff before={knowledgeText(old)} after={knowledgeText(item)} mode="diff" />
              {choose && (
                <Button size="sm" onClick={choose}>
                  {t('引用新版')} · v{item.version}
                </Button>
              )}
            </details>
          )}
        </>
      )}
      <A className="link" to={entryPath(reference.id) + '&v=' + reference.version} target="_blank">
        {t('查看依据')} <ArrowUpRight aria-hidden="true" size={15} />
      </A>
    </div>
  )
}

export function KnowledgePicker({
  items,
  error,
  reload,
  chosen,
  change,
  query,
  goal,
  ideaId,
  expanded = false,
}: ReturnType<typeof useKnowledge> & {
  chosen: Reference[]
  change: (rows: Reference[]) => void
  query: string
  goal: Goal
  ideaId?: string
  expanded?: boolean
}) {
  const [search, set] = useState('')
  const [all, browse] = useState(false)
  const [limit, more] = useState(30)
  const { w, toast } = useApp()
  const auto = w.ideas?.find((i) => i.id === ideaId)?.auto
  const term = useDeferredValue(search.trim())
  const topic = useDeferredValue(query)
  const options = useMemo(() => {
    if (!items) return []
    if (!all && !term)
      return recommendations(
        items,
        topic,
        goal,
        ideaId,
        chosen,
        auto?.origins.flatMap((o) => o.knowledge || []),
      )
    return matchKnowledge(items, term, goal).filter((h) => !term || h.rank > 0)
  }, [items, all, topic, term, goal, ideaId, chosen, auto])
  const relevant = items?.filter((i) => ready(i) && (!i.goal || i.goal === goal)) || []
  const pending = useMemo(
    () =>
      items && (topic.trim() || ideaId) && !all && !term
        ? matchKnowledge(items, topic, goal, ideaId, true)
            .filter((h) => h.rank > 0)
            .slice(0, 3)
        : [],
    [items, topic, goal, ideaId, all, term],
  )
  const resolved = citedEntries(relevant, chosen, goal)
  const selected = resolved.flatMap((r) => r.item || [])
  const context = knowledgeContext(selected)
  const available = options.filter((o) => !chosen.some((c) => c.id === o.item.id))
  function toggle(item: KnowledgeItem) {
    if (chosen.some((r) => r.id === item.id)) return change(chosen.filter((r) => r.id !== item.id))
    if (chosen.length >= maxSelections) return toast(message('最多选用 {0} 条知识', maxSelections))
    if (knowledgeContext([...selected, item]).length > maxContext)
      return toast('所选知识内容过长，请减少条目或精简摘录')
    change([...chosen, refOf(item)])
  }
  return (
    <details className="knowledge-picker" open={expanded || !!chosen.length || undefined}>
      <summary>
        <span className="line wrap">
          <BookOpen size={16} />
          {t('本次引用')}
          <span className="muted small">
            {chosen.length
              ? message('已选 {0} 条', chosen.length)
              : available.length
                ? message('推荐 {0} 条', available.length)
                : pending.length
                  ? message('相关待确认 {0} 条', pending.length)
                  : t('从个人知识库选取')}
          </span>
        </span>
      </summary>
      <div className="stack-sm">
        <div className="between">
          <span className="muted small">{t('仅勾选的知识会带入这次起草。手写保存只记录引用。')}</span>
          <A className="link small" to="/studio?tab=knowledge" target="_blank" rel="noreferrer">
            管理知识库
          </A>
        </div>
        {error && (
          <div className="between bad">
            <span>{error}</span>
            <Button size="sm" onClick={reload}>
              重新加载
            </Button>
          </div>
        )}
        {!items && !error && <span role="status">{t('加载中…')}</span>}
        {items && (
          <>
            {!!pending.length && (
              <div className="stack-xs">
                <b className="small">{t('核对后才可引用')}</b>
                {pending.map(({ item }) => (
                  <A
                    className="link small"
                    to={entryPath(item.id)}
                    key={item.id}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {t(layers[item.layer])} · {item.title} <ArrowUpRight aria-hidden="true" size={15} />
                  </A>
                ))}
              </div>
            )}
            {chosen.length > 0 && (
              <div className="stack-xs">
                {resolved
                  .filter((r) => !r.item)
                  .map(({ ref: r }) => (
                    <div className="knowledge-choice" key={r.id}>
                      <div className="grow warn">
                        <b>
                          {items.find((i) => i.id === r.id)?.title} · v{r.version}
                        </b>
                        <p>{t('该条目已变化或与目标不符，请核对原文。')}</p>
                        <PreviousQuote
                          reference={r}
                          item={items.find((i) => i.id === r.id)}
                          choose={
                            relevant.some((i) => i.id === r.id)
                              ? () => {
                                  const fresh = relevant.find((i) => i.id === r.id)!
                                  if (knowledgeContext([...selected, fresh]).length > maxContext)
                                    return toast('所选知识内容过长，请减少条目或精简摘录')
                                  change(chosen.map((c) => (c.id === r.id ? refOf(fresh) : c)))
                                }
                              : undefined
                          }
                        />
                      </div>
                      <button
                        className="icon"
                        type="button"
                        aria-label={t('移除引用') + ' ' + (items.find((i) => i.id === r.id)?.title || '')}
                        onClick={() => change(chosen.filter((c) => c.id !== r.id))}
                      >
                        <X size={15} />
                      </button>
                    </div>
                  ))}
                <div className="between small">
                  <details className="grow">
                    <summary className="link">
                      {t('预览将发送的知识')} · {context.length} / {maxContext}
                    </summary>
                    <p className="pre">{context}</p>
                  </details>
                  <button type="button" className="link" onClick={() => change([])}>
                    {t('清空选择')}
                  </button>
                </div>
              </div>
            )}
            {!!relevant.length && (
              <div className="line">
                <label className="knowledge-search grow">
                  <Search size={15} />
                  <input
                    type="search"
                    placeholder={t('搜索可用知识')}
                    aria-label={t('搜索可用知识')}
                    value={search}
                    onChange={(e) => set(e.target.value)}
                  />
                </label>
                <Button
                  size="sm"
                  onClick={() => {
                    browse(!all)
                    set('')
                  }}
                >
                  {all ? t('仅看推荐') : t('浏览全部')}
                </Button>
              </div>
            )}
            {[
              ...selected.map((item) => ({ item, reason: '', picked: true })),
              ...available.slice(0, limit).map((h) => ({ ...h, picked: false })),
            ].map(({ item, reason, picked }) => (
              <div key={item.id} className={'knowledge-choice' + (picked ? ' picked' : '')}>
                <label className="kb-check">
                  <input
                    type="checkbox"
                    checked={picked}
                    aria-label={t('引用') + ' ' + item.title}
                    onChange={() => toggle(item)}
                  />
                </label>
                <details className="grow">
                  <summary>
                    <Tag>{t(layers[item.layer])}</Tag> <b>{item.title}</b>
                    {picked && <small> · v{item.version}</small>}
                    {reason && <small className="muted"> · {t(reason)}</small>}
                  </summary>
                  <p className="pre small">{knowledgeText(item)}</p>
                  <A className="link small" target="_blank" rel="noreferrer" to={entryPath(item.id)}>
                    {t('查看依据')} <ExternalLink size={12} />
                  </A>
                </details>
              </div>
            ))}
            {available.length > limit && (
              <Button size="sm" onClick={() => more(limit + 30)}>
                加载更多
              </Button>
            )}
            {!available.length && !pending.length && (!chosen.length || term) && (
              <p className="muted small">
                {t(
                  !relevant.length
                    ? '还没有符合目标的已确认知识。先去知识库核对素材或观点。'
                    : '暂时没有匹配的条目。可以换个关键词或浏览全部。',
                )}
              </p>
            )}
          </>
        )}
      </div>
    </details>
  )
}
