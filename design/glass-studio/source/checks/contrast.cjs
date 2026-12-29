const check = require('./harness.cjs')
check('contrast', async ({ fs, path, base, out, p, shot, text, goto, size, b }) => {
  const { createCanvas, loadImage } = require('@napi-rs/canvas')
  const { allRoutes } = await import('../data.js')
  const sample = process.env.ROUTES?.split(',') || allRoutes.map((x) => x[0])
  const dimensions = (process.env.WIDTHS || '1440x900,390x844')
    .split(',')
    .map((t) => t.split('x').map(Number))
  const result = [],
    fails = [],
    scores = []
  function intensity(c) {
    const light = (n) => (n < 0.04045 ? n / 12.92 : Math.pow((n + 0.055) / 1.055, 2.4))
    return [0, 1, 2]
      .map((i) => light(c[i] / 255))
      .reduce((s, x, i) => s + x * [0.2126, 0.7152, 0.0722][i], 0)
  }
  const ratio = (c, d) => {
    let a = intensity(c),
      b = intensity(d)
    return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
  }
  for (const [w, h] of dimensions) {
    await size(w, h)
    for (const route of sample) {
      await p.goto(base + '?contrast=' + route + '#' + route)
      await p.waitForSelector('main')
      if (process.env.NIGHT) {
        await p.evaluate(() => (document.documentElement.dataset.dark = 'true'))
      }
      await p.evaluate(() => document.fonts.ready)
      await p.evaluate(() => Promise.all([...document.images].map((i) => i.decode().catch(() => {}))))
      const list = await p.evaluate(() => {
        let w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT),
          out = []
        while (w.nextNode()) {
          let n = w.currentNode,
            e = n.parentElement
          if (
            !n.nodeValue.trim() ||
            !e ||
            e.closest('svg,script,style,noscript,option,select,:disabled,[aria-hidden=true]')
          )
            continue
          const s = getComputedStyle(e)
          if (s.visibility !== 'visible' || s.opacity === '0') continue
          let c = s.color.match(/[0-9.]+/g)?.map(Number)
          if (!c || c.length < 3) continue
          const ran = document.createRange()
          ran.selectNodeContents(n)
          for (let rect of ran.getClientRects()) {
            const y = rect.y + rect.height * 0.5,
              x = rect.x + rect.width * 0.5
            if (
              x <= 0 ||
              y <= 0 ||
              x >= innerWidth ||
              y >= innerHeight ||
              !e.contains(document.elementFromPoint(x, y))
            )
              continue
            const lc = e.closest('.clip,.clip2,.clip3')
            let low = Math.max(0, rect.x),
              lim = lc ? lc.getBoundingClientRect().right : innerWidth
            for (let parent = e; parent && parent !== document.body; parent = parent.parentElement) {
              const st = getComputedStyle(parent)
              if (['hidden', 'scroll', 'auto', 'clip'].includes(st.overflowX)) {
                const box = parent.getBoundingClientRect()
                lim = Math.min(lim, box.right)
                low = Math.max(low, box.left)
              }
            }
            if (lim - low < 4) continue
            out.push([
              low,
              y,
              Math.min(lim, rect.right),
              c,
              parseFloat(s.fontSize) >= 24 || (parseFloat(s.fontSize) >= 18.66 && +s.fontWeight >= 700)
                ? 3
                : 4.5,
              e.tagName + '.' + e.className,
              n.nodeValue.trim().slice(0, 21),
            ])
          }
        }
        const css = document.createElement('style')
        css.textContent =
          '*{-webkit-text-fill-color:transparent!important;caret-color:transparent!important}'
        document.head.appendChild(css)
        return out
      })
      const shot = await p.screenshot(),
        im = await loadImage(shot),
        canvas = createCanvas(w, h),
        ctx = canvas.getContext('2d')
      ctx.drawImage(im, 0, 0)
      const buf = ctx.getImageData(0, 0, w, h).data
      for (const [a, y, b, c, target, what, line] of list) {
        const ratios = (
          /^[。？！：，；、,.!?:;]$/.test(line.trim()) ? [0.34, 0.5, 0.66] : [0.13, 0.32, 0.5, 0.71, 0.87]
        ).map((t) => {
          const pos = (Math.floor(y) * w + Math.floor(a + (b - a) * t)) * 4
          let bg = Array.from(buf.slice(pos, pos + 3)),
            fg = c.slice(0, 3).map((n, i) => (c[3] ? n * c[3] + (1 - c[3]) * bg[i] : n))
          return +ratio(fg, bg).toFixed(2)
        })
        const v = Math.min(...ratios)
        scores.push(v)
        if (v < target - 0.015) fails.push({ route, w, what, line, target, v, ratios })
      }
      result.push([route, w, list.length])
    }
    console.log('checked', w, scores.length, 'flagged', fails.length)
  }
  fs.writeFileSync(
    path.join(out, (process.env.NAME || 'contrast') + '.json'),
    JSON.stringify({ runs: result, count: scores.length, fails }, null, 2),
  )
  console.log('Samples:', scores.length, 'Fail count:', fails.length, fails.slice(0, 3))
})
