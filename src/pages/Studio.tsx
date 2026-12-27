import { useWorkspace, useSaveStatus } from '../editorState'
import { WriterSelect } from '../components/WriterSelect'
import { useState, useMemo, useEffect, lazy, Suspense } from 'react'
import { useLocation } from 'react-router-dom'
import { Inbox, Sparkles, History, ShieldCheck, Layers, ArrowUpRight, ArrowLeft } from 'lucide-react'
import type { Draft } from '../../shared/types'
import { byAuthor, original } from '../../shared/analytics'
import { A, useApp, useQuery, request, fmt, relative, t, useJob } from '../core'
import {
  Input,
  Select,
  Button,
  Box,
  Tag,
  Segments,
  Expand,
  Header,
  Modal,
  SearchField,
} from '../components/ui'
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
import { EvidenceNote } from '../creation/ExtractIdeas'
import { BackgroundFields } from '../creation/BackgroundFields'
import { Editorial } from '../creation/Editorial'
import { Manuscript } from '../creation/Manuscript'
import { DraftCompare, ReferencePanel, WritingChecks, type ReferenceTab } from '../creation/DeskPanels'
import { NewDraft } from '../components/SectionNav'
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
const structures = ['自动选择', ...shapes]
const lengths = ['短（80 字以内）', '中（120–260 字）', '长（300–600 字）']
const articleLengths = ['精简（600–900 字）', '标准（1,200–1,800 字）', '深入（2,000–3,000 字）']
function Drafts() {
  const { w } = useApp(),
    [q, patch] = useQuery(),
    [search, set] = useState(''),
    focus = q.get('draft'),
    idea = q.get('idea'),
    scoped = !!focus || !!idea,
    status = scoped ? '全部' : q.get('status') || '全部',
    term = scoped ? '' : search.trim().toLowerCase()
  const rows = w.drafts
    .filter(
      (d) =>
        (!idea || d.brief?.ideaId === idea) &&
        (!focus || d.id === focus) &&
        (status === '全部' || status === d.status) &&
        (!term ||
          [d.text, d.articleTitle, d.derivation?.title, d.brief?.topic, d.brief?.angle]
            .join(' ')
            .toLowerCase()
            .includes(term)),
    )
    .sort((a, b) => b.updated - a.updated)
  return (
    <div className="stack">
      {scoped ? (
        <div className="between glass taskbar">
          <A className="line link" to="/drafts" onClick={() => set('')}>
            <ArrowLeft size={16} />
            {t('查看全部草稿')}
          </A>
          <NewDraft />
        </div>
      ) : (
        !!w.drafts.length && (
          <div className="glass taskbar draft-filters">
            <Segments
              label={t('草稿箱')}
              items={{ 全部: '全部', 草稿: '草稿', 已发布: '已发布', 归档: '归档' }}
              value={status}
              onChange={(s) => patch({ status: s })}
            />
            <SearchField
              label="搜索草稿"
              placeholder="搜索草稿…"
              value={search}
              onChange={(e) => set(e.target.value)}
            />
            <NewDraft />
          </div>
        )
      )}
      {rows.length ? (
        <div className="draft-list box">
          {rows.map((d) => (
            <DraftCard key={d.id} draft={d} />
          ))}
        </div>
      ) : (
        <Box flat>
          <div className="empty">
            <Inbox />
            <b role="status">{w.drafts.length ? t('没有匹配的草稿') : t('还没有草稿')}</b>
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
              <NewDraft />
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
  const { related } = w.research!.writing!
  const idea = typeof source.state?.idea === 'string' ? source.state.idea : ''
  const pick: Suggestion | undefined = source.state?.pick
  const relatedPosts = pick?.sources || related
  const initial = chosen?.notes || chosen?.title || idea || formula?.template || topic || ''
  const references = relatedPosts.map((p) => p.id)
  const start = q.get('start')
  const sheet = start && /^sheet-[a-f0-9-]{36}$/.test(start) && q.size === 1
  const draftKey = sheet
    ? 'studio.' + w.me.id + '.' + start
    : [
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
      ].join('.')
  const [text, set] = useWorkspace(draftKey, initial)
  const [format, setFormat] = useWorkspace(draftKey + '.format', 'post')
  const longform = format === 'article'
  const [title, setTitle] = useWorkspace(draftKey + '.title', chosen?.title?.slice(0, 160) || '')
  const [savedId, remember] = useWorkspace(draftKey + '.savedId', '')
  const [choice, pickSource] = useWorkspace(draftKey + '.reference', '')
  const saved = w.drafts.find((d) => d.id === savedId)
  const status = useSaveStatus()
  const [panel, open] = useState<'ai' | 'references' | 'compare' | 'check' | 'annotate' | null>(null)
  const [referenceTab, setReferenceTab] = useState<ReferenceTab>('source')
  const close = () => open(null)
  const [facts, setFacts] = useWorkspace(draftKey + '.facts', '')
  const [privateNotes, setPrivateNotes] = useWorkspace(draftKey + '.privateNotes', '')
  const background = { facts, privateNotes }
  const preferred = q.get('structure') || ref?.structure || '自动选择'
  const [structure, choose] = useWorkspace(
    draftKey + '.structure',
    structures.includes(preferred) ? preferred : '自动选择',
  )
  const sizes = longform ? articleLengths : lengths
  const [length, change] = useWorkspace(draftKey + (longform ? '.articleLength' : '.length'), sizes[1]),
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
  const lessons = [
    ...new Set(
      w.drafts
        .filter(
          (d) =>
            d.status === '已发布' &&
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
          x.author.toLowerCase() === authorOf(w).toLowerCase() &&
          goalForTrial(x.metric) === brief.goal,
      )
      .map((x) => x.decision?.lesson) || []
  const experiments = [
    ...new Set([brief.experiment, ...adopted, hint, ...lessons].filter((s): s is string => !!s)),
  ]
  const write = async (trigger: 'button' | 'shortcut' | 'ai') =>
    run(async () => {
      if (trigger !== 'ai') {
        if (longform && !title.trim()) throw Error('手写长文请填写标题')
        const { result } = await request<{ result: Draft[] }>('action/draft-new', {
          text,
          articleTitle: longform ? title : undefined,
          source: ref?.id,
          brief,
          background,
        })
        if (result[0]) remember(result[0].id)
        setResult(longform ? result.map((d) => d.id) : [])
      } else {
        const { drafts } = await request<{ drafts: Draft[] }>('generate', {
          op: longform ? 'longform' : 'write',
          background,
          text: text.trim() || ref?.text || topic,
          brief,
          goal: goals[brief.goal],
          style: structure,
          length,
          ref: ref?.id,
          examples: references.slice(0, 3),
          details: [
            longform && title.trim() && '标题建议：' + title,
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
        close()
      }
      await reload()
      if (trigger !== 'button')
        toast(
          longform
            ? '长文已存入草稿箱'
            : trigger === 'shortcut'
              ? '已保存手写草稿'
              : '3 个版本已存入草稿箱',
        )
    })
  const shown = w.drafts.filter((p) => result.includes(p.id))

  const matchesSaved =
    saved &&
    saved.status === '草稿' &&
    saved.text === text.trim() &&
    saved.articleTitle === (longform ? title.trim() : undefined) &&
    (saved.background?.facts || '') === facts.trim() &&
    (saved.background?.privateNotes || '') === privateNotes.trim() &&
    Object.entries(brief).every(
      ([key, v]) => JSON.stringify(saved.brief?.[key as keyof Brief]) === JSON.stringify(v),
    )
  const draftStatus = () => {
    if (status === '待重试') return status
    if (matchesSaved) return '已存入草稿箱'
    if (status === '正在保存…') return '正在暂存…'
    if (saved) return '修改已暂存，草稿箱仍是旧版'
    if (!text && !title && !facts && !privateNotes) return '新稿'
    if (initial && text === initial) return '未存入草稿箱'
    return '已暂存，未存入草稿箱'
  }
  const canSave = !matchesSaved && !!text.trim() && (!longform || !!title.trim())
  function append(value: string) {
    const next = [text, value].filter(Boolean).join('\n\n')
    if (next.length > 30000) return toast('合并后超过 30,000 字，请先精简正文')
    set(next)
    close()
  }
  const reference = (dismiss?: () => void) => (
    <ReferencePanel
      close={dismiss}
      tab={referenceTab}
      show={setReferenceTab}
      append={append}
      choice={choice}
      pick={pickSource}
      saved={saved}
      annotate={() => open('annotate')}
      options={
        <div className="stack">
          {trial && (
            <div className="inset">
              <A className="link" to={'/studio?tab=trials&trial=' + trial.id}>
                {trial.title}
              </A>{' '}
              · {arm} · {trial[arm]}
            </div>
          )}
          {formula && (
            <div className="inset between">
              <b>{formula.name}</b>
              <Button
                size="sm"
                onClick={() => {
                  if (!text.trim() || window.confirm(t('用模板替换当前正文？'))) set(formula.template)
                }}
              >
                {t('重新填入模板')}
              </Button>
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
                <Select
                  value={brief.experiment || ''}
                  onChange={(e) => planChange({ ...plan, experiment: e.target.value })}
                >
                  <option value="">{t('暂不采用复盘建议')}</option>
                  {experiments.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </Select>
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
                    <Input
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
                <Select value={structure} onChange={(e) => choose(e.target.value)}>
                  {structures.map((s) => {
                    const total = mine.filter((p) => p.structure === s).length
                    return (
                      <option key={s} value={s}>
                        {t(s)}
                        {total ? '　' + t('你用过') + ' ' + total + ' ' + t('条') : ''}
                      </option>
                    )
                  })}
                </Select>
              </label>
              <label className="field">
                {t('长度')}
                <Select value={length} onChange={(e) => change(e.target.value)}>
                  {sizes.map((s) => (
                    <option value={s} key={s}>
                      {t(s)}
                    </option>
                  ))}
                </Select>
              </label>
            </div>
          </div>
        </div>
      }
    >
      {chosen ? (
        <Box title={chosen.title}>
          <div className="stack-sm">
            <EvidenceNote idea={chosen} />
            {chosen.notes && chosen.notes !== chosen.evidence?.quote && (
              <p className="pre extract-lines">{chosen.notes}</p>
            )}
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

      <BackgroundFields
        inline
        value={background}
        change={(v) => {
          setFacts(v.facts)
          setPrivateNotes(v.privateNotes)
        }}
      />
    </ReferencePanel>
  )
  return (
    <>
      <div className="write-layout">
        <Manuscript
          text={text}
          focusOnOpen={!!sheet && !text}
          title={longform ? title : undefined}
          rename={setTitle}
          change={set}
          format={
            <Segments
              label={t('作品形式')}
              items={{ post: '帖子', article: 'X 长文' }}
              value={format}
              onChange={setFormat}
            />
          }
          controls={
            <Button
              tone="ghost"
              title={t('版本比较')}
              aria-label={t('版本比较')}
              onClick={() => open('compare')}
            >
              <History />
              <span>{t('版本比较')}</span>
            </Button>
          }
          reference={() => open('references')}
          actions={
            <div className="actions sheet-extra">
              <Button tone="ghost" onClick={() => open('ai')}>
                <Sparkles />
                {t('AI 助手')}
              </Button>
              <Button tone="ghost" onClick={() => open('check')}>
                <ShieldCheck />
                {t('发前检查')}
              </Button>
            </div>
          }
          status={draftStatus()}
          saveLabel={saved && !matchesSaved ? '另存为草稿' : '保存草稿'}
          saving={busy && panel !== 'ai'}
          error={error}
          save={write}
          canSave={!busy && canSave}
        />
        <aside className="references">{reference()}</aside>
      </div>
      {saved && (
        <div className="saved-row between">
          <A className="line link" to={'/drafts?draft=' + saved.id}>
            <ArrowUpRight size={16} />
            {t('查看已存草稿')}
          </A>
          <A className="line link" to={'/studio?tab=versions&draft=' + saved.id}>
            <Layers size={16} />
            {t('一稿多用')}
          </A>
        </div>
      )}
      {panel === 'references' && reference(close)}
      {panel === 'annotate' && saved && <Editorial draft={saved} close={close} />}
      {panel === 'compare' && (
        <DraftCompare text={text} title={longform ? title : undefined} saved={saved} close={close} />
      )}
      {panel === 'check' && <WritingChecks text={text} saved={saved} close={close} />}
      {panel === 'ai' && (
        <Modal
          title="AI 助手"
          close={() => {
            if (!busy) close()
          }}
        >
          <div className="stack">
            <WriterSelect />
            <div className="between">
              <b>{t('写作要求')}</b>
              <span>
                {t(goals[plan.goal])} · {t(length)}
              </span>
            </div>
            <p>{t('AI 起草会将正文、要求、参考帖和启用的文风样本发给所选服务，使用订阅额度。')}</p>
            <p className="inset">{t('给 AI 核对的事实会一并发送。仅本机备注不会发送。')}</p>
            {longform && <p>{t('需确认的问题会单独放进批注。')}</p>}
            {error && (
              <p role="alert" className="bad">
                {error}
              </p>
            )}
            <div className="actions">
              <Button
                tone="primary"
                size="big"
                busy={busy}
                disabled={!text.trim() && !ref}
                onClick={() => write('ai')}
              >
                <Sparkles />
                {t(longform ? 'AI 起草长文' : 'AI 起草 3 版')}
              </Button>
              <Button disabled={busy} onClick={close}>
                取消
              </Button>
            </div>
          </div>
        </Modal>
      )}
      {shown.length ? (
        <Box title={t('本次起草')} icon={Inbox} flat>
          {shown.map((d) => (
            <DraftCard key={d.id} draft={d} />
          ))}
        </Box>
      ) : (
        <RecentWork mine={mine} />
      )}
    </>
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
    <div className="stack-lg creation" data-tab={tab}>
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
