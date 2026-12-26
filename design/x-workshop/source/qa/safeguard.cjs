const { chromium } = require('playwright'),
  fs = require('fs')
;(async () => {
  const b = await chromium.launch({ channel: 'chrome' }),
    p = await b.newPage({ reducedMotion: 'reduce' })
  const base = process.env.BASE || 'http://127.0.0.1:49628/'
  const res = []
  for (const w of [320, 390, 768, 1024, 1440, 1920]) {
    await p.setViewportSize({ width: w, height: 900 })
    await p.goto(base + 'index.html')
    for (const k of ['开场', '海岸电台', '花期校样']) {
      await p.getByRole('button', { name: k, exact: true }).click()
      await p.evaluate(() => document.getElementById('screen').decode())
      res.push([
        'gallery',
        w,
        k,
        await p.evaluate(
          () =>
            document.documentElement.scrollWidth <= innerWidth &&
            document.getElementById('screen').naturalWidth === 1440,
        ),
      ])
    }
    await p.goto(base + 'prototype/?theme=dark#write')
    await p.locator('.sheet').waitFor()
    await p.evaluate(() => document.fonts.ready)
    const fallback = await p.evaluate(() => {
      const style = getComputedStyle(document.querySelector('.utilities'))
      const blur = style.backdropFilter
      document.documentElement.dataset.solid = 'true'
      return [
        blur,
        style.backdropFilter,
        getComputedStyle(document.querySelector('.page')).animationName,
        getComputedStyle(document.querySelector('.btn')).transitionDuration,
      ]
    })
    res.push([
      'solid',
      w,
      fallback,
      fallback[1] === 'none' && fallback[2] === 'none' && fallback[3] === '0s',
    ])
    for (const r of ['write', 'ideas', 'rank', 'compare', 'account', 'plan', 'settings']) {
      await p.evaluate((h) => (location.hash = h), r)
      await p.waitForTimeout(80)
      const wrong = await p.evaluate(() =>
        [...document.querySelectorAll('a,button,select,input,textarea,summary')]
          .filter(
            (e) =>
              e.checkVisibility() &&
              !e.disabled &&
              e.getBoundingClientRect().width > 0 &&
              e.getBoundingClientRect().height > 0 &&
              e.type !== 'checkbox' &&
              (e.getBoundingClientRect().width < 24 || e.getBoundingClientRect().height < 24),
          )
          .map((e) => e.outerHTML.slice(0, 64)),
      )
      res.push([r, w, wrong, !wrong.length])
    }
  }
  console.log(
    res.length,
    res.filter((x) => !x.at(-1)),
  )
  fs.writeFileSync('safeguard.json', JSON.stringify(res, null, 2))
  await b.close()
})()
