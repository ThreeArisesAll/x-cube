let serial = 0

export function textareaHeight(field, text) {
  const probe = field.cloneNode()
  probe.removeAttribute('id')
  probe.removeAttribute('name')
  probe.removeAttribute('autofocus')
  probe.style.cssText +=
    ';position:fixed;inset:0 auto auto 0;visibility:hidden;overflow:hidden;height:0;min-height:0;max-height:none'
  probe.style.width = getComputedStyle(field).width
  probe.value = text
  field.after(probe)
  const height = probe.scrollHeight
  probe.remove()
  return height
}

export function bindTextarea(field, onOverflow) {
  const grow = field.hasAttribute('data-autogrow')
  if (grow) field.style.setProperty('--textarea-rows', field.rows)
  const needsMeasurement = grow && !CSS.supports('field-sizing', 'content')
  if (!needsMeasurement && !onOverflow) return

  const owner = new AbortController()
  const { signal } = owner
  let measured
  function refresh() {
    if (signal.aborted || !field.isConnected) return
    onOverflow?.(field.textLength > field.maxLength)
    if (!needsMeasurement || !field.offsetWidth || field.style.height) return
    const style = getComputedStyle(field)
    const layout = [
      style.width,
      style.font,
      style.lineHeight,
      style.letterSpacing,
      style.padding,
      field.wrap,
      field.placeholder,
    ].join('|')
    if (measured?.value === field.value && measured.layout === layout) return
    measured = { value: field.value, layout }
    const height =
      textareaHeight(field, field.value) +
      parseFloat(style.borderTopWidth) +
      parseFloat(style.borderBottomWidth)
    field.style.setProperty('--textarea-height', Math.ceil(height) + 'px')
  }
  const observer = needsMeasurement ? new ResizeObserver(refresh) : null
  if (observer) {
    observer.observe(field)
    document.fonts.addEventListener(
      'loadingdone',
      () => {
        measured = undefined
        refresh()
      },
      { signal },
    )
  }
  field.addEventListener(
    'input',
    () => {
      if (field.value !== measured?.value) refresh()
    },
    { signal },
  )
  field.form?.addEventListener('reset', () => requestAnimationFrame(refresh), { signal })
  return {
    refresh,
    destroy() {
      owner.abort()
      observer?.disconnect()
      field.style.removeProperty('--textarea-height')
    },
  }
}

