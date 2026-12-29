import { useState } from 'react'
import { useApp, clock, t, A } from '../core'
import { Button, Tag, Segments } from '../components/ui'
import type { Draft } from '../../shared/types'
import { classify } from '../../shared/analytics'
import { goals, goalFor } from '../../shared/creator'
import type { Brief } from '../../shared/creator'
import { Diff } from '../components/Diff'
import { entryPath, writingDetails } from '../../shared/knowledge'

export function BriefFields({ value, set }: { value: Brief; set: (b: Brief) => void }) {
  return (
    <div className="stack-sm">
      <div className="between">
        <b>{t('创作目标')}</b>
        <Segments items={goals} value={value.goal} onChange={(goal) => set({ ...value, goal })} />
      </div>
      <div className="cols-2">
        <label className="field">
          {t('选题')}
          <input
            value={value.topic || ''}
            maxLength={300}
            placeholder={t('要讨论的问题')}
            onChange={(e) => set({ ...value, topic: e.target.value })}
          />
        </label>
        <label className="field">
          {t('切入角度')}
          <input
            value={value.angle || ''}
            maxLength={600}
            placeholder={t('你的独特视角')}
            onChange={(e) => set({ ...value, angle: e.target.value })}
          />
        </label>
      </div>
      <label className="field">
        {t('为什么写')}
        <input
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
  restore?: (text: string) => void
}) {
  const { w, act } = useApp()
  const [brief, set] = useState<Brief>(d.brief || { goal: goalFor(w.prefs.goal) })
  const [selected, choose] = useState(d.selected === '已选用' ? '' : d.selected || '')
  const rows = w.drafts.filter((row) => row.group === d.group)
  const details = writingDetails(d)
  const sourceOf = (field: 'measure' | 'claim') =>
    rows.find((row) => {
      const match = writingDetails(row)
      return (
        row.status !== '归档' &&
        match[field] === details[field] &&
        (field === 'measure' || details.question === match.question)
      )
    }) || d
  const labels = classify({ text: d.text, source: 'draft', form: '纯文字' })
  const save = async (pick?: string, keepSelection = false) => {
    if (
      await act(
        'draft',
        { id: d.id, brief, expected: d.updated, selected: pick, keepSelection },
        '已更新创作记录',
      )
    )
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
      <BriefFields value={brief} set={set} />
      {brief.experiment && (
        <p className="muted">
          {t('采用的建议')} · {brief.experiment}
        </p>
      )}
      {brief.details && <p className="inset pre">{brief.details}</p>}
      <div className="line wrap small">
        {d.status !== '归档' && !d.derivation && details.measure && (
          <A className="link" to={entryPath('measure:' + sourceOf('measure').id)}>
            核对实测
          </A>
        )}
        {d.status !== '归档' && !d.derivation && (details.claim || details.question) && (
          <A className="link" to={entryPath('draft:' + sourceOf('claim').id)}>
            {t(details.claim ? '核对判断' : '查看未回答的问题')}
          </A>
        )}
        {d.status !== '归档' && d.selected && d.selected !== '已选用' && (
          <A className="link" to={entryPath('pick:' + d.id)}>
            整理选用理由
          </A>
        )}
        {d.citations?.map((r, n) => (
          <A key={r.id} className="link" to={entryPath(r.id) + '&v=' + r.version}>
            {t('知识引用')} {n + 1} · v{r.version}
          </A>
        ))}
      </div>
      <div className="line wrap">
        {Array.from(new Set([d.source, ...(brief.references || [])]))
          .filter(Boolean)
          .map((id, i) => (
            <A key={id} className="link" to={'/insight/' + id}>
              {t('参考帖')} {i + 1}
            </A>
          ))}
      </div>
      {rows.length > 1 && (
        <div className="record-variants">
          {rows.map((row) => (
            <div key={row.id} className="stack-xs inset" data-current={row.id === d.id}>
              <b>
                {row.mode} {row.selected && <Tag tone="good">已选</Tag>}
              </b>
              <p className="pre">{row.text}</p>
              {row.id !== d.id && (
                <A className="link" to={'/drafts?draft=' + row.id}>
                  查看这版
                </A>
              )}
            </div>
          ))}
        </div>
      )}
      {d.selectedHistory && (
        <details className="inset">
          <summary>{t('之前选用的正文')}</summary>
          <p className="mt pre">{d.selectedHistory.text}</p>
        </details>
      )}
      <label className="field">
        {t('选用理由')}
        <input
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
        <Button onClick={() => save(selected.trim() || (d.selected ? '已选用' : undefined), true)}>
          保存记录
        </Button>
      </div>
      {d.versions?.length ? (
        <details className="growth-expand">
          <summary>
            {t('修改历史')} · {d.versions.length}
          </summary>
          <div className="stack-sm">
            <b>{t('从初稿到当前稿')}</b>
            <Diff before={d.firstText || d.versions.at(-1)!} after={d.text} mode="diff" />
            {d.versions.map((v, i) => (
              <div key={i} className="inset stack-xs">
                <p className="pre">{v}</p>
                {restore && (
                  <Button size="sm" onClick={() => restore(v)}>
                    {t('载入此版本')}
                  </Button>
                )}
              </div>
            ))}
          </div>
        </details>
      ) : null}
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
