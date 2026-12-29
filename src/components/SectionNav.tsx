import { useEffect, useId, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import { useLocation } from 'react-router-dom'
import { ChevronDown } from 'lucide-react'
import { A, t, useApp } from '../core'
import { activePage, navigation, type Destination, type NavGroup, type Section } from '../navigation'
import './section-nav.css'

const narrow = window.matchMedia('(max-width: 919px)')

function SectionLink({ link, active }: { link: Destination; active: Destination }) {
  const { icon: Icon, label, short, to } = link
  const { w } = useApp()
  const unread = link.id === 'alerts' ? w.alerts.filter((alert) => !alert.read).length : 0
  return (
    <A
      to={to}
      aria-current={link === active ? 'page' : undefined}
      aria-label={t(label)}
      aria-description={unread ? unread + ' ' + t('条未读') : undefined}
    >
      <Icon size={16} aria-hidden="true" />
      {short ? (
        <>
          <span className="full-label">{t(label)}</span>
          <span className="short-label">{t(short)}</span>
        </>
      ) : (
        t(label)
      )}
      {unread > 0 && <span className="nav-count">{unread}</span>}
    </A>
  )
}

function NavMenu({ groups, active }: { groups: NavGroup[]; active: Destination }) {
  const id = useId()
  const trigger = useRef<HTMLButtonElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)
  const location = useLocation()
  const combined = groups.length > 1
  const selected = groups.some((group) => group.links.includes(active))
  useEffect(() => {
    if (panel.current?.contains(document.activeElement)) trigger.current?.focus({ preventScroll: true })
    setOpen(false)
  }, [location])
  useEffect(() => {
    if (!open) return
    const outside = (event: Event) => {
      if (!trigger.current?.parentElement?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('focusin', outside)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('focusin', outside)
    }
  }, [open])

  function onKeyDown(event: KeyboardEvent) {
    if (event.key === 'Escape' && open) {
      event.preventDefault()
      setOpen(false)
      trigger.current?.focus()
      return
    }
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return
    if (!open && (event.key === 'Home' || event.key === 'End')) return
    event.preventDefault()
    setOpen(true)
    const key = event.key
    requestAnimationFrame(() => {
      const links = Array.from(panel.current?.querySelectorAll('a') || [])
      const index = links.findIndex((link) => link === document.activeElement)
      if (key === 'Home') links[0]?.focus()
      else if (key === 'End') links.at(-1)?.focus()
      else if (key === 'ArrowDown') links[(index + 1) % links.length]?.focus()
      else links[index <= 0 ? links.length - 1 : index - 1]?.focus()
    })
  }

  return (
    <div className="nav-disclosure" onKeyDown={onKeyDown}>
      <button
        ref={trigger}
        type="button"
        className="nav-toggle"
        aria-controls={id}
        aria-expanded={open}
        data-current={selected || undefined}
        aria-current={selected && !open ? 'location' : undefined}
        aria-description={selected ? t(active.label) : undefined}
        onClick={() => setOpen(!open)}
      >
        {t(combined ? '更多' : groups[0].label)}
        <ChevronDown size={15} aria-hidden="true" />
      </button>
      <div id={id} className="nav-panel" ref={panel} hidden={!open}>
        {groups.map(({ label, links }) => (
          <div key={label} role="group" aria-label={t(label)}>
            {combined && <div className="nav-caption">{t(label)}</div>}
            {links.map((link) => (
              <SectionLink key={link.to} link={link} active={active} />
            ))}
          </div>
        ))}
      </div>
    </div>
  )
}

export function SectionNav({ section }: { section: Section }) {
  const [compact, setCompact] = useState(narrow.matches)
  const { title, direct, groups } = navigation[section]
  const extra = compact ? direct.filter((link) => link.id === 'knowledge') : []
  const active = activePage(section, useLocation())
  useEffect(() => {
    const resize = () => setCompact(narrow.matches)
    narrow.addEventListener('change', resize)
    return () => narrow.removeEventListener('change', resize)
  }, [])
  return (
    <nav className="section-nav" aria-label={t(title)}>
      {direct
        .filter((link) => !extra.includes(link))
        .map((link) => (
          <SectionLink key={link.to} link={link} active={active} />
        ))}
      {compact ? (
        <NavMenu
          key={section}
          groups={extra.length ? [{ label: title, links: extra }, ...groups] : groups}
          active={active}
        />
      ) : (
        groups.map((group) => <NavMenu key={group.label} groups={[group]} active={active} />)
      )}
    </nav>
  )
}
