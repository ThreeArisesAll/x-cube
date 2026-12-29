const check = require('./harness.cjs')
check('feedback', async ({ fs, path, base, out, p, goto, size, b }) => {
  const { allRoutes } = await import('../data.js')
  let runs = [],
    excluded = [],
    noChange = [],
    noLabel = [],
    artifact = [],
    tiny = []
  const shotName = process.env.NAME || 'feedback'
  for (const r of allRoutes.map((x) => x[0])) {
    await p.goto(base + '?ui=' + r + '#' + r)
    await p.waitForSelector('main')
    for (const [w, h] of [
      [1440, 900],
      [390, 844],
    ]) {
      await size(w, h)
      await p.keyboard.press('Tab')
      const res = await p.evaluate(() => {
        const style = (n) => {
          const s = getComputedStyle(n)
          return [
            s.backgroundColor,
            s.color,
            s.borderColor,
            s.textDecorationColor,
            s.textDecorationLine,
            s.opacity,
            s.padding,
          ].join('/')
        }
        const forbid = (e) => {
          const s = getComputedStyle(e)
          return (
            s.outlineStyle !== 'none' ||
            s.boxShadow !== 'none' ||
            s.textShadow !== 'none' ||
            s.filter.includes('drop-shadow')
          )
        }
        const controls = [
          ...document.querySelectorAll(
            'button,a[href],summary,input,select,textarea,[tabindex="0"],[contenteditable="true"]',
          ),
        ].filter((n) => n.getClientRects().length > 0 && !n.matches('[disabled]'))
        const stats = []
        for (const c of controls) {
          const sel = c.closest('label') || c
          const bb = sel.getBoundingClientRect(),
            label =
              c.getAttribute('aria-label') ||
              c.innerText.trim().slice(0, 20) ||
              c.getAttribute('title') ||
              c.getAttribute('placeholder') ||
              sel.innerText
          c.blur()
          const from = [style(c), style(sel), style(c.parentElement)].join()
          c.focus({ preventScroll: true })
          const to = [style(c), style(sel), style(c.parentElement)].join()
          stats.push({
            tag: c.tagName,
            cls: c.className,
            label,
            invalid: forbid(c) || forbid(sel),
            unchanged: from === to,
            focused: document.activeElement === c,
            tiny: Math.min(bb.width, bb.height) < 23.9,
          })
        }
        return stats
      })
      const names = (list) => list.map((x) => [r, w, x.tag, x.cls, x.label])
      noChange.push(...names(res.filter((x) => x.unchanged && x.focused)))
      noLabel.push(...names(res.filter((x) => !x.label)))
      excluded.push(...names(res.filter((x) => !x.focused)))
      tiny.push(...names(res.filter((x) => x.tiny)))
      artifact.push(...names(res.filter((x) => x.invalid)))
      runs.push([r, w, res.length])
    }
  }
  let report = {
    runs,
    total: runs.reduce((a, b) => a + b[2], 0),
    noChange,
    noLabel,
    excluded,
    artifact,
    tiny,
  }
  fs.writeFileSync(path.join(out, shotName + '.json'), JSON.stringify(report, null, 2))
  console.log(report.total, {
    noChange: noChange.slice(0, 10),
    noLabel: noLabel.slice(0, 6),
    excluded: excluded.length,
    artifact: artifact.length,
    tiny: tiny.length,
  })
})
