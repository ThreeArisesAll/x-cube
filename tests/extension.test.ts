import { test } from 'node:test'
import assert from 'node:assert/strict'
import { unzipSync, strFromU8 } from 'fflate'
import { readFileSync } from 'node:fs'
import { runInNewContext, Script } from 'node:vm'
interface Reply {
  error?: string
  data?: { text: string }
  skip?: boolean
}
type Listener = (
  message: { mode: string; text: string },
  sender: { id: string; tab?: object; url?: string },
  reply: (r: Reply) => void,
) => boolean
for (const browser of ['chrome', 'firefox']) {
  const assets = unzipSync(readFileSync('public/downloads/polyglot-' + browser + '.zip'))
  const source = (name: string) => strFromU8(assets[name])
  test(browser + ' 扩展包的权限、后台入口和脚本完整', () => {
    const manifest = JSON.parse(source('manifest.json'))
    assert.equal(manifest.manifest_version, 3)
    assert.equal(manifest.name, 'X Polyglot · X 工坊')
    assert.ok(
      source('settings.html').includes('href="http://127.0.0.1:4173/zh-CN/settings?tab=mcp#connect"'),
    )
    assert.deepEqual(manifest.permissions, ['storage', 'contextMenus', 'activeTab', 'scripting'])
    assert.deepEqual(manifest.host_permissions, ['http://127.0.0.1/*'])
    assert.deepEqual(manifest.content_scripts[0].matches, ['https://x.com/*'])
    if (browser === 'chrome') assert.equal(manifest.background.service_worker, 'worker.js')
    else {
      assert.deepEqual(manifest.background.scripts, ['worker.js'])
      assert.deepEqual(manifest.browser_specific_settings.gecko.data_collection_permissions.required, [
        'personalCommunications',
        'websiteContent',
      ])
    }
    for (const file of ['content.js', 'worker.js', 'settings.js', 'capture.js'])
      assert.doesNotThrow(() => new Script(source(file)))
    for (const file of ['fields.js', 'fields.css', 'settings.css', 'capture.html']) {
      assert.equal(source(file), readFileSync('extension/' + file, 'utf8'))
    }
    assert.ok(assets[manifest.action.default_popup])
  })
  test(browser + ' 仅允许指定服务、公开页面与受支持的操作', async () => {
    let listener: Listener | undefined
    const requests: { url: string; body?: string }[] = []
    const runtime = {
      id: 'test',
      getURL: (p: string) => 'extension://id/' + p,
      onMessage: { addListener: (fn: Listener) => (listener = fn) },
    }
    const storage = { local: { get: async () => ({ key: 'test-key', language: 'English' }) } }
    runInNewContext(source('worker.js'), {
      [browser === 'chrome' ? 'chrome' : 'browser']: { runtime, storage },
      fetch: async (url: string, opts: { body?: string }) => {
        requests.push({ url, body: opts.body })
        return { json: async () => ({ ok: true, data: { text: 'Translated' } }) }
      },
    })
    assert.ok(listener)
    const send = (mode: string, text = '示例', url = 'https://x.com/home', id = 'test') =>
      new Promise<Reply | undefined>((resolve) => {
        if (!listener!({ mode, text }, { id, tab: {}, url }, resolve)) resolve(undefined)
      })
    assert.equal(await send('publish'), undefined)
    assert.equal(await send('translate', 'x', 'https://x.com/messages'), undefined)
    assert.equal(await send('translate', 'x', 'https://x.com/i/chat/1'), undefined)
    assert.equal(await send('translate', 'x', 'https://x.com/messages?test=1'), undefined)
    assert.equal(await send('me'), undefined)
    assert.equal(await send('translate', 'x', 'extension://id/settings.html'), undefined)
    assert.equal(await send('translate', 'x', 'https://example.com'), undefined)
    assert.equal(await send('rewrite', 'x', 'https://x.com/home', 'other'), undefined)
    assert.ok((await send('translate', 'a'.repeat(5001)))?.error)
    assert.equal((await send('preferences'))?.skip, false)
    assert.equal(requests.length, 0)
    assert.equal((await send('translate'))?.data?.text, 'Translated')
    assert.equal(requests[0].url, 'http://127.0.0.1:4173/api/v1/translate')
    const body = JSON.parse(requests[0].body!)
    assert.equal(body.language, 'English')
    assert.equal(body.text, '示例')
    assert.equal(body.key, undefined)
    assert.ok((await send('me', '', 'extension://id/settings.html'))?.data)
    assert.equal(requests.at(-1)?.url, 'http://127.0.0.1:4173/api/v1/me')
  })
}

