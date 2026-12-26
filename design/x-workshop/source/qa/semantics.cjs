const { chromium } = require('playwright'),
  fs = require('fs'),
  assert = require('node:assert/strict')
const target = process.env.ENTRY || 'http://127.0.0.1:49628/prototype/'
;(async () => {
  const b = await chromium.launch({ channel: 'chrome' })
  const p = await b.newPage({ viewport: { width: 1440, height: 900 } })
  const records = {}
  for (const mobile of [false, true]) {
    await p.setViewportSize({ width: mobile ? 390 : 1440, height: mobile ? 844 : 900 })
    await p.goto(target + '?lang=en#rank')
    for (const mode of ['Top posts', 'Rising']) {
      await p.getByRole('button', { name: mode, exact: true }).click()
      const first = p.locator('.rank-row').nth(1)
      await p.waitForTimeout(100)
      const ax = await first.ariaSnapshot()
      records[mode + (mobile ? '390' : '1440')] = ax
      for (const str of [mode === 'Rising' ? 'Gain' : 'Views', 'Saves', 'Replies'])
        assert(ax.includes(str), str + ' missing')
      assert.equal(await first.locator('.rank-copy').getAttribute('lang'), 'zh-CN')
    }
  }
  await p.setViewportSize({ width: 1440, height: 900 })
  await p.goto(target + '?lang=en#write')
  for (let sel of [
    '.headline',
    '.body-copy',
    '.source-part blockquote',
    '.source-part:nth-last-child(2) p',
  ]) {
    let l = await p.locator(sel).first().getAttribute('lang')
    records[sel] = l
    assert.equal(l, 'zh-CN')
  }
  await p.getByRole('button', { name: 'Preview', exact: true }).click()
  assert.equal(await p.locator('.preview').getAttribute('lang'), 'zh-CN')
  await p.goto(target + '?lang=en#ideas')
  records.featured = await p
    .locator('.featured')
    .evaluate((e) => [
      e.querySelector('div').firstElementChild.tagName,
      getComputedStyle(e).backgroundColor,
      e.innerText,
    ])
  assert.equal(records.featured[0], 'H2')
  await p.goto(target + '?lang=zh-CN#workspace')
  await p.locator('.danger').first().hover()
  await p.waitForTimeout(300)
  records.danger = await p
    .locator('.danger')
    .first()
    .evaluate((e) => [getComputedStyle(e).color, getComputedStyle(e).borderColor])
  console.log(records)
  fs.writeFileSync('verdict.json', JSON.stringify(records, null, 2))
  await b.close()
})().catch((e) => {
  console.error(e)
  process.exit(1)
})
