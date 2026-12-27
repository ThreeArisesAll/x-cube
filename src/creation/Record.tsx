import { useState } from 'react'
import { useApp, clock, t, A } from '../core'
import { Input, Button, Tag, Segments } from '../components/ui'
import type { Draft } from '../../shared/types'
import { classify } from '../../shared/analytics'
import { goals, goalFor } from '../../shared/creator'
import type { Brief } from '../../shared/creator'
import { VersionCompare } from './VersionCompare'
import { articleTitle } from '../../shared/editorial'
import { Diff } from '../components/Diff'

export function BriefFields({ value, set }: { value: Brief; set: (b: Brief) => void }) {
  return (
    <div className="stack-sm">
      <div className="between">
        <b>{t('创作目标')}</b>
        <Segments
          label={t('创作目标')}
          items={goals}
          value={value.goal}
          onChange={(goal) => set({ ...value, goal })}
        />
      </div>
      <div className="cols-2">
        <label className="field">
          {t('选题')}
          <Input
            value={value.topic || ''}
            maxLength={300}
            placeholder={t('要讨论的问题')}
            onChange={(e) => set({ ...value, topic: e.target.value })}
          />
        </label>
        <label className="field">
          {t('切入角度')}
          <Input
            value={value.angle || ''}
            maxLength={600}
            placeholder={t('你的独特视角')}
            onChange={(e) => set({ ...value, angle: e.target.value })}
          />
        </label>
      </div>
      <label className="field">
        {t('为什么写')}
        <Input
          value={value.reason || ''}
          maxLength={1000}
          placeholder={t('读者需求、时间窗口或想验证的假设')}
          onChange={(e) => set({ ...value, reason: e.target.value })}
        />
      </label>
    </div>
  )
}
export function CreationRecord({
  draft: d,
  close,
  restore,
}: {
  draft: Draft
  close: () => void
  restore?: (text: string, title?: string) => void
}) {
  const { w, act } = useApp()
  const [brief, set] = useState<Brief>(d.brief || { goal: goalFor(w.prefs.goal) })
  const [selected, choose] = useState(d.selected || '')
  const rows = w.drafts.filter((row) => row.group === d.group)
  const versions = [
    ...(d.versions || []).map((text, i) => ({
      label: t('修改历史') + ' · v' + (d.versions!.length - i),
      text,
      title: d.edits?.[i]?.title,
      canRestore: true,
    })),
    ...rows
      .filter((row) => row.id !== d.id)
      .map((row, i) => ({
        label: t('备选稿') + ' ' + (i + 1) + ' · ' + t(row.mode) + (row.selected ? ' · ' + t('已选') : ''),
        text: row.text,
        title: articleTitle(row),
        to: '/drafts?draft=' + row.id,
      })),
    ...(d.firstText && d.versions?.length && !d.versions.includes(d.firstText)
      ? [{ label: t('初稿'), text: d.firstText }]
      : []),
  ]
  const labels = classify({ text: d.text, source: 'draft', form: '纯文字' })
  const save = async (pick?: string) => {
    if (await act('draft', { id: d.id, brief, expected: d.updated, selected: pick }, '已更新创作记录'))
      close()
  }
  return (
    <div className="stack">
      <div className="line wrap small muted">
        <Tag>{labels.opening}</Tag>
        <Tag>{labels.structure}</Tag>
        {d.brief?.formula && <span>{d.brief.formula}</span>}
        {!!d.brief?.profileVersion && (
          <span>
            {t('档案')} v{d.brief.profileVersion}
          </span>
        )}
        {clock(d.at)}
      </div>
      <VersionCompare versions={versions} text={d.text} title={articleTitle(d)} restore={restore} />
      {!versions.length && <p className="muted">{t('保存修改后，可以在这里对照历史版本。')}</p>}
      <details className="growth-expand" open={!versions.length}>
        <summary>{t('创作记录')}</summary>
        <div className="stack-sm mt">
          <BriefFields value={brief} set={set} />
          {brief.experiment && (
            <p className="muted">
              {t('采用的建议')} · {brief.experiment}
            </p>
          )}
          {brief.details && <p className="inset pre">{brief.details}</p>}
          <div className="line wrap">
            {Array.from(new Set([d.source, ...(brief.references || [])]))
              .filter(Boolean)
              .map((id, i) => (
                <A key={id} className="link" to={'/insight/' + id}>
                  {t('参考帖')} {i + 1}
                </A>
              ))}
          </div>
        </div>
      </details>
      <label className="field">
        {t('选用理由')}
        <Input
          value={selected}
          maxLength={500}
          onChange={(e) => choose(e.target.value)}
          placeholder={t('为什么选这版？')}
        />
      </label>
      <div className="actions">
        <Button tone="primary" onClick={() => save(selected.trim() || '已选用')}>
          选定此版并保存
        </Button>
        <Button onClick={() => save(selected.trim() || (d.selected ? '已选用' : undefined))}>
          保存记录
        </Button>
      </div>

      {d.publication && (
        <div className="stack-xs">
          <b>
            {t('登记时的终稿')} · @{d.publication.handle}
          </b>
          <p className="pre">{d.publication.text}</p>
          {d.publication.observed ? (
            <>
              <b>
                {t(d.publication.firstSection ? '与首条收录正文对照' : '与收录正文对照')} ·{' '}
                {d.publication.observed.source}
              </b>
              <Diff
                before={d.publication.firstSection || d.publication.text}
                after={d.publication.observed.text}
                mode="diff"
              />
            </>
          ) : (
            <span className="muted">{t('等待同作者、同编号的正文回收。')}</span>
          )}
        </div>
      )}
    </div>
  )
}
