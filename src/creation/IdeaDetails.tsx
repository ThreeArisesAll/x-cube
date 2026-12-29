import { ArrowUpRight, BookmarkPlus, ChevronRight, Pencil, PenLine } from 'lucide-react'
import { goalFor, goals, type Goal } from '../../shared/creator'
import type { Idea, Suggestion } from '../../shared/ideas'
import { entryPath } from '../../shared/knowledge'
import { A, t, fmt, relative, useApp } from '../core'
import { Button, Modal, Tag } from '../components/ui'
import { AutoEvidence } from './AutoIdeas'
import { Images } from './MediaShelf'

export function candidate(s: Suggestion, goal: Goal, material?: Idea): Partial<Idea> {
  return {
    title: s.topic,
    topic: s.topic,
    angle: s.angle,
    reason: s.reasons.join('。'),
    notes: material?.notes || '',
    images: material?.images || [],
    links: [...new Set([...s.sources.map((p) => p.url), ...(material?.links || [])])].slice(0, 12),
    goal,
    stage: '待研究',
  }
}

export function ideaLink(idea: Idea) {
  return '/studio?idea=' + encodeURIComponent(idea.id)
}
export function startPick(pick: Suggestion, goal: Goal) {
  return {
    to: '/studio?topic=' + encodeURIComponent(pick.topic) + '&goal=' + goal + '&start=pick',
    state: { pick },
  }
}

export function IdeaDetails({
  item,
  close,
  edit,
}: {
  item: Idea
  close: () => void
  edit: (data: Partial<Idea>) => void
}) {
  const { w } = useApp()
  return (
    <Modal title={item.kind === '素材' ? '素材详情' : '参考与依据'} close={close} wide>
      <article className="stack">
        <div className="line wrap">
          <Tag>{t(item.kind)}</Tag>
          {item.kind === '选题' && (
            <>
              <Tag>{t(item.stage)}</Tag>
              <span>{t(item.priority + '优先级')}</span>
              <span>{t(goals[goalFor(item.goal)])}</span>
            </>
          )}
          {item.auto && (
            <Tag tone="good">
              AI · {item.auto.score} {t('分')}
            </Tag>
          )}
          {item.due && <small>{new Date(item.due).toLocaleString()}</small>}
          <small className="muted">{relative(item.updated)}</small>
        </div>
        <h2>{item.title}</h2>
        {item.topic && item.topic !== item.title && <b>{item.topic}</b>}
        {item.angle && <p className="pre">{item.angle}</p>}
        {item.reason && !item.auto && <p className="muted pre">{item.reason}</p>}
        {item.notes && <p className="pre inset">{item.notes}</p>}
        <Images ids={item.images} />
        <AutoEvidence idea={item} />
        {item.links.map((l, n) => (
          <a className="line link" key={l} target="_blank" href={l} rel="noreferrer">
            <ArrowUpRight size={16} />
            {t('来源')} {n + 1}
            <span className="ellipsis">{l}</span>
          </a>
        ))}
        <div className="actions">
          <A className="btn primary" to={ideaLink(item)}>
            <PenLine />
            {t('带入起草')}
          </A>
          <Button onClick={() => edit(item)}>
            <Pencil />
            {t('编辑')}
          </Button>
          <A className="btn ghost" to={entryPath('idea:' + item.id)}>
            {t('整理为知识')}
          </A>
          {w.drafts.some((d) => d.brief?.ideaId === item.id) && (
            <A className="link" to={'/drafts?idea=' + item.id}>
              {t('查看关联草稿')}
            </A>
          )}
        </div>
      </article>
    </Modal>
  )
}

export function SuggestionDetails({
  pick: s,
  goal,
  close,
  edit,
}: {
  pick: Suggestion
  goal: Goal
  close: () => void
  edit: (data: Partial<Idea>) => void
}) {
  const { w } = useApp()
  const material = w.ideas?.find((i) => i.id === s.materialId)
  return (
    <Modal title="参考与依据" close={close} wide>
      <div className="stack">
        <div className="between">
          <h2>{s.topic}</h2>
          <Tag tone="good">
            {s.score} {t('分')}
          </Tag>
        </div>
        <p>{s.angle}</p>
        <div className="line wrap muted">
          {s.rising && <Tag tone="good">升温</Tag>}
          {s.authors} {t('位作者')} · {s.count} {t('条帖子')} · {relative(s.latest, w.dataAt)}
        </div>
        {!!s.reasons.length && <p>{s.reasons.join(' · ')}</p>}
        <p className="muted">
          {t('准备成本')} · {t(s.cost)} · {t(s.need)}
        </p>
        {material && (
          <A className="line link" to={'/studio?tab=ideas&item=' + material.id}>
            {t('素材')} · {material.title}
            <ChevronRight size={16} />
          </A>
        )}
        {s.sources.map((p) => (
          <div key={p.id} className="inset stack-xs">
            <A className="link" to={'/insight/' + p.id}>
              @{p.handle} · {fmt(p.views)} {t('曝光')} · {fmt(p.bookmarks)} {t('收藏')} · {fmt(p.replies)}{' '}
              {t('回复')}
            </A>
            <p className="pre">{p.text}</p>
            <a className="link" href={p.url} target="_blank" rel="noreferrer">
              {t('看原帖')} <ArrowUpRight aria-hidden="true" size={15} />
            </a>
          </div>
        ))}
        <details className="small muted">
          <summary>{t('推荐依据和局限')}</summary>
          <p className="mt">
            {t(
              '仅使用本地最近 24 小时至少两位作者参与的话题，与前 24 小时对比。跳过已存选题和已用参考。匹配 25 分，趋势 15 分，目标互动 12 分，时效、稀缺度、本人历史各 10 分，角度空间 8 分，已有素材及计划缺口 10 分。缺少成熟样本时，历史项取中性值。咨询只识别提问线索，不推断实际转化。',
            )}
          </p>
        </details>
        <div className="actions">
          <A className="btn primary" {...startPick(s, goal)}>
            <PenLine />
            {t('直接起草')}
          </A>
          <Button onClick={() => edit(candidate(s, goal, material))}>
            <BookmarkPlus />
            {t('存为选题')}
          </Button>
        </div>
      </div>
    </Modal>
  )
}
