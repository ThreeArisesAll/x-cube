import { ThemeButton } from '../components/Appearance'
import { useState } from 'react'
import { useParams } from 'react-router-dom'
import { A, t, useTitle } from '../core'
import { Header, Segments } from '../components/ui'
import { studioToolsUrl } from './catalog'
import { templates } from './templates'
import { Sample } from './Paper'
import './textcard.css'
export default function TemplateWall() {
  const { slug } = useParams(),
    [group, choose] = useState('全部')
  const entry = templates.find(([id]) => slug === 'tpl_' + id)
  useTitle(entry ? entry[1] : '模板墙')
  return (
    <main className="template-wall">
      <div className="between">
        <A className="link" to={entry ? '/textcard/templates/' : studioToolsUrl}>
          ← {entry ? t('模板墙') : t('创作工具')}
        </A>
        <div className="line">
          <ThemeButton />
          <A to="/textcard/editor/" className="btn primary">
            {t('打开编辑器')}
          </A>
        </div>
      </div>
      {entry ? (
        <div className="cols-2">
          <div style={{ maxWidth: 420 }}>
            <Sample template={entry[0]} ratio={entry[2]} palette={entry[5]} />
          </div>
          <div className="stack">
            <h1>{entry[1]}</h1>
            <p>
              {entry[2]} · {entry[3]} · {entry[4]}
            </p>
            <p>{t('把这个模板应用到当前文字卡片。可以继续修改文字、颜色、比例和背景。')}</p>
            <A to={'/textcard/editor/?template=' + entry[0]} className="btn primary">
              {t('使用这个模板')}
            </A>
          </div>
        </div>
      ) : (
        <>
          <Header title={t('模板墙')} />
          <div className="actions">
            <b>{t('分类')}</b>
            <Segments
              value={group}
              onChange={choose}
              items={{ 全部: '全部', 阅读卡: '阅读卡', 封面: '封面', banner: 'banner' }}
            />
          </div>
          <div className="template-tiles">
            {templates
              .filter((t) => group === '全部' || t[3] === group)
              .map(([id, name, r, category, , palette]) => (
                <A className="box box-pad stack-sm" key={id} to={'/textcard/templates/tpl_' + id + '/'}>
                  <div className="tile">
                    <Sample template={id} ratio={r} palette={palette} />
                  </div>
                  <b>{name}</b>
                  <small className="muted">
                    {r} · {category}
                  </small>
                </A>
              ))}
          </div>
        </>
      )}
    </main>
  )
}
