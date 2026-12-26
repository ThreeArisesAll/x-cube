const fs = require('fs'),
  { chromium } = require('playwright')
const { loadImage, createCanvas } = require('@napi-rs/canvas')
function lum(a) {
  const f = (x) => ((x /= 255), x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)
  return 0.2126 * f(a[0]) + 0.7152 * f(a[1]) + 0.0722 * f(a[2])
}
;(async () => {
  const b = await chromium.launch({ channel: 'chrome' }),
    p = await b.newPage({ reducedMotion: 'reduce' })
  const cases = [],
    bad = []
  for (const [r, t] of [
    ['exploration/coast.html', 'light'],
    ['exploration/folio.html', 'light'],
    ['write', 'light'],
    ['write', 'dark'],
    ['rank', 'light'],
    ['rank', 'dark'],
    ['profile', 'light'],
    ['profile', 'dark'],
  ]) {
    for (const w of r.endsWith('html') ? [1440] : [320, 390, 768, 1024, 1440, 1920]) {
      const h = w === 1440 ? 900 : 960
      await p.setViewportSize({ width: w, height: h })
      await p.goto(
        (process.env.BASE || 'http://127.0.0.1:49628/') +
          (r.endsWith('html') ? r : 'prototype/?theme=' + t + '#' + r),
      )
      await p.waitForTimeout(130)
      await p.evaluate(() => document.fonts.ready)
      const texts = await p.evaluate(() => {
        const rows = []
        for (const el of document.body.querySelectorAll('*')) {
          const s = getComputedStyle(el)
          if (
            !el.clientHeight ||
            el.closest(
              '[disabled],svg,script,style,textarea,input,select,details:not([open]) > :not(summary)',
            )
          )
            continue
          for (const node of el.childNodes) {
            if (node.nodeType !== 3 || !node.textContent.trim()) continue
            const range = new Range()
            range.selectNodeContents(node)
            for (let rect of range.getClientRects()) {
              if (rect.bottom > innerHeight || rect.width < 3 || rect.height < 6 || rect.top < 0) continue
              rows.push([
                node.textContent.trim().slice(0, 32),
                s.color,
                [rect.x, rect.y, rect.width, rect.height],
                parseFloat(s.fontSize) >= 24 ||
                (parseFloat(s.fontWeight) >= 700 && parseFloat(s.fontSize) >= 18.67)
                  ? 3
                  : 4.5,
              ])
            }
          }
        }
        return rows
      })
      await p.addStyleTag({
        content: '*{-webkit-text-fill-color:transparent!important}.caret{visibility:hidden}',
      })
      const pic = await loadImage(await p.screenshot()),
        ctx = createCanvas(w, h).getContext('2d')
      ctx.drawImage(pic, 0, 0)
      const { data } = ctx.getImageData(0, 0, w, h)
      let low = 100,
        failed = 0
      for (const [label, color, [x, y, l, j], min] of texts) {
        const fg = lum(color.match(/\d+/g).map(Number))
        let worst = 100
        for (let u = Math.max(0, Math.ceil(x + 1)); u < Math.min(w, x + l - 1); u += 2)
          for (let v = Math.ceil(y + j * 0.19); v < y + 0.81 * j; v += 2) {
            const q = 4 * (w * v + u)
            const bg = lum(data.subarray(q, q + 3))
            worst = Math.min(worst, (Math.max(fg, bg) + 0.05) / (Math.min(fg, bg) + 0.05))
          }
        low = Math.min(low, worst)
        if (worst < min) {
          bad.push([r, t, w, label, color, worst.toFixed(2), min])
          failed++
        }
      }
      cases.push([r, t, w, texts.length, low.toFixed(2), failed])
    }
  }
  console.log(cases, bad.slice(0, 20))
  fs.writeFileSync('pixel.json', JSON.stringify({ cases, bad }))
  await b.close()
})()
