const ops = new Set(['rewrite', 'humanize', 'translate', 'me', 'preferences', 'clip'])
chrome.storage.local.setAccessLevel?.({ accessLevel: 'TRUSTED_CONTEXTS' })
chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (sender.id !== chrome.runtime.id || !ops.has(msg?.mode)) return false
  if (msg.mode === 'me') {
    if (sender.url !== chrome.runtime.getURL('settings.html')) return false
  } else {
    if (!sender.tab || !/^https:\/\/x\.com\//.test(sender.url || '')) return false
    if (
      /^https:\/\/x\.com\/(messages|i\/chat|settings|account|login|i\/flow|i\/premium)(?:[/?#]|$)/.test(
        sender.url,
      )
    )
      return false
  }
  ;(async () => {
    if (msg.mode === 'clip') {
      const links = (msg.links || []).map(sourceLink).filter(Boolean)
      if (!links.length || !links.every((s) => /^https:\/\/x\.com\/\w{1,15}\/status\/\d+/.test(s)))
        throw Error('没有可核对的公开帖子链接')
      await openCapture({
        mode: msg.watch ? 'watch' : 'material',
        text: String(msg.text || ''),
        title: String(msg.title || ''),
        links,
      })
      reply({ ok: true })
      return
    }
    if (msg.mode === 'preferences') {
      const { skip, language } = await chrome.storage.local.get(['skip', 'language'])
      reply({ skip: skip !== false && (!language || language.includes('中文')) })
      return
    }
    const {
      key: stored,
      language = '简体中文',
      provider = 'grok',
    } = await chrome.storage.local.get(['key', 'language', 'provider'])
    const key = msg.mode === 'me' && msg.key ? msg.key : stored
    if (!key) throw Error('请先在扩展面板填入本地 Key')
    const read = msg.mode === 'me'
    if (!read && (!msg.text?.trim() || msg.text.length > 5000)) throw Error('请选择 1 至 5,000 字的正文')
    const response = await fetch('http://127.0.0.1:4173/api/v1/' + msg.mode, {
      method: read ? 'GET' : 'POST',
      credentials: 'omit',
      redirect: 'error',
      headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
      body: read
        ? undefined
        : JSON.stringify({
            text: msg.text,
            provider,
            language: msg.mode === 'translate' ? language : '保持原语种',
            style: '自然，精炼，保留事实与链接',
          }),
    })
    const payload = await response.json()
    if (payload.ok && !read && provider === 'codex' && payload.data.provider !== 'codex')
      throw Error('请更新并重启本机工坊以使用 Codex')
    reply(payload.ok ? { data: payload.data } : { error: payload.error || '处理失败' })
  })().catch((e) => reply({ error: e.message === 'Failed to fetch' ? '请启动本机 X 创意工坊' : e.message }))
  return true
})

function sourceLink(raw) {
  try {
    const u = new URL(raw)
    if (!['http:', 'https:'].includes(u.protocol) || u.username || u.password || u.href.length > 1400)
      return ''
    if (
      /(^|\.)(x|twitter)\.com$/i.test(u.hostname) &&
      /^\/(messages|i\/chat|settings|account|login|i\/flow|i\/premium)(?:\/|$)/.test(u.pathname)
    )
      return ''
    return u.href
  } catch {
    return ''
  }
}
async function openCapture(data) {
  const key = 'capture-' + crypto.randomUUID()
  await chrome.storage.session.set({ [key]: { ...data, at: Date.now() } })
  await chrome.tabs.create({ url: chrome.runtime.getURL('capture.html') + '#' + key })
}
const menus = chrome.contextMenus
if (menus) {
  chrome.runtime.onInstalled.addListener(() => {
    for (const [id, title, contexts] of [
      ['material', '收进 X 创意工坊', ['selection', 'image', 'page']],
      ['idea', '存为选题', ['selection']],
      ['append', '追加到已有草稿', ['selection']],
      ['evidence', '标记为参考证据', ['selection']],
      ['write', '带入写作台起草', ['selection', 'page']],
    ])
      menus.create({ id, title, contexts, documentUrlPatterns: ['http://*/*', 'https://*/*'] })
  })
  menus.onClicked.addListener(async (info, tab) => {
    const url = sourceLink(info.pageUrl)
    if (!url || !tab || !sourceLink(tab.url || url)) return
    const src = sourceLink(info.srcUrl)
    let image,
      text = info.selectionText?.trim() || ''
    if (!text || src)
      try {
        const [injected] = await chrome.scripting.executeScript({
          target: { tabId: tab.id, frameIds: [info.frameId || 0] },
          args: [src],
          func: async (src) => {
            if (!src) {
              const body = document.querySelector('article,main,[role=main]')
              return {
                text: window.getSelection()?.toString().trim() || body?.innerText?.trim() || document.title,
              }
            }
            const img = Array.from(document.images).find((i) => i.currentSrc === src || i.src === src)
            if (!img?.naturalWidth) return
            const scale = Math.min(1, 2048 / Math.max(img.naturalWidth, img.naturalHeight))
            const c = document.createElement('canvas')
            c.width = Math.max(1, Math.round(img.naturalWidth * scale))
            c.height = Math.max(1, Math.round(img.naturalHeight * scale))
            const ctx = c.getContext('2d')
            ctx.drawImage(img, 0, 0, c.width, c.height)
            const png = c.toDataURL()
            return { image: png.length < 5500000 ? png : c.toDataURL('image/jpeg', 0.86), text: img.alt }
          },
        })
        text = text || injected?.result?.text || ''
        image = injected?.result?.image
      } catch {
        /* Cross-origin images can still be saved by URL. */
      }
    await openCapture({
      mode: info.menuItemId,
      text: text || tab.title || url,
      title: tab.title || '',
      image,
      links: [url, src].filter(Boolean),
      sourceOnly: !!src && !image,
    })
  })
}
