import { useApp, useJob, t } from '../core'
export function WriterSelect() {
  const { w, act } = useApp()
  const { run, busy } = useJob()
  return (
    <div className="stack-xs">
      <label className="field">
        {t('写作服务')}
        <select
          value={w.prefs.writer || 'grok'}
          disabled={busy}
          onChange={(e) => {
            const writer = e.target.value
            void run(() => act('prefs', { writer }, '已保存写作服务'))
          }}
        >
          <option value="grok">{t('SuperGrok · 本机订阅')}</option>
          <option value="codex">{t('Codex · 本机 ChatGPT 登录')}</option>
        </select>
      </label>
      <small className="muted">
        {t('用于此工作区的手动写作。浏览器扩展单独设置，X 搜索仍由 SuperGrok 提供。')}
      </small>
    </div>
  )
}
