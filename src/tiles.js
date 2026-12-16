import { hash } from './world.js'
import { flower } from './rules.js'
export const tint = [
  '',
  '#81c941',
  '#ac7146',
  '#99a2ac',
  '#926039',
  '#6ab73c',
  '#efd797',
  '#41c7dc',
  '#dfa161',
  '#bd5541',
  '#beeaff',
  '#ffd65b',
  '#d47b45',
  '#45fff4',
  '#f2fcff',
  '#22885a',
  '#d45836',
  '#ffedc5',
  '#88909a',
  '#ffc249',
  '#434154',
  '#ff4932',
  '#fdd16a',
  '#fffde2',
  '#fb5363',
  '#77c63b',
  '#d8a45d',
  '#4166a0',
  '#799060',
  '#a9f1ff',
  '#f495b2',
  '#80e3f7',
  '#adbcd1',
  '#55fcee'
]
export const tileFor = (b, face) =>
  b === 1 ? (face === 2 ? 1 : face === 3 ? 2 : 34) : b === 4 && (face === 2 || face === 3) ? 35 : b
const colors = {}
function shade(hex, f) {
  const k = hex + Math.round(f * 32)
  if (!colors[k]) {
    const n = parseInt(hex.slice(1), 16)
    colors[k] = 'rgb(' + [n >> 16, (n >> 8) & 255, n & 255].map((c) => Math.round(c * f)).join(',') + ')'
  }
  return colors[k]
}
export function makeAtlas() {
  const canvas = document.createElement('canvas')
  canvas.width = 128
  canvas.height = 80
  const c = canvas.getContext('2d')
  c.imageSmoothingEnabled = false
  for (let b = 1; b <= 35; b++) {
    const u = (b % 8) * 16,
      v = Math.floor(b / 8) * 16
    const px = (x, y, col, w = 1, h = 1) => {
      c.fillStyle = col
      c.fillRect(u + x, v + y, w, h)
    }
    const r = (x, y, k = 0) => hash(x, y, 17 * b + k)
    const line = (x, y, x2, y2, col) => {
      const steps = Math.max(Math.abs(x2 - x), Math.abs(y2 - y), 1)
      for (let i = 0; i <= steps; i++)
        px(Math.round(x + ((x2 - x) * i) / steps), Math.round(y + ((y2 - y) * i) / steps), col)
    }
    if (flower(b)) {
      for (let a = 0; a < (b === 25 ? 9 : b === 22 ? 6 : 3); a++) {
        const x = 3 + Math.floor(r(a, 3) * 10),
          y = 3 + Math.floor(r(a, 5) * 7)
        const g = ['#407d2e', '#519e30', '#96cb35', '#aedc42'][a % 4]
        line(8, 15, x, y, g)
        line(7, 15, x - 1, y + 2, g)
        if (b === 22) px(x - 1, y - 1, '#ffd65a', 2, 4)
        if (b === 24) {
          px(x - 2, y, '#34793d', 5, 4)
          px(x, y - 1, '#f13549', 2, 3)
          px(x, y - 1, '#ffae75')
        }
        if (b === 21 || b === 23) {
          px(x - 2, y - 1, tint[b], 5, 3)
          px(x - 1, y - 2, tint[b], 3, 5)
          px(x - 1, y, '#ffba16', 2, 1)
        }
      }
      continue
    }
    if (b === 32 || b === 33) {
      line(2, 14, 11, 5, '#4e301b')
      line(2, 13, 10, 5, '#e79949')
      for (let i = 0; i < 10; i++) {
        const d = Math.max(0, i - 4)
        px(4 + i, 1 + Math.floor((d * d) / 6), '#333b52', 2, 4)
        px(4 + i, 1 + Math.floor((d * d) / 6), tint[b], 2, 2)
      }
      continue
    }
    for (let y = 0; y < 16; y++)
      for (let x = 0; x < 16; x++) {
        const q = r(x, y),
          m = r(x >> 1, y >> 1, 4)
        let col = tint[b] || tint[2],
          f = 0.92 + q * 0.1 + (m - 0.4) * 0.14
        if (b === 1 || b === 34) {
          const edge = 3 + Math.floor(r(x >> 1, 5) * 3)
          if (b === 1 || y <= edge) {
            col = tint[1]
            f = 0.93 + q * 0.09 + (m - 0.38) * 0.13 + (q < 0.09 ? -0.13 : 0)
          } else if (y === edge + 1) f = 0.69
        }
        if (b === 2 || b === 6 || b === 26) {
          if (q < 0.065) f -= 0.17
          if (q > 0.946) f += 0.12
        }
        if (b === 4) f = 0.84 + 0.24 * r(x, 5, 62) + (q - 0.5) * 0.09 + (x % 4 === 1 ? -0.17 : 0)
        if (b === 35) {
          const d = Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5))
          col = d >= 7 ? tint[4] : tint[8]
          f *= Math.floor(d) % 3 === 0 ? 0.79 : 1
        }
        if ([5, 15, 19, 30].includes(b))
          f = 0.8 + m * 0.27 + q * 0.12 + (q < 0.09 ? -0.27 : q > 0.9 ? 0.17 : 0)
        if (b === 8) f *= y % 4 === 3 || (x + 8 * (y >> 2)) % 16 === 0 ? 0.68 : y % 4 === 0 ? 1.13 : 1
        if (b === 3 || b === 12 || b === 13 || b === 20) {
          if (b !== 20) col = tint[3]
          f = 0.94 + 0.08 * q + 0.12 * (m - 0.5) + (r(x >> 2, y >> 2) - 0.5) * 0.13
          if ((b === 12 || b === 13) && r(x >> 1, y >> 1, 48) > 0.74) {
            col = tint[b]
            f *= y % 2 ? 0.74 : 1.14
          }
        }
        if (b === 9 || b === 18 || b === 28) {
          const h = b === 9 ? 4 : 8,
            dx = (x + 4 * Math.floor(y / h)) % 8
          f *=
            y % h === h - 1 || dx === 0
              ? 0.65
              : y % h === 0
                ? 1.15
                : 0.91 + 0.14 * r(Math.floor((x + 4 * Math.floor(y / h)) / 8), y >> 2, 16)
          if (b === 28 && m > 0.6) col = tint[5]
        }
        if (b === 16 || b === 27)
          f *= y % 4 === 3 ? 0.63 : y % 4 === 0 ? 1.11 : (x + 2 * (y >> 2)) % 4 === 0 ? 0.82 : 1
        if (b === 10) {
          if (x * y !== 0 && x < 15 && y < 15 && ![7, 8, 14].includes(x + y)) continue
          col = x * y === 0 ? '#8cbbcb' : '#e6ffff'
        }
        if (b === 11)
          col =
            Math.min(x, 15 - x, y, 15 - y) <= 1
              ? '#9f5420'
              : x === 3 || x === 12 || y === 3 || y === 12
                ? '#ff9b2e'
                : '#fff983'
        if (b === 7 || b === 31) f = 0.93 + 0.1 * r(x >> 2, y)
        px(x, y, shade(col, f))
      }
  }
  return canvas
}
export function icon(atlas, b, size = 48) {
  const cv = document.createElement('canvas')
  cv.width = cv.height = size
  const c = cv.getContext('2d')
  c.imageSmoothingEnabled = false
  const side = (t, mat, dark) => {
    c.save()
    c.scale(size / 40, size / 40)
    c.transform(...mat)
    c.drawImage(atlas, (t % 8) * 16, (t >> 3) * 16, 16, 16, 0, 0, 16, 16)
    if (dark) {
      c.globalCompositeOperation = 'source-atop'
      c.fillStyle = 'rgba(19,16,38,' + dark + ')'
      c.fillRect(0, 0, 16, 16)
    }
    c.restore()
  }
  if (flower(b) || b >= 32) side(b, [2.3, 0, 0, 2.3, 2, 2], 0)
  else {
    side(tileFor(b, 2), [1.125, 0.54, -1.125, 0.54, 20, 1.5], 0)
    side(tileFor(b, 0), [1.125, 0.54, 0, 1.22, 2, 10], 0.11)
    side(tileFor(b, 1), [1.125, -0.54, 0, 1.22, 20, 18.5], 0.32)
  }
  return cv.toDataURL()
}
