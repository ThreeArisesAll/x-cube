import { useId, useRef, useState } from 'react'
import type { Idea } from '../../shared/ideas'
import { ideaStages } from '../../shared/ideas'
import { goalFor } from '../../shared/creator'
import { useApp, t, useJob, request } from '../core'
import { Input, Select, Textarea, selectTextareaRange, Button, Modal, Segments } from '../components/ui'
import { BriefFields } from './Record'
import { MediaShelf } from './MediaShelf'
import { AudioNotes } from './AudioNotes'

type SaveAction = 'save' | 'extract' | 'delete'

export function localTime(at?: number) {
  if (!at) return ''
  const d = new Date(at)
  return new Date(at - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16)
}
export function IdeaForm({
  initial,
  close,
  onSaved,
  extract,
}: {
  initial: Partial<Idea>
  close: () => void
  onSaved?: (item: Idea) => void
  extract?: (material: Idea) => void
}) {
  const { w, reload, toast } = useApp()
  const { run, busy, error } = useJob()
  const [form, set] = useState({
    title: '',
    kind: '选题',
    topic: '',
    priority: '中',
    angle: '',
    goal: goalFor(w.prefs.goal),
    reason: '',
    images: [],
    notes: '',
    stage: '灵感',
    ...initial,
  } as Idea)
  const [links, change] = useState(initial.links?.join('\n') || '')
  const linkField = useRef<HTMLTextAreaElement>(null)
  const linkHint = useId()
  const [linkError, warn] = useState('')
  const [remove, confirm] = useState(false)
  const [recording, pause] = useState(false)
  const [importing, setImporting] = useState(false)
  const [saving, setSaving] = useState<SaveAction>()
  const canSave = !!form.title.trim() && !recording && !importing && !busy
  const importText = (file: File) =>
    run(async () => {
      if (!/\.(md|txt|markdown|srt|vtt)$/i.test(file.name) || file.size > 120000)
        throw Error('请选择 30,000 字以内的文本文件')
      const text = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer()).trim()
      const notes = [form.notes.trim(), text].filter(Boolean).join('\n\n')
      if (!text || text.includes('\u0000') || notes.length > 30000)
        throw Error('文件为空或追加后超过 30,000 字，原笔记已保留')
      set((prev) => ({
        ...prev,
        title: prev.title || file.name.replace(/\.[^.]+$/, '').slice(0, 180),
        notes,
      }))
    })
  const save = async (action: SaveAction = 'save') => {
    await run(async () => {
      const del = action === 'delete'
      const lines = [...links.matchAll(/\S[^\n]*/g)]
      const rows = lines.map(([line]) => line.trimEnd())
      const invalid = rows.findIndex(
        (s) => !/^https?:\/\/\S+$/i.test(s) || !URL.canParse(s) || s.length > 1400,
      )
      if (!del && (invalid >= 0 || rows.length > 12)) {
        warn(
          invalid < 0
            ? '最多保留 12 条来源链接'
            : rows[invalid].length > 1400
              ? '每条来源链接最多 1,400 个字符'
              : '每行填写一条完整的 http 或 https 链接',
        )
        const field = linkField.current!
        const i = invalid < 0 ? 12 : invalid
        const start = lines[i].index
        selectTextareaRange(field, start, start + rows[i].length)
        return
      }
      setSaving(action)
      const { result } = await request<{ result: Idea | true }>('action/idea', {
        ...form,
        due: form.due ?? null,
        links: rows,
        expected: initial.updated,
        delete: del,
      })
      await reload()
      if (result !== true) onSaved?.(result)
      toast(del ? '已删除' : form.kind === '选题' ? '已存入选题库' : '已存入素材库')
      close()
      if (action === 'extract' && result !== true) extract?.(result)
    })
    setSaving(undefined)
  }
  return (
    <Modal
      className="idea-form"
      title={initial.id ? '编辑选题或素材' : '收进创作库'}
      wide
      close={() => {
        if (!saving) close()
      }}
    >
      <div className="stack idea-fields" inert={!!saving}>
        <Segments
          label={t('选题与素材')}
          items={{ 选题: '选题', 素材: '素材' }}
          value={form.kind}
          disabled={recording || busy}
          onChange={(kind) => set({ ...form, kind })}
        />
        <div className={form.kind === '素材' ? 'idea-pair' : undefined}>
          <label className="field">
            <span>
              {t('标题')} <small className="muted">{t('必填')}</small>
            </span>
            <Input
              required
              data-initial-focus
              placeholder={t('一句话概括')}
              value={form.title}
              maxLength={180}
              onChange={(e) => set({ ...form, title: e.target.value })}
            />
          </label>
          {form.kind === '素材' && (
            <label className="field">
              {t('关联话题')}
              <Input
                value={form.topic}
                maxLength={240}
                onChange={(e) => set({ ...form, topic: e.target.value })}
              />
            </label>
          )}
        </div>
        {form.kind === '选题' && (
          <>
            <BriefFields value={form} set={(brief) => set({ ...form, ...brief })} />
            <div className="cols-3">
              <label className="field">
                {t('优先级')}
                <Select
                  value={form.priority}
                  onChange={(e) => set({ ...form, priority: e.target.value as Idea['priority'] })}
                >
                  {['高', '中', '低'].map((x) => (
                    <option key={x} value={x}>
                      {t(x)}
                    </option>
                  ))}
                </Select>
              </label>
              <label className="field">
                {t('准备阶段')}
                <Select
                  value={form.stage}
                  onChange={(e) => set({ ...form, stage: e.target.value as Idea['stage'] })}
                >
                  {ideaStages.map((x) => (
                    <option key={x} value={x}>
                      {t(x)}
                    </option>
                  ))}
                </Select>
              </label>
              <label className="field">
                {t('计划时间')}
                <Input
                  type="datetime-local"
                  value={localTime(form.due)}
                  onChange={(e) => set({ ...form, due: Date.parse(e.target.value) || undefined })}
                />
              </label>
            </div>
          </>
        )}
        <div className="idea-pair">
          <label className="field">
            <span>{t('素材与笔记')}</span>
            <Textarea
              value={form.notes}
              disabled={busy}
              maxLength={30000}
              rows={form.kind === '素材' ? 5 : 3}
              placeholder={t('记录自己的经历、数据或待核实的问题')}
              onChange={(e) => set({ ...form, notes: e.target.value })}
            />
            <small className="muted nums">
              {form.notes.length} / 30,000 {form.kind === '素材' && t('保存后可从本人原话提炼选题。')}
            </small>
          </label>
          <label className="field">
            <span>{t('来源链接（每行一条，最多 12 条）')}</span>
            <Textarea
              ref={linkField}
              rows={3}
              value={links}
              aria-invalid={!!linkError}
              aria-describedby={linkError ? linkHint : undefined}
              onChange={(e) => {
                warn('')
                change(e.target.value)
              }}
            />
            {linkError && (
              <small id={linkHint} className="bad" role="alert">
                {t(linkError)}
              </small>
            )}
          </label>
        </div>
        {form.kind === '素材' && (
          <div className="idea-pair idea-imports">
            <label className="field">
              {t('追加文本或逐字稿（UTF-8）')}
              <input
                type="file"
                disabled={busy}
                accept=".txt,.md,.markdown,.srt,.vtt"
                onChange={(e) => {
                  const file = e.target.files?.[0]
                  e.target.value = ''
                  if (file) void importText(file)
                }}
              />
            </label>
            <AudioNotes
              pause={pause}
              remaining={30000 - form.notes.trim().length - (form.notes.trim() ? 2 : 0)}
              append={(text, title) =>
                set((prev) => ({
                  ...prev,
                  title: prev.title || title,
                  notes: [prev.notes.trim(), text].filter(Boolean).join('\n\n'),
                }))
              }
            />
          </div>
        )}
        <MediaShelf
          value={form.images}
          onImport={setImporting}
          onChange={(images) => set((prev) => ({ ...prev, images }))}
        />
      </div>
      <footer className="idea-footer stack-xs">
        {error && (
          <p className="bad small" role="alert">
            {t(error)}
          </p>
        )}
        <div className="actions">
          <Button tone="primary" busy={saving === 'save'} disabled={!canSave} onClick={() => save()}>
            保存到创作库
          </Button>
          {form.kind === '素材' && extract && (
            <Button
              busy={saving === 'extract'}
              disabled={!canSave || !form.notes.trim()}
              onClick={() => save('extract')}
            >
              保存并提炼选题
            </Button>
          )}
          {initial.id && (
            <Button
              tone="danger"
              busy={saving === 'delete'}
              disabled={busy || recording || importing}
              onClick={() => (remove ? save('delete') : confirm(true))}
            >
              {t(remove ? '确认删除' : '删除')}
            </Button>
          )}
          <Button disabled={busy} onClick={close}>
            取消
          </Button>
        </div>
      </footer>
    </Modal>
  )
}
