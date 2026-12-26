import { readFileSync, writeFileSync } from 'node:fs'
const view = (path) => new URL(path, import.meta.url)
const css = readFileSync(view('../prototype/tokens.css'), 'utf8')
function group(selector) {
  const body = css.slice(css.indexOf(selector)).split('}')[0]
  return Object.fromEntries(
    [...body.matchAll(/--([\w-]+):\s*([^;]+);/g)].map(([, k, v]) => [k, v.replace(/\s+/g, ' ').trim()]),
  )
}
const root = group(':root')
const dark = group("[data-theme='dark']")
const values = (keys) => Object.fromEntries(keys.split(' ').map((k) => [k, root[k]]))
const light = values(Object.keys(dark).join(' '))
const data = {
  name: 'X 工坊 · 开场',
  source: 'prototype/tokens.css',
  modes: { light, dark },
  common: values('night ui book'),
  spacing: values('s1 s2 s3 s4 s5 s6 s8 s10 s12'),
  radius: values('r1 r2 r3 r4 round'),
  layout: values('sidebar gutter gap pad measure'),
  compact: group("[data-density='compact']"),
  zhTW: group(':lang(zh-TW)'),
  typography: {
    brand: ['book', '1.325rem', 800, '1.2'],
    studio: ['book', '2.45rem', 800, '1.25'],
    section: ['book', '2.1rem', 800, '1.25'],
    subject: ['book', '1.87rem', 760, '1.46'],
    editor: ['book', root.body, 500, root.leading],
    reference: ['book', '1.34rem', 660, '1.7'],
    navigation: ['ui', '.925rem', 520, '1.4'],
    button: ['ui', '.9rem', 580, '1.4'],
    ui: ['ui', '.9375rem', 400, '1.6'],
    caption: ['ui', '.8125rem', 400, '1.6'],
    figure: ['ui', '2.25rem', 760, '1.2'],
  },
  typeOrder: ['family', 'size', 'weight', 'lineHeight'],
  materials: {
    ...values('blur'),
    discovery: ['assets/tide.webp', 'assets/ebb.webp'],
    saturate: '125%',
    fallback: 'paper',
  },
  motion: { ...values('fast normal scene-time ease'), reduced: 'none' },
  responsive: {
    wide: 1600,
    desktop: 1321,
    condensed: 1141,
    tabletWide: 981,
    tablet: 741,
    handset: 450,
    small: 371,
    minimum: 320,
  },
  components: {
    primary: {
      rest: ['action', 'on-action'],
      hover: ['hover', 'on-action'],
      disabled: ['line', 'muted'],
      radius: 'r2',
      minHeight: '40px',
    },
    focus: {
      background: 'focus-bg',
      border: 'focus',
      color: 'ink',
      editorBorder: '3px solid var(--focus)',
    },
    panel: { background: 'paper', border: 'line', radius: 'r4', padding: 'pad' },
    tray: { background: 'frost', border: 'rim', radius: 'r4', padding: 'pad' },
    select: { rest: ['canvas', 'muted'], active: ['action', 'on-action'] },
    diff: { add: ['wash', 'action', 'underline'], remove: ['rosewash', 'rose', 'line-through'] },
  },
}
if (!root.paper || !dark.paper || !data.zhTW.book || !data.compact.pad) throw Error('Missing token set')
writeFileSync(view('../tokens.json'), JSON.stringify(data, null, 2) + '\n')
