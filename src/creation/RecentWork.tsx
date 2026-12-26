import { Bookmark, ChevronRight, FileCheck2, History, PenLine, Lightbulb } from 'lucide-react'
import { A, t, relative, useApp } from '../core'
import { useOpenSheets } from '../editorState'
import { Box } from '../components/ui'
import type { Post } from '../../shared/types'
import { articleTitle } from '../../shared/editorial'

export function RecentWork({ mine }: { mine: Post[] }) {
  const { w } = useApp()
  const sheets = useOpenSheets()
  const drafts = w.drafts
    .filter((d) => d.status !== '归档')
    .map((d) => ({
      id: d.id,
      title: articleTitle(d) || d.text,
      at: d.updated,
      kind: d.status,
      icon: d.status === '草稿' ? PenLine : FileCheck2,
      to: '/drafts?draft=' + d.id,
    }))
  const ideas = (w.ideas || []).map((i) => ({
    id: i.id,
    title: i.title,
    at: i.updated,
    kind: i.kind,
    icon: i.kind === '素材' ? Bookmark : Lightbulb,
    to: '/studio?idea=' + i.id,
  }))
  const registered = new Set(w.drafts.flatMap((d) => (d.url ? [d.url.split('/').at(-1)] : [])))
  const posts = mine
    .filter((p) => !registered.has(p.id))
    .map((p) => ({
      id: p.id,
      title: p.title || p.text || t(p.form),
      at: p.at,
      kind: '已发布',
      icon: FileCheck2,
      to: w.me.browserOnly ? '/insight/' + p.id : '/account?tab=posts&post=' + p.id,
    }))
  const recent = [...drafts, ...ideas, ...posts].sort((a, b) => b.at - a.at).slice(0, 6)
  if (!recent.length && !sheets.length) return null
  return (
    <Box
      className="recents"
      title={t('最近内容')}
      icon={History}
      extra={
        <A className="link small" to="/drafts">
          {t('全部草稿')} <ChevronRight size={15} />
        </A>
      }
      flat
    >
      {!!sheets.length && (
        <details className="open-sheets">
          <summary>
            {t('编辑中的稿件')} · {sheets.length}
          </summary>
          {sheets.map((sheet) => (
            <A key={sheet.code} className="list-row line recent-work" to={sheet.to}>
              <PenLine size={16} />
              <span className="grow ellipsis">{sheet.title || t('未命名草稿')}</span>
              <ChevronRight size={15} />
            </A>
          ))}
        </details>
      )}
      {recent.map(({ id, title, at, kind, to, icon: Icon }) => (
        <A className="list-row line recent-work" key={kind + id} to={to}>
          <Icon className="muted" size={16} />
          <span className="grow ellipsis">{title}</span>
          <small className="muted">
            {t(kind)} · {relative(at)}
          </small>
          <ChevronRight className="muted" size={15} />
        </A>
      ))}
    </Box>
  )
}
