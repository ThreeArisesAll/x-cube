const { chromium } = require('playwright'),
  fs = require('fs')
const src = require('node:path').resolve(__dirname, '../..') + '/'
const pages = Object.keys(
  Object.fromEntries(
    [
      ...fs
        .readFileSync(src + 'source/core.jsx', 'utf8')
        .split('export const paths = {')[1]
        .split('export const accounts')[0]
        .matchAll(/(\w+): \['/g),
    ].map((x) => [x[1], 1]),
  ),
)
const widths = [320, 390, 768, 1024, 1440, 1920],
  heights = [720, 844, 1024, 768, 900, 1080]
const errors = [],
  results = [],
  checks = []
const url = process.env.ENTRY || 'http://127.0.0.1:49628/prototype/'
const axe = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8')
;(async () => {
  const b = await chromium.launch({ channel: 'chrome' })
  const queue = ['zh-CN', 'en', 'zh-TW'].flatMap((lang) =>
    ['light', 'dark'].map((theme) => ({ lang, theme })),
  )
  console.log('routes', pages.length)
  const run = async () => {
    const p = await b.newPage({ reducedMotion: 'reduce' })
    p.on('pageerror', (e) => errors.push([p.url(), e.message]))
    p.on('console', (m) => {
      if (m.type() === 'error') errors.push([p.url(), m.text().slice(0, 100)])
    })
    while (queue.length) {
      const { lang, theme } = queue.shift()
      await p.goto(url + '?theme=' + theme + '&lang=' + lang)
      await p.waitForSelector('main')
      await p.evaluate(axe)
      for (const name of pages) {
        await p.evaluate((n) => (location.hash = n), name)
        await p.waitForTimeout(30)
        await p.evaluate(() => document.fonts.ready)
        for (const w of widths) {
          await p.setViewportSize({ width: w, height: heights[widths.indexOf(w)] })
          const data = await p.evaluate(async () => {
            await new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res)))
            const title = document.querySelector('h1')?.textContent
            const els = [...document.querySelectorAll('#root *')].filter(
              (el) => el.clientWidth > 1 && el instanceof HTMLElement,
            )
            const issues = []
            for (const el of els) {
              const rect = el.getBoundingClientRect()
              const tag = el.tagName,
                s = getComputedStyle(el)
              const issue = (type) => issues.push([type, tag, el.className, el.innerText?.slice(0, 20)])
              if (
                el.scrollWidth > el.clientWidth + 3 &&
                !['INPUT', 'TEXTAREA', 'SELECT', 'OPTION'].includes(tag) &&
                !el.closest('details:not([open])')
              )
                issue('clip ' + (el.scrollWidth - el.clientWidth))
              if (
                el.matches('button,a,input,select,textarea,summary') &&
                !el.closest('details:not([open])') &&
                rect.width > 0 &&
                rect.height > 0
              ) {
                if (rect.right > innerWidth + 1 || rect.left < -1) issue('outside')
                if ((rect.width < 23 || rect.height < 23) && el.type !== 'checkbox')
                  issue('size ' + rect.width + 'x' + rect.height)
              }
              if (
                s.boxShadow !== 'none' ||
                s.outlineStyle !== 'none' ||
                s.textShadow !== 'none' ||
                s.filter.includes('drop-shadow')
              )
                issue('shadow')
            }
            return {
              title,
              overflow: document.documentElement.scrollWidth > innerWidth,
              issues,
              body: document.body.innerText.length,
            }
          })
          results.push({ name, w, lang, theme, ...data })
          if (process.argv.includes('axe') && lang === 'zh-CN' && (w === 1440 || w === 390)) {
            const a = await p.evaluate(async () => {
              const res = await window.axe.run(document, {
                runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] },
              })
              return {
                v: res.violations.map((v) => [
                  v.id,
                  v.nodes.map((n) => [n.target, n.failureSummary.slice(0, 190)]),
                ]),
                incomplete: res.incomplete.map((x) => x.id),
              }
            })
            checks.push({ name, w, theme, ...a })
          }
        }
      }
      console.log('done', lang, theme)
    }
    await p.close()
  }
  await Promise.all([run(), run(), run()])
  fs.writeFileSync('audit.json', JSON.stringify({ results, checks, errors }))
  console.log(
    results.length,
    errors.length,
    results.filter((x) => x.issues.length || x.overflow).length,
    checks.length,
    checks.filter((x) => x.v.length).length,
  )
  if (
    !results.length ||
    errors.length ||
    results.some((x) => x.overflow || x.issues.length) ||
    checks.some((x) => x.v.length)
  )
    process.exitCode = 1
  await b.close()
})()
