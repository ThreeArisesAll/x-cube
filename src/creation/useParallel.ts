import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { Comparison } from './comparison'

const narrow = window.matchMedia('(max-width:850px)')
const reduced = window.matchMedia('(prefers-reduced-motion:reduce)')
function paragraphs(node: HTMLElement | null) {
  return Array.from(node?.querySelectorAll<HTMLElement>('.ink-text > p, .ProseMirror > p') || [])
}
function position(el: HTMLElement, index: number, delta: number) {
  const line = paragraphs(el)[index]
  if (line) el.scrollTop += line.getBoundingClientRect().top - el.getBoundingClientRect().top - delta
}
export function useParallel(result: Comparison | undefined, font: string) {
  const left = useRef<HTMLDivElement>(null),
    right = useRef<HTMLDivElement>(null)
  const rules = useRef<HTMLStyleElement>(null)
  const folding = useRef(false)
  const foldedPosition = useRef<{ index: number; delta: number }>(null)
  const mirrored = useRef(new WeakMap<HTMLElement, number>())
  const anchor = useRef<{ index: number; delta: number }>(null)
  const [previous, setPrevious] = useState(false)
  const [active, activate] = useState(0)
  const [small, resize] = useState(narrow.matches)
  const [step, jumpTo] = useState(0)
  const old = !!result && previous && small
  useEffect(() => {
    const refresh = () => {
      resize(narrow.matches)
      setPrevious(false)
    }
    narrow.addEventListener('change', refresh)
    return () => narrow.removeEventListener('change', refresh)
  }, [])
  useLayoutEffect(() => {
    const a = left.current,
      b = right.current,
      style = rules.current
    if (!style) return
    style.textContent = ''
    if (!a || !b || !result || small) return
    function align() {
      if (folding.current || !a || !b || !style || !result || !a.clientWidth || !b.clientWidth) return
      const top = b.scrollTop
      const before = paragraphs(a),
        after = paragraphs(b)
      style.textContent = ''
      const heights = before.map((p) => p.getBoundingClientRect().height)
      const rightHeights = after.map((p) => p.getBoundingClientRect().height)
      const css: string[] = []
      let above = 0
      for (const [i, row] of result.lines.entries()) {
        const l = heights[i] || 0,
          r = rightHeights[row.right] || 0
        if (r > l) css.push('.old-sheet .ink-text>p:nth-child(' + (i + 1) + '){min-height:' + r + 'px}')
        if (row.right < 0) above += l
        else {
          if (above || l > r)
            css.push(
              '.working-sheet .ProseMirror>p:nth-child(' +
                (row.right + 1) +
                '){min-height:calc((1 - var(--fold-progress)) * ' +
                Math.max(l, r) +
                'px);margin-top:calc((1 - var(--fold-progress)) * ' +
                above +
                'px)}',
            )
          above = 0
        }
      }
      if (above)
        css.push(
          '.working-sheet .ink-text{padding-bottom:calc((1 - var(--fold-progress)) * ' + above + 'px)}',
        )
      style.textContent = css.join('')
      b.scrollTop = top
      a.scrollTop = b.scrollTop
    }
    align()
    const observer = new ResizeObserver(align)
    observer.observe(b)
    observer.observe(a)
    document.fonts.addEventListener('loadingdone', align)
    return () => {
      observer.disconnect()
      document.fonts.removeEventListener('loadingdone', align)
    }
  }, [result, font, small])
  useLayoutEffect(() => {
    activate(0)
    if (!result) setPrevious(false)
  }, [result])
  function showOld(next: boolean) {
    const pane = old ? left.current : right.current
    if (pane && next !== old && result) {
      const top = pane.getBoundingClientRect().top
      const rows = paragraphs(pane)
      const i = rows.findIndex((n) => n.getBoundingClientRect().bottom > top + 4)
      if (i >= 0) {
        let index = next
          ? result.lines.findIndex((l) => l.right === i)
          : result.lines.slice(i).find((l) => l.right >= 0)?.right
        if (index === undefined) index = paragraphs(right.current).length - 1
        anchor.current = { index, delta: rows[i].getBoundingClientRect().top - top }
      }
    }
    setPrevious(next)
  }
  useLayoutEffect(() => {
    const pane = old ? left.current : right.current
    if (anchor.current && pane) {
      position(pane, anchor.current.index, anchor.current.delta)
      anchor.current = null
    }
  }, [old])
  function jump(dir: number) {
    if (!result?.count) return
    const next = active
      ? ((active + dir - 1 + result.count) % result.count) + 1
      : dir > 0
        ? 1
        : result.count
    activate(next)
    if (small) setPrevious(!right.current?.querySelector('[data-hit="' + next + '"]'))
    jumpTo((i) => i + 1)
  }
  useLayoutEffect(() => {
    if (!active) return
    const target = '[data-hit="' + active + '"]'
    const pane = right.current?.querySelector(target) ? right.current : left.current
    const hit = pane?.querySelector(target)
    if (!hit || !pane) return
    const delta = hit.getBoundingClientRect().top - pane.getBoundingClientRect().top
    pane.scrollTo({
      top: pane.scrollTop + delta - pane.clientHeight * 0.32,
      behavior: reduced.matches ? 'instant' : 'smooth',
    })
  }, [step])
  function sync(from: HTMLElement, to: HTMLElement | null) {
    const expected = mirrored.current.get(from)
    mirrored.current.delete(from)
    if (
      folding.current ||
      small ||
      !to ||
      expected === from.scrollTop ||
      Math.abs(from.scrollTop - to.scrollTop) <= 1
    )
      return
    to.scrollTop = from.scrollTop
    mirrored.current.set(to, to.scrollTop)
  }
  useLayoutEffect(() => {
    if (!result && right.current && foldedPosition.current) {
      const { index, delta } = foldedPosition.current
      position(right.current, index, delta)
      foldedPosition.current = null
    }
  }, [result])
  async function fold(finish: () => void) {
    const a = left.current?.closest('article'),
      b = right.current?.closest('article')
    if (folding.current) return
    const pane = right.current
    if (!a || !b || !pane || small) return finish()
    const top = pane.getBoundingClientRect().top
    const rows = paragraphs(pane)
    const index =
      pane.scrollTop > 1 ? rows.findIndex((n) => n.getBoundingClientRect().bottom > top + 8) : -1
    const line = rows[index]
    const anchor = line ? { index, delta: line.getBoundingClientRect().top - top } : null
    foldedPosition.current = anchor
    if (reduced.matches || !b.animate) return finish()
    folding.current = true
    const maintain = () => {
      if (!folding.current || !anchor || !line.isConnected) return
      const difference = line.getBoundingClientRect().top - top - anchor.delta
      if (Math.abs(difference) > 0.5) pane.scrollTop += difference
      requestAnimationFrame(maintain)
    }
    if (anchor) requestAnimationFrame(maintain)
    const width = b.parentElement!.getBoundingClientRect().width
    const start = b.getBoundingClientRect().width
    const target = Math.min(width, 952)
    const offset = (target - width) / 2
    const timing = { duration: 220, easing: 'cubic-bezier(.48,.06,.35,1)', fill: 'forwards' as const }
    const end = { width: target + 'px', transform: 'translateX(' + offset + 'px)', '--fold-progress': '1' }
    const animations = [
      a.animate(
        [
          { transform: 'none', opacity: 1 },
          { transform: 'translateX(' + (width - start) / 2 + 'px)', opacity: 0 },
        ],
        timing,
      ),
      b.animate(
        [{ width: start + 'px', transform: 'none', '--fold-progress': '0' }, { ...end, offset: 0.99 }, end],
        timing,
      ),
    ]
    await Promise.allSettled(animations.map((a) => a.finished))
    folding.current = false
    finish()
    requestAnimationFrame(() => animations.forEach((a) => a.cancel()))
  }
  return { left, right, rules, old, small, showOld, active, jump, sync, fold }
}
