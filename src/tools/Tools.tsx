import { ArrowUpRight } from 'lucide-react'
import { lazy } from 'react'
import { useParams } from 'react-router-dom'
import { A, t } from '../core'
import { Header } from '../components/ui'
import { studioToolsUrl, toolSections } from './catalog'
import './tools.css'

const Writing = lazy(() => import('./Writing'))
const Article = lazy(() => import('./Article'))
const Video = lazy(() => import('./Video'))

export default function Tools() {
  const { id = '' } = useParams()
  const entry = toolSections.flatMap((section) => section.tools).find((item) => item[3] === '/tools/' + id)
  if (!entry)
    return (
      <div className="empty">
        {t('未找到工具')}
        <A className="link" to={studioToolsUrl}>
          {t('返回创作工具')}
        </A>
      </div>
    )
  return (
    <>
      <Header
        title={entry[0]}
        side={
          <A className="btn" to={studioToolsUrl}>
            {t('创作工具')} <ArrowUpRight aria-hidden="true" size={15} />
          </A>
        }
      />
      {id === 'article-to-image' ? (
        <Article />
      ) : id === 'statechart-video' ? (
        <Video />
      ) : (
        <Writing id={id} />
      )}
    </>
  )
}
