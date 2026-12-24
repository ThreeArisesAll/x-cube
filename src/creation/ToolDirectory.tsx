import { ChevronRight } from 'lucide-react'
import { Box } from '../components/ui'
import { A, t } from '../core'
import { toolSections } from '../tools/catalog'
import '../tools/tools.css'

export function ToolDirectory() {
  return (
    <div className="cols-2 tool-directory">
      {toolSections.map(({ name, id, tools }) => (
        <Box key={id} title={name} id={id} flat>
          {tools.map(([label, description, Icon, to]) => (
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
  )
}
