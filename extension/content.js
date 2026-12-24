// Only add controls to post text and the visible composer. Never press X's send button.
const processed = new WeakMap()
const allowed = () =>
  !/^\/(?:messages|i\/chat|settings|account|login|i\/flow|i\/premium)(?:\/|$)/.test(location.pathname)
function button(name, fn) {
  const b = document.createElement('button')
  b.type = 'button'
  b.textContent = name
  b.addEventListener('click', (e) => {
    e.preventDefault()
    e.stopPropagation()
    if (e.isTrusted && allowed()) fn(e)
  })
  return b
}
function attach(node, composer, skip) {
  if (!node.isConnected || node.closest('[data-testid*="Conversation"],[data-testid*="dmComposer"]')) return
  const text = node.innerText?.trim() || ''
  const old = processed.get(node)
  if (old?.box.isConnected && (composer || text === old.text)) return
  old?.box.remove()
  if (!composer && !text) return
  const skipTranslation = !composer && skip && /\p{Script=Han}/u.test(text) && !/[a-zA-Z]{15,}/.test(text)
  const box = document.createElement('section')
  box.className = 'xwm-local-polyglot'
  const result = document.createElement('div')
  const actions = document.createElement('div')
  const saved = document.createElement('div')
  box.addEventListener('click', (e) => e.stopPropagation())
  async function ask(mode) {
    const before = node.innerText.trim()
    if (!before) {
      result.textContent = '请先输入文字'
      return
    }
    actions.querySelectorAll('button').forEach((b) => (b.disabled = true))
    saved.replaceChildren()
    result.textContent = '处理中…'
    try {
      const data = await chrome.runtime.sendMessage({ mode, text: before })
      if (!allowed() || !node.isConnected || (!composer && node.innerText.trim() !== before)) return
      if (data.error) throw Error(data.error)
      result.textContent = data.data.text
      saved.append(button('复制', () => navigator.clipboard.writeText(data.data.text)))
      if (composer)
        saved.append(
          button('替换输入框', () => {
            if (node.innerText.trim() !== before) {
              result.textContent = '内容已改动，请重新生成或复制本次结果。'
              return
            }
            node.focus()
            const selection = window.getSelection(),
              range = document.createRange()
            range.selectNodeContents(node)
            selection.removeAllRanges()
            selection.addRange(range)
            if (
              !document.execCommand('insertText', false, data.data.text) ||
              node.innerText.trim() !== data.data.text.trim()
            )
              result.textContent = '未能完整回填，请检查原文或点击复制。'
          }),
        )
      saved.append(
        button('收起', () => {
          result.textContent = ''
          saved.replaceChildren()
        }),
      )
    } catch (error) {
      result.textContent = error.message || '本机工具尚未启动'
    } finally {
      actions.querySelectorAll('button').forEach((b) => (b.disabled = false))
    }
  }
  if (!skipTranslation) actions.append(button('双语翻译', () => ask('translate')))
  if (!composer) {
    const entry = (n) => {
      const a = n.closest('article')?.querySelector('a[href*="/status/"] time')?.closest('a')
      const post = a?.href.match(/^https:\/\/x\.com\/(\w{1,15})\/status\/(\d+)/)
      return post && { url: post[0], author: post[1], text: n.innerText.trim() }
    }
    const collect = async (mode) => {
      const row = entry(node)
      if (!row) {
        result.textContent = '请在帖子详情页选取正文。'
        return
      }
      const rows = [row]
      if (mode === 'thread') {
        if (!location.pathname.includes('/status/')) {
          result.textContent = '请先打开串推详情并加载需要收藏的段落。'
          return
        }
        const visible = [...document.querySelectorAll('article [data-testid="tweetText"]')]
          .map(entry)
          .filter(Boolean)
        const start = visible.findIndex((p) => p.url === row.url)
        if (start >= 0) {
          for (let i = start - 1; i >= 0 && visible[i].author === row.author; i--) rows.unshift(visible[i])
          for (let i = start + 1; i < visible.length && visible[i].author === row.author; i++)
            rows.push(visible[i])
        }
      }
      const entries = [...new Map(rows.map((r) => [r.url, r])).values()]
      const reply = await chrome.runtime
        .sendMessage({
          mode: 'clip',
          watch: mode === 'watch',
          links: entries.map((r) => r.url),
          text: entries.map((r) => r.text + (entries.length > 1 ? '\n' + r.url : '')).join('\n\n'),
          title:
            '@' +
            row.author +
            ' · ' +
            (mode === 'thread' ? '可见串推 ' + entries.length + ' 段' : '帖子摘录'),
        })
        .catch(() => null)
      result.textContent = reply?.ok ? '请在新标签页核对并保存。' : reply?.error || '请刷新页面后重试'
    }
    actions.append(
      button('收藏与找旧作', () => collect('post')),
      button('收集可见串推', () => collect('thread')),
      button('观察作者', () => collect('watch')),
    )
  }
  if (composer) {
    actions.append(
      button('改写', () => ask('rewrite')),
      button('去 AI 味', () => ask('humanize')),
    )
  }
  box.append(actions, result, saved)
  const host = composer
    ? node.closest('[data-testid^="tweetTextarea_"][data-testid$="_label"]') || node
    : node
  host.insertAdjacentElement('afterend', box)
  processed.set(node, { text, box })
}
let timer
chrome.runtime.sendMessage({ mode: 'preferences' }).then((p) => {
  function scan() {
    if (!allowed()) return
    document
      .querySelectorAll('article [data-testid="tweetText"], [data-testid="twitterArticleRichTextView"]')
      .forEach((n) => attach(n, false, p.skip))
    document
      .querySelectorAll('[contenteditable="true"][data-testid^="tweetTextarea_"]')
      .forEach((n) => attach(n, true, false))
  }
  const observer = new MutationObserver(() => {
    clearTimeout(timer)
    timer = setTimeout(scan, 350)
  })
  observer.observe(document.body, { childList: true, subtree: true })
  scan()
})
