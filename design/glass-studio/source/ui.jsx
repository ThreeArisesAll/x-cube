import React, { createContext, useContext, useEffect, useRef, useState } from 'react'
import { icons as Lucide } from './icons.js'
import { photos, navGroups, allRoutes, routeNames } from './data.js'
export const Context = createContext(null)
export function useDesk() {
  return useContext(Context)
}
export function Icon({ name, size = 18, stroke = 1.75, ...rest }) {
  const Glyph = Lucide[name]
  return Glyph ? <Glyph aria-hidden="true" size={size} strokeWidth={stroke} {...rest} /> : null
}
export function Btn({
  icon,
  end,
  size = 18,
  variant = '',
  children,
  to,
  onClick,
  className = '',
  ...props
}) {
  const { go } = useDesk()
  const cls = 'btn ' + variant + ' ' + className + (!children ? ' only' : '')
  const body = (
    <>
      {icon && <Icon name={icon} size={size} />}
      {children}
      {end && <Icon name={end} size={size} />}
    </>
  )
  if (to && !props.disabled)
    return (
      <a
        href={'#' + to}
        className={cls}
        onClick={(e) => {
          if (e.metaKey || e.ctrlKey || e.shiftKey) return
          e.preventDefault()
          if (onClick?.(e) !== false) go(to)
        }}
        {...props}
      >
        {body}
      </a>
    )
  return (
    <button type="button" className={cls} onClick={onClick} {...props}>
      {body}
    </button>
  )
}
export const IB = ({ label, ...props }) => (
  <Btn aria-label={label} title={label} variant="plain" {...props} />
)
export function Toggle({ checked, onChange, children, disabled, title }) {
  return (
    <button
      type="button"
      role="switch"
      disabled={disabled}
      aria-checked={!!checked}
      aria-label={title}
      className="toggle"
      onClick={() => onChange(!checked)}
    >
      <span className="lever" />
      {children}
    </button>
  )
}
export function Tabs({ list, value, set, kind = '', label = '切换视图' }) {
  const rail = useRef(null)
  const active = useRef(null)
  useEffect(() => {
    const a = active.current,
      t = rail.current
    if (a && t && t.scrollWidth > t.clientWidth + 2) {
      t.scrollLeft = Math.max(0, a.offsetLeft - (t.clientWidth - a.offsetWidth) / 2)
    }
  }, [value])
  return (
    <div className={'tabs ' + kind} role="group" aria-label={label} ref={rail}>
      {list.map((it) => {
        const [id, text, ic] = Array.isArray(it) ? it : [it, it]
        return (
          <button
            type="button"
            ref={id === value ? active : null}
            aria-pressed={value === id}
            onFocus={(e) => {
              const n = e.currentTarget,
                m = rail.current
              if (!m) return
              const a = n.getBoundingClientRect(),
                b = m.getBoundingClientRect()
              if (a.left < b.left || a.right > b.right)
                m.scrollLeft += a.left + a.width / 2 - b.left - b.width / 2
            }}
            key={id}
            onClick={() => set(id)}
          >
            {ic && <Icon name={ic} size={16} />}
            {text}
          </button>
        )
      })}
    </div>
  )
}
export const Photo = ({ id = 0, alt, className = '', ...rest }) => (
  <div className={'photo ' + className} {...rest}>
    <img
      src="assets/reportage.webp"
      alt={alt ?? photos[id]}
      draggable="false"
      style={{
        objectPosition: (id % 2 ? 75 : 25) + '% ' + (id > 1 ? 75 : 25) + '%',
        left: id % 2 ? '-100%' : 0,
        top: id > 1 ? '-100%' : 0,
      }}
    />
  </div>
)
export const Metric = ({ value, children }) => (
  <span className="metric">
    <b>{value}</b>
    {children}
  </span>
)
export function Tag({ children, tone = '', icon }) {
  return (
    <span className={'tag ' + tone}>
      {icon && <Icon name={icon} size={14} />}
      {children}
    </span>
  )
}
export function Check({ checked, onChange, children, disabled, ...props }) {
  return (
    <label className={'check' + (disabled ? ' disabled' : '')}>
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        disabled={disabled}
        {...props}
      />
      <span className="checkmark">{checked && <Icon name="Check" size={14} stroke={2.3} />}</span>
      {children}
    </label>
  )
}
export const Field = ({ label, help, error, children, className = '' }) => (
  <label className={'field ' + className + (error ? ' invalid' : '')}>
    <span>{label}</span>
    {children}
    {(error || help) && <small className={error ? 'error' : ''}>{error || help}</small>}
  </label>
)
export function Search({ value, set, placeholder = '搜索', autoFocus = false }) {
  return (
    <div className="search">
      <Icon name="Search" />
      <input
        aria-label={placeholder}
        autoFocus={autoFocus}
        placeholder={placeholder}
        value={value}
        onChange={(e) => set(e.target.value)}
        type="search"
      />
      {value && <IB icon="X" label="清空搜索" size={16} onClick={() => set('')} />}
    </div>
  )
}
export function MenuSelect({ value, list, set, label = '选择', className = '' }) {
  return (
    <label className={'select ' + className}>
      <select aria-label={label} value={value} onChange={(e) => set(e.target.value)}>
        {list.map((x) =>
          Array.isArray(x) ? (
            <option key={x[0]} value={x[0]}>
              {x[1]}
            </option>
          ) : (
            <option key={x}>{x}</option>
          ),
        )}
      </select>
      <Icon name="ChevronDown" size={15} />
    </label>
  )
}
export const Empty = ({ title, desc, children, icon = 'Inbox' }) => (
  <div className="empty">
    <Icon name={icon} size={34} stroke={1.45} />
    <h3>{title}</h3>
    {desc && <p>{desc}</p>}
    {children}
  </div>
)
export const Hint = ({ icon = 'Info', tone = '', children }) => (
  <div className={'hint ' + tone}>
    <Icon name={icon} size={17} />
    <div>{children}</div>
  </div>
)
export function Head({ title, back, extra, children, className = '' }) {
  const { route } = useDesk()
  return (
    <div className={'headline ' + className}>
      {back && (
        <IB
          variant="mist back"
          label="返回"
          icon="ArrowLeft"
          size={20}
          onClick={typeof back === 'function' ? back : undefined}
          to={typeof back === 'string' ? back : undefined}
        />
      )}
      <h1>{title || routeNames[route]}</h1>
      {extra}
      <div className="grow" />
      <div className="head-tools">{children}</div>
    </div>
  )
}
export const Wrap = ({ children, className = '', ...header }) => {
  const items = React.Children.toArray(children)
  const actions = items[0]?.props?.className?.includes('head-tools') ? items.shift() : header.actions
  return (
    <main className={'frame ' + className} id="main">
      <Head {...header}>{actions}</Head>
      {items}
    </main>
  )
}
export function Drawer({
  title,
  children,
  wide = false,
  small = false,
  close,
  actions,
  kind = '',
  description,
}) {
  const app = useDesk()
  const dialog = useRef(null)
  const done = close || app.close
  const move = (e) => {
    if (
      kind !== 'directory' ||
      e.altKey ||
      e.ctrlKey ||
      e.metaKey ||
      !['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)
    )
      return
    if (e.target.tagName === 'INPUT' && ['ArrowLeft', 'ArrowRight'].includes(e.key)) return
    const candidates = Array.from(dialog.current.querySelectorAll('.dirgrid a,.hits > button,.hits > a'))
    if (!candidates.length) return
    e.preventDefault()
    const index = candidates.indexOf(document.activeElement),
      step = ['ArrowDown', 'ArrowRight'].includes(e.key) ? 1 : -1
    candidates[
      index < 0
        ? step === 1
          ? 0
          : candidates.length - 1
        : (index + step + candidates.length) % candidates.length
    ].focus()
  }
  useEffect(() => {
    const n = dialog.current
    const old = document.activeElement
    if (!n.open) n.showModal()
    const input = n.querySelector('[data-first],input[autofocus],input[type=search]')
    if (input) input.focus({ preventScroll: true })
    else n.querySelector('.dismiss')?.focus({ preventScroll: true })
    const b = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      n.close()
      document.body.style.overflow = b
      old?.focus?.({ preventScroll: true })
    }
  }, [])
  return (
    <dialog
      className={'dialog ' + (wide ? 'wide ' : '') + (small ? 'small ' : '') + kind}
      aria-labelledby="dialogTitle"
      ref={dialog}
      onKeyDown={move}
      onCancel={(e) => {
        e.preventDefault()
        done()
      }}
      onClick={(e) => {
        if (e.target === dialog.current) {
          let r = dialog.current.getBoundingClientRect()
          if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) done()
        }
      }}
    >
      <div className="dialwrap">
        <div className="dialogtop">
          <h2 id="dialogTitle">{title}</h2>
          <IB label="关闭" icon="X" className="dismiss" onClick={done} />
        </div>
        <div className="dialbody stack">
          {description && <p className="sub">{description}</p>}
          {children}
        </div>
        {actions && <div className="dialogfoot">{actions}</div>}
      </div>
    </dialog>
  )
}
export function Logo() {
  return (
    <span className="brand">
      <img alt="" src="assets/mark.svg" width="38" height="38" />X 工坊
    </span>
  )
}
export function Header() {
  const { route, open, go } = useDesk()
  const mainLink = ['today', 'write', 'ideas', 'review', 'account']
  const category =
    {
      compare: 'write',
      editor: 'write',
      long: 'write',
      focus: 'write',
      drafts: 'write',
      media: 'write',
      formats: 'write',
      publication: 'write',
      first: 'write',
      tools: 'write',
      article: 'write',
      creator: 'write',
      rewrite: 'write',
      board: 'write',
      calendar: 'write',
      publish: 'write',
      ranks: 'ideas',
      knowledge: 'ideas',
      radar: 'ideas',
      auto: 'ideas',
      engage: 'review',
      trials: 'review',
      readers: 'review',
    }[route] || (navGroups[3][1].some((r) => r[0] === route) ? 'account' : route)
  return (
    <header className="top">
      <div className="topin">
        <a
          className="skip"
          href="#main"
          onClick={(e) => {
            e.preventDefault()
            const n = document.querySelector('main')
            if (n) {
              n.tabIndex = -1
              n.focus()
            }
          }}
        >
          跳到正文
        </a>
        <a
          href="#today"
          className="logolink"
          onClick={(e) => {
            e.preventDefault()
            go('today')
          }}
        >
          <Logo />
          <span className="mobile brand-demo">示例</span>
        </a>
        <nav aria-label="主导航" className="topnav">
          {mainLink.map((link) => (
            <Btn key={link} aria-current={category === link ? 'page' : undefined} to={link}>
              {link === 'account' ? '我的 X' : routeNames[link]}
            </Btn>
          ))}
        </nav>
        <div className="grow" />
        <div className="utilities">
          <IB label="全局搜索" icon="Search" size={20} onClick={() => open('search')} />
          <IB label="全部功能" icon="LayoutGrid" size={19} onClick={() => open('menu')} />
          <div className="sep" />
          <Btn
            className="profile"
            variant="plain"
            aria-label="示例工作区菜单"
            onClick={() => open('profile')}
          >
            <Icon name="CircleUserRound" size={23} />
            <span>示例工作区</span>
            <Icon name="ChevronDown" size={15} />
          </Btn>
        </div>
      </div>
    </header>
  )
}
export function MobileNav() {
  const { route, open } = useDesk()
  const menu = [
    ['today', '今日', 'Compass'],
    ['ideas', '素材', 'Library'],
    ['write', '写作', 'SquarePen'],
    ['drafts', '草稿', 'Inbox'],
    ['menu', '更多', 'LayoutGrid'],
  ]
  return (
    <nav aria-label="手机导航" className="dock">
      {menu.map(([k, n, i]) => (
        <Btn
          key={k}
          to={k === 'menu' ? null : k}
          onClick={k === 'menu' ? () => open('menu') : undefined}
          aria-current={route === k ? 'page' : null}
          icon={i}
          size={20}
        >
          {n}
        </Btn>
      ))}
    </nav>
  )
}
export function Directory({ search = false }) {
  const { drafts, ideas, open, go, selectDoc, docs } = useDesk(),
    [q, set] = useState('')
  const matches = (s) => s.toLowerCase().includes(q.trim().toLowerCase())
  const refs = docs.filter((x) => matches(x.title + x.text))
  const routes = allRoutes.filter(([, n]) => matches(n))
  const ds = drafts.filter((x) => matches(x.title + x.text)),
    ts = ideas.filter((x) => matches(x.title + x.line))
  return (
    <Drawer wide title={search ? '搜索工作区' : '全部功能'} kind="directory">
      <Search value={q} set={set} autoFocus={search} placeholder="找稿件、素材或功能" />
      {q.trim() ? (
        <div className="hits">
          {ds.map((x) => (
            <button key={x.id} onClick={() => selectDoc(x.id)}>
              <Icon name="FileText" />
              <span>{x.title}</span>
              <small>稿件</small>
            </button>
          ))}
          {ts.map((x) => (
            <button key={x.id} onClick={() => open('pitch', x)}>
              <Icon name="Lightbulb" />
              <span>{x.title}</span>
              <small>选题</small>
            </button>
          ))}
          {refs.map((x) => (
            <button key={x.id} onClick={() => open('source', x)}>
              <Icon name="LibraryBig" />
              <span>{x.title}</span>
              <small>{x.layer}</small>
            </button>
          ))}
          {routes.map(([id, text, icon]) => (
            <Btn key={id} variant="plain" icon={icon} to={id}>
              {text}
            </Btn>
          ))}
          {!ds.length && !ts.length && !routes.length && !refs.length && (
            <Empty title="没有匹配的内容" desc="试试更短的词，或清除搜索。">
              <Btn onClick={() => set('')}>清除搜索</Btn>
            </Empty>
          )}
        </div>
      ) : (
        <div className="dirgrid">
          {navGroups.map(([g, items]) => (
            <div key={g}>
              <h3>{g}</h3>
              {items.map(([id, text, icon]) => (
                <Btn to={id} variant="plain" key={id} icon={icon}>
                  {text}
                </Btn>
              ))}
            </div>
          ))}
        </div>
      )}
    </Drawer>
  )
}
export function ProfileMenu() {
  const { dark, setDark, dense, setDense } = useDesk()
  return (
    <Drawer small title="示例工作区">
      <p className="sub">内容和数据均为演示。改动只留在本次预览中，刷新会复原。外部服务未连接。</p>
      <div className="profile-list">
        {[
          ['drafts', '草稿箱', 'Inbox'],
          ['alerts', '提醒', 'Bell'],
          ['settings', '设置', 'Settings2'],
          ['screens', '设计导览', 'PanelsTopLeft'],
          ['system', '设计系统', 'SwatchBook'],
        ].map(([id, label, icon]) => (
          <Btn key={id} to={id} variant="plain" icon={icon} end="ChevronRight">
            {label}
          </Btn>
        ))}
      </div>
      <div className="flex gapwrap">
        <Toggle checked={dark} onChange={setDark}>
          夜间稿面
        </Toggle>
        <Toggle checked={dense} onChange={setDense}>
          紧凑排列
        </Toggle>
      </div>
    </Drawer>
  )
}
