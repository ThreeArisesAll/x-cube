import { useState } from 'react'
import { Check, ChevronRight } from 'lucide-react'
import { A, message, request, t, useApp, useJob } from '../core'
import { Button, Modal, Segments } from '../components/ui'
import { goals, type Goal } from '../../shared/creator'
import {
  blankKnowledge,
  entryPath,
  excerptLines,
  layers,
  maxSelections,
  needsRevisionReason,
  ready,
  refOf,
  roles,
  type Entry,
  type Layer,
  type KnowledgeInput,
  type KnowledgeItem,
} from '../../shared/knowledge'

export type Edition = {
  item?: KnowledgeItem
  initial: KnowledgeInput
  reason?: string
  excerpt?: KnowledgeItem
}
export function KnowledgeForm({
  edition,
  items,
  close,
  done,
}: {
  edition: Edition
  items: KnowledgeItem[]
  close: () => void
  done: (id: string) => void
}) {
  const { item, initial, excerpt } = edition
  const { toast } = useApp()
  const [form, set] = useState(initial)
  const [urls, links] = useState(initial.links.join('\n'))
  const [reason, explain] = useState(edition.reason || '')
  const [query, search] = useState('')
  const { busy, error, run } = useJob()
  const { layer } = form
  const materials = items.filter((i) => i.layer === 'material' && ready(i))
  const needsReason = item && needsRevisionReason(item, form)
  const trace = excerpt?.latest || excerpt?.trace || item?.latest || item?.trace
  const stale = form.evidence.filter(
    (r) => !materials.some((m) => m.id === r.id && m.version === r.version),
  )
  function update<K extends keyof KnowledgeInput>(key: K, value: KnowledgeInput[K]) {
    set((prev) => ({ ...prev, [key]: value }))
  }
  function dismiss() {
    if (busy) return
    if (
      (form !== initial || reason !== (edition.reason || '') || urls !== initial.links.join('\n')) &&
      !window.confirm(t('放弃这次尚未保存的编辑？'))
    )
      return
    close()
  }
  function save(status: 'active' | 'pending') {
    if (busy) return
    return run(async () => {
      const { title, body, topic, scope, limits, role, by, date, until, goal, evidence, question } = form
      const fields: KnowledgeInput = {
        layer,
        title,
        body,
        topic,
        scope,
        limits,
        role,
        by,
        date,
        until,
        goal,
        evidence,
        question: layer === 'insight' ? question : undefined,
        links: urls
          .split(/\n/)
          .map((x) => x.trim())
          .filter(Boolean),
      }
      const record = await request<Entry>('knowledge', {
        id: item?.id,
        excerptOf: excerpt?.id,
        expected: item?.version || 0,
        stamp: trace?.stamp,
        status,
        reason,
        fields,
      })
      toast(status === 'active' ? '已保存，引用前会核对最新状态' : '已保存到待确认')
      done(record.id)
    })
  }
  const sentences = trace?.quote && layer === 'material' ? excerptLines(trace.quote) : []
  const labels = {
    material: '原文或摘录',
    insight: '我的判断',
    voice: '写作规则',
    review: '观察或下次要验证的写法',
  }
  const hints = {
    material: '保留原句，区分亲历与转述',
    insight: '用自己的话写下判断，说明它为何成立',
    voice: '例如实操文章先给读者一道选择题',
    review: '记录样本支持什么，还需要验证什么',
  }
  const matches = !(excerpt || trace?.sourceId) || trace?.quote.includes(form.body.trim())
  const allowed =
    !!form.title.trim() &&
    form.body.length <= 8000 &&
    matches &&
    !stale.length &&
    (!needsReason || !!reason.trim())
  return (
    <Modal
      title={excerpt ? '另存摘录' : item ? '编辑知识' : '新建知识'}
      close={dismiss}
      wide
      className="knowledge-form"
    >
      <div className="stack">
        {excerpt ? (
          <p className="small muted">
            {t('选一句原文或粘贴连续段落。每条摘录可分别标注来源，原笔记保持不变。')}
          </p>
        ) : item ? (
          <b>
            {t(layers[layer])} · {item.version ? 'v' + item.version : t('待确认')}
          </b>
        ) : (
          <Segments
            items={layers}
            label={t('知识分类')}
            value={layer}
            onChange={(k) =>
              set({
                ...form,
                layer: k,
                evidence: k === 'material' ? [] : form.evidence,
                goal: k === 'review' ? form.goal || 'bookmarks' : undefined,
              })
            }
          />
        )}
        {trace && (
          <details className="inset" open={!!item?.latest}>
            <summary>
              {t(item?.latest ? '来源已变化，请核对新版' : '查看原始依据')} · {t(trace.label)}
            </summary>
            {item?.latest && (
              <p className="pre muted small">
                {t('原记录')} · {item.trace?.quote}
              </p>
            )}
            <p className="pre small">{trace.quote}</p>
            {item?.latest?.links && (
              <div className="stack-xs">
                {item.latest.title && <b>{item.latest.title}</b>}
                {item.latest.links.map((url) => (
                  <a href={url} className="link small kb-url" target="_blank" rel="noreferrer" key={url}>
                    {url}
                  </a>
                ))}
                <Button size="sm" onClick={() => links(item.latest!.links!.join('\n'))}>
                  采用新版链接
                </Button>
              </div>
            )}
            {trace.samples?.map((s) => (
              <p className="small pre" key={s.draft}>
                {s.before} → {s.after}
              </p>
            ))}
          </details>
        )}
        <label className="field">
          {t('标题')}
          <input
            value={form.title}
            maxLength={300}
            onChange={(e) => update('title', e.target.value)}
            placeholder={t('用一句话方便下次找回')}
          />
        </label>
        {sentences.length > 0 && (
          <details className="kb-extract" open={!!excerpt || undefined}>
            <summary className="link small">
              {t('从原文选取摘录')} · {sentences.length}
            </summary>
            <div className="stack-xs">
              {sentences.map((s) => (
                <button
                  className="kb-sentence"
                  key={s}
                  type="button"
                  aria-pressed={form.body === s}
                  onClick={() => update('body', s)}
                >
                  <span>{s}</span>
                  <ChevronRight size={16} />
                </button>
              ))}
              <Button size="sm" onClick={() => update('body', trace!.quote)}>
                恢复完整原文
              </Button>
            </div>
          </details>
        )}
        <label className="field">
          {t(labels[layer])}
          <textarea
            rows={5}
            maxLength={8000}
            value={form.body}
            onChange={(e) => update('body', e.target.value)}
            placeholder={t(hints[layer])}
          />
        </label>
        {!matches && <div className="warn">{t('请选取原文中连续的一段文字')}</div>}
        {layer === 'insight' && (
          <label className="field">
            {t('未回答的问题')}
            <textarea
              rows={2}
              maxLength={4000}
              value={form.question || ''}
              onChange={(e) => update('question', e.target.value)}
            />
            {!form.body.trim() && (
              <small className="muted">{t('可以先保存问题，写下判断后再确认。')}</small>
            )}
          </label>
        )}
        {layer === 'material' && (
          <div className="cols-2">
            <label className="field">
              {t('来源类型')}
              <select
                value={form.role}
                onChange={(e) => update('role', e.target.value as KnowledgeInput['role'])}
              >
                {roles.map((s) => (
                  <option key={s} value={s}>
                    {t(s)}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              {t('作者或机构')}
              <input maxLength={200} value={form.by} onChange={(e) => update('by', e.target.value)} />
            </label>
          </div>
        )}
        <div className="cols-2">
          <label className="field">
            {t('关联话题')}
            <input
              value={form.topic}
              maxLength={300}
              onChange={(e) => update('topic', e.target.value)}
              placeholder={t('如工程、招标')}
            />
          </label>
          {layer === 'material' ? (
            <label className="field">
              {t('来源日期')}
              <input type="date" value={form.date} onChange={(e) => update('date', e.target.value)} />
            </label>
          ) : (
            <label className="field">
              {t('适用目标')}
              <select
                value={form.goal || ''}
                disabled={!!(trace?.trial || item?.id.startsWith('review:'))}
                onChange={(e) => update('goal', (e.target.value as Goal) || undefined)}
              >
                <option value="">{t('全部目标')}</option>
                {Object.entries(goals).map(([k, v]) => (
                  <option key={k} value={k}>
                    {t(v)}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
        {layer !== 'material' && (
          <div className="stack-xs">
            <b>
              {t('关联素材')} · {form.evidence.length}
            </b>
            {stale.map((r) => (
              <div className="between warn" key={r.id}>
                <span>
                  {items.find((i) => i.id === r.id)?.title} · v{r.version} · {t('请重新核对')}
                </span>
                <Button
                  size="sm"
                  onClick={() =>
                    update(
                      'evidence',
                      form.evidence.filter((x) => x.id !== r.id),
                    )
                  }
                >
                  移除旧引用
                </Button>
              </div>
            ))}
            {materials.length > 6 && (
              <input
                type="search"
                aria-label={t('筛选素材')}
                placeholder={t('筛选素材')}
                value={query}
                onChange={(e) => search(e.target.value)}
              />
            )}
            <div className="kb-evidence stack-xs">
              {materials
                .filter(
                  (i) =>
                    form.evidence.some((r) => r.id === i.id) ||
                    [i.title, i.topic, i.body].join(' ').toLowerCase().includes(query.trim().toLowerCase()),
                )
                .map((i) => {
                  const selected = form.evidence.some((r) => r.id === i.id && r.version === i.version)
                  return (
                    <div key={i.id} className="line">
                      <label className="line grow">
                        <input
                          type="checkbox"
                          checked={selected}
                          disabled={
                            !selected &&
                            (form.evidence.length >= maxSelections || stale.some((r) => r.id === i.id))
                          }
                          onChange={() =>
                            update(
                              'evidence',
                              selected
                                ? form.evidence.filter((r) => r.id !== i.id)
                                : [...form.evidence, refOf(i)],
                            )
                          }
                        />
                        <span>
                          {i.title} · v{i.version}
                        </span>
                      </label>
                      <A className="link small" target="_blank" rel="noreferrer" to={entryPath(i.id)}>
                        核对
                      </A>
                    </div>
                  )
                })}
              {!materials.length && (
                <span className="muted small">{t('确认素材后可在此关联，也可在下方补充来源链接。')}</span>
              )}
            </div>
          </div>
        )}
        <div className="cols-2">
          <label className="field">
            {t('适用范围')}
            <textarea
              rows={2}
              value={form.scope}
              maxLength={1000}
              onChange={(e) => update('scope', e.target.value)}
            />
          </label>
          <label className="field">
            {t('限制与反例')}
            <textarea
              rows={2}
              value={form.limits}
              maxLength={1500}
              onChange={(e) => update('limits', e.target.value)}
            />
          </label>
        </div>
        <div className="cols-2">
          <label className="field">
            {t('来源链接（每行一条，最多 12 条）')}
            <textarea
              rows={2}
              value={urls}
              onChange={(e) => links(e.target.value)}
              placeholder="https://"
            />
          </label>
          <label className="field">
            {t('有效至（可选）')}
            <input type="date" value={form.until} onChange={(e) => update('until', e.target.value)} />
          </label>
        </div>
        {item && (
          <label className="field">
            {t(needsReason ? '修订原因（保存前必填）' : '修订原因（可选）')}
            <input maxLength={500} value={reason} onChange={(e) => explain(e.target.value)} />
          </label>
        )}
        {item?.blocked && <div className="warn">{t(item.blocked)}</div>}
        {!!stale.length && <div className="warn">{message('有 {0} 份依据需要重新选择', stale.length)}</div>}
        {error && (
          <div role="alert" className="bad">
            {t(error)}
          </div>
        )}
        <div className="actions kb-form-actions">
          <Button
            tone="primary"
            busy={busy}
            disabled={!allowed || !form.body.trim() || !!item?.blocked}
            onClick={() => save('active')}
          >
            <Check size={15} />
            {t('确认并启用')}
          </Button>
          <Button
            disabled={
              !allowed || busy || (!form.body.trim() && !(layer === 'insight' && form.question?.trim()))
            }
            onClick={() => save('pending')}
          >
            存为待确认
          </Button>
          <Button disabled={busy} onClick={dismiss}>
            取消
          </Button>
        </div>
      </div>
    </Modal>
  )
}

export function newEdition(layer: Layer, material?: KnowledgeItem): Edition {
  const initial = blankKnowledge(layer)
  if (material && ready(material)) {
    initial.title = material.title
    initial.topic = material.topic
    initial.evidence = [refOf(material)]
  }
  return { initial }
}
