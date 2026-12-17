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
  if (!composer && (!text || (skip && /\p{Script=Han}/u.test(text) && !/[a-zA-Z]{15,}/.test(text)))) return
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
  actions.append(button('双语翻译', () => ask('translate')))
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
