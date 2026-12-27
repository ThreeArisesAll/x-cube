import { createContext, useContext, useState, useEffect, useLayoutEffect, useRef } from 'react'
import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode } from 'react'
import { feedName, jobTime, useCollection } from '../collection'
import { useLocation } from 'react-router-dom'
import { createPortal } from 'react-dom'
import {
  ArrowRight,
  ChevronDown,
  Copy,
  Info,
  LoaderCircle,
  Clock,
  Check,
  X,
  RefreshCw,
  Search,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { A, Notices, notify, clock, copy, useTitle, t, md, useApp } from '../core'
import { Input } from './Fields'
export { Input, Select, Textarea, selectTextareaRange } from './Fields'
export function Button({
  children,
  tone = '',
  size = '',
  busy = false,
  className = '',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { tone?: string; size?: string; busy?: boolean }) {
  return (
    <button
      type="button"
      {...props}
      aria-busy={busy || props['aria-busy']}
      disabled={busy || props.disabled}
      className={['btn', tone, size, className].join(' ')}
    >
      {busy && <LoaderCircle className="spin" />}
      {typeof children === 'string' ? t(children) : children}
    </button>
  )
}
export function SearchField({
  label,
  placeholder = label,
  ...props
}: InputHTMLAttributes<HTMLInputElement> & { label: string }) {
  return (
    <label className="search-field">
      <Search size={16} />
      <Input {...props} type="search" aria-label={t(label)} placeholder={t(placeholder)} />
    </label>
  )
}
export function Next({ to, children }: { to: string; children: ReactNode }) {
  return (
    <A className="link line" to={to}>
      {typeof children === 'string' ? t(children) : children}
      <ArrowRight size={14} />
    </A>
  )
}
export function CopyButton({
  value,
  label = '复制',
  className = '',
}: {
  value: string
  label?: string
  className?: string
}) {
  const [done, set] = useState(false)
  return (
    <Button
      size="sm"
      className={className}
      onClick={async () => {
        if (await copy(value)) {
          set(true)
          setTimeout(() => set(false), 1500)
        }
      }}
    >
      {done ? <Check /> : <Copy />}
      {t(done ? '已复制' : label)}
    </Button>
  )
}
export const HeadingSlot = createContext<HTMLElement | null | undefined>(undefined)
export function PageHeading({ title }: { title: string }) {
  const target = useContext(HeadingSlot)
  const heading = <h1 title={t(title)}>{t(title)}</h1>
  return target === undefined ? heading : target ? createPortal(heading, target) : null
}
export function Header({ title, sub, side }: { title: string; sub?: ReactNode; side?: ReactNode }) {
  useTitle(title)
  return (
    <header className="page-title">
      <PageHeading title={title} />
      {sub && <div className="muted subtitle">{typeof sub === 'string' ? t(sub) : sub}</div>}
      {side && <div className="side">{side}</div>}
    </header>
  )
}
export function Fresh({ label = '数据更新于' }: { label?: string }) {
  const { w, reload } = useApp()
  const { status, disconnected, control } = useCollection()
  const { pathname, search } = useLocation()
  const q = new URLSearchParams(search)
  const [busy, set] = useState(false)
  const account = pathname.endsWith('/account') && q.get('tab') !== 'brief'
  const kind = pathname.endsWith('/signals')
    ? 'reports'
    : account
      ? 'author'
      : pathname.endsWith('/accounts')
        ? 'profile'
        : pathname.endsWith('/articles')
          ? q.get('zone') === 'overseas'
            ? 'overseas'
            : 'articles'
          : q.get('tab') === 'surge'
            ? 'refresh'
            : 'recent'
  const feed = status?.queue.find((f) => f.kind === kind)
  const ongoing = status?.running?.kind === kind && status.running.target === feed?.target
  const lastProfile = account
    ? w.people.find((p) => p.handle.toLowerCase() === w.me.handle.toLowerCase())?.history.at(-1)?.at
    : undefined
  const stamp = lastProfile ?? w.dataAt
  const hasData = account
    ? !!lastProfile
    : !!w.research?.radar?.weekly.current.count ||
      !!w.research?.brief?.recent ||
      !!w.liveAccounts?.total ||
      !!w.daily?.rows.length ||
      !!w.daily?.accounts.length ||
      !!w.collectionView?.posts ||
      !!w.posts.length ||
      w.people.some((p) => p.history.length)
  const stale = (status?.now ?? Date.now()) - stamp > 90 * 60000
  const poolStatus = status?.publicFeed && ['recent', 'refresh', 'profile', 'author'].includes(kind)
  const cooling = !!(poolStatus && status.publicCooldown && status.publicCooldown > status.now)
  const timelinesPaused = poolStatus && (status.timelineUntil ?? 0) > status.now
  const detailsPaused = poolStatus && (status.detailsUntil ?? 0) > status.now
  const delayed = !!(
    poolStatus &&
    (!status.publicHeartbeat || status.now - status.publicHeartbeat > 240000)
  )
  const off = status?.masterEnabled === false
  const searchFeed =
    !poolStatus && status?.masterEnabled && status.enabled && !status.paused && w.providers.grok
      ? feed
      : undefined
  const state = disconnected
    ? '服务未连接'
    : off
      ? '采集已关闭'
      : !w.me.id
        ? '自动刷新'
        : cooling || (timelinesPaused && detailsPaused)
          ? '作者池冷却中'
          : timelinesPaused
            ? '作者时间线暂停'
            : detailsPaused
              ? '单帖回访暂停'
              : delayed
                ? '等待作者池更新'
                : poolStatus
                  ? '作者池运行中'
                  : status?.enabled && status.paused
                    ? '保护暂停'
                    : ongoing
                      ? '正在采集…'
                      : feed?.queued
                        ? '已排队'
                        : status?.enabled && feed
                          ? (feed.due > status.now ? t('下次') + ' ' : '') + jobTime(status, feed)
                          : status && !status.enabled && w.providers.grok
                            ? '开启自动采集'
                            : '本地数据'
  const link = !w.me.id
    ? '/methodology/rankings'
    : status && feed
      ? '/settings#collection'
      : '/settings#data'
  const title = !w.me.id
    ? t('自动刷新')
    : poolStatus
      ? cooling
        ? '公开数据服务暂时冷却，约 ' + clock(status.publicCooldown!) + ' 后再查'
        : '点击查看作者池、采集批次和更新时间'
      : status && feed
        ? feedName(feed) +
          ' · ' +
          (feed.success
            ? '上次成功 ' + new Date(feed.success).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai' })
            : '暂无独立采集记录') +
          ' · ' +
          (status.running ? '正在采集 ' + feedName(status.running) : '点击查看后台采集情况')
        : '本地更新记录'
  const requestNow = async () => {
    set(true)
    try {
      if (poolStatus && account) await control('priority', { handle: w.me.handle })
      else if (searchFeed) await control('run', { key: searchFeed.key })
      else await reload()
    } catch (e) {
      notify((e as Error).message)
    } finally {
      set(false)
    }
  }
  return (
    <div className="fresh small line muted" title={title}>
      <Clock size={14} />
      <span>
        {hasData ? (
          <>
            {t(label)} {stale ? md(stamp) + ' ' : ''}
            {clock(stamp)}
            {stale ? ' · ' + t('数据滞后') : ''}
          </>
        ) : (
          t('尚无快照')
        )}
      </span>
      <span>·</span>
      <A to={link} className="line gap4">
        <i
          className={
            'collection-dot ' +
            (off
              ? 'off'
              : disconnected ||
                  cooling ||
                  delayed ||
                  (!poolStatus && status?.enabled && status.paused) ||
                  stale
                ? 'warn'
                : w.me.id && !status?.enabled && !poolStatus
                  ? 'off'
                  : '')
          }
        />
        {t(state)}
      </A>
      <button
        className="icon"
        disabled={busy || (!!searchFeed && (ongoing || searchFeed.queued))}
        title={t(
          poolStatus && account
            ? '检查时间线'
            : searchFeed
              ? '立即采集此来源 · 使用订阅内额度'
              : '刷新页面',
        )}
        aria-label={t(poolStatus && account ? '检查时间线' : searchFeed ? '立即采集' : '刷新页面')}
        onClick={requestNow}
      >
        <RefreshCw size={13} className={busy || (searchFeed && ongoing) ? 'spin' : ''} />
      </button>
    </div>
  )
}
export function Box({
  title,
  icon: Icon,
  extra,
  sub,
  children,
  className = '',
  id,
  flat = false,
}: {
  title?: ReactNode
  icon?: LucideIcon
  extra?: ReactNode
  sub?: ReactNode
  children?: ReactNode
  className?: string
  id?: string
  flat?: boolean
}) {
  return (
    <section className={'box ' + className} id={id}>
      {(title || extra) && (
        <header className="box-head between">
          <div className="line grow">
            {Icon && (
              <span className="box-icon">
                <Icon size={16} />
              </span>
            )}
            <div className="grow">
              <h2>{typeof title === 'string' ? t(title) : title}</h2>
              {sub && <div className="subtle small">{typeof sub === 'string' ? t(sub) : sub}</div>}
            </div>
          </div>
          {extra}
        </header>
      )}
      {flat ? children : <div className="box-pad">{children}</div>}
    </section>
  )
}
export function Tag({
  children,
  tone = '',
  title,
}: {
  children: ReactNode
  tone?: string
  title?: string
}) {
  return (
    <span title={title} className={'tag ' + tone}>
      {typeof children === 'string' ? t(children) : children}
    </span>
  )
}
export function Segments<T extends string>({
  items,
  value,
  onChange,
  label,
  disabled,
  style = '',
}: {
  items: Record<T, string>
  value: string
  onChange: (k: T) => void
  label?: string
  disabled?: boolean
  style?: string
}) {
  return (
    <div className={'segments ' + style} role="group" aria-label={label}>
      {(Object.keys(items) as T[]).map((key) => (
        <button
          type="button"
          key={key}
          disabled={disabled}
          aria-pressed={key === value}
          onClick={() => onChange(key)}
        >
          {t(items[key])}
        </button>
      ))}
    </div>
  )
}
export function Help({ children, label = '怎么算的' }: { children: ReactNode; label?: string }) {
  const [active, set] = useState(false)
  return (
    <>
      <button className="icon" title={label} aria-label={label} onClick={() => set(true)}>
        <Info size={14} />
      </button>
      {active && (
        <Modal title={label} close={() => set(false)}>
          <div className="prose">{children}</div>
        </Modal>
      )}
    </>
  )
}
export function Modal({
  title,
  extra,
  close,
  children,
  wide = false,
  className = '',
}: {
  title: string
  extra?: ReactNode
  close: () => void
  children: ReactNode
  wide?: boolean
  className?: string
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const modal = ref.current!
    modal.showModal()
    modal.querySelector<HTMLElement>('[data-initial-focus]')?.focus({ preventScroll: true })
    return () => {
      modal.close()
    }
  }, [])
  return createPortal(
    <dialog
      aria-label={t(title)}
      className={'modal ' + (wide ? 'wide ' : '') + className}
      ref={ref}
      onCancel={(e) => {
        e.preventDefault()
        e.stopPropagation()
        close()
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) close()
      }}
    >
      <div className="modal-inner">
        <header className="between">
          <h2>{t(title)}</h2>
          {extra}
          <button className="icon" aria-label={t('关闭')} onClick={close}>
            <X size={18} />
          </button>
        </header>
        {children}
      </div>
      <Notices />
    </dialog>,
    document.body,
  )
}
export function Avatar({ name, src, size = 28 }: { name: string; src?: string; size?: number }) {
  const [fail, set] = useState(false)
  return (
    <span
      className="avatar"
      style={{
        width: size,
        height: size,
        fontSize: Math.floor(size * 0.43),
      }}
    >
      {src && !fail ? (
        <img alt={name} src={src} onError={() => set(true)} loading="lazy" referrerPolicy="no-referrer" />
      ) : (
        Array.from(name)[0]
      )}
    </span>
  )
}
export function Fold({
  title,
  children,
  open = false,
  defer = false,
  id,
}: {
  title: ReactNode
  children: ReactNode
  open?: boolean
  defer?: boolean
  id?: string
}) {
  const [started, start] = useState(!defer || open)
  return (
    <details
      id={id}
      className="box fold"
      open={open}
      onToggle={(e) => {
        if (!started && e.currentTarget.open) start(true)
      }}
    >
      <summary className="between">
        {typeof title === 'string' ? t(title) : title}
        <ChevronDown size={16} />
      </summary>
      {started && <div className="box-pad">{children}</div>}
    </details>
  )
}
export function Busy({ children = '加载中…' }: { children?: ReactNode }) {
  return (
    <div role="status" className="busy line muted">
      <LoaderCircle size={17} className="spin" />
      {typeof children === 'string' ? t(children) : children}
    </div>
  )
}
export function Meter({ value, min = 0, max = 100 }: { value: number; min?: number; max?: number }) {
  return (
    <div className="meter">
      <i
        style={{ width: Math.min(100, Math.max(0, (100 * (value - min)) / Math.max(max - min, 1))) + '%' }}
      />
    </div>
  )
}
export function Expand({ text, lines = 3 }: { text: string; lines?: number }) {
  const [open, toggle] = useState(false)
  const [clipped, mark] = useState(false)
  const body = useRef<HTMLParagraphElement>(null)
  useEffect(() => {
    const node = body.current
    if (!node || open) return
    const measure = () => mark(node.scrollHeight > node.clientHeight + 1)
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(node)
    return () => observer.disconnect()
  }, [open, text, lines])
  return (
    <div className="expand">
      <p ref={body} className={open ? 'pre' : 'clamp pre'} style={{ WebkitLineClamp: lines }}>
        {text}
      </p>
      {(open || clipped) && (
        <button className="link small" aria-expanded={open} onClick={() => toggle(!open)}>
          {t(open ? '收起' : '展开')}
        </button>
      )}
    </div>
  )
}