test('两个扩展包收集连续同作者段落，保留实际换行和来源，不带入旁人评论', async () => {
  for (const engine of ['chrome', 'firefox']) {
    const files = unzipSync(readFileSync('public/downloads/polyglot-' + engine + '.zip'))
    const buttons: Array<{ textContent?: string; click?: () => void }> = []
    const collected: string[] = []
    const rows = ['第一段', '第二段', '无关评论'].map((innerText, i) => ({
      innerText,
      isConnected: true,
      insertAdjacentElement() {},
      closest: (sel: string) =>
        sel === 'article'
          ? {
              querySelector: () => ({
                closest: () => ({
                  href: 'https://x.com/' + (i < 2 ? 'author' : 'peer') + '/status/87000' + i,
                }),
              }),
            }
          : null,
    }))
    const document = {
      querySelectorAll: (selector: string) => (selector.startsWith('article') ? rows : []),
      createElement: (tag: string) => {
        const el = {
          textContent: '',
          append() {},
          click: () => {},
          addEventListener: (_type: string, fn: (e: object) => void) => {
            el.click = () => fn({ isTrusted: true, stopPropagation() {}, preventDefault() {} })
          },
        }
        if (tag === 'button') buttons.push(el)
        return el
      },
    }
    const runtime = {
      sendMessage: async (msg: { mode: string; text: string }) => {
        if (msg.mode === 'clip') collected.push(msg.text)
        return { ok: true, skip: true }
      },
    }
    runInNewContext(strFromU8(files['content.js']), {
      [engine === 'chrome' ? 'chrome' : 'browser']: { runtime },
      document,
      location: { pathname: '/author/status/870000' },
      MutationObserver: class {
        observe() {}
      },
    })
    await new Promise((r) => setImmediate(r))
    buttons.find((b) => b.textContent === '收集可见串推')?.click?.()
    assert.deepEqual(collected, [
      '第一段\nhttps://x.com/author/status/870000\n\n第二段\nhttps://x.com/author/status/870001',
    ])
  }
})

test('右键菜单五个入口保留来源，跨域图片降级，拒绝私信与含凭据的网页', async () => {
  const src = strFromU8(unzipSync(readFileSync('public/downloads/polyglot-chrome.zip'))['worker.js'])
  const menus: string[] = []
  type Snapshot = { mode: string; links: string[]; text: string; image?: string; sourceOnly?: boolean }
  const clips: Snapshot[] = []
  let install!: () => void
  let click!: (
    info: { menuItemId: string; pageUrl: string; selectionText?: string; srcUrl?: string },
    tab: { url: string; id: number },
  ) => Promise<void>
  let available = true
  const browser = {
    runtime: {
      getURL: (s: string) => 'chrome-extension://test/' + s,
      onMessage: { addListener() {} },
      onInstalled: { addListener: (fn: typeof install) => (install = fn) },
    },
    contextMenus: {
      create: (menu: { id: string; title: string }) => {
        if (menu.id === 'material') assert.equal(menu.title, '收进 X 工坊')
        menus.push(menu.id)
      },
      onClicked: { addListener: (fn: typeof click) => (click = fn) },
    },
    storage: {
      local: {},
      session: { set: async (row: Record<string, Snapshot>) => clips.push(...Object.values(row)) },
    },
    tabs: {
      create: async ({ url }: { url: string }) =>
        assert(url.startsWith('chrome-extension://test/capture.html#capture-')),
    },
    scripting: {
      executeScript: async ({ args }: { args: string[] }) => {
        if (!available) throw Error('image unavailable')
        return [{ result: args[0] ? { text: '图片说明', image: 'image-data' } : { text: '正文片段' } }]
      },
    },
  }
  runInNewContext(src, { chrome: browser, crypto, URL })
  install()
  assert.deepEqual(menus, ['material', 'idea', 'append', 'evidence', 'write'])
  const tab = { url: 'https://example.org/lab', id: 8 }
  for (const mode of menus)
    await click({ menuItemId: mode, pageUrl: tab.url, selectionText: '  两节电池  ' }, tab)
  assert.deepEqual(
    clips.map((c) => c.mode),
    menus,
  )
  assert(clips.every((c) => c.text === '两节电池' && c.links[0] === tab.url))
  await click({ menuItemId: 'material', pageUrl: tab.url }, tab)
  assert.equal(clips.at(-1)?.text, '正文片段')
  const image = { menuItemId: 'material', pageUrl: tab.url, srcUrl: 'https://example.com/image.png' }
  await click(image, tab)
  assert.equal(clips.at(-1)?.image, 'image-data')
  available = false
  await click(image, tab)
  assert(clips.at(-1)?.sourceOnly && clips.at(-1)?.links[1] === image.srcUrl)
  for (const pageUrl of [
    'https://x.com/messages',
    'https://x.com/i/chat/3',
    'https://name:secret@example.org/doc',
    'file:///tmp/page',
  ])
    await click({ menuItemId: 'idea', pageUrl, selectionText: '不保存' }, { url: pageUrl, id: 1 })
  assert.equal(clips.length, 8)
})
