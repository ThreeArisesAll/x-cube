import { useState, useMemo } from 'react'
import { Bold, Heading2, Heading3, List, Quote, Table2 } from 'lucide-react'
import { Button } from '../components/ui'
import { useApp, t } from '../core'
import { markdownHTML, themes } from '../tools/markdown'

const formats = [
  ['二级标题', Heading2, '## '],
  ['三级标题', Heading3, '### '],
  ['加粗', Bold, '**'],
  ['引用段落', Quote, '> '],
  ['无序列表', List, '- '],
  ['插入表格', Table2, '|'],
] as const

export function ArticleTools({
  title,
  body,
  input,
  change,
  disabled = false,
  toolbarOnly = false,
}: {
  title: string
  body: string
  input: () => HTMLTextAreaElement | undefined | null
  change: (s: string) => void
  disabled?: boolean
  toolbarOnly?: boolean
}) {
  const [preview, show] = useState(false)
  const { toast } = useApp()
  const html = useMemo(
    () => (preview ? markdownHTML(body, title, '', themes[0][0], false, true) : ''),
    [title, body, preview],
  )
  function format(mark: string) {
    const node = input()
    if (!node) return
    let { selectionStart: start, selectionEnd: end } = node
    let use = body.slice(start, end)
    if (mark === '**')
      use =
        use.startsWith(mark) && use.endsWith(mark) && use.length > 4
          ? use.slice(2, -2)
          : mark + (use || t('重点')) + mark
    else if (mark === '|') {
      const columns = (use || t('项目') + ' | ' + t('说明'))
        .split(/[|\t]/)
        .map((s) => s.trim())
        .filter(Boolean)
      if (columns.length < 2) columns.push(t('说明'))
      use =
        '\n\n| ' +
        columns.join(' | ') +
        ' |\n|' +
        columns.map(() => ' --- |').join('') +
        '\n|' +
        columns.map(() => '   |').join('') +
        '\n\n'
    } else {
      start = start === 0 ? 0 : body.lastIndexOf('\n', start - 1) + 1
      const boundary = body.indexOf('\n', end)
      end = boundary < 0 ? body.length : boundary
      use = body
        .slice(start, end)
        .split('\n')
        .map((line) =>
          line.startsWith(mark) ? line.slice(mark.length) : mark + line.replace(/^(?:#{2,3}|>|-) /, ''),
        )
        .join('\n')
    }
    const next = body.slice(0, start) + use + body.slice(end)
    if (next.length > 30000) return toast('合并后超过 30,000 字，请先精简正文')
    change(next)
    node.focus()
    requestAnimationFrame(() => {
      if (document.activeElement === node) node.setSelectionRange(start, start + use.length)
    })
  }
  return (
    <>
      <div className="actions article-tools">
        {formats.map(([name, Icon, mark]) => (
          <Button
            key={name}
            size="sm"
            tone="ghost"
            disabled={disabled}
            title={t(name)}
            aria-label={t(name)}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => format(mark)}
          >
            <Icon />
          </Button>
        ))}
        {!toolbarOnly && (
          <Button size="sm" aria-pressed={preview} onClick={() => show(!preview)}>
            {t(preview ? '关闭排版预览' : '排版预览')}
          </Button>
        )}
      </div>
      {preview && <div className="article-live" dangerouslySetInnerHTML={{ __html: html }} />}
    </>
  )
}
