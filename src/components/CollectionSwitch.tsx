import { useCollection } from '../collection'
import { A, t, useApp, useJob } from '../core'

export function CollectionSwitch({
  name,
  label,
  checked,
  disabled,
  title,
  onChange,
}: {
  name: string
  label: string
  checked: boolean
  disabled?: boolean
  title: string
  onChange: () => void
}) {
  return (
    <button
      type="button"
      className="collection-switch"
      role="switch"
      aria-label={t(name)}
      aria-checked={checked}
      disabled={disabled}
      title={t(title)}
      onClick={onChange}
    >
      <span>{t(label)}</span>
      <i aria-hidden="true" />
    </button>
  )
}

export function MasterSwitch({ compact = false }: { compact?: boolean }) {
  const { w } = useApp()
  const { status, control, switching, disconnected } = useCollection()
  const { run } = useJob()
  if (!status) return null
  const on = status.masterEnabled
  const state = !on
    ? '采集已关闭'
    : status.enabled && !status.paused && w.providers.grok
      ? '采集 · 含 AI'
      : status.publicFeed
        ? '采集 · 仅公开'
        : '采集 · 空闲'
  if (!w.me.owner)
    return compact ? (
      <A className="muted" title={t(on ? '采集设置' : '采集已关闭')} to="/settings#collection">
        {t('采集')}
      </A>
    ) : (
      <span className="small muted">{t('仅本机管理员可更改总开关')}</span>
    )
  const title = on
    ? '关闭所有工作区的在线采集，保留已有数据和来源设置。'
    : '按原设置恢复在线采集。已受保护暂停的检索仍需校验。'
  return (
    <CollectionSwitch
      name={compact ? '采集总开关' : '所有工作区的在线采集'}
      label={compact ? '采集' : state}
      checked={on}
      disabled={switching}
      title={disconnected ? '本机服务暂时无法连接。' : title}
      onChange={() => run(() => control('master', { enabled: !on }))}
    />
  )
}
