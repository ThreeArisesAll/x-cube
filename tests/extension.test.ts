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
    assert.deepEqual(manifest.permissions, ['storage'])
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
    for (const file of ['content.js', 'worker.js', 'settings.js'])
      assert.doesNotThrow(() => new Script(source(file)))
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
