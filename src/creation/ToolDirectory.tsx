import { ArrowUpRight } from 'lucide-react'
import { Segments } from '../components/ui'
import { A, t, useQuery } from '../core'
import { catalog, toolGroups, toolUrl } from '../tools/catalog'
import '../tools/tools.css'

const categories = { all: '全部工具', ...Object.fromEntries(toolGroups) }

export function ToolDirectory() {
  const [q, patch] = useQuery()
  const group = toolGroups.find(([id]) => id === q.get('group'))?.[0]
  return (
    <div className="directory">
      <Segments
        style="tool-filter"
        label={t('工具分类')}
        items={categories}
        value={group || 'all'}
        onChange={(id) => patch({ group: id === 'all' ? null : id })}
      />
      {toolGroups
        .filter(([id]) => !group || group === id)
        .map(([id, label]) => (
          <section key={id} className="tool-section">
            {!group && <h2>{t(label)}</h2>}
            <div className="tool-grid">
              {catalog
                .filter((item) => item[4] === id)
                .map(([key, name, description, Icon]) => (
                  <A className="tool-box" to={toolUrl(key)} key={key}>
                    <Icon className="tool-icon" aria-hidden="true" />
                    <div>
                      <h3>{t(name)}</h3>
                      <p>{t(description)}</p>
                    </div>
                    <ArrowUpRight className="tool-arrow" size={16} aria-hidden="true" />
                  </A>
                ))}
            </div>
          </section>
        ))}
    </div>
  )
}
