const check = require('./harness.cjs')
check('input', async ({ p, b, base, assert, role, click, goto, size, shot, out, fs, path }) => {
  await goto('first')
  const host = p.locator('.canvas')
  await host.click()
  const client = await p.context().newCDPSession(p)
  await client.send('Input.imeSetComposition', { text: 'xuexiao', selectionStart: 7, selectionEnd: 7 })
  await client.send('Input.imeSetComposition', { text: '学校', selectionStart: 2, selectionEnd: 2 })
  await client.send('Input.insertText', { text: '学校' })
  await p.keyboard.insertText('放假了。')
  assert.equal(await host.textContent(), '学校放假了。')
  await host.evaluate((e) => {
    const s = getSelection()
    s.selectAllChildren(e)
    s.collapseToEnd()
    const data = new DataTransfer()
    data.setData('text/plain', '\n\n她拿笔划掉了三十只。')
    data.setData('text/html', '<b>富文本</b>')
    e.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }))
  })
  assert.equal(await host.textContent(), '学校放假了。她拿笔划掉了三十只。')
  assert.equal(await p.locator('.canvas b').count(), 0)
  await click('撤销')
  assert.equal(await host.textContent(), '学校放假了。')
  await click('重做')
  assert.equal(await host.textContent(), '学校放假了。她拿笔划掉了三十只。')
  await p.keyboard.press('Meta+Enter')
  await p.waitForSelector('.toast.success')
  await client.detach()
  const t = await b.newPage({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 2,
    locale: 'zh-CN',
  })
  await t.goto(base + '#today')
  await t.locator('.pitch').nth(1).tap()
  await t.waitForFunction(() => document.querySelector('main').scrollTop < 2)
  await t.getByRole('button', { name: '直接起草' }).tap()
  await t.locator('.canvas').tap()
  await t.keyboard.insertText('电车终于到站了。')
  await t.getByRole('button', { name: '保存', exact: true }).tap()
  await t.locator('.toast.success').waitFor()
  await t.goto(base + '?touch=1#compare')
  await t.locator('.narrow-pair .tabs button').first().tap()
  assert.ok(await t.locator('.old-sheet').isVisible())
  await t.locator('.narrow-pair .tabs button').last().tap()
  assert.ok(await t.locator('.working-sheet').isVisible())
  await t.close()
  fs.writeFileSync(
    path.join(out, 'input.json'),
    JSON.stringify(
      {
        engine: 'Chrome',
        input: 'CDP imeSetComposition and insertText',
        paste: 'Synthetic ClipboardEvent, plain text',
        touch: '390x844 emulation, device scale 2',
        tests: [
          'Chinese composition',
          'paste',
          'undo',
          'redo',
          'save',
          'choose with touch',
          'enter with touch',
          'switch sheets with touch',
        ],
      },
      null,
      2,
    ),
  )
})
