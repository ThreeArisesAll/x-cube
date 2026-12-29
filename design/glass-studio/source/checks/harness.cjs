const { chromium, webkit } = require(process.env.PW || 'playwright'),
  assert = require('node:assert/strict'),
  fs = require('node:fs'),
  path = require('node:path')
const base = process.env.STUDIO || 'http://127.0.0.1:49162/',
  out = process.env.CAPTURE || fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'x-studio-'))
module.exports = async function check(name, task) {
  const engine = process.env.WK === '1' ? webkit : chromium
  const b = await engine.launch(
    engine === chromium
      ? { channel: 'chrome', headless: true }
      : { headless: true, executablePath: process.env.WK_PATH || undefined },
  )
  let bad = [],
    p
  try {
    p = await b.newPage({
      locale: 'zh-CN',
      viewport: { width: 1440, height: 900 },
      timezoneId: 'Australia/Melbourne',
      reducedMotion: process.env.MOTION || 'reduce',
      deviceScaleFactor: Number(process.env.DPR || 1),
    })
    p.setDefaultTimeout(6500)
    p.on('pageerror', (err) => {
      console.error(err.message)
      bad.push(err.message)
    })
    p.on('console', (e) => {
      if (['error', 'warning'].includes(e.type())) {
        bad.push(e.text().slice(0, 150))
        console.log(e.type(), e.text().slice(0, 150))
      }
    })
    p.on('request', (r) => {
      if (/^https?:/.test(r.url()) && !r.url().startsWith(base)) bad.push('external: ' + r.url())
    })
    const shot = async (name, full = false) => {
      await p.evaluate(() => document.fonts.ready)
      await p.screenshot({ path: path.join(out, name + '.png'), fullPage: full })
    }
    const role = (name, t = 'button') => p.getByRole(t, { name, exact: true })
    const click = async (name, t = 'button') => {
      const d = p.locator('dialog[open]')
      if (await d.count()) await d.getByRole(t, { name, exact: true }).first().click()
      else await role(name, t).first().click()
    }
    const text = (t) => p.getByText(t, { exact: true })
    const goto = async (r) => {
      await p.goto(base + '#' + r)
      await p.waitForSelector('main')
      await p.evaluate(() => document.fonts.ready)
    }
    const size = async (width, height) => {
      await p.setViewportSize({ width, height })
      await p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
    }
    const esc = () => p.keyboard.press('Escape')
    const so = async (x) => {
      await p.waitForTimeout(x)
    }
    await task({ fs, path, assert, base, out, p, shot, role, click, text, goto, size, esc, so, b, engine })
    assert.deepEqual(bad, [])
    console.log('PASS', name)
  } catch (e) {
    await p?.screenshot({ path: path.join(out, 'fail-' + name + '.png') }).catch(() => {})
    console.error(e)
    process.exitCode = 1
  } finally {
    await b.close()
  }
}
