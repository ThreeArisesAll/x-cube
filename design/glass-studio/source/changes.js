import { diffArrays, diffChars } from 'diff'
export const linesOf = (s) => s.replace(/\r/g, '').split(/\n\n|\n/)
const chunks = (s) => s.split(/([，。！？“”：；、,.:;!?])/u).filter(Boolean)
function fragments(a, b) {
  if (a === b) return [{ value: b }]
  const r = diffChars(a, b, { maxEditLength: 2000 })
  const changed =
    !r || r.reduce((n, p) => n + (p.removed || p.added ? p.count : 0), 0) > (a.length + b.length) * 0.54
  if (changed)
    return [...(a ? [{ value: a, removed: true }] : []), ...(b ? [{ value: b, added: true }] : [])]
  return r
}
function divide(a, b) {
  const d = diffArrays(chunks(a), chunks(b))
  let left = '',
    right = '',
    out = []
  const flush = () => {
    if (left || right) out.push(...fragments(left, right))
    left = right = ''
  }
  for (const op of d) {
    if (op.added) right += op.value.join('')
    else if (op.removed) left += op.value.join('')
    else {
      flush()
      out.push({ value: op.value.join('') })
    }
  }
  flush()
  return out
}
export function compareLines(before, after) {
  const source = linesOf(before),
    target = linesOf(after)
  const changes = diffArrays(source, target, { maxEditLength: 1200 }) || [
    { value: source, removed: true },
    { value: target, added: true },
  ]
  const pairs = []
  let n = 0,
    l = 0,
    r = 0,
    del = [],
    ins = []
  function add(a, b) {
    const parts = divide(a || '', b || '')
    let same = true
    for (const part of parts) {
      if (part.added || part.removed) {
        if (same) n++
        part.hit = n
        same = false
      } else same = true
    }
    pairs.push({
      left: a === undefined ? -1 : l++,
      right: b === undefined ? -1 : r++,
      parts,
      original: a,
      current: b,
    })
  }
  function flush() {
    for (let i = 0; i < Math.max(del.length, ins.length); i++) add(del[i], ins[i])
    del = []
    ins = []
  }
  for (const c of changes) {
    if (c.added) ins.push(...c.value)
    else if (c.removed) del.push(...c.value)
    else {
      flush()
      c.value.forEach((t) => add(t, t))
    }
  }
  flush()
  return { pairs, count: n }
}
export const pointOf = (host, node, offset) => {
  if (!host || !node || !host.contains(node)) return null
  let row = node
  if (row === host) {
    const last = host.children.length - 1
    return [
      Math.max(0, Math.min(last, offset)),
      offset > last ? host.lastElementChild?.textContent.length || 0 : 0,
    ]
  }
  while (row && row.parentNode !== host) row = row.parentNode
  if (!row) return null
  const range = document.createRange()
  range.setStart(row, 0)
  range.setEnd(node, offset)
  return [Math.max(0, Array.prototype.indexOf.call(host.childNodes, row)), range.toString().length]
}
export function cursorRange(host) {
  const selection = window.getSelection()
  if (!selection?.rangeCount) return null
  const range = selection.getRangeAt(0)
  const start = pointOf(host, range.startContainer, range.startOffset)
  const end = pointOf(host, range.endContainer, range.endOffset)
  return start && end ? { start, end } : null
}
export function placeCursor(host, mark) {
  if (!host || !mark) return
  const row = host.children[Math.max(0, Math.min(mark[0], host.children.length - 1))]
  if (!row) return
  let offset = mark[1]
  const finder = document.createTreeWalker(row, NodeFilter.SHOW_TEXT)
  const range = document.createRange()
  let node = finder.nextNode()
  while (node && offset > node.length) {
    offset -= node.length
    node = finder.nextNode()
  }
  if (node) range.setStart(node, Math.max(0, Math.min(offset, node.length)))
  else range.setStart(row, 0)
  range.collapse(true)
  const sel = window.getSelection()
  sel.removeAllRanges()
  sel.addRange(range)
}
export function insertAt(s, range, text) {
  const lines = linesOf(s)
  const {
    start: [i, p],
    end: [j, q],
  } = range
  const insert = text.replace(/\r/g, '').split(/\n\n|\n/)
  const add = [...insert]
  add[0] = (lines[i] || '').slice(0, p) + add[0]
  const cursor = [i + add.length - 1, add[add.length - 1].length]
  add[add.length - 1] += (lines[j] || '').slice(q)
  lines.splice(i, 1 + j - i, ...add)
  return { text: lines.join('\n\n'), cursor }
}
export function readEditor(el) {
  if (!el.children.length) return el.innerText.replace(/\r/g, '')
  const out = []
  let inline = false
  for (const c of el.childNodes) {
    if (c.nodeType === 1 && ['DIV', 'P'].includes(c.tagName)) {
      out.push(c.textContent)
      inline = false
    } else if (c.nodeName === 'BR') {
      if (!inline) out.push('')
      inline = false
    } else {
      if (inline) out[out.length - 1] += c.textContent
      else out.push(c.textContent)
      inline = true
    }
  }
  return out.join('\n\n')
}
export const tokens = (text) =>
  text
    .split(
      /(“[^”]+”|(?<=[。！？])[^，。！？”“]{4,8}(?=，)|\d+(?:\.\d+)?\s?[只张个行次公里岁年天段条元站件套盘页万台分钟小时])/gu,
    )
    .filter(Boolean)
    .map((t) => [
      t,
      t.startsWith('“')
        ? 'citation'
        : (/^\d/.test(t) || (t.length <= 8 && text.includes(t + '，'))) && t.length <= 10
          ? 'phrase'
          : '',
    ])
export function drawText(host, pairs, diff, sources = []) {
  const box = document.createDocumentFragment()
  for (const p of pairs) {
    if (p.right < 0) continue
    const el = document.createElement('div')
    el.className = 'para'
    p.parts
      .filter((f) => !f.removed)
      .forEach((f) => {
        const add = diff && f.added
        const items = tokens(f.value)
        for (const [piece, cls] of items) {
          if (!piece) continue
          let leaf = document.createTextNode(piece)
          if (add) {
            const node = document.createElement('mark')
            if (piece.length <= 10) node.className = 'phrase'
            node.dataset.hit = f.hit
            node.append(leaf)
            leaf = node
          }
          if (cls === 'phrase' || (cls === 'citation' && sources.some((d) => d.text === piece))) {
            const em = document.createElement('span')
            em.className = cls
            if (cls === 'citation') {
              em.tabIndex = 0
              em.setAttribute('role', 'button')
              em.setAttribute('aria-label', '核对原句 ' + piece)
              em.title = '查看引用原句'
            }
            em.append(leaf)
            leaf = em
          }
          el.append(leaf)
        }
      })
    if (!el.textContent) el.append(document.createElement('br'))
    box.append(el)
  }
  host.replaceChildren(box)
}
