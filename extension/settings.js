const $ = (s) => document.querySelector(s)
const languages = [
  '简体中文',
  '繁體中文',
  'English',
  '日本語',
  '한국어',
  'Español',
  'Français',
  'Deutsch',
  'Português',
  'Italiano',
  'Русский',
  'العربية',
  'हिन्दी',
  'Bahasa Indonesia',
  'Türkçe',
  'Tiếng Việt',
  'ไทย',
  'Nederlands',
  'Polski',
  'Bahasa Melayu',
]
languages.forEach((name) => $('#language').add(new Option(name, name)))
const statusText = $('[role=status]')
const button = $('button[type=submit]')
function display(info, provider) {
  const permission =
    info.right === 'write'
      ? '可收藏素材、写入草稿'
      : info.right === 'read'
        ? '可读取创作资料'
        : '仅写作辅助'
  const model = provider === 'codex' ? (info.codex ? 'Codex 已登录' : 'Codex 未登录') : 'SuperGrok'
  statusText.textContent = '已连接 @' + info.handle + ' · ' + permission + ' · ' + model
}
async function check(key) {
  const reply = await chrome.runtime.sendMessage({ mode: 'me', key })
  if (!reply?.data?.handle) throw Error(reply?.error || '请确认本机 X 工坊正在运行')
  return reply.data
}
button.disabled = true
const controls = import('./fields.js').then(({ mountSelect }) => [
  mountSelect($('#provider')),
  mountSelect($('#language')),
])
chrome.storage.local
  .get(['key', 'language', 'skip', 'provider'])
  .then(async (v) => {
    $('#language').value = v.language || languages[0]
    $('#skip').checked = v.skip !== false
    $('#provider').value = v.provider === 'codex' ? 'codex' : 'grok'
    for (const control of await controls) control.refresh()
    if (v.key) {
      $('#key').placeholder = '已保存，留空保留当前密钥'
      statusText.textContent = '正在核对连接…'
      display(await check(), $('#provider').value)
    }
  })
  .catch((err) => {
    statusText.textContent = err.message
  })
  .finally(() => {
    button.disabled = false
  })
$('form').onsubmit = async (event) => {
  event.preventDefault()
  if (button.disabled) return
  button.disabled = true
  try {
    const key = $('#key').value.trim() || (await chrome.storage.local.get('key')).key
    if (!/^xw_local_[0-9a-f]{56}$/.test(key || '')) throw Error('请填写本机生成的密钥。')
    const provider = $('#provider').value
    statusText.textContent = '正在核对连接…'
    const info = await check(key)
    if (provider === 'codex' && !info.codex) throw Error('未确认本机 Codex 的 ChatGPT 登录，设置未更改。')
    await chrome.storage.local.set({
      key,
      language: $('#language').value,
      skip: $('#skip').checked,
      provider,
    })
    $('#key').value = ''
    $('#key').placeholder = '已保存，留空保留当前密钥'
    display(info, provider)
  } catch (err) {
    statusText.textContent = err.message
  } finally {
    button.disabled = false
  }
}
