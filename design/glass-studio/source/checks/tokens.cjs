const check = require('./harness.cjs')
check('tokens', async ({ fs, path, base, out, p, size, goto }) => {
  const root = path.resolve(__dirname, '../..')
  await goto('compare')
  const tokens = await p.evaluate(() => {
    const values = () => {
      const c = getComputedStyle(document.documentElement)
      return Object.fromEntries(
        Array.from(c)
          .filter((k) => k.startsWith('--'))
          .sort()
          .map((k) => [k.slice(2), c.getPropertyValue(k).trim()]),
      )
    }
    const light = values()
    document.documentElement.dataset.dark = 'true'
    const night = Object.fromEntries(Object.entries(values()).filter(([k, v]) => v !== light[k]))
    document.documentElement.dataset.dark = 'false'
    const groups = { colors: {}, layout: {}, typography: {}, shapes: {}, motion: {} }
    for (const [name, val] of Object.entries(light)) {
      const family = val.startsWith('#')
        ? 'colors'
        : name.startsWith('r-')
          ? 'shapes'
          : ['font', 'display', 'reading', 'literary'].includes(name) || name.includes('size')
            ? 'typography'
            : ['fast', 'slide', 'ease'].includes(name)
              ? 'motion'
              : 'layout'
      groups[family][name] = val
    }
    const components = {}
    for (const [k, sel] of Object.entries({
      topbar: '.top',
      previous: '.old-sheet',
      current: '.working-sheet',
      returnButton: '.back',
      saveButton: '.writing-title .lime',
      adoptButton: '.sheetfoot .primary',
      title: '.writing-title h1',
      prose: '.canvas',
      insert: '.working-sheet mark',
      deleted: '.old-sheet mark',
      label: '.mode-note',
      meta: '.sheetfoot',
    })) {
      const el = document.querySelector(sel),
        props = getComputedStyle(el)
      components[k] = Object.fromEntries(
        [
          'fontFamily',
          'fontSize',
          'fontWeight',
          'lineHeight',
          'letterSpacing',
          'color',
          'backgroundColor',
          'backdropFilter',
          'border',
          'borderRadius',
          'padding',
          'minHeight',
          'transitionDuration',
        ].map((x) => [x, props[x]]),
      )
    }
    return { name: 'X 工坊 · 琉璃合稿', ...groups, night, components }
  })
  tokens.sizes = []
  for (const [width, height] of [
    [1920, 1080],
    [1440, 900],
    [1280, 720],
    [1024, 768],
    [768, 1024],
    [390, 844],
    [320, 720],
  ]) {
    await size(width, height)
    tokens.sizes.push({
      width,
      height,
      ...(await p.evaluate(() => {
        const el = (s) => document.querySelector(s),
          px = (s) => el(s).getBoundingClientRect()
        return {
          edge: px('main').x,
          navHeight: px('.top').height,
          paneWidth: px('.working-sheet').width,
          columns: px('.old-sheet').width > 0 ? 2 : 1,
          innerPadding: parseFloat(getComputedStyle(el('.sheethead')).marginLeft),
          gap: parseFloat(getComputedStyle(el('.papers')).gap),
          fontSize: getComputedStyle(el('.canvas')).fontSize,
          lineHeight: getComputedStyle(el('.canvas')).lineHeight,
        }
      })),
    })
  }
  fs.writeFileSync(path.join(root, 'tokens.json'), JSON.stringify(tokens, null, 2) + '\n')
})
