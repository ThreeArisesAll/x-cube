const plans = [
  [
    '开场',
    'opening',
    '正文在前，原话在手边。',
    '剧场节目册的木版布景只出现在页首。左栏找任务，右栏核出处，中间的宋体稿纸留给作者。进入专注模式，布景和两翼一同收起。',
    '适合从第一句写到选稿。小屏需要再点一次「参考」调出素材。',
    ['075C53', 'DF4819', 'FFFEFA', 'E4EEE7'],
    '进入写作台',
    'prototype/index.html',
    '看夜景',
    'prototype/index.html?theme=dark',
  ],
  [
    '海岸电台',
    'coast',
    '从一句原话开始采访。',
    '潮汐曲线与时间码把视线引向左侧引文，柠黄标出它在右稿中的位置。横向导航释放整页宽度。粗黑体压住钴蓝，磨砂底栏收纳写作动作。',
    '最适合访谈摘句。持续注视大块钴蓝较累，长文要另设收起来源区的状态。潮线是视觉标识。',
    ['0E1B47', '2045EC', 'E2FF4A', 'FCFDFF'],
    '查看静态原稿',
    'exploration/coast.html',
    '查看实图',
    'exploration/coast.png',
  ],
  [
    '花期校样',
    'folio',
    '把同一篇文章的两个阶段叠在一条基线上。',
    '窄导航给两版正文让位。玻璃栏固定版本关系，花瓣线纹透出稿件的变化。正文用宋体和 Baskerville，删增用玫红与植物青，并配合文字和线型。',
    '适合有分歧的两稿。单稿和窄屏空间利用率偏低，移动端需要逐段读。',
    ['5E0E32', 'EC266A', '075C4B', 'F6E9EC'],
    '查看静态原稿',
    'exploration/folio.html',
    '查看实图',
    'exploration/folio.png',
  ],
]
const get = (id) => document.getElementById(id)
const buttons = [...document.querySelectorAll('nav button')]
function display(i) {
  const [name, file, lead, details, risk, colors, link, path, extra, url] = plans[i]
  buttons.forEach((b, j) => b.setAttribute('aria-pressed', String(i === j)))
  get('screen').src = get('zoom').href = 'exploration/' + file + '.png'
  get('screen').alt = name + ' · ' + lead
  for (const [id, text] of Object.entries({ name, lead, details, risk, visit: link, option: extra }))
    get(id).textContent = text
  get('visit').href = path
  get('option').href = url
  get('palette').replaceChildren(
    ...colors.map((c) => {
      const s = document.createElement('span'),
        dot = document.createElement('i')
      s.className = 'swatch'
      dot.style.background = '#' + c
      s.append(dot, '#' + c)
      return s
    }),
  )
}
buttons.forEach((b, i) => {
  b.onclick = () => display(i)
  b.onkeydown = (e) => {
    if (!['ArrowRight', 'ArrowLeft'].includes(e.key)) return
    e.preventDefault()
    const next = (i + (e.key === 'ArrowRight' ? 1 : 2)) % 3
    buttons[next].focus()
    display(next)
  }
})
get('light').onclick = () => {
  const dark = document.documentElement.dataset.theme !== 'dark'
  document.documentElement.dataset.theme = dark ? 'dark' : 'light'
  get('light').textContent = dark ? '浅色' : '深色'
}
display(0)
