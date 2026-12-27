import { useState } from 'react'
import { Sparkles } from 'lucide-react'
import type { Idea } from '../../shared/ideas'
import { localPitches, ownLines, speakers, type Pitch } from '../../shared/extraction'
import { Input, Select, Textarea, Button, Modal, Tag } from '../components/ui'
import { WriterSelect } from '../components/WriterSelect'
import { request, t, useApp, A, useJob } from '../core'

export function EvidenceNote({ idea }: { idea: Idea }) {
  const { w } = useApp()
  const e = idea.evidence
  if (!e) return null
  const source = w.ideas?.find((i) => i.id === e.materialId)
  return (
    <div className="source-note stack-xs">
      <div className="small line wrap">
        <Tag>{e.speaker || '本人原话'}</Tag>
        <A to={'/studio?tab=ideas#material-' + e.materialId} className="link">
          {e.title}
        </A>
      </div>
      <p>{e.quote}</p>
      {source?.updated !== e.revision && (
        <small className="warn">{t('来源素材已变化，以上保留提炼时的原话。')}</small>
      )}
    </div>
  )
}

export function ExtractIdeas({ material, close }: { material: Idea; close: () => void }) {
  const { w, reload, toast } = useApp()
  const { run, busy, error } = useJob()
  const [speaker, choose] = useState<string | null>('')
  const [rows, set] = useState<(Pitch & { selected: boolean })[]>([])
  const [saved, done] = useState<Idea[]>([])
  const [hint, setHint] = useState('')
  const names = speakers(material.notes)
  const lines = ownLines(material.notes, speaker)
  const source = { id: material.id, expected: material.updated, speaker }
  const selected = rows.filter((r) => r.selected)
  const used = (quote: string) =>
    w.ideas?.some(
      (i) =>
        i.evidence?.materialId === material.id &&
        i.evidence.speaker === speaker &&
        i.evidence.quote === quote,
    )
  function update(i: number, patch: Partial<(typeof rows)[number]>) {
    set(rows.map((r, j) => (i === j ? { ...r, ...patch } : r)))
  }
  const show = (pitches: Pitch[]) => {
    set(pitches.map((r) => ({ ...r, selected: !used(r.quote) })))
    setHint(pitches.length ? '' : '没有找到可核对的完整短句，试试补充材料或调整发言人。')
  }
  const extract = () =>
    run(async () => {
      const pitches = await request<Pitch[]>('editorial/extract', source)
      show(pitches)
    })
  const save = () =>
    run(async () => {
      const { result } = await request<{ result: Idea[] }>('action/pitches', {
        ...source,
        pitches: selected,
      })
      done(result)
      await reload()
      toast('已存入选题库')
    })
  return (
    <Modal wide title="从原话提选题" close={close}>
      <div className="stack">
        <b>{material.title}</b>
        {saved.length ? (
          <>
            <p className="good">
              {t('已存入选题库')} · {saved.length}
            </p>
            {saved.map((i) => (
              <div className="between inset" key={i.id}>
                <b>{i.title}</b>
                <A className="btn primary sm" to={'/studio?idea=' + i.id}>
                  带入起草
                </A>
              </div>
            ))}
            <div>
              <Button onClick={close}>返回创作库</Button>
            </div>
          </>
        ) : (
          <>
            <label className="field">
              {t('哪些是你的原话？')}
              <Select
                disabled={busy}
                value={speaker === null ? 'all' : speaker ? 'by:' + speaker : ''}
                onChange={(e) => {
                  const v = e.target.value
                  choose(v === 'all' ? null : v.slice(3))
                  set([])
                  setHint('')
                }}
              >
                <option value="">{t('请选择原话范围')}</option>
                {names.map((name) => (
                  <option value={'by:' + name} key={name}>
                    {t('仅发言人')} · {name}
                  </option>
                ))}
                <option value="all">{t('我确认全文都是我的原话')}</option>
              </Select>
              <small className="muted">
                {t('多人逐字稿请按「姓名：发言」分行。只取所选发言人的行，跳过未署名和其他人的内容。')}
              </small>
            </label>
            {lines.length > 0 && (
              <details className="inset">
                <summary>
                  {t('核对原文范围')} · {lines.length} {t('行')}
                </summary>
                <p className="pre mt extract-lines">{lines.join('\n')}</p>
              </details>
            )}
            <div className="actions">
              <Button disabled={!lines.length || busy} onClick={() => show(localPitches(lines))}>
                本地摘句
              </Button>
              <Button tone="primary" disabled={!lines.length} busy={busy} onClick={extract}>
                <Sparkles />
                {t('AI 提炼选题')}
              </Button>
              <WriterSelect />
            </div>
            <small className="muted">
              {t('本地摘句不联网。AI 只接收上面选定的原文和档案中的定位、读者，使用所选服务额度。')}
            </small>
            {hint && <p className="muted">{t(hint)}</p>}
            {rows.map((row, i) => (
              <div className="inset stack-sm" key={row.quote}>
                <label className="line start">
                  <input
                    type="checkbox"
                    disabled={busy || used(row.quote)}
                    checked={row.selected}
                    onChange={(e) => update(i, { selected: e.target.checked })}
                  />
                  <span className="grow">{row.quote}</span>
                  {used(row.quote) ? <Tag>已入库</Tag> : <Tag tone="good">已核对原文</Tag>}
                </label>
                {!used(row.quote) && (
                  <div className="stack-sm">
                    <label className="field">
                      {t('选题标题')}
                      <Input
                        maxLength={180}
                        value={row.title}
                        onChange={(e) => update(i, { title: e.target.value })}
                      />
                    </label>
                    <label className="field">
                      {t('切入角度')}
                      <Textarea
                        rows={2}
                        maxLength={600}
                        value={row.angle}
                        onChange={(e) => update(i, { angle: e.target.value })}
                      />
                    </label>
                    <label className="field">
                      {t('待核实')}
                      <Input
                        maxLength={1000}
                        value={row.check}
                        onChange={(e) => update(i, { check: e.target.value })}
                      />
                    </label>
                  </div>
                )}
              </div>
            ))}
            {error && <p className="bad">{error}</p>}
            {!!rows.length && (
              <div className="actions">
                <Button
                  busy={busy}
                  disabled={!selected.length || selected.some((r) => !r.title.trim() || !r.angle.trim())}
                  tone="primary"
                  onClick={save}
                >
                  {t('保存所选选题')} · {selected.length}
                </Button>
                <Button onClick={close}>取消</Button>
              </div>
            )}
          </>
        )}
      </div>
    </Modal>
  )
}
