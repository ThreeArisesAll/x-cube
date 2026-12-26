import { useState } from 'react'
import type { Idea } from '../../shared/ideas'
import { ideaStages } from '../../shared/ideas'
import { goalFor } from '../../shared/creator'
import { useApp, t, useJob, request } from '../core'
import { Button, Modal, Segments } from '../components/ui'
import { BriefFields } from './Record'
import { MediaShelf } from './MediaShelf'
import { AudioNotes } from './AudioNotes'

export function localTime(at?: number) {
  if (!at) return ''
  const d = new Date(at)
  return new Date(at - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16)
}
export function IdeaForm({
  initial,
  close,
  extract,
}: {
  initial: Partial<Idea>
  close: () => void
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
  const [remove, confirm] = useState(false)
  const [recording, pause] = useState(false)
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
  const save = (del = false, suggest = false) =>
    run(async () => {
      const rows = links
        .split(/\n/)
        .map((s) => s.trim())
        .filter(Boolean)
      if (!del && rows.some((s) => !/^https?:\/\/\S+$/i.test(s)))
        throw Error('每行填写一条完整的 http 或 https 链接')
      const { result } = await request<{ result: Idea | true }>('action/idea', {
        ...form,
        due: form.due ?? null,
        links: rows,
        expected: initial.updated,
        delete: del,
      })
      await reload()
      toast(del ? '已删除' : form.kind === '选题' ? '已存入选题库' : '已存入素材库')
      close()
      if (suggest && result !== true) extract?.(result)
    })
  return (
    <Modal title={initial.id ? '编辑选题或素材' : '收进创作库'} wide close={close}>
      <div className="stack">
        <Segments
          items={{ 选题: '选题', 素材: '素材' }}
          value={form.kind}
          onChange={(kind) => {
            if (!recording && !busy) set({ ...form, kind })
          }}
        />
        <label className="field">
          {t('标题')}
          <input
            placeholder={t('一句话概括')}
            value={form.title}
            maxLength={180}
            onChange={(e) => set({ ...form, title: e.target.value })}
          />
        </label>
        {form.kind === '选题' ? (
          <>
            <BriefFields value={form} set={(brief) => set({ ...form, ...brief })} />
            <div className="cols-3">
              <label className="field">
                {t('优先级')}
                <select
                  value={form.priority}
                  onChange={(e) => set({ ...form, priority: e.target.value as Idea['priority'] })}
                >
                  {['高', '中', '低'].map((x) => (
                    <option key={x} value={x}>
                      {t(x)}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                {t('准备阶段')}
                <select
                  value={form.stage}
                  onChange={(e) => set({ ...form, stage: e.target.value as Idea['stage'] })}
                >
                  {ideaStages.map((x) => (
                    <option key={x} value={x}>
                      {t(x)}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                {t('计划时间')}
                <input
                  type="datetime-local"
                  value={localTime(form.due)}
                  onChange={(e) => set({ ...form, due: Date.parse(e.target.value) || undefined })}
                />
              </label>
            </div>
          </>
        ) : (
          <label className="field">
            {t('关联话题')}
            <input
              value={form.topic}
              maxLength={240}
              onChange={(e) => set({ ...form, topic: e.target.value })}
            />
          </label>
        )}
        {form.kind === '素材' && (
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
        )}
        {form.kind === '素材' && (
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
        )}
        <label className="field">
          {t('素材与笔记')}
          <textarea
            value={form.notes}
            disabled={busy}
            maxLength={30000}
            rows={form.kind === '素材' ? 7 : 3}
            placeholder={t('记录自己的经历、数据或待核实的问题')}
            onChange={(e) => set({ ...form, notes: e.target.value })}
          />
          <small className="muted">
            {form.notes.length} / 30,000 {form.kind === '素材' && t('保存后可从本人原话提炼选题。')}
          </small>
        </label>
        <label className="field">
          {t('来源链接（每行一条，最多 12 条）')}
          <textarea rows={3} value={links} onChange={(e) => change(e.target.value)} />
        </label>
        <MediaShelf value={form.images} onChange={(images) => set({ ...form, images })} />
        {error && <p className="bad">{error}</p>}
        <div className="actions">
          <Button
            tone="primary"
            busy={busy}
            disabled={recording || !form.title.trim()}
            onClick={() => save()}
          >
            保存到创作库
          </Button>
          {form.kind === '素材' && extract && (
            <Button
              disabled={busy || recording || !form.notes.trim() || !form.title.trim()}
              onClick={() => save(false, true)}
            >
              保存并提炼选题
            </Button>
          )}
          {initial.id && (
            <Button tone="danger" disabled={busy} onClick={() => (remove ? save(true) : confirm(true))}>
              {t(remove ? '确认删除' : '删除')}
            </Button>
          )}
          <Button disabled={busy} onClick={close}>
            取消
          </Button>
        </div>
      </div>
    </Modal>
  )
}
