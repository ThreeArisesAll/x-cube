import { Select } from './ui'
import { useApp, useJob, t } from '../core'
export function WriterSelect() {
  const { w, act } = useApp()
  const { run, busy } = useJob()
  return (
    <label className="line writer-choice">
      {t('写作服务')}
      <Select
        className="fit"
        value={w.prefs.writer || 'grok'}
        disabled={busy}
        onChange={(e) => {
          const writer = e.target.value
          void run(() => act('prefs', { writer }, '已保存写作服务'))
        }}
      >
        <option value="grok">{t('SuperGrok · 本机订阅')}</option>
        <option value="codex">{t('Codex · 本机 ChatGPT 登录')}</option>
      </Select>
    </label>
  )
}
