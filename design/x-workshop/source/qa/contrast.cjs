const fs = require('fs')
const source = fs.readFileSync(require('node:path').join(__dirname, '../../prototype/tokens.css'), 'utf8')
const pairs = {
  ink: 'paper rail canvas wash apricot focus-bg sky',
  muted: 'paper rail canvas wash',
  action: 'paper rail canvas wash',
  accent: 'paper apricot wash',
  rose: 'rosewash',
  'on-action': 'action hover',
  focus: 'paper focus-bg canvas',
  edge: 'paper canvas',
  fire: 'paper canvas',
}
const l = (c) => {
  let v = c
    .match(/[\da-f]{2}/gi)
    .map((x) => parseInt(x, 16) / 255)
    .map((x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4))
  return v[0] * 0.2126 + v[1] * 0.7152 + v[2] * 0.0722
}
const ratio = (a, b) =>
  Math.round(Math.max((l(a) + 0.05) / (l(b) + 0.05), (l(b) + 0.05) / (l(a) + 0.05)) * 100) / 100
const out = {}
for (let [i, s] of source.split(/\[data-theme=['"]?dark/).entries()) {
  const map = Object.fromEntries([...s.matchAll(/--([a-z-]+):\s*(#[a-f\d]{6})/gi)].map((m) => m.slice(1)))
  const o = (out[i ? 'dark' : 'light'] = {})
  for (let [a, b] of Object.entries(pairs))
    for (let key of b.split(' ')) o[a + ' / ' + key] = ratio(map[a], map[key])
}
console.log(out)
fs.writeFileSync('colors.json', JSON.stringify(out, null, 2))
