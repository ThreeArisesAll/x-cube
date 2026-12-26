import { ChevronRight } from 'lucide-react'
import { Box } from '../components/ui'
import { A, t } from '../core'
import { toolSections } from '../tools/catalog'
import '../tools/tools.css'

export function ToolDirectory() {
  const featured = toolSections
    .flatMap((group) => group.tools)
    .find(([, , , to]) => to === '/studio?tab=versions')
  return (
    <>
      {featured && (
        <A to={featured[3]} className="tool-feature box box-pad between">
          <div className="stack-sm">
            <h2>{t(featured[0])}</h2>
            <p>{t(featured[1])}</p>
            <span className="btn primary">
              {t('选择原稿')}
              <ChevronRight size={16} />
            </span>
          </div>
          <div className="type-sample" aria-hidden="true">
            <span>文</span>
            <span>Aa</span>
          </div>
        </A>
      )}
      <div className="cols-2 start tool-directory">
        {toolSections.map(({ name, id, tools }) => (
          <Box key={id} title={name} id={id} flat>
            {tools
              .filter((tool) => tool !== featured)
              .map(([label, description, Icon, to]) => (
                <A className="tool-box list-row" key={to} to={to}>
                  <Icon size={19} aria-hidden="true" />
                  <div className="grow">
                    <h3>{t(label)}</h3>
                    <p className="muted small">{t(description)}</p>
                  </div>
                  <ChevronRight size={16} aria-hidden="true" />
                </A>
              ))}
          </Box>
        ))}
      </div>
    </>
  )
}
