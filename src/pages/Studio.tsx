import { ArrowUpRight } from 'lucide-react'
import { useEffect, lazy, Suspense } from 'react'
import { useLocation } from 'react-router-dom'
import { A, useApp, useQuery, t } from '../core'
import { Header } from '../components/ui'
import { Operations } from '../creation/Operations'
import { Trials } from '../creation/Trials'
import { Review } from '../creation/Review'
import { Engagement } from '../creation/Engagement'
import { Readers } from '../creation/Readers'
import { Planner } from '../creation/Planner'
import { IdeaLibrary } from '../creation/IdeaLibrary'
import { Drafts, canRevise } from '../creation/Drafts'
import { CreatorPage } from '../creation/CreatorPage'
import { Today } from '../creation/Today'
import { activePage, isToday } from '../navigation'
import { ToolDirectory } from '../creation/ToolDirectory'
import './studio.css'
const Versions = lazy(() => import('../creation/Versions').then((m) => ({ default: m.Versions })))
const Knowledge = lazy(() => import('../creation/Knowledge').then((m) => ({ default: m.Knowledge })))

const Compose = lazy(() => import('../creation/Compose').then((m) => ({ default: m.Compose })))
const Revise = lazy(() => import('../creation/Revise').then((m) => ({ default: m.Revise })))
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
  if (page.id === 'write' && isToday(location.search)) return <Today />
  if (tab === 'ideas') return <IdeaLibrary />
  if (tab === 'knowledge') return <Knowledge />
  if (tab === 'write') return <Compose key={location.search + location.key} />
  if (tab === 'drafts' && params.get('edit') === '1') {
    const draft = w.drafts.find((d) => d.id === params.get('draft'))
    if (draft && canRevise(draft)) return <Revise key={draft.id} draft={draft} />
  }
  if (tab === 'drafts') return <Drafts />
  const selector = options && (
    <nav className="segments" aria-label={t(title)}>
      {options.map(([id, label, to]) => (
        <A key={id} to={to} aria-current={id === tab ? 'page' : undefined}>
          {t(label)}
        </A>
      ))}
    </nav>
  )
  if (tab === 'board' || tab === 'calendar')
    return <Planner calendar={tab === 'calendar'} selector={selector} />

  return (
    <div className="stack-lg creation">
      <Header
        title={title}
        sub={selector}
        side={
          tab === 'ops' ? (
            <A className="btn" to="/studio?tab=calendar">
              {t('内容日历')} <ArrowUpRight aria-hidden="true" size={15} />
            </A>
          ) : tab === 'review' || tab === 'trials' ? (
            <A className="btn" to="/studio?tab=engage">
              {t('互动中心')} <ArrowUpRight aria-hidden="true" size={15} />
            </A>
          ) : tab === 'engage' || tab === 'readers' ? (
            <A className="btn" to="/studio?tab=review">
              {t('发布复盘')} <ArrowUpRight aria-hidden="true" size={15} />
            </A>
          ) : tab === 'tools' ? (
            <A className="btn" to="/drafts">
              {t('草稿箱')} <ArrowUpRight aria-hidden="true" size={15} />
            </A>
          ) : (
            <A className="btn" to="/studio?tab=tools">
              {t('创作工具')} <ArrowUpRight aria-hidden="true" size={15} />
            </A>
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
      ) : tab === 'voice' ? (
        <CreatorPage />
      ) : (
        <ToolDirectory />
      )}
    </div>
  )
}
