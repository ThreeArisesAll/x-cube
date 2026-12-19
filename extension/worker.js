const ops = new Set(['rewrite', 'humanize', 'translate', 'me', 'preferences'])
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
    if (msg.mode === 'preferences') {
      const { skip, language } = await chrome.storage.local.get(['skip', 'language'])
      reply({ skip: skip !== false && (!language || language.includes('中文')) })
      return
    }
    const { key, language = '简体中文' } = await chrome.storage.local.get(['key', 'language'])
    if (!key) throw Error('请先在扩展面板填入本地 Key')
    const read = msg.mode === 'me'
    if (!read && (!msg.text?.trim() || msg.text.length > 5000)) throw Error('请选择 1 至 5,000 字的正文')
    const response = await fetch('http://127.0.0.1:4173/api/v1/' + msg.mode, {
      method: read ? 'GET' : 'POST',
      headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
      body: read
        ? undefined
        : JSON.stringify({
            text: msg.text,
            language: msg.mode === 'translate' ? language : '保持原语种',
            style: '自然，精炼，保留事实与链接',
          }),
    })
    const payload = await response.json()
    reply(payload.ok ? { data: payload.data } : { error: payload.error || '处理失败' })
  })().catch((e) => reply({ error: e.message === 'Failed to fetch' ? '请启动本机 X 创意工坊' : e.message }))
  return true
})
