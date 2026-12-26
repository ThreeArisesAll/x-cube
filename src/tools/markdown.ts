import MarkdownIt from 'markdown-it'
import DOMPurify from 'dompurify'
export const themes = [
  ['杂志编辑', '#fffdfa', '#1d2024', '#aa3b24', '#f9ece3', 'Songti SC, SimSun, serif'],
  ['瑞士极简', '#ffffff', '#131313', '#e33823', '#fff2ed', 'Helvetica Neue, sans-serif'],
  ['静谧米白', '#faf7ee', '#3f382a', '#6a6d40', '#ece7d8', 'Songti SC, SimSun, serif'],
  ['暮色暖调', '#fff1e8', '#442925', '#995532', '#ffe0cc', 'Georgia, serif'],
  ['便当网格', '#f1f2f8', '#162134', '#4862e6', '#e3e7fc', 'system-ui, sans-serif'],
  ['午夜暗黑', '#171827', '#ebeafd', '#9baaff', '#252741', 'system-ui, sans-serif'],
  ['多巴胺', '#fff8df', '#302256', '#862bdd', '#f2e8ff', 'system-ui, sans-serif'],
  ['手账笔记', '#fff9ee', '#392f29', '#ae472f', '#f6efd6', 'Kaiti SC, KaiTi, serif'],
]
const md = new MarkdownIt({ html: false, breaks: true, linkify: true, typographer: false })
const escape = (s: string) => md.utils.escapeHtml(s)
export function manuscriptHTML(text: string, title: string) {
  return markdownHTML(text, title, '', null, false, true)
}
export function markdownHTML(
  text: string,
  title: string,
  author: string,
  theme: string | null,
  wechat = false,
  localOnly = false,
) {
  const manuscript = theme === null
  const [, bg, fg, color, soft, font] = manuscript
    ? ['', 'var(--paper)', 'var(--ink)', 'var(--accent-ink)', 'var(--soft)', 'var(--book)']
    : themes.find((t) => t[0] === theme) || themes[0]
  const renderer = localOnly
    ? new MarkdownIt({ html: false, breaks: true, linkify: true }).disable('image')
    : md
  const clean = DOMPurify.sanitize(renderer.render(text), {
    FORBID_TAGS: ['style', 'script', 'iframe', 'svg', 'input', 'object', 'video'],
    FORBID_ATTR: ['style', 'class', 'id'],
  })
  const doc = new DOMParser().parseFromString(clean, 'text/html')
  const root = doc.body
  if (title) root.insertAdjacentHTML('afterbegin', '<h1>' + escape(title) + '</h1>')
  if (author)
    (root.querySelector('h1') || root).insertAdjacentHTML(
      root.querySelector('h1') ? 'afterend' : 'afterbegin',
      '<p data-by="true">' + escape(author) + '</p>',
    )
  const titleSize = manuscript ? 'var(--title-size)' : wechat ? '25px' : '32px'
  const headingSize = manuscript ? 'min(1.5rem, var(--title-size))' : wechat ? '19px' : '23px'
  const copySize = manuscript ? 'inherit' : wechat ? '16px' : '17px'
  const styles: Record<string, string> = {
    h1: `font-size:${titleSize};font-weight:750;color:${fg};font-family:${font};line-height:1.42;margin:0 0 18px;letter-spacing:-.02em;${theme === '瑞士极简' ? 'border-top:5px solid ' + color + ';padding-top:14px;' : ''}`,
    h2: `font-size:${headingSize};font-weight:700;color:${color};font-family:${font};line-height:1.55;margin:25px 0 13px;border-left:4px solid ${color};padding-left:12px;`,
    h3: `font-size:18px;margin:22px 0 10px;color:${fg};font-weight:650;`,
    p: `margin:0 0 16px;line-height:1.85;font-size:${copySize};${theme === '便当网格' ? 'background:#fff;border-radius:10px;padding:13px;' : ''}`,
    strong: `font-weight:700;color:${color};`,
    em: `color:${color};font-style:italic;`,
    a: `color:${color};text-decoration:underline;overflow-wrap:anywhere;`,
    blockquote: `margin:16px 0;padding:12px 16px 1px;border-left:3px solid ${color};background:${soft};color:${fg};`,
    li: 'margin:6px 0;line-height:1.8;',
    ul: 'padding:0 0 0 23px;margin:6px 0 18px;',
    ol: 'padding:0 0 0 23px;margin:6px 0 18px;',
    hr: `margin:25px auto;border:0;border-top:1px solid ${color};width:36%;`,
    pre: `white-space:pre-wrap;overflow-wrap:anywhere;margin:12px 0 19px;background:#1e293b;color:#e2e8f0;border-radius:7px;padding:16px;font-family:Menlo,Consolas,monospace;line-height:1.68;font-size:13px;`,
    code: `font-family:Menlo,Consolas,monospace;white-space:pre-wrap;background:${soft};color:${color};padding:1px 4px;border-radius:3px;font-size:14px;`,
    img: 'display:block;margin:10px auto;max-width:100%;max-height:540px;height:auto;object-fit:contain;',
    table: `border-collapse:collapse;margin:18px 0;width:100%;table-layout:fixed;font-size:14px;white-space:normal;color:${fg};`,
    th: `background:${soft};color:${color};border:1px solid ${color};padding:7px;font-weight:600;`,
    td: `padding:7px;border:1px solid ${color};`,
  }
  for (const node of root.querySelectorAll<HTMLElement>('*')) {
    const tag = node.tagName.toLowerCase()
    if (
      tag === 'img' &&
      !/^https:\/\/|^data:image\/(png|gif|jpeg|webp);base64,/i.test(node.getAttribute('src') || '')
    ) {
      node.replaceWith(node.getAttribute('alt') || '')
      continue
    }
    if (tag === 'a') {
      node.setAttribute('target', '_blank')
      node.setAttribute('rel', 'noreferrer')
    }
    const css = node.hasAttribute('data-by')
      ? 'font-size:13px;letter-spacing:1px;margin:0 0 24px;color:' + color + ';'
      : tag === 'code' && node.closest('pre')
        ? 'background:transparent;color:inherit;padding:0;white-space:pre-wrap;font:inherit;'
        : styles[tag]
    node.removeAttribute('data-by')
    if (css) node.setAttribute('style', css)
  }
  if (wechat) {
    for (const node of root.querySelectorAll('blockquote,pre,h1,h2,h3,h4,h5,h6')) {
      const box = doc.createElement('section')
      box.style.cssText = (node as HTMLElement).style.cssText
      if (node.tagName === 'PRE') {
        const lines = (node.textContent || '').replace(/\n$/, '').split('\n')
        for (const line of lines) {
          const p = doc.createElement('p')
          p.style.cssText = 'margin:0;font:13px/1.65 Menlo,monospace;white-space:pre-wrap;color:#e2e8f0;'
          p.textContent = line || '\u00a0'
          box.append(p)
        }
      } else box.append(...node.childNodes)
      node.replaceWith(box)
    }
    const walker = doc.createTreeWalker(root, NodeFilter.SHOW_TEXT),
      nodes: Node[] = []
    while (walker.nextNode()) if (walker.currentNode.textContent?.trim()) nodes.push(walker.currentNode)
    for (const node of nodes) {
      const span = doc.createElement('span')
      span.setAttribute('leaf', '')
      node.parentNode!.replaceChild(span, node)
      span.appendChild(node)
    }
  }
  if (manuscript) return root.innerHTML
  return `<section style="padding:${wechat ? '12px 8px' : '38px 35px'};background:${bg};color:${fg};font-family:${font};font-size:${wechat ? 16 : 17}px;line-height:1.85;overflow-wrap:anywhere;word-break:break-word;">${root.innerHTML}</section>`
}
export function divideArticle(node: HTMLElement, height: number) {
  // Measure in an unscaled 540px layout. Split oversized blocks at a text boundary.
  const root = node.firstElementChild as HTMLElement
  if (!root) return []
  const page = root.cloneNode(false) as HTMLElement
  const measure = document.createElement('div')
  measure.style.cssText = 'position:fixed;width:540px;left:-10000px;top:0;visibility:hidden;'
  measure.append(page)
  document.body.append(measure)
  const pages: string[] = []
  function flush() {
    if (page.children.length) pages.push(page.outerHTML)
    page.replaceChildren()
  }
  const insert = (block: HTMLElement) => {
    page.append(block)
    if (page.offsetHeight <= height) return
    block.remove()
    const last = page.lastElementChild
    if (last && /^H[1-6]$/.test(last.tagName) && page.children.length > 1) {
      last.remove()
      flush()
      page.append(last, block)
      if (page.offsetHeight <= height) return
      block.remove()
    }
    if (page.children.length) {
      flush()
      page.append(block)
      if (page.offsetHeight <= height) return
      block.remove()
    }
    if (block.children.length > 1 && ['UL', 'OL', 'TABLE', 'BLOCKQUOTE'].includes(block.tagName)) {
      const items = [...block.children] as HTMLElement[]
      if (block.tagName === 'TABLE') {
        const head = block.querySelector('thead')
        const tr = Array.from(block.querySelectorAll('tbody tr'))
        if (tr.length > 1) {
          for (const row of tr) {
            const tb = block.cloneNode(false) as HTMLElement
            if (head) tb.append(head.cloneNode(true))
            tb.append(row.cloneNode(true))
            insert(tb)
          }
          return
        }
      }
      if (block.tagName !== 'TABLE') {
        items.forEach((child, i) => {
          const box = block.cloneNode(false) as HTMLElement
          box.setAttribute('start', String(i + 1))
          box.append(child)
          insert(box)
        })
        return
      }
    }
    const parts = Array.from(block.textContent || '')
    if (!parts.length) throw Error('有一张图片超过页面高度。请缩小图片后重试。')
    while (parts.length) {
      const chunk = block.cloneNode(false) as HTMLElement
      page.append(chunk)
      let low = 0,
        high = parts.length
      while (low < high) {
        const pivot = Math.ceil((low + high) / 2)
        chunk.textContent = parts.slice(0, pivot).join('')
        if (page.offsetHeight > height) high = pivot - 1
        else low = pivot
      }
      if (!low) throw Error('单个段落无法放入这一页。')
      chunk.textContent = parts.splice(0, low).join('')
      if (parts.length) flush()
    }
  }
  try {
    for (const el of Array.from(root.children)) insert(el.cloneNode(true) as HTMLElement)
    flush()
    return pages
  } finally {
    measure.remove()
  }
}
