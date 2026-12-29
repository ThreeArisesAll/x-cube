const check = require('./harness.cjs')
check('roll', async ({ fs, path, base, out, p, shot, goto, size }) => {
  const { allRoutes } = await import('../data.js')
  const groups = process.env.DIMS || '1440x900,390x844'
  const pages = process.env.ROUTES?.split(',') || allRoutes.map((r) => r[0])
  for (const sizeText of groups.split(',')) {
    const [w, h] = sizeText.split('x').map(Number)
    await size(w, h)
    const dir = path.join(out, sizeText)
    fs.mkdirSync(dir, { recursive: true })
    for (const r of pages) {
      await p.goto(base + '?shot=' + r + '#' + r)
      await p.waitForSelector('main')
      await p.evaluate(() => document.fonts.ready)
      await p.evaluate(() => Promise.all([...document.images].map((i) => i.decode().catch(() => null))))
      await p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
      if (r === 'screens') await p.frameLocator('iframe').locator('main').waitFor()
      await p.screenshot({ path: path.join(dir, r + '.png') })
    }
    console.log('rendered', pages.length, sizeText)
  }
})
