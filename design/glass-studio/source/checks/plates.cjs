const check = require('./harness.cjs')
check('plates', async ({ fs, path, assert, base, out, p, shot, role, click, text, goto, size, esc }) => {
  const captures = []
  async function take(id, route, width = 1440, height = 900, prepare = null) {
    await size(width, height)
    await p.goto(base + '?plate=' + id + '#' + route)
    await p.waitForSelector('main')
    if (prepare) await prepare()
    await p.evaluate(() => document.fonts.ready)
    await p.evaluate(() => Promise.all([...document.images].map((i) => i.decode().catch(() => null))))
    await p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
    await shot(id)
    if (id.startsWith('states-'))
      await p
        .locator('.system-page>.half>section.paper')
        .screenshot({ path: path.join(out, 'detail-' + id + '.png') })
    if (id === 'system')
      for (const c of ['head', 'title', 'body', 'serif', 'num', 'action', 'small'])
        await p.locator('.type-' + c).screenshot({ path: path.join(out, 'type-' + c + '.png') })
    captures.push({
      id,
      route,
      width,
      height,
      scale: await p.evaluate(() => devicePixelRatio),
      title: await p.title(),
    })
  }
  for (const route of [
    'today',
    'compare',
    'focus',
    'ideas',
    'drafts',
    'knowledge',
    'ranks',
    'radar',
    'media',
    'card',
    'board',
    'calendar',
    'publish',
    'account',
    'review',
    'first',
    'long',
    'states',
    'system',
    'formats',
    'auto',
    'engage',
    'tools',
    'creator',
    'settings',
    'publication',
  ])
    await take(
      route,
      route,
      1440,
      { formats: 1024, media: 1110, radar: 950, tools: 972, creator: 980, auto: 1030 }[route] || 900,
    )
  for (const r of [
    'today',
    'compare',
    'long',
    'ideas',
    'drafts',
    'knowledge',
    'ranks',
    'calendar',
    'account',
    'review',
    'first',
    'card',
  ])
    await take(r + '-phone', r, 390, 844)
  await take('compare-small', 'compare', 320, 720)
  await take('compare-notebook', 'compare', 1280, 800)
  await take('today-tablet', 'today', 1024, 768)
  await take('compare-tablet', 'compare', 768, 1024)
  await take('previous-phone', 'compare', 390, 844, () => click('上一稿'))
  await take('night', 'compare', 1440, 900, async () => {
    await click('示例工作区菜单')
    await click('夜间稿面', 'switch')
    await esc()
    await p.mouse.click(20, 85)
  })
  await take('references', 'compare', 1440, 960, async () => {
    await click('查看来源，已选 2 条')
    await p.locator('dialog').waitFor()
  })
  await take('first-line', 'first', 1440, 900, async () => {
    await p.locator('.canvas').click()
    await p.keyboard.insertText('我第一次推开那扇门时，')
  })
  await take('states-error', 'states', 1200, 860, async () => {
    await click('错误')
    await p.locator('.hint.error').scrollIntoViewIfNeeded()
  })
  await take('states-empty', 'states', 1200, 860, async () => {
    await click('空白')
    await p.locator('.empty').scrollIntoViewIfNeeded()
  })
  await take('states-loading', 'states', 1200, 860, async () => {
    await click('加载')
    await p.locator('.skeleton').scrollIntoViewIfNeeded()
  })
  await take('material', 'today', 1440, 900, () => click('我的素材'))
  fs.writeFileSync(path.join(out, 'manifest.json'), JSON.stringify(captures, null, 2))
  console.log(captures.length, 'captures')
})
