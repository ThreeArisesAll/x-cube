import { ArrowRight, ArrowUpRight } from 'lucide-react'
import { useState } from 'react'
import type { Draft } from '../../shared/types'
import type { Reference } from '../../shared/knowledge'
import { locked } from '../../shared/delivery'
import { goalFor } from '../../shared/creator'
import { A, request, t, useApp, useGo, useJob } from '../core'
import { useWorkspace } from '../editorState'
import { Button, Modal } from '../components/ui'
import { KnowledgePicker, useKnowledge } from './KnowledgePicker'
import { IdeaDetails } from './IdeaDetails'
import { IdeaForm } from './IdeaForm'
import { draftName, reviewPath, revisionPath } from './draftLinks'
import { WritingDesk } from './WritingDesk'
import type { Idea } from '../../shared/ideas'

type Revision = {
  expected: number
  text: string
  title: string
  images: string[]
  citations: Reference[]
  assisted: boolean
}

export function Revise({ draft: d }: { draft: Draft }) {
  const { w, reload, toast } = useApp()
  const { run, busy, error } = useJob()
  const go = useGo()
  const storageKey = 'studio.' + w.me.id + '.' + d.id + '.revision'
  const [buffer, store] = useWorkspace<Revision | null>(storageKey, null)
  const initial: Revision = {
    expected: d.updated,
    text: d.text,
    title: d.brief?.title || d.brief?.topic || d.derivation?.title || '',
    citations: d.citations || [],
    images: d.parts?.[0]?.images || [],
    assisted: false,
  }
  const current = buffer || initial
  const { text, expected, title, citations, images, assisted } = current
  const [preview, setPreview] = useState('')
  const [show, details] = useState(false)
  const [form, edit] = useState<Partial<Idea>>()
  const [confirm, ask] = useState(false)
  const [reason, adopt] = useState<string>()
  const [clear, arm] = useState(false)
  const savedReason = d.selected === '已选用' ? '' : d.selected || ''
  const knowledge = useKnowledge()
  const cited = JSON.stringify(citations) !== JSON.stringify(initial.citations)
  const media = JSON.stringify(images) !== JSON.stringify(initial.images)
  const changed = text !== d.text || title !== initial.title || cited || media
  const stale = expected !== d.updated && changed
  const frozen = locked(d.delivery) || !!(d.parts && d.parts.length > 1)
  const idea = w.ideas?.find((i) => i.id === d.brief?.ideaId)
  const goal = d.brief?.goal || goalFor(w.prefs.goal)
  const visual = d.derivation?.format !== 'X 长文' && !d.parts?.[0]?.video
  function update(patch: Partial<Revision>) {
    store((old) => ({ ...(old || initial), ...patch }))
  }
  const save = (select = false) =>
    run(async () => {
      if (stale || frozen || busy) return
      if (!changed && !select) return toast('草稿已保存')
      await request('action/draft', {
        id: d.id,
        expected: d.updated,
        text,
        manualEdit: !assisted,
        assisted,
        selected: select ? reason?.trim() || (!clear && savedReason) || '已选用' : undefined,
        brief:
          title !== initial.title ? { ...d.brief, goal, title, topic: d.brief?.topic || title } : undefined,
        parts: media ? [{ text, images }] : undefined,
        citations: cited ? citations : undefined,
      })
      await reload()
      store(null)
      adopt(undefined)
      toast(select ? '已选用此稿' : '草稿已保存')
    })
  const restore = (value: string) =>
    run(async () => {
      const next =
        d.derivation?.format === 'X 长文'
          ? (
              await request<{ result: Draft }>('action/derive', {
                id: d.id,
                expected: d.updated,
                format: 'X 长文',
                title: title.slice(0, 160),
                text: value,
              })
            ).result
          : (
              await request<{ result: Draft[] }>('action/draft-new', {
                text: value,
                brief: {
                  ...d.brief,
                  title,
                  goal,
                  topic: d.brief?.topic || title,
                  trial: undefined,
                  arm: undefined,
                },
                source: d.source,
                images: [],
                citations: d.citations,
              })
            ).result[0]
      await reload()
      go(revisionPath(next.id))
      toast('已另存新稿，原稿已保留')
    })
  const adapt = () =>
    run(async () => {
      const { result } = await request<{ result: string }>('generate', { op: 'voice', text })
      setPreview(result)
    })
  const refs = [...new Set([d.source, ...(d.brief?.references || [])].filter(Boolean))]
  const sources = (
    <>
      <p className="muted small">
        {t('随题带来')} {Number(!!idea) + refs.length} · {t('本次引用')} {citations.length}
      </p>
      {idea && (
        <button className="inset between" onClick={() => details(true)}>
          <b>{idea.title}</b>
          <span className="link">
            {t('查看素材')} <ArrowUpRight aria-hidden="true" size={15} />
          </span>
        </button>
      )}
      {refs.map((id, n) => (
        <A key={id} to={'/insight/' + id} className="link" target="_blank">
          {t('参考帖')} {n + 1} <ArrowUpRight aria-hidden="true" size={15} />
        </A>
      ))}
      {d.derivation && (
        <A to={reviewPath(d.derivation.sourceId)} className="link">
          {t('查看来源稿')} <ArrowRight aria-hidden="true" size={15} />
        </A>
      )}
      <KnowledgePicker
        {...knowledge}
        expanded
        chosen={citations}
        change={(next) => update({ citations: next })}
        query={[title, text, d.brief?.angle].join(' ')}
        goal={goal}
        ideaId={idea?.id}
      />
      {show && idea && (
        <IdeaDetails
          item={idea}
          edit={(next) => {
            edit(next)
            details(false)
          }}
          close={() => details(false)}
        />
      )}
      {form && <IdeaForm initial={form} close={() => edit(undefined)} />}
    </>
  )
  const more = (
    <>
      <h3>{t('稿件与发布')}</h3>
      <div className="actions">
        <A className="btn primary" to={reviewPath(d.id)}>
          {t('查看草稿与发布操作')}
        </A>
        <A className="btn" to={reviewPath(d.id) + '&panel=record'}>
          {t('创作记录')}
        </A>
        <A className="btn" to={reviewPath(d.id) + '&panel=review'}>
          {t('发前检查')}
        </A>
      </div>
      <h3>{t('排版与导出')}</h3>
      <div className="actions">
        {d.derivation?.format !== 'X 长文' && (
          <A className="btn" to={reviewPath(d.id) + '&panel=thread'}>
            {t('串推与配图')}
          </A>
        )}
        <A className="btn" to={'/studio?tab=versions&draft=' + d.id}>
          {t('一稿多用')}
        </A>
        <A className="btn" to={'/textcard/editor/?draft=' + d.id}>
          {t('做文字卡片')}
        </A>
        <A className="btn" to={'/tools/rewrite-text?draft=' + d.id}>
          {t('文本改写')}
        </A>
      </div>
      {changed && <p className="warn">{t('以上操作使用已保存的草稿。如需使用当前改动，请先保存。')}</p>}
      <hr />
      <h3>{t('当前稿')}</h3>
      <p>{t('按我的语气改写会将当前正文和启用的文风样本发给所选服务，使用订阅额度。')}</p>
      <div className="actions">
        <Button busy={busy} disabled={!text.trim() || stale} onClick={adapt}>
          AI 按我的语气改
        </Button>
        <Button busy={busy} disabled={!text.trim()} onClick={() => restore(text)}>
          另存正文为新稿
        </Button>
      </div>
      {preview && (
        <div className="stack-sm">
          <p className="inset pre">{preview}</p>
          <Button
            tone="primary"
            onClick={() => {
              update({ text: preview, assisted: true })
              setPreview('')
              toast('已载入正文，可撤销')
            }}
          >
            载入此版本
          </Button>
        </div>
      )}
    </>
  )
  const warning =
    stale || frozen ? (
      <div className="between">
        <span>{t(frozen ? '此稿暂时无法直接修改。' : '稿件已在别处更新，暂存内容已保留。')}</span>
        <div className="actions">
          <Button size="sm" onClick={() => restore(text)} disabled={!text.trim() || busy}>
            另存正文为新稿
          </Button>
          <Button
            size="sm"
            onClick={() => {
              if (!confirm) return ask(true)
              store(null)
              ask(false)
            }}
          >
            {t(confirm ? '确认放弃暂存' : '使用已保存的稿件')}
          </Button>
        </div>
      </div>
    ) : undefined
  return (
    <>
      <WritingDesk
        storageKey={storageKey}
        draft={d}
        title={title || draftName(d)}
        text={text}
        change={(v) => update({ text: v })}
        dirty={changed}
        save={(select) => {
          if (select) {
            arm(false)
            adopt(savedReason)
          } else void save()
        }}
        restore={restore}
        busy={busy}
        blocked={stale || frozen}
        warning={warning}
        error={error}
        back={reviewPath(d.id)}
        count={citations.length + refs.length + Number(!!idea)}
        sources={sources}
        more={more}
        images={images}
        attach={visual ? (next) => update({ images: next }) : undefined}
        requirements={
          <>
            <label className="field">
              {t('稿件标题')}
              <input
                autoFocus
                value={title}
                placeholder={t('一句话概括')}
                maxLength={300}
                onChange={(e) => update({ title: e.target.value })}
              />
            </label>
            {d.brief?.angle && <p className="pre">{d.brief.angle}</p>}
            {d.brief?.details && <p className="inset pre">{d.brief.details}</p>}
            <A className="link" to={reviewPath(d.id) + '&panel=record'}>
              {t('创作记录')} <ArrowUpRight aria-hidden="true" size={15} />
            </A>
          </>
        }
      />
      {reason !== undefined && (
        <Modal title="选用当前稿" close={() => adopt(undefined)}>
          <div className="stack">
            <p className="inset clamp">{text}</p>
            <label className="field">
              {t('选用理由')}
              <textarea
                autoFocus
                rows={3}
                maxLength={500}
                value={reason}
                onChange={(e) => adopt(e.target.value)}
                placeholder={t('这一版的哪一句更像你？')}
              />
            </label>
            {savedReason && (
              <Button
                tone="light"
                onClick={() => {
                  arm(true)
                  adopt('')
                }}
              >
                {t(clear && !reason ? '确认后清除理由' : '清除已存理由')}
              </Button>
            )}
            <p className="muted small">{t('选定版本不会安排或发布作品。')}</p>
            {error && <p className="bad">{t(error)}</p>}
            <div className="actions end">
              <Button onClick={() => adopt(undefined)}>取消</Button>
              <Button tone="primary" busy={busy} onClick={() => save(true)}>
                选定此版并保存
              </Button>
            </div>
          </div>
        </Modal>
      )}
    </>
  )
}
