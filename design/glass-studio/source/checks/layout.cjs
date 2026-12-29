const check = require('./harness.cjs')
check('layout', async ({ fs, path, base, out, p, goto, size, b }) => {
  const { allRoutes } = await import('../data.js')
  const dims = (
    process.env.WIDTHS ||
    '320x710,390x844,430x932,700x860,768x1024,851x768,1024x768,1280x800,1440x900,1920x1080'
  )
    .split(',')
    .map((v) => v.split('x').map(Number))
  const filter = process.env.ROUTES?.split(',')
  const samples = filter || allRoutes.map((x) => x[0])
  const report = []
  const findings = []
  const type = process.env.NAME || 'layout'
  const bads = []
  for (const route of samples) {
    await p.goto(base + '?render=' + route + '#' + route)
    await p.waitForSelector('main')
    await p.evaluate(() => document.fonts.ready)
    for (const [w, h] of dims) {
      await size(w, h)
      const hit = await p.evaluate(() => {
        const $ = (q) => [...document.querySelectorAll(q)],
          view = innerWidth
        const inside = (e) => {
          for (let n = e.parentElement; n && n !== document.body; n = n.parentElement) {
            const s = getComputedStyle(n),
              b = n.getBoundingClientRect(),
              r = e.getBoundingClientRect()
            if (
              (s.overflowX === 'auto' || s.overflowX === 'scroll') &&
              (n.scrollWidth > n.clientWidth + 1 || r.right <= b.right)
            )
              return true
          }
          return false
        }
        const list = Array.from(document.querySelectorAll('*')).filter(
          (e) => e instanceof HTMLElement && e.getBoundingClientRect().width > 0,
        )
        const row = (e) => [e.tagName, e.className, e.innerText.slice(0, 15), e.scrollWidth, e.clientWidth]
        const visible = (e) => e.getBoundingClientRect().width > 0 && e.getBoundingClientRect().height > 0
        const controls = $('button,a,input,textarea,select,summary,[contenteditable=true]').filter(visible)
        const invalid = list
          .filter((e) =>
            [null, '::before', '::after'].some((p) => {
              const s = getComputedStyle(e, p)
              return (
                s.outlineStyle !== 'none' ||
                s.boxShadow !== 'none' ||
                s.textShadow !== 'none' ||
                s.filter.includes('drop-shadow')
              )
            }),
          )
          .map(row)
        const overflow = list
          .filter(
            (e) =>
              !['IFRAME', 'IMG', 'HTML', 'BODY', 'MAIN', 'BR', 'OPTION', 'NOSCRIPT'].includes(e.tagName) &&
              !e.matches(
                '.studio,.world,.write-foot,.home-foot,.viewport-stage,.viewport-stage *,.phrase,.clip,.clip2,.clip3,.day-dots span,.graph,.photo,.foot,.head-tools>div.grow,.row .divider,.grow,.catalog-row>small,.draft-title,.writing-title h1,.tabs,.page-stack,.board-screen,.check input,.edit-label,.mark,.skip',
              ),
          )
          .filter((e) => {
            const r = e.getBoundingClientRect(),
              s = getComputedStyle(e)
            if ((r.right > view + 1 || r.left < -1) && !inside(e)) return true
            if (
              e.clientWidth &&
              e.scrollWidth > e.clientWidth + 2 &&
              !['auto', 'scroll'].includes(s.overflowX) &&
              !['INPUT', 'SELECT', 'TEXTAREA'].includes(e.tagName) &&
              !e.matches(
                '.canvas,.old-sheet,.ink-page,.book,.event,.slide,.day,.thumb,.doc-detail,.catalog-row,.paper,.frost,.working-sheet,.scroll-list,.template,.chart,.write-foot * > .btn span,.top-posts b',
              ) &&
              !inside(e)
            )
              return true
            return false
          })
          .map(row)
        const unnamed = controls
          .filter(
            (t) =>
              !t.getAttribute('aria-label') &&
              !t.innerText.trim() &&
              !t.getAttribute('title') &&
              !t.getAttribute('placeholder') &&
              !t.closest('label'),
          )
          .map(row)
        const count = list.filter((e) => e.tagName === 'MAIN').length
        return {
          scroll: document.documentElement.scrollWidth,
          height: document.documentElement.scrollHeight,
          invalid,
          overflow: overflow.slice(0, 9),
          unnamed,
          controls: controls.length,
          empty: document.body.innerText.length < 18 || !count,
          images: $('img')
            .filter((e) => !e.complete || !e.naturalWidth)
            .map((e) => e.src),
        }
      })
      const record = { route, w, h, ...hit }
      report.push(record)
      if (
        hit.invalid.length ||
        hit.overflow.length ||
        hit.unnamed.length ||
        hit.empty ||
        hit.images.length ||
        hit.scroll > w
      ) {
        findings.push(record)
      }
    }
    if (report.length % 50 === 0) console.log('checked', report.length)
  }
  fs.writeFileSync(
    path.join(out, type + '.json'),
    JSON.stringify({ count: report.length, findings, report }, null, 2),
  )
  console.log('Result', report.length, findings.length, 'issues', findings.slice(0, 4))
})
