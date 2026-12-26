import { t, useApp } from '../core'
import type { Background } from '../../shared/editorial'

export const emptyBackground: Background = { facts: '', privateNotes: '' }

export function BackgroundFields({
  value,
  change,
  disabled = false,
}: {
  value: Background
  change: (v: Background) => void
  disabled?: boolean
}) {
  const { w, toast } = useApp()
  const materials = w.ideas?.filter((i) => i.kind === '素材' && i.notes)
  return (
    <details className="compose-options">
      <summary>
        {t('背景资料')}{' '}
        <span className="muted small">{t(value.facts || value.privateNotes ? '已填写' : '选填')}</span>
      </summary>
      <div className="stack-sm">
        <label className="field">
          {t('给 AI 核对的事实')}
          <textarea
            className="short-copy"
            rows={4}
            disabled={disabled}
            value={value.facts}
            maxLength={6000}
            placeholder={t('可公开的人物、时间线、数据口径和来源链接')}
            onChange={(e) => change({ ...value, facts: e.target.value })}
          />
          <small className="muted">
            {t('随稿保存。AI 起草、改语气、审阅、按批注修改、生成小红书版和分镜时会发送此栏。')}
          </small>
        </label>
        {!!materials?.length && (
          <select
            disabled={disabled}
            aria-label={t('追加参考素材')}
            value=""
            onChange={(e) => {
              const note = materials.find((i) => i.id === e.target.value)
              if (!note) return
              const facts = [value.facts, note.notes, ...note.links].filter(Boolean).join('\n')
              if (facts.length > 6000) return toast('背景资料超出 6,000 字，请摘取所需部分')
              change({ ...value, facts })
            }}
          >
            <option value="">{t('追加参考素材')}</option>
            {materials.map((i) => (
              <option key={i.id} value={i.id}>
                {i.title}
              </option>
            ))}
          </select>
        )}
        <label className="field">
          {t('仅本机备注')}
          <textarea
            className="short-copy"
            rows={3}
            disabled={disabled}
            maxLength={6000}
            value={value.privateNotes}
            placeholder={t('不可公开的细节、提醒自己核实的事项')}
            onChange={(e) => change({ ...value, privateNotes: e.target.value })}
          />
          <small className="muted">
            {t('只保存在当前工作区，不发给 AI，不进入正文或对外导出的图文。')}
          </small>
        </label>
      </div>
    </details>
  )
}
