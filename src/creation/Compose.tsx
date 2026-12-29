import { ArrowUpRight } from 'lucide-react'
import { useWorkspace } from '../editorState'
import { WriterSelect } from '../components/WriterSelect'
import { useMemo, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { WritingPreview } from './WritingPreview'
import type { Draft } from '../../shared/types'
import { byAuthor, original } from '../../shared/analytics'
import { A, useApp, useQuery, request, fmt, relative, t, useJob, useGo } from '../core'
import { Button, Box, Tag, Expand } from '../components/ui'
import { Stats, Original } from '../components/Post'
import { writingHint } from '../../shared/feedback'
import { goalForTrial } from '../../shared/trials'
import { KnowledgePicker, useKnowledge } from './KnowledgePicker'
import { citedEntries, unavailableReviews, type Reference } from '../../shared/knowledge'
import { Images } from './MediaShelf'
import type { Suggestion } from '../../shared/ideas'
import { BriefFields } from './Record'
import { RecentWork } from './RecentWork'
import { WritingDesk } from './WritingDesk'
import { revisionPath } from './draftLinks'
import { goals, goalFor, authorOf } from '../../shared/creator'
import type { Brief } from '../../shared/creator'
import { structures as shapes } from '../../shared/types'

const structures = ['自动选择', ...shapes]
const lengths = ['短（80 字以内）', '中（120–260 字）', '长（300–600 字）']

export function Compose() {
  const { w, reload, toast } = useApp(),
    [q, patch] = useQuery(),
    { run, busy, error } = useJob(),
    go = useGo()
  const ref = w.posts.find((p) => p.id === q.get('ref')),
    at = w.dataAt
  const chosen = w.ideas?.find((i) => i.id === q.get('idea'))
  const topic = chosen?.topic || q.get('topic'),
    mine = byAuthor(w.posts, authorOf(w)).filter(original)
  const formula = w.research!.cards[0]
  const source = useLocation()
  const knowledge = useKnowledge()
  const { related } = w.research!.writing!
  const idea = typeof source.state?.idea === 'string' ? source.state.idea : ''
  const pick: Suggestion | undefined = source.state?.pick
  const relatedPosts = pick?.sources || related
  const initial = idea || formula?.template || ''
  const references = relatedPosts.map((p) => p.id)
  const resume =
    source.state?.workspace === w.me.id &&
    typeof source.state.resume === 'string' &&
    source.state.resume.startsWith('studio.' + w.me.id + '.')
      ? source.state.resume
      : ''
  const draftKey =
    resume ||
    [
      'studio',
      w.me.id,
      formula?.id || '',
      ref?.id || '',
      topic || '',
      idea ? source.key : '',
      q.get('goal') || '',
      q.get('start') || '',
      q.get('trial') || '',
      q.get('arm') || '',
      ...(q.get('start') === 'blank' ? [source.key] : []),
      ...(chosen ? [chosen.id, chosen.updated] : []),
      ...(source.state?.experiment ? [source.key] : []),
      ...(pick?.sources.length ? [pick.sources[0].id] : []),
      ...(source.state?.knowledge && source.state?.workspace === w.me.id
        ? ['knowledge', source.state.knowledge.id]
        : []),
    ].join('.')
  const [text, setText] = useWorkspace(draftKey, initial)
  const [, remember] = useWorkspace(draftKey + '.origin', '')
  const [attachments, attach] = useWorkspace<{ images: string[]; citations: Reference[] }>(
    draftKey + '.attachments',
    {
      images: chosen?.images || [],
      citations:
        source.state?.workspace === w.me.id && source.state?.knowledge ? [source.state.knowledge] : [],
    },
  )
  const { citations: chosenRefs, images } = attachments
  const material = w.ideas?.find((i) => i.id === pick?.materialId)
  const [withNote, include] = useState(false)
  const preferred = q.get('structure') || ref?.structure || '自动选择'
  const [structure, choose] = useWorkspace(
    draftKey + '.structure',
    structures.includes(preferred) ? preferred : '自动选择',
  )
  const [length, change] = useWorkspace(draftKey + '.length', lengths[1]),
    [details, edit] = useWorkspace(draftKey + '.details', ['', '', ''])
  const trial = w.trials?.find(
    (x) => !x.decision && x.id === q.get('trial') && x.author.toLowerCase() === authorOf(w).toLowerCase(),
  )
  const arm = q.get('arm') === 'B' ? 'B' : 'A'
  const [plan, planChange] = useWorkspace<Brief>(draftKey + '.brief', {
    title: chosen?.title || topic || '',
    experiment: trial ? trial[arm] : source.state?.experiment,
    goal: goalFor(chosen?.goal || q.get('goal') || w.prefs.goal),
    topic: topic || ref?.topic || ref?.analysis?.subject || chosen?.title || '',
    angle: chosen?.angle || pick?.angle || '',
    reason: chosen?.reason || pick?.reasons.join('。') || '',
  })
  function set(value: string) {
    if (!text) {
      remember(source.search || '?tab=write')
      attach(attachments)
      planChange({ ...plan, references })
    }
    setText(value)
  }
  const brief: Brief = {
    ...plan,
    trial: trial?.id,
    arm: trial ? arm : undefined,
    ideaId: chosen?.id,
    structure,
    formula: formula?.name,
    references: resume && plan.references?.length ? plan.references : references,
    details: details
      .map((s, i) => (s ? ['实测：', '判断和限制：', '问题：'][i] + s : ''))
      .filter(Boolean)
      .join('\n'),
  }
  const hint = useMemo(() => writingHint(w, brief.goal, Date.now()), [w, brief.goal])
  const selectedEntries = useMemo(
    () => citedEntries(knowledge.items || [], chosenRefs, brief.goal),
    [knowledge.items, chosenRefs, brief.goal],
  )
  const citedTopic = selectedEntries.find(
    (r) => r.item?.layer === 'material' || r.item?.layer === 'insight',
  )?.item?.title
  const excluded = useMemo(() => knowledge.items && unavailableReviews(knowledge.items), [knowledge.items])
  const lessons = [
    ...new Set(
      w.drafts
        .filter(
          (d) =>
            d.status === '已发布' &&
            excluded &&
            !excluded.has('review:' + d.id) &&
            d.brief?.goal === brief.goal &&
            d.review?.lesson &&
            d.publication?.handle.toLowerCase() === authorOf(w).toLowerCase(),
        )
        .sort((a, b) => b.review!.at - a.review!.at)
        .map((d) => d.review!.lesson!),
    ),
  ].slice(0, 3)
  const adopted =
    w.trials
      ?.filter(
        (x) =>
          x.decision?.adopted &&
          excluded &&
          !excluded.has('trial:' + x.id) &&
          x.author.toLowerCase() === authorOf(w).toLowerCase() &&
          goalForTrial(x.metric) === brief.goal,
      )
      .map((x) => x.decision?.lesson) || []
  const experiments = [
    ...new Set([brief.experiment, ...adopted, hint, ...lessons].filter((s): s is string => !!s)),
  ]

  const note = chosen?.notes || material?.notes
  const base = text.trim() || ref?.text || topic || citedTopic || brief.topic || chosen?.title || ''
  const prompt = [base, withNote && note && !text.includes(note) && note !== base && note]
    .filter(Boolean)
    .join('\n\n')
  const invalid = selectedEntries.some((r) => !r.item)
  const citations = chosenRefs.length ? chosenRefs : undefined
  const generation = {
    op: 'write',
    images,
    citations,
    text: prompt,
    brief,
    goal: goals[brief.goal],
    style: structure,
    length,
    ref: ref?.id,
    examples: brief.references?.slice(0, 3),
    details: [
      brief.topic && '选题：' + brief.topic,
      brief.angle && '角度：' + brief.angle,
      brief.reason && '动机：' + brief.reason,
      brief.experiment && '本次验证：' + brief.experiment,
      brief.details,
    ]
      .filter(Boolean)
      .join('\n'),
  }
  const write = async (manual = false, previewVersion?: string) =>
    run(async () => {
      if (selectedEntries.some((r) => !r.item)) throw Error(t('引用已变化或与目标不符，请先核对本次引用。'))
      let created: Draft
      if (manual) {
        const { result } = await request<{ result: Draft[] }>('action/draft-new', {
          images,
          citations,
          text,
          source: ref?.id,
          brief,
        })
        created = result[0]
      } else {
        const { drafts } = await request<{ drafts: Draft[] }>('generate', {
          ...generation,
          previewVersion,
        })
        created = drafts[0]
      }
      if (manual) {
        setText('')
        attach({ images: chosen?.images || [], citations: [] })
        if (!chosen && !idea && !topic && !ref && !trial && !formula) {
          planChange({ goal: plan.goal })
          edit(['', '', ''])
        }
      }
      await reload()
      go(revisionPath(created.id))
      toast(manual ? '已保存手写草稿' : '3 个版本已存入草稿箱')
    })

  const sources = (
    <>
      <p className="muted small">
        {t('随题带来')} {Number(!!chosen) + Number(!!ref) + Number(!!material) + references.length} ·{' '}
        {t('本次引用')} {chosenRefs.length}
      </p>
      {chosen ? (
        <Box
          title={chosen.title}
          extra={
            <A className="link" to="/studio?tab=ideas#library">
              查看创作库
            </A>
          }
        >
          <div className="stack-sm">
            {chosen.notes && (
              <div className="stack-xs">
                <span className="muted small">{t('仅作笔记，追加到正文或明确勾选后才会发送。')}</span>
                <p className="pre">{chosen.notes}</p>
              </div>
            )}
            <Images ids={chosen.images} />
            <div className="line wrap">
              {chosen.links.map((l, i) => (
                <a className="link" key={l} target="_blank" href={l} rel="noreferrer">
                  {t('来源')} {i + 1} <ArrowUpRight aria-hidden="true" size={15} />
                </a>
              ))}
            </div>
          </div>
        </Box>
      ) : ref ? (
        <Box
          title={t('参考帖')}
          extra={
            <button
              className="link"
              onClick={() => patch({ tab: 'write', ref: null, structure: null, formula: null })}
            >
              {t('不用参考')}
            </button>
          }
        >
          <div className="stack-sm">
            <div className="between">
              <span className="line">
                <b>{ref.name}</b>
                <span className="muted small">
                  {relative(ref.at, at)} · {t(ref.form)}
                </span>
              </span>
              <Stats post={ref} />
            </div>
            <Expand text={ref.text} />
            <div className="between">
              <div className="line wrap">
                <Tag>{t('写法')}</Tag>
                {t(ref.opening || '')} · {t(ref.structure || '')} · {t(ref.closing || '')}
              </div>
              <div className="line">
                <b>
                  {fmt(ref.views)} {t('曝光')}
                </b>
                <Original p={ref} />
              </div>
            </div>
          </div>
        </Box>
      ) : topic ? (
        <Box
          title={t('参考话题')}
          extra={
            <button className="link" onClick={() => patch({ tab: 'write', topic: null })}>
              {t('不用参考')}
            </button>
          }
        >
          <b>{topic}</b>
          <div className="stack-xs">
            {relatedPosts.map((p) => (
              <a className="link ellipsis" target="_blank" rel="noreferrer" key={p.id} href={p.url}>
                @{p.handle} · {p.text}
              </a>
            ))}
          </div>
        </Box>
      ) : null}
      {formula && (
        <div className="inset between">
          <b>{formula.name}</b>
          <Button size="sm" onClick={() => set(formula.template)}>
            {t('重新填入模板')}
          </Button>
        </div>
      )}

      {material && (
        <Box title={material.title}>
          <div className="stack">
            <p className="pre">{material.notes}</p>
            <Images ids={material.images} />
          </div>
        </Box>
      )}
      {note && (
        <Button
          tone="light"
          onClick={() => {
            const next = [text, note].filter(Boolean).join('\n\n')
            if (next.length > 30000) return toast('正文超过 30,000 字，请精简后再保存。')
            set(next)
            include(false)
            toast('已追加到正文')
          }}
        >
          {t('追加笔记到正文')}
        </Button>
      )}
      {w.ideas?.some((i) => i.kind === '素材' && i.notes) && (
        <label className="field">
          {t('从素材库追加笔记')}
          <select
            value=""
            onChange={(e) => {
              const note = w.ideas?.find((i) => i.id === e.target.value)?.notes
              if (!note) return
              const next = [text, note].filter(Boolean).join('\n\n')
              if (next.length > 30000) return toast('正文超过 30,000 字，请精简后再保存。')
              set(next)
            }}
          >
            <option value="">{t('选择素材，追加到正文')}</option>
            {w.ideas
              .filter((i) => i.kind === '素材' && i.notes)
              .map((i) => (
                <option key={i.id} value={i.id}>
                  {i.title}
                </option>
              ))}
          </select>
        </label>
      )}

      <KnowledgePicker
        {...knowledge}
        chosen={chosenRefs}
        expanded
        change={(citations) => attach({ ...attachments, citations })}
        query={[brief.topic, brief.angle, text, brief.details].filter(Boolean).join(' ')}
        goal={brief.goal}
        ideaId={chosen?.id}
      />
    </>
  )
  const requirements = (
    <>
      <label className="field">
        {t('稿件标题')}
        <input
          maxLength={300}
          value={plan.title || ''}
          placeholder={t('未命名草稿')}
          onChange={(e) => planChange({ ...plan, title: e.target.value })}
        />
      </label>{' '}
      {trial && (
        <div className="inset">
          <A className="link" to={'/studio?tab=trials&trial=' + trial.id}>
            {trial.title}
          </A>{' '}
          · {arm} · {trial[arm]}
        </div>
      )}
      <div className="stack">
        <BriefFields
          value={plan}
          set={(b) =>
            planChange({
              ...b,
              experiment: trial ? trial[arm] : b.goal === plan.goal ? b.experiment : undefined,
            })
          }
        />
        {!trial && experiments.length > 0 && (
          <label className="field">
            {t('本次想验证的写法')}
            <select
              value={brief.experiment || ''}
              onChange={(e) => planChange({ ...plan, experiment: e.target.value })}
            >
              <option value="">{t('暂不采用复盘建议')}</option>
              {experiments.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
            <small className="muted">
              {brief.experiment || hint || lessons[0]}{' '}
              <A className="link" to="/studio?tab=review">
                查看复盘
              </A>
            </small>
          </label>
        )}
        <details className="inset">
          <summary className="accent">{t('补一条自己的实测或观点')}</summary>
          <div className="stack-sm mt">
            {['我的实测数据', '我的判断和限制', '还有什么问题没被回答？'].map((s, i) => (
              <label className="field" key={i}>
                {t(s)}
                <input
                  value={details[i]}
                  maxLength={800}
                  onChange={(e) => edit(details.map((v, j) => (j === i ? e.target.value : v)))}
                />
              </label>
            ))}
          </div>
        </details>
        <div className="cols-2">
          <label className="field">
            {t('结构')}
            <select value={structure} onChange={(e) => choose(e.target.value)}>
              {structures.map((s) => {
                const total = mine.filter((p) => p.structure === s).length
                return (
                  <option key={s} value={s}>
                    {t(s)}
                    {total ? '　' + t('你用过') + ' ' + total + ' ' + t('条') : ''}
                  </option>
                )
              })}
            </select>
          </label>
          <label className="field">
            {t('长度')}
            <select value={length} onChange={(e) => change(e.target.value)}>
              {lengths.map((s) => (
                <option value={s} key={s}>
                  {t(s)}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>
    </>
  )
  const assist = (
    <>
      <WriterSelect />
      <p className="muted">
        {t('AI 起草会将正文、要求、参考帖、已选知识和启用的文风样本发给所选服务，使用订阅额度。')}
      </p>
      {note && !text.includes(note) && (
        <label className="line">
          <input type="checkbox" checked={withNote} onChange={(e) => include(e.target.checked)} />
          {t('本次同时发送原笔记')}
        </label>
      )}
      {note && !withNote && !text.includes(note) && (
        <span className="small muted">{t('未选中的原笔记不随本次请求发送。')}</span>
      )}
      <b>{t('本次正文')}</b>
      <div className="inset pre">{prompt || t('请先写下正文或选择素材。')}</div>
      <details>
        <summary>
          {t('写作要求')} · {t(goals[brief.goal])} · {t(length)}
        </summary>
        <div className="mt">{requirements}</div>
      </details>
      {invalid && <p className="bad">{t('引用已变化或与目标不符，请先核对本次引用。')}</p>}
      <WritingPreview
        data={generation}
        disabled={!prompt || invalid || prompt.length > 30000}
        busy={busy}
        send={(version) => void write(false, version)}
      />
    </>
  )
  return (
    <WritingDesk
      storageKey={draftKey}
      title={plan.title || chosen?.title || plan.topic || ref?.topic || t('未命名草稿')}
      text={text}
      change={set}
      busy={busy}
      save={() => write(true)}
      blocked={invalid}
      error={error}
      warning={invalid && !knowledge.loading ? t('引用已变化或与目标不符，请先核对本次引用。') : undefined}
      back={chosen ? '/studio?tab=ideas' : '/studio'}
      images={images}
      attach={(images) => attach({ ...attachments, images })}
      count={chosenRefs.length + Number(!!chosen) + Number(!!ref) + Number(!!material) + references.length}
      sources={sources}
      requirements={requirements}
      assist={assist}
      more={
        <>
          <div className="actions">
            <A className="btn" to="/drafts">
              {t('草稿箱')}
            </A>
            <A className="btn" to="/studio?tab=ideas">
              {t('选题与素材')}
            </A>
            <A className="btn" to="/studio?tab=knowledge">
              {t('个人知识库')}
            </A>
            <A className="btn" to="/studio?tab=voice">
              {t('创作者档案')}
            </A>
          </div>
          <RecentWork mine={mine} />
        </>
      }
    />
  )
}
