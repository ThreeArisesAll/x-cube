import { useWorkspace } from '../editorState'
import { WriterSelect } from '../components/WriterSelect'
import { useState, useMemo, useEffect, lazy, Suspense } from 'react'
import { useLocation } from 'react-router-dom'
import { Inbox, Sparkles } from 'lucide-react'
import type { Draft } from '../../shared/types'
import { byAuthor, original } from '../../shared/analytics'
import { A, useApp, useQuery, request, fmt, relative, t, useJob } from '../core'
import { Button, Box, Tag, Segments, Expand, Header } from '../components/ui'
import { Stats, Original } from '../components/Post'
import { writingHint } from '../../shared/feedback'
import { Operations } from '../creation/Operations'
import { Trials } from '../creation/Trials'
import { goalForTrial } from '../../shared/trials'
import { Review } from '../creation/Review'
import { Engagement } from '../creation/Engagement'
import { Readers } from '../creation/Readers'
import { Planner } from '../creation/Planner'
import { IdeaLibrary } from '../creation/IdeaLibrary'
import { KnowledgePicker, useKnowledge } from '../creation/KnowledgePicker'
import { citedEntries, unavailableReviews, type Reference } from '../../shared/knowledge'
import { Images } from '../creation/MediaShelf'
import type { Suggestion } from '../../shared/ideas'
import { DraftCard } from '../creation/DraftCard'
import { CreatorPage } from '../creation/CreatorPage'
import { BriefFields } from '../creation/Record'
import { activePage } from '../navigation'
import { RecentWork } from '../creation/RecentWork'
import { ToolDirectory } from '../creation/ToolDirectory'
import { goals, goalFor, authorOf } from '../../shared/creator'
import type { Brief } from '../../shared/creator'
import './studio.css'
import { structures as shapes } from '../../shared/types'
const Versions = lazy(() => import('../creation/Versions').then((m) => ({ default: m.Versions })))
const Knowledge = lazy(() => import('../creation/Knowledge').then((m) => ({ default: m.Knowledge })))
const structures = ['自动选择', ...shapes]
const lengths = ['短（80 字以内）', '中（120–260 字）', '长（300–600 字）']
function Drafts() {
  const { w } = useApp(),
    [q, patch] = useQuery(),
    [search, set] = useState(''),
    status = q.get('status') || '全部',
    focus = q.get('draft')
  const rows = w.drafts
    .filter(
      (d) =>
        (!q.has('idea') || d.brief?.ideaId === q.get('idea')) &&
        (!focus || d.id === focus) &&
        (status === '全部' || status === d.status) &&
        [d.text, d.brief?.topic, d.brief?.angle].join(' ').toLowerCase().includes(search.toLowerCase()),
    )
    .sort((a, b) => b.updated - a.updated)
  return (
    <div className="stack">
      {focus || q.has('idea') ? (
        <A className="link" to="/drafts">
          ← 查看全部草稿
        </A>
      ) : (
        !!w.drafts.length && (
          <div className="between">
            <Segments
              items={{ 全部: '全部', 草稿: '草稿', 已发布: '已发布', 归档: '归档' }}
              value={status}
              onChange={(s) => patch({ status: s })}
            />
            <input
              className="draft-search"
              style={{ maxWidth: 300 }}
              type="search"
              placeholder={t('搜索草稿…')}
              value={search}
              onChange={(e) => set(e.target.value)}
            />
          </div>
        )
      )}
      {rows.length ? (
        <div className="cols-2 start">
          {rows.map((d) => (
            <Box key={d.id} flat>
              <DraftCard key={d.id + ':' + d.updated} draft={d} />
            </Box>
          ))}
        </div>
      ) : (
        <Box flat>
          <div className="empty">
            <Inbox />
            <b>{w.drafts.length ? t('没有匹配的草稿') : t('还没有草稿')}</b>
            {w.drafts.length ? (
              <Button
                size="sm"
                onClick={() => {
                  set('')
                  patch({ status: null, idea: null, draft: null })
                }}
              >
                清除筛选
              </Button>
            ) : (
              <A to="/studio" className="btn primary sm">
                {t('新建草稿')}
              </A>
            )}
          </div>
        </Box>
      )}
    </div>
  )
}
function Write() {
  const { w, reload, toast } = useApp(),
    [q, patch] = useQuery(),
    { run, busy, error } = useJob(),
    [result, setResult] = useState<string[]>([])
  const ref = w.posts.find((p) => p.id === q.get('ref')),
    at = w.dataAt
  const chosen = w.ideas?.find((i) => i.id === q.get('idea'))
  const topic = chosen?.topic || q.get('topic'),
    mine = byAuthor(w.posts, authorOf(w)).filter(original)
  const formula = w.research!.cards[0]
  const source = useLocation()
  const knowledge = useKnowledge()
  const [chosenRefs, setRefs] = useState<Reference[]>(() =>
    source.state?.workspace === w.me.id && source.state?.knowledge ? [source.state.knowledge] : [],
  )
  const { related } = w.research!.writing!
  const idea = typeof source.state?.idea === 'string' ? source.state.idea : ''
  const pick: Suggestion | undefined = source.state?.pick
  const relatedPosts = pick?.sources || related
  const initial = chosen?.notes || chosen?.title || idea || formula?.template || topic || ''
  const references = relatedPosts.map((p) => p.id)
  const draftKey = [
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
    ...(chosen ? [chosen.id, chosen.updated] : []),
    ...(source.state?.experiment ? [source.key] : []),
    ...(pick ? [pick.sources[0].id] : []),
    ...(source.state?.knowledge && source.state?.workspace === w.me.id
      ? ['knowledge', source.state.knowledge.id]
      : []),
  ].join('.')
  const [text, set] = useWorkspace(draftKey, initial)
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
    experiment: trial ? trial[arm] : source.state?.experiment,
    goal: goalFor(chosen?.goal || q.get('goal') || w.prefs.goal),
    topic: topic || ref?.topic || ref?.analysis?.subject || chosen?.title || '',
    angle: chosen?.angle || pick?.angle || '',
    reason: chosen?.reason || pick?.reasons.join('。') || '',
  })
  const brief: Brief = {
    ...plan,
    trial: trial?.id,
    arm: trial ? arm : undefined,
    ideaId: chosen?.id,
    structure,
    formula: formula?.name,
    references,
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
  const write = async (manual = false) =>
    run(async () => {
      if (selectedEntries.some((r) => !r.item)) throw Error(t('引用已变化或与目标不符，请先核对本次引用。'))
      const citations = chosenRefs.length ? chosenRefs : undefined
      if (manual) {
        await request('action/draft-new', {
          citations,
          text,
          source: ref?.id,
          brief,
        })
        setResult([])
      } else {
        const { drafts } = await request<{ drafts: Draft[] }>('generate', {
          op: 'write',
          citations,
          text: text.trim() || ref?.text || topic || citedTopic,
          brief,
          goal: goals[brief.goal],
          style: structure,
          length,
          ref: ref?.id,
          examples: references.slice(0, 3),
          details: [
            brief.topic && '选题：' + brief.topic,
            brief.angle && '角度：' + brief.angle,
            brief.reason && '动机：' + brief.reason,
            brief.experiment && '本次验证：' + brief.experiment,
            brief.details,
          ]
            .filter(Boolean)
            .join('\n'),
        })
        setResult(drafts.map((p) => p.id))
      }
      await reload()
      toast(manual ? '已保存手写草稿' : '3 个版本已存入草稿箱')
    })
  const shown = w.drafts.filter((p) => result.includes(p.id))
  return (
    <div className="studio-grid write-layout">
      <div className="stack-lg">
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
              {chosen.notes && <p className="pre">{chosen.notes}</p>}
              <Images ids={chosen.images} />
              <div className="line wrap">
                {chosen.links.map((l, i) => (
                  <a className="link" key={l} target="_blank" href={l} rel="noreferrer">
                    {t('来源')} {i + 1} ↗
                  </a>
                ))}
              </div>
            </div>
          </Box>
        ) : ref ? (
          <Box
            title={t('参考帖')}
            extra={
              <button className="link" onClick={() => patch({ ref: null, structure: null, formula: null })}>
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
              <button className="link" onClick={() => patch({ topic: null })}>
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
        <Box>
          <div className="stack">
            <label className="field">
              <b>{t('正文')}</b>
              <textarea
                maxLength={5000}
                rows={5}
                value={text}
                onKeyDown={(e) => {
                  if (
                    e.key === 'Enter' &&
                    !e.nativeEvent.isComposing &&
                    (e.metaKey || e.ctrlKey) &&
                    !busy &&
                    text.trim()
                  ) {
                    e.preventDefault()
                    if (!e.repeat) void write(true)
                  }
                }}
                onChange={(e) => set(e.target.value)}
                placeholder={t('写下你的观点、经历或参考素材…')}
              />
            </label>
            {chosen?.notes &&
              chosen.notes !== chosen.title &&
              (text === chosen.notes || text === chosen.title) && (
                <div className="between small">
                  <span className="muted">
                    {t('正文会随起草请求发送。只想引用摘录时，可先收起原笔记。')}
                  </span>
                  <Button
                    size="sm"
                    onClick={() => set(text === chosen.notes ? chosen.title : chosen.notes)}
                  >
                    {t(text === chosen.notes ? '仅保留选题标题' : '恢复原笔记')}
                  </Button>
                </div>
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
                    if (next.length > 5000) return toast('合并后超过 5000 字，请先精简正文')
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
            {trial && (
              <div className="inset">
                <A className="link" to={'/studio?tab=trials&trial=' + trial.id}>
                  {trial.title}
                </A>{' '}
                · {arm} · {trial[arm]}
              </div>
            )}
            <details className="compose-options" open={!!(chosen || topic || trial || ref || formula)}>
              <summary>
                {t('写作要求')}{' '}
                <span className="small muted">
                  {t(goals[plan.goal])} · {t(length)}
                </span>
              </summary>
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
            </details>
            <KnowledgePicker
              {...knowledge}
              chosen={chosenRefs}
              change={setRefs}
              query={[brief.topic, brief.angle, text, brief.details].filter(Boolean).join(' ')}
              goal={brief.goal}
              ideaId={chosen?.id}
            />
            <WriterSelect />
            <div className="actions">
              <Button
                tone="primary"
                size="big"
                busy={busy}
                disabled={!text.trim() && !ref && !citedTopic}
                onClick={() => write()}
              >
                <Sparkles />
                {t('AI 起草 3 版')}
              </Button>
              <Button
                size="big"
                aria-keyshortcuts="Meta+Enter Control+Enter"
                disabled={busy || !text.trim()}
                onClick={() => write(true)}
              >
                {t('保存草稿')}
              </Button>
            </div>
            {error && <div className="bad">{error}</div>}
            <div className="small muted">
              {t('AI 起草会将正文、要求、参考帖、已选知识和启用的文风样本发给所选服务，使用订阅额度。')}
            </div>
          </div>
        </Box>
      </div>
      {shown.length ? (
        <Box title={t('本次起草')} icon={Inbox} flat>
          {shown.map((d) => (
            <DraftCard key={d.id + ':' + d.updated} draft={d} />
          ))}
        </Box>
      ) : (
        <RecentWork mine={mine} />
      )}
    </div>
  )
}

const views: Record<string, [string, string, string][]> = {
  board: [
    ['board', '看板', '/studio?tab=board'],
    ['calendar', '日历', '/studio?tab=calendar'],
  ],
  engage: [
    ['engage', '互动跟进', '/studio?tab=engage'],
    ['readers', '读者需求', '/studio?tab=engage&view=readers'],
  ],
  review: [
    ['review', '作品表现', '/studio?tab=review'],
    ['trials', '创作实验', '/studio?tab=trials'],
  ],
}

export default function Studio() {
  const location = useLocation()
  const page = activePage('studio', location)
  const [params] = useQuery()
  const selected = params.get('tab')
  const options = views[page.id]
  const tab =
    page.id === 'engage' && params.get('view') === 'readers'
      ? 'readers'
      : page.id === 'tools' && (selected === 'versions' || selected === 'voice')
        ? selected
        : (options?.find(([id]) => id === selected)?.[0] ?? page.id)
  const title =
    tab === 'write'
      ? '写作台'
      : tab === 'versions'
        ? '一稿多用'
        : tab === 'voice'
          ? '创作者档案'
          : page.label
  const { w, reload } = useApp()
  const pending = w.drafts.some((d) => d.delivery?.state === 'queued' || d.delivery?.state === 'running')
  useEffect(() => {
    if (!pending || !['drafts', 'calendar', 'board', 'write', 'ops'].includes(tab)) return
    const poll = setInterval(() => {
      if (document.visibilityState === 'visible') void reload().catch(() => {})
    }, 10000)
    return () => clearInterval(poll)
  }, [pending, reload, tab])
  return (
    <div className="stack-lg creation">
      <Header
        title={title}
        side={
          options && (
            <nav className="segments" aria-label={t(title)}>
              {options.map(([id, label, to]) => (
                <A key={id} to={to} aria-current={id === tab ? 'page' : undefined}>
                  {t(label)}
                </A>
              ))}
            </nav>
          )
        }
      />
      {tab === 'versions' ? (
        <Suspense fallback={t('加载中…')}>
          <Versions />
        </Suspense>
      ) : tab === 'ops' ? (
        <Operations />
      ) : tab === 'trials' ? (
        <Trials />
      ) : tab === 'engage' ? (
        <Engagement />
      ) : tab === 'readers' ? (
        <Readers />
      ) : tab === 'review' ? (
        <Review />
      ) : tab === 'calendar' || tab === 'board' ? (
        <Planner calendar={tab === 'calendar'} />
      ) : tab === 'ideas' ? (
        <IdeaLibrary />
      ) : tab === 'knowledge' ? (
        <Suspense fallback={t('加载中…')}>
          <Knowledge />
        </Suspense>
      ) : tab === 'voice' ? (
        <CreatorPage />
      ) : tab === 'tools' ? (
        <ToolDirectory />
      ) : tab === 'drafts' ? (
        <Drafts />
      ) : (
        <Write key={location.search + location.key} />
      )}
    </div>
  )
}