export function bindSelect(trigger, field) {
  const id = 'field-list-' + ++serial
  const text = document.createElement('span')
  trigger.replaceChildren(text)
  trigger.setAttribute('role', 'combobox')
  trigger.setAttribute('aria-expanded', 'false')
  trigger.setAttribute('aria-haspopup', 'listbox')
  const owner = new AbortController()
  const { signal } = owner
  let list, popup, active
  let prefix = ''
  let typedAt = 0

  function close() {
    if (!list) return
    popup.abort()
    list.remove()
    list = null
    prefix = ''
    trigger.setAttribute('aria-expanded', 'false')
    trigger.removeAttribute('aria-controls')
    trigger.removeAttribute('aria-activedescendant')
  }

  function refresh() {
    const label = field.selectedOptions[0]?.label || ''
    if (text.textContent !== label) text.textContent = label
    trigger.disabled = field.disabled || !field.options.length
    if (field.validity.valid) trigger.removeAttribute('data-invalid')
    if (!list) return
    if (
      trigger.disabled ||
      trigger.getAttribute('aria-readonly') === 'true' ||
      list.children.length !== field.length
    )
      return close()
    for (const option of field.options) {
      const row = list.children[option.index]
      if (row.textContent !== option.label || row.ariaDisabled !== String(option.disabled)) return close()
      row.ariaSelected = String(option.selected)
    }
  }

  function highlight(index, scroll = true) {
    const row = list.children[index]
    if (!row || field.options[index].disabled || index === active) return
    list.children[active]?.removeAttribute('data-active')
    active = index
    row.setAttribute('data-active', '')
    trigger.setAttribute('aria-activedescendant', row.id)
    if (scroll) row.scrollIntoView({ block: 'nearest' })
  }

  function choose(index) {
    if (!field.options[index] || field.options[index].disabled) return
    close()
    if (field.selectedIndex === index) return
    field.selectedIndex = index
    field.dispatchEvent(new Event('input', { bubbles: true }))
    field.dispatchEvent(new Event('change', { bubbles: true }))
    refresh()
  }

  function position() {
    if (!list) return
    const rect = trigger.getBoundingClientRect()
    const viewport = window.visualViewport
    const x = viewport?.offsetLeft || 0
    const y = viewport?.offsetTop || 0
    const width = viewport?.width ?? document.documentElement.clientWidth
    const height = viewport?.height ?? window.innerHeight
    const above = rect.top - y - 14
    const below = height + y - rect.bottom - 14
    if (!rect.width || rect.bottom <= y || rect.top >= y + height) return close()
    list.style.minWidth = Math.min(rect.width, width - 16) + 'px'
    list.style.maxWidth = Math.min(Math.max(rect.width, 380), width - 16) + 'px'
    const up = below < Math.min(320, list.scrollHeight + 2) && above > below
    list.style.maxHeight = Math.max(0, Math.min(320, up ? above : below)) + 'px'
    list.style.left = Math.max(x + 8, Math.min(rect.left, x + width - list.offsetWidth - 8)) + 'px'
    list.style.top = (up ? rect.top - 6 - list.offsetHeight : rect.bottom + 6) + 'px'
  }

  function open() {
    if (list || trigger.disabled || trigger.getAttribute('aria-readonly') === 'true') return
    trigger.focus({ preventScroll: true })
    const panel = document.createElement('div')
    panel.id = id
    panel.className = 'field-options'
    panel.role = 'listbox'
    panel.popover = 'manual'
    const label = trigger.labels[0]
    const labelledBy = trigger.getAttribute('aria-labelledby')
    if (labelledBy) panel.setAttribute('aria-labelledby', labelledBy)
    else if (trigger.ariaLabel) panel.ariaLabel = trigger.ariaLabel
    else if (label) {
      label.id ||= id + '-label'
      panel.setAttribute('aria-labelledby', label.id)
    }
    active = -1
    for (const option of field.options) {
      const row = document.createElement('div')
      row.id = id + '-' + option.index
      row.role = 'option'
      row.ariaDisabled = String(option.disabled)
      row.ariaSelected = String(option.selected)
      row.textContent = option.label
      row.onpointermove = (e) => {
        if (e.pointerType === 'mouse') highlight(option.index, false)
      }
      row.onclick = () => choose(option.index)
      panel.append(row)
    }
    list = panel
    popup = new AbortController()
    const { signal } = popup
    const host = trigger.closest('dialog, main, aside, nav') || document.body
    host.append(panel)
    panel.showPopover?.()
    trigger.setAttribute('aria-expanded', 'true')
    trigger.setAttribute('aria-controls', id)
    panel.onmousedown = (e) => e.preventDefault()
    document.addEventListener(
      'pointerdown',
      (e) => {
        if (!trigger.contains(e.target) && !panel.contains(e.target)) close()
      },
      { capture: true, signal },
    )
    window.addEventListener(
      'scroll',
      (e) => {
        if (e.target !== panel) position()
      },
      { capture: true, signal },
    )
    window.addEventListener('resize', position, { signal })
    window.visualViewport?.addEventListener('resize', position, { signal })
    window.visualViewport?.addEventListener('scroll', position, { signal })
    const resize = new ResizeObserver(position)
    const visible = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting && list === panel) close()
    })
    resize.observe(trigger)
    visible.observe(trigger)
    signal.addEventListener('abort', () => {
      resize.disconnect()
      visible.disconnect()
    })
    position()
    if (list) highlight(field.selectedIndex)
  }

  function navigate(key) {
    const wasOpen = !!list
    open()
    if (!list) return
    const enabled = Array.from(field.options).filter((option) => !option.disabled)
    if (!enabled.length) return
    const current = enabled.findIndex((option) => option.index === active)
    const last = enabled.length - 1
    const step = key.startsWith('Page')
      ? Math.max(1, Math.floor(list.clientHeight / list.children[0].offsetHeight))
      : 1
    let next = current
    if (key === 'Home') next = 0
    else if (key === 'End') next = last
    else if (wasOpen || current < 0) {
      if (key.endsWith('Down')) next = Math.min(last, current + step)
      else next = current < 0 ? last : Math.max(0, current - step)
    }
    highlight(enabled[next].index)
  }

  function keydown(e) {
    if (e.isComposing || e.ctrlKey || e.metaKey || trigger.getAttribute('aria-readonly') === 'true') return
    const key = e.key
    if (key === 'Tab') return close()
    if (key === 'Escape' && list) close()
    else if (key === 'Enter' || key === ' ') {
      if (!e.repeat) {
        if (!list) open()
        else if (active >= 0) choose(active)
      }
    } else if (['ArrowDown', 'ArrowUp', 'Home', 'End', 'PageDown', 'PageUp'].includes(key)) {
      navigate(key)
    } else if (key.length === 1 && !e.altKey) {
      open()
      if (!list) return
      const letter = key.toLowerCase()
      prefix = e.timeStamp - typedAt < 650 && prefix !== letter ? prefix + letter : letter
      typedAt = e.timeStamp
      const start = Math.max(0, active + (prefix.length === 1 ? 1 : 0))
      for (let i = 0; i < field.length; i++) {
        const option = field.options[(start + i) % field.length]
        if (!option.disabled && option.label.toLowerCase().startsWith(prefix)) {
          highlight(option.index)
          break
        }
      }
    } else return
    e.preventDefault()
    e.stopPropagation()
  }

  trigger.addEventListener('click', () => (list ? close() : open()), { signal })
  trigger.addEventListener('keydown', keydown, { signal })
  trigger.addEventListener('blur', close, { signal })
  field.addEventListener('change', refresh, { signal })
  field.addEventListener(
    'invalid',
    (e) => {
      e.preventDefault()
      trigger.setAttribute('data-invalid', '')
      trigger.focus()
    },
    { signal },
  )
  field.form?.addEventListener(
    'reset',
    () => {
      close()
      setTimeout(() => {
        if (signal.aborted) return
        trigger.removeAttribute('data-invalid')
        refresh()
      }, 0)
    },
    { signal },
  )
  refresh()
  return {
    refresh,
    destroy() {
      close()
      owner.abort()
    },
  }
}

export function mountSelect(field) {
  const trigger = document.createElement('button')
  trigger.id = field.id + '-trigger'
  trigger.type = 'button'
  trigger.className = 'field-control field-select'
  field.before(trigger)
  return bindSelect(trigger, field)
}
