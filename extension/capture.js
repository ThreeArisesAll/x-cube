const $ = (s) => document.querySelector(s)
const storageId = location.hash.slice(1)
const host = 'http://127.0.0.1:4173'
async function connect() {
  const { key } = await chrome.storage.local.get('key')
  const clip = (await chrome.storage.session.get(storageId))[storageId]
  if (!clip || !storageId.startsWith('capture-') || Date.now() - clip.at > 30 * 60000) {
    if (storageId.startsWith('capture-')) await chrome.storage.session.remove(storageId)
    throw Error('预览已过期，请重新选取素材。')
  }
  if (!key) throw Error('请先在扩展设置中保存具备创作写入权限的本机密钥，随后刷新本页。')
  async function call(body) {
    const response = await fetch(
      host + '/api/v1/studio/capture' + (body ? '' : '?q=' + encodeURIComponent(clip.text.slice(0, 300))),
      {
        method: body ? 'POST' : 'GET',
        redirect: 'error',
        credentials: 'omit',
        headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
        body: body ? JSON.stringify(body) : undefined,
      },
    )
    const out = await response.json()
    if (!out.ok) throw Error(out.error || '请求失败')
    return out.data
  }
  const data = await call()
  $('#account').textContent =
    '当前工作区 · ' +
    (data.author ? '@' + data.author : data.name) +
    ' · ' +
    new Date(clip.at).toLocaleString()
  const copy = $('#copy')
  copy.value = clip.text
  $('#title').value = clip.title.slice(0, 180)
  $('#mode').value = clip.mode
  function validateCopy() {
    const length = copy.value.trim().length
    const limit = ['watch', 'draft', 'append'].includes($('#mode').value) ? 30000 : 5000
    const message =
      length <= limit
        ? ''
        : limit === 5000
          ? '素材超过 5,000 字，请精简或存为摘录草稿。'
          : '请将摘录缩短至 30,000 字内。'
    copy.ariaInvalid = String(!!message)
    copy.setCustomValidity(message)
    $('#copy-error').textContent = message
  }
  copy.oninput = validateCopy
  function change() {
    validateCopy()
    $('#target').hidden = $('#mode').value !== 'append'
    $('#warning').textContent = [
      clip.sourceOnly ? '浏览器无法读取跨域原图，已保留图片网址。也可以手动附图。' : '',
      clip.links.length > 12 ? '超过 12 个来源，正文保留每段链接，来源字段记录前 12 个。' : '',
      $('#mode').value === 'watch' ? '只添加本机观察，不会关注对方。' : '',
      $('#mode').value === 'append' ? '将正文和链接添加到文末，仅支持未锁定的单段草稿。' : '',
    ].join(' ')
  }
  $('#mode').onchange = change
  change()
  for (const d of data.drafts) $('#draft').add(new Option(d.title, d.id))
  if (!data.drafts.length) $('#draft').add(new Option('没有可追加的单段草稿', ''))
  const anchor = (href, text, target) => {
    if (!/^https?:\/\//i.test(href)) return
    const a = document.createElement('a')
    a.href = href
    a.textContent = text
    a.target = '_blank'
    a.rel = 'noreferrer'
    $(target).append(a)
  }
  for (const link of clip.links) anchor(link, link, '#refs')
  if (data.examples.length) $('#past').hidden = false
  for (const p of data.examples) anchor(p.url, p.text, '#past div')
  let image = clip.image
  function preview() {
    if (image) {
      $('#preview').src = image
      $('#preview').hidden = false
    }
  }
  preview()
  $('#image').onchange = async (e) => {
    const f = e.target.files[0]
    if (!f) return
    if (!['image/png', 'image/jpeg'].includes(f.type) || f.size > 4194304) {
      $('#status').textContent = '请改用 4 MB 以内的 JPEG 或 PNG。'
      e.target.value = ''
      return
    }
    const reader = new FileReader()
    reader.onload = () => {
      image = reader.result
      preview()
      $('#status').textContent = ''
    }
    reader.readAsDataURL(f)
  }
  const { bindTextarea, mountSelect } = await import('./fields.js')
  mountSelect($('#mode'))
  mountSelect($('#draft'))
  $('form').hidden = false
  bindTextarea(copy)
  $('form').onsubmit = async (event) => {
    event.preventDefault()
    $('button[type=submit]').disabled = true
    try {
      const mode = $('#mode').value
      const draft = mode === 'append' ? data.drafts.find((d) => d.id === $('#draft').value) : undefined
      if (mode === 'append' && !draft) throw Error('请选择草稿或修改保存方式。')
      const text = copy.value.trim()
      const result = await call({
        requestId: storageId,
        mode,
        text,
        title: $('#title').value,
        links: clip.links.slice(0, 12),
        image,
        draft: draft?.id,
        expected: draft?.updated,
      })
      $('form').hidden = true
      $('#status').textContent = '已保存到本机。请使用此密钥对应的工作区查看。'
      $('#open').href = host + '/zh-CN' + result.path
      $('#open').hidden = false
      await chrome.storage.session.remove(storageId)
      if (mode === 'write') await chrome.tabs.create({ url: $('#open').href })
    } catch (e) {
      $('#status').textContent = e.message
      $('button[type=submit]').disabled = false
    }
  }
}
connect().catch((e) => {
  $('#account').textContent = '连接未完成'
  $('#status').textContent =
    e.message === 'Failed to fetch' ? '请确认本机服务正在运行，随后刷新本页。' : e.message
})
