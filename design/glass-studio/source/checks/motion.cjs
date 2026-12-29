const check = require('./harness.cjs')
check('motion', async ({ fs, path, p, out, base, assert, shot, click, size }) => {
  await p.emulateMedia({ reducedMotion: 'no-preference' })
  await p.goto(base + '?animated#compare')
  await p.waitForSelector('.working-sheet')
  await p.evaluate(() => document.fonts.ready)
  const metrics = () =>
    p.evaluate(() =>
      [...document.querySelectorAll('.draft-sheet')].map((e) => {
        const rect = e.getBoundingClientRect()
        return {
          left: rect.left,
          right: rect.right,
          center: (rect.left + rect.right) / 2,
          width: rect.width,
          opacity: getComputedStyle(e).opacity,
        }
      }),
    )
  const start = await metrics()
  assert.equal(start[0].left, 54)
  assert.equal(start[1].left - start[0].right, 16)
  await shot('motion-start')
  const count = await p.evaluate(async () => {
    document.querySelector('a[href="#editor"]').click()
    const active = document.getAnimations().filter((a) => a.effect.target.classList.contains('draft-sheet'))
    active.forEach((a) => {
      a.pause()
      a.currentTime = 110
    })
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
    return active.length
  })
  assert.equal(count, 2)
  const mid = await metrics()
  await shot('motion-mid')
  assert.equal(mid.length, 2)
  assert.ok(mid[0].center > start[0].center && mid[1].center < start[1].center)
  await p.evaluate(() =>
    document
      .getAnimations()
      .filter((a) => a.playState === 'paused')
      .forEach((a) => a.play()),
  )
  await p.waitForSelector('.solo')
  await p.waitForSelector('.old-sheet', { state: 'detached' })
  const end = await metrics()
  assert.equal(end.length, 1)
  assert.equal(end[0].center, 720)
  await p.mouse.move(4, 4)
  await shot('motion-end')
  await p.emulateMedia({ reducedMotion: 'reduce' })
  await click('对照上一稿', 'link')
  const reduced = await p.evaluate(() => {
    document.querySelector('a[href="#editor"]').click()
    return document.getAnimations().length
  })
  await p.waitForSelector('.solo')
  assert.equal(reduced, 0)
  await size(390, 844)
  await p.emulateMedia({ reducedMotion: 'no-preference' })
  await click('对照上一稿', 'link')
  const small = await p.evaluate(() => {
    document.querySelector('a[href="#editor"]').click()
    return document.getAnimations().filter((a) => a.effect.target.classList.contains('draft-sheet')).length
  })
  await p.waitForSelector('.solo')
  assert.equal(small, 0)
  const data = { start, mid, end, reduced, small }
  console.log(data)
  fs.writeFileSync(path.join(out, 'motion.json'), JSON.stringify(data, null, 2))
})
