import { useMemo, useState } from 'react'
import { Undo2 } from 'lucide-react'
import { articleLength } from '../../shared/editorial'
import { A, t } from '../core'
import { Select, Button, Segments, Tag } from '../components/ui'
import { Diff } from '../components/Diff'
import { alignParagraphs } from './compare'
import './compare.css'

type Version = { label: string; text: string; title?: string; to?: string; canRestore?: boolean }
type CompareProps = {
  text: string
  title?: string
  versions: Version[]
  restore?: (text: string, title?: string) => void
}

export function VersionCompare({ text, title, versions, restore }: CompareProps) {
  const [index, pick] = useState(0)
  const [mode, setMode] = useState(() => (matchMedia('(max-width:740px)').matches ? 'diff' : 'pair'))
  const old = versions[index] || versions[0]
  const rows = useMemo(
    () => (mode === 'pair' && old ? alignParagraphs(old.text, text) : []),
    [mode, old?.text, text],
  )
  if (!old) return null
  const previous = old.to ? (
    <A className="link" to={old.to}>
      查看这版
    </A>
  ) : old.canRestore && restore ? (
    <Button tone="ghost" size="sm" onClick={() => restore(old.text, old.title)}>
      <Undo2 />
      {t('载入此版本')}
    </Button>
  ) : null
  return (
    <section className="version-compare stack" aria-label={t('版本比较')}>
      <div className="between">
        <Select
          className="fit"
          aria-label={t('对照版本')}
          value={index}
          onChange={(e) => pick(Number(e.target.value))}
        >
          {versions.map((v, i) => (
            <option key={i} value={i}>
              {v.label}
            </option>
          ))}
        </Select>
        <Segments
          label={t('比较方式')}
          value={mode}
          items={{ pair: '两稿对照', diff: '逐字', plain: '净稿' }}
          onChange={setMode}
        />
      </div>
      {mode === 'pair' ? (
        <div className="version-grid">
          <div className="between">
            <Tag tone="bad">{t('旧稿 · 删除')}</Tag>
            {previous}
          </div>
          <div className="between">
            <Tag tone="good">{t('当前稿 · 新增')}</Tag>
            <small>
              {title !== undefined ? articleLength(text) : text.length} {t('字')}
            </small>
          </div>
          {(old.title !== undefined || title !== undefined) && (
            <>
              <b>{old.title}</b>
              <b>{title}</b>
            </>
          )}
          {rows.map(([a, b], i) => (
            <div className="version-line" key={i}>
              <div role="group" className="pre" aria-label={t('旧稿')}>
                {a === b ? a : <del>{a}</del>}
              </div>
              <div role="group" className="pre" aria-label={t('当前稿')}>
                {a === b ? b : <ins>{b}</ins>}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="version-one stack-sm">
          <div className="between">
            <Tag>{t(mode === 'plain' ? '当前稿' : '删除与新增')}</Tag>
            {previous}
          </div>
          {(old.title !== undefined || title !== undefined) && (
            <Diff before={old.title || ''} after={title || ''} mode={mode} />
          )}
          <Diff before={old.text} after={text} mode={mode} />
        </div>
      )}
      {previous && old.canRestore && (
        <small className="muted">{t('载入后可继续编辑，保存修改前不会替换当前稿。')}</small>
      )}
    </section>
  )
}
