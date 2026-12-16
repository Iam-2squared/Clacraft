import { hash } from './world.js'
import { B, flower, tool } from './rules.js'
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
  '#55fcee',
  '#af7445', '#75747c', '#e5c689', '#bf7255', '#d18a54', '#515766', '#aa6e44', '#383842',
  '#b17c45', '#86858b', '', '', '', '#81c941', '#926039'
]
export const ATLAS_ROWS = 7
const grassSide = 47, logEnd = 48, benchTop = 42, furnaceTop = 43
export const tileFor = (b, face) =>
  b === B.grass ? (face === 2 ? B.grass : face === 3 ? B.soil : grassSide) :
  b === B.log && (face === 2 || face === 3) ? logEnd :
  b === B.workbench && face === 2 ? benchTop :
  b === B.furnace && (face === 2 || face === 3) ? furnaceTop :
  b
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
  canvas.height = ATLAS_ROWS * 16
  const c = canvas.getContext('2d')
  c.imageSmoothingEnabled = false
  for (let b = 1; b <= logEnd; b++) {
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
    if (tool(b)) {
      line(2, 14, 11, 5, '#4e301b')
      line(2, 13, 10, 5, '#e79949')
      for (let i = 0; i < 10; i++) {
        const d = Math.max(0, i - 4)
        px(4 + i, 1 + Math.floor((d * d) / 6), '#333b52', 2, 4)
        px(4 + i, 1 + Math.floor((d * d) / 6), tint[b], 2, 2)
      }
      continue
    }
    if (b === B.charcoal) {
      for (let y = 2; y < 14; y++) for (let x = 2; x < 14; x++) {
        const d = Math.abs(x - 7.5) + 0.9 * Math.abs(y - 7.5)
        if (d < 8 && r(x, y, 17) > (d > 6 ? 0.35 : 0.02))
          px(x, y, shade(tint[b], 0.64 + 0.64 * r(x >> 1, y >> 1)))
      }
      continue
    }
    for (let y = 0; y < 16; y++)
      for (let x = 0; x < 16; x++) {
        const q = r(x, y),
          m = r(x >> 1, y >> 1, 4)
        let col = tint[b] || tint[2],
          f = 0.92 + q * 0.1 + (m - 0.4) * 0.14
        if (b === 1 || b === grassSide) {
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
        if (b === logEnd) {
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
        if (b === B.workbench || b === B.crate) {
          const frame = x < 2 || x > 13 || y < 2 || y > 13
          col = frame ? '#a0663c' : '#c88e52'
          if (!frame && y % 4 === 0) col = '#68452c'
          if (b === B.workbench && y > 3 && y < 12) {
            if (x === 4 || (x >= 3 && x <= 6 && y === 5)) col = '#ddd5bd'
            if (x === 11 && y > 5) col = '#593c2d'
            if (y === 5 && x >= 9 && x <= 13) col = '#afb6ba'
          }
          if (b === B.crate && (x === y || x === 15 - y)) col = '#965731'
        }
        if (b === benchTop) {
          col = (x < 2 || x > 13 || y < 2 || y > 13) ? '#623d27' : '#c28c55'
          if ([5, 10].includes(x) || [5, 10].includes(y)) col = '#886043'
        }
        if (b === B.furnace || b === furnaceTop) {
          const border = x < 2 || x > 13 || y < 2 || y > 13
          col = border ? '#8f8e97' : '#6c6b75'
          if (b === B.furnace && x > 3 && x < 12 && y > 5 && y < 13) {
            col = y === 12 ? '#985d3a' : '#302831'
            if (y >= 10 && x >= 5 && x <= 10) col = y === 11 ? '#c56b3c' : '#a34c32'
          }
          if (b === furnaceTop && x >= 4 && x < 12 && y >= 4 && y < 12) col = '#605e69'
        }
        if (b === B.sandstone) f *= y === 3 || y === 10 ? 0.84 : y === 4 || y === 11 ? 1.08 : 1
        if (b === B.terracotta) f *= y === 0 || x === 0 ? 1.11 : y === 15 || x === 15 ? 0.74 : 1
        if (b === B.copperTile || b === B.basalt) {
          const e = Math.min(x, y, 15 - x, 15 - y)
          f *= e === 0 ? 0.67 : e === 1 ? 1.13 : 1
          if (b === B.copperTile && [2, 13].includes(x) && [2, 13].includes(y)) col = '#a05d43'
          if (b === B.basalt && (15 - x + y) % 7 === 0) f *= 0.9
        }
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
  if (flower(b) || tool(b) || b === B.charcoal) side(b, [2.3, 0, 0, 2.3, 2, 2], 0)
  else {
    side(tileFor(b, 2), [1.125, 0.54, -1.125, 0.54, 20, 1.5], 0)
    side(tileFor(b, 0), [1.125, 0.54, 0, 1.22, 2, 10], 0.11)
    side(tileFor(b, 1), [1.125, -0.54, 0, 1.22, 20, 18.5], 0.32)
  }
  return cv.toDataURL()
}
