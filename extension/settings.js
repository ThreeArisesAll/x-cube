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
chrome.storage.local.get(['key', 'language', 'skip']).then((v) => {
  $('#language').value = v.language || languages[0]
  $('#skip').checked = v.skip !== false
  if (v.key) $('#key').placeholder = '已保存，留空保留当前密钥'
})
$('form').onsubmit = async (event) => {
  event.preventDefault()
  const key = $('#key').value.trim() || (await chrome.storage.local.get('key')).key
  if (!key?.startsWith('xw_local_')) {
    $('[role=status]').textContent = '请填写本机生成的密钥。'
    return
  }
  await chrome.storage.local.set({ key, language: $('#language').value, skip: $('#skip').checked })
  $('#key').value = ''
  const res = await chrome.runtime.sendMessage({ mode: 'me' }).catch(() => ({ error: '本机服务没有响应' }))
  $('[role=status]').textContent = res?.data?.handle
    ? '已连接 @' + res.data.handle + '。请刷新 X 页面。'
    : res?.error || '本机服务没有响应'
}
