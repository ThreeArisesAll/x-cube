import QRCode from 'qrcode'
import type { CardModel } from './cardData'
import { dateKey } from '../../shared/types'
import { fmt } from '../core'
export const palettes = [
  ['#181634', '#fbf5e8', '#f1c977', '#ab9fff'],
  ['#fcf7ee', '#1e2c35', '#c74b2d', '#0e9072'],
  ['#1e2744', '#ebf7ff', '#7be5ed', '#948fff'],
  ['#2d173c', '#fff1ef', '#ffbea1', '#ff77c4'],
  ['#f7f1ed', '#253d37', '#066956', '#b58846'],
  ['#fff8ec', '#261d24', '#d64f29', '#23247f'],
  ['#f1f3ff', '#282457', '#6624d9', '#d9377c'],
]
export function drawCard(canvas: HTMLCanvasElement, m: CardModel, index: number, url: string, scale = 1) {
  const { kind } = m
  const [bg, ink, accent, other] = palettes[index % palettes.length]
  canvas.width = 1080 * scale
  canvas.height = 1440 * scale
  const c = canvas.getContext('2d')!
  c.scale(scale, scale)
  c.fillStyle = bg
  c.fillRect(0, 0, 1080, 1440)
  const label = (
    value: string,
    x: number,
    y: number,
    size = 32,
    color = ink,
    weight = 500,
    align: CanvasTextAlign = 'left',
    max = 940,
  ) => {
    c.fillStyle = color
    c.textAlign = align
    c.textBaseline = 'middle'
    c.font = weight + ' ' + size + 'px -apple-system, "PingFang SC", "Noto Sans CJK SC", sans-serif'
    c.fillText(value, x, y, max)
  }
  const line = (x1: number, y1: number, x2: number, y2: number, color = ink + '36', width = 2) => {
    c.strokeStyle = color
    c.lineWidth = width
    c.beginPath()
    c.moveTo(x1, y1)
    c.lineTo(x2, y2)
    c.stroke()
  }
  const rect = (x: number, y: number, w: number, h: number, color: string, r = 14) => {
    c.beginPath()
    c.fillStyle = color
    c.roundRect(x, y, w, h, r)
    c.fill()
  }
  const paragraph = (text: string, y: number, maxRows: number) => {
    const chars = Array.from(text.replace(/\s+/g, ' '))
    for (let i = 0; i < maxRows && chars.length > 0; i++) {
      const str = chars.splice(0, 22).join('')
      label(str + (i === maxRows - 1 && chars.length ? '…' : ''), 86, y + i * 56, 37, ink, 500, 'left', 895)
    }
  }
  for (let i = 0; i < 68; i++) {
    const x = 76 + ((i * 173) % 928),
      y = 95 + ((i * 719) % 1231)
    rect(x, y, 3, 3, accent + '42', 1)
  }
  rect(76, 76, 54, 54, accent, 11)
  label('X', 103, 104, 30, bg, 800, 'center')
  label('创意工坊     /     ' + m.title, 152, 103, 30, ink, 650)
  label(dateKey(m.at).replaceAll('-', '.'), 1004, 103, 26, ink + 'aa', 500, 'right')
  line(76, 164, 1004, 164)
  label(m.name, 76, 239, 36, ink, 650, 'left', 560)
  label('@' + m.handle, 1004, 239, 30, accent, 600, 'right', 380)
  label(m.hero, 72, 358, 90, accent, 750, 'left', 925)
  label(m.desc, 77, 457, 32, ink + 'bc')
  function data(y: number, cols = 2) {
    const width = (928 - 20 * (cols - 1)) / cols
    for (const [i, [k, v]] of m.values.entries()) {
      const x = 76 + (i % cols) * (width + 20),
        top = y + Math.floor(i / cols) * 188
      rect(x, top, width, 166, ink + '0b', 18)
      label(k, x + 26, top + 43, 27, ink + 'b9')
      label(v, x + 26, top + 110, 48, ink, 650, 'left', width - 48)
    }
  }
  if (kind === 'chart' || kind === 'duel') {
    const cx = 540,
      cy = 810
    function vertex(i: number, r: number) {
      const a = (Math.PI * 2 * i) / 5 - Math.PI / 2
      return [cx + Math.cos(a) * r, cy + Math.sin(a) * r] as const
    }
    function polygon(r: number, values: number[], color: string, fill = false) {
      c.beginPath()
      values.forEach((v, i) => {
        const [x, y] = vertex(i, (r * v) / 100)
        i ? c.lineTo(x, y) : c.moveTo(x, y)
      })
      c.closePath()
      c.strokeStyle = color
      c.lineWidth = fill ? 5 : 2
      c.stroke()
      if (fill) {
        c.fillStyle = color + '38'
        c.fill()
      }
    }
    for (let i = 1; i <= 5; i++) polygon(i * 44, [100, 100, 100, 100, 100], ink + '32')
    m.axes.forEach((name, i) => {
      const [x, y] = vertex(i, 220),
        [tx, ty] = vertex(i, 290)
      line(cx, cy, x, y)
      label(name, tx, ty, 28, ink, 600, 'center', 245)
      label(
        m.stats.scores[i] + (kind === 'duel' ? ' / ' + m.vs.scores[i] : ''),
        tx,
        ty + 36,
        26,
        accent,
        650,
        'center',
      )
    })
    polygon(220, m.stats.scores, accent, true)
    if (kind === 'duel') {
      polygon(220, m.vs.scores, other, true)
      label('@' + m.handle, 96, 1139, 29, accent, 600)
      label('@' + m.opponent, 986, 1139, 29, other, 600, 'right')
    }
  } else if (kind === 'orbit') {
    const cx = 540,
      cy = 844
    for (let k = 0; k < 3; k++) {
      const r = [104, 198, 295][k]
      c.beginPath()
      c.ellipse(cx, cy, r * 1.32, r, 0, 0, 2 * Math.PI)
      c.strokeStyle = ink + '45'
      c.lineWidth = 2
      c.stroke()
      const list = m.friends.slice([0, 3, 9][k], [3, 9, 18][k])
      list.forEach(([h], i) => {
        const a = (i * 2 * Math.PI) / list.length + [6.07, 5.423, 3.442][k],
          x = cx + Math.cos(a) * r * 1.32,
          y = cy + Math.sin(a) * r
        const color = k === 0 ? accent : k === 1 ? other : ink
        rect(x - 70, y - 21, 140, 42, color, 21)
        label('@' + h, x, y, 21, bg, 650, 'center', 128)
      })
    }
    rect(cx - 48, cy - 48, 96, 96, ink, 48)
    label(m.name.slice(0, 1), cx, cy, 40, bg, 650, 'center')
  } else if (kind === 'hits') {
    m.hits.forEach((p, i) => {
      const y = 556 + i * 102
      label('0' + (i + 1), 76, y, 28, accent, 600)
      label((p.title || p.text).replace(/\n/g, ' ').slice(0, 24), 148, y, 29, ink, 500, 'left', 665)
      label(fmt(p.views) + ' 浏览', 1004, y, 26, accent, 600, 'right', 170)
      line(76, y + 50, 1004, y + 50)
    })
  } else if (kind === 'best') {
    paragraph(m.best?.text || '', 551, 4)
    data(811)
  } else if (kind === 'persona') {
    label('24 小时发布分布', 76, 565, 27)
    m.stats.hours.forEach((v, i) => {
      const height = 4 + (142 * v) / Math.max(...m.stats.hours, 1)
      rect(76 + i * 39, 766 - height, 28, height, i % 2 ? accent : other, 3)
    })
    data(806)
  } else if (kind === 'invite') {
    rect(76, 550, 928, 215, ink + '0c')
    label(m.desc, 540, 654, 64, accent, 650, 'center')
    data(812)
    label('把每一次创作，变成下一次的素材。', 76, 1098, 38, ink, 600)
  } else data(548)
  line(76, 1210, 1004, 1210)
  label(m.note, 76, 1263, 26, ink + 'cf', 500, 'left', 755)
  label('X  WORKSHOP   /   LOCAL', 76, 1347, 25, accent, 750)
  if (url) {
    const qr = QRCode.create(url, { errorCorrectionLevel: 'M' }).modules
    const n = qr.size,
      k = Math.floor(122 / n),
      size = k * n + 16,
      x = 1004 - size,
      y = 1233
    rect(x, y, size, size, '#ffffff', 3)
    c.fillStyle = '#121018'
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++) if (qr.get(i, j)) c.fillRect(x + 8 + j * k, y + 8 + i * k, k, k)
  }
}
