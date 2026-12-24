import { useState } from 'react'
import type { Idea } from '../../shared/ideas'
import { ideaStages } from '../../shared/ideas'
import { goalFor } from '../../shared/creator'
import { useApp, t, useJob, request } from '../core'
import { Button, Modal, Segments } from '../components/ui'
import { BriefFields } from './Record'
import { MediaShelf } from './MediaShelf'

export function localTime(at?: number) {
  if (!at) return ''
  const d = new Date(at)
  return new Date(at - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16)
}
export function IdeaForm({ initial, close }: { initial: Partial<Idea>; close: () => void }) {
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
  const save = (del = false) =>
    run(async () => {
      const rows = links
        .split(/\n/)
        .map((s) => s.trim())
        .filter(Boolean)
      if (!del && rows.some((s) => !/^https?:\/\/\S+$/i.test(s)))
        throw Error('每行填写一条完整的 http 或 https 链接')
      await request('action/idea', {
        ...form,
        due: form.due ?? null,
        links: rows,
        expected: initial.updated,
        delete: del,
      })
      await reload()
      toast(del ? '已删除' : form.kind === '选题' ? '已存入选题库' : '已存入素材库')
      close()
    })
  return (
    <Modal title={initial.id ? '编辑选题或素材' : '收进创作库'} wide close={close}>
      <div className="stack">
        <Segments
          items={{ 选题: '选题', 素材: '素材' }}
          value={form.kind}
          onChange={(kind) => set({ ...form, kind })}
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
        <label className="field">
          {t('素材与笔记')}
          <textarea
            value={form.notes}
            maxLength={5000}
            placeholder={t('记录自己的经历、数据或待核实的问题')}
            onChange={(e) => set({ ...form, notes: e.target.value })}
          />
        </label>
        <label className="field">
          {t('来源链接（每行一条，最多 12 条）')}
          <textarea rows={3} value={links} onChange={(e) => change(e.target.value)} />
        </label>
        <MediaShelf value={form.images} onChange={(images) => set({ ...form, images })} />
        {error && <p className="bad">{error}</p>}
        <div className="actions">
          <Button tone="primary" busy={busy} disabled={!form.title.trim()} onClick={() => save()}>
            保存到创作库
          </Button>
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
