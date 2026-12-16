import { B, R, W, H, SEA, key, inside, solid, flower, wet } from './rules.js'
export const clamp = (v, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v))
const smooth = (x) => x * x * (3 - 2 * x)
const ease = (x, min, max) => smooth(clamp((x - min) / (max - min)))
export function hash(x, z, s = 0) {
  let a = (Math.imul(x, 1597334677) ^ Math.imul(z, 3812015801) ^ s) | 0
  a = Math.imul(a ^ (a >>> 16), 0x7feb352d)
  a = Math.imul(a ^ (a >>> 15), 0x846ca68b)
  return ((a ^ (a >>> 16)) >>> 0) / 4294967296
}
function noise(x, z, s) {
  const i = Math.floor(x),
    j = Math.floor(z),
    u = smooth(x - i),
    v = smooth(z - j)
  return (
    ((hash(i, j, s) * (1 - u) + hash(i + 1, j, s) * u) * (1 - v) +
      (hash(i, j + 1, s) * (1 - u) + hash(i + 1, j + 1, s) * u) * v) *
      2 -
    1
  )
}
export class World {
  constructor(seed, flat = false, one = false) {
    this.seed = seed
    this.one = one
    this.blocks = new Uint8Array(W * W * H)
    this.heights = new Uint8Array(W * W)
    this.surfaces = new Uint8Array(W * W)
    this.changes = new Map()
    if (flat) this.generateFlat()
    else if (!one) this.generate()
  }
  get(x, y, z) {
    return inside(x, y, z) ? this.blocks[key(x, y, z)] : 0
  }
  put(x, y, z, b) {
    if (inside(x, y, z)) this.blocks[key(x, y, z)] = b
  }
  top(x, z) {
    return this.heights[key(x, 0, z)] || 0
  }
  floor(x, z) {
    return this.surfaces[key(x, 0, z)] || 0
  }
  scan(x, z) {
    const i = key(x, 0, z)
    let y = H - 1
    while (y > 0 && !this.get(x, y, z)) y--
    this.heights[i] = y
    while (y > 0 && !solid(this.get(x, y, z))) y--
    this.surfaces[i] = y
  }
  edit(i, b) {
    this.blocks[i] = b
    this.changes.set(i, b)
    this.scan((i % W) - R, (Math.floor(i / W) % W) - R)
  }
  addOnePlot({i,pad,b}) {
    this.edit(pad, B.base)
    this.edit(i, b)
  }
  generateFlat() {
    this.blocks.fill(20, 0, W * W)
    this.blocks.fill(3, W * W, 2 * W * W)
    this.blocks.fill(2, 2 * W * W, 4 * W * W)
    this.blocks.fill(1, 4 * W * W, 5 * W * W)
    this.heights.fill(4)
    this.surfaces.fill(4)
  }
  generate() {
    const s = this.seed
    const scene = s === 217
    const n = (x, z, f, k = 0) => noise(x / f, z / f, s + k)
    const rand = (x, z, k = 0) => hash(x, z, s + k)
    const stone = (x, y, z) => {
      const h = hash(x + y * 13, z - y * 3, s)
      return y < 15 && h < 0.018 ? 13 : y < 28 && h > 0.956 ? 12 : 3
    }
    const field = (x, z) => Math.hypot(x - 21, z + 3)
    const path = (z) => Math.min(21, Math.round(4 + (27 - z) * 0.68 + 1.65 * Math.sin(z * 0.32)))
    const fill = (x, y, z, a, b, c, id) => {
      for (let i = x; i <= a; i++)
        for (let j = y; j <= b; j++) for (let k = z; k <= c; k++) this.put(i, j, k, id)
    }
    // A familiar starting valley, surrounded by seed-dependent plateaus and passes.
    for (let z = -R; z < R; z++)
      for (let x = -R; x < R; x++) {
        const river = Math.abs(x + 2 - 7 * Math.sin(z * 0.069) - 4 * n(x, z, 35, 1))
        const rough = n(x, z, 8, 17) * 1.5 + n(x, z, 3, 13) * 0.65
        const large = n(x, z, 38, 45) * 10 + n(x, z, 17, 74) * 4
        const distant = ease(Math.max(Math.abs(x), Math.abs(z - 7)), 30, 88)
        let h = 23 + large + rough + Math.max(0, n(x, z, 35, 137) * 22) * distant
        h -= Math.max(0, h - 14) * ease(13 - river, 0, 10)
        if (z < -26) {
          const ridge = Math.max(
            0,
            ...[
              [-67, -69, 36],
              [-40, -64, 32],
              [-11, -84, 42],
              [17, -72, 28],
              [56, -77, 40],
              [83, -65, 28]
            ].map(([a, b, c]) => c - Math.hypot(x - a, (z - b) * 0.94) * 1.14)
          )
          h = Math.max(h, 17 + ridge * (scene ? 1 : 0.92) + n(x, z, 15, 74) * 6 + rough * 1.35)
        }
        const edge = Math.max(Math.abs(x), Math.abs(z - 5))
        if (edge < 57) {
          const lake = Math.hypot((x + 3 + z * 0.12) / 17, (z + 3) / 20)
          let valley = clamp(15 + (lake - 0.62) * 12, 13, 25) + rough * 0.62
          if (z < -6) valley -= ease(-z, 6, 22) * ease(16 - Math.abs(x + 1), 0, 10) * 9
          const cliff = Math.hypot((x + 27) / 13, (z + 10) / 15) + n(x, z, 6, 41) * 0.09
          valley += ease(1.14 - cliff, 0, 0.46) * (10 + rough)
          valley += ease(-x, 18, 46) * ease(-z, 4, 42) * 7
          if (z > 12) valley = Math.max(valley, Math.min(26, 19 + (z - 12) * 0.44) + rough * 0.35)
          const flat = ease(field(x, z), 9, 16)
          valley = 24 * (1 - flat) + valley * flat
          if (z >= 0 && z < 32 && Math.abs(x - path(z)) < 3) valley = 24 + ease(z, 19, 29) * 2
          if (x >= 5 && x <= 10 && z >= 17 && z <= 23) valley = 24
          const blend = ease(edge, 32, 57)
          h = valley * (1 - blend) + h * blend
        }
        h = Math.round(clamp(h, 7, 61))
        const beach = h <= SEA + 1
        const desert = x > 38 && z > 28 && n(x, z, 25, 9) > -0.3
        const top =
          h >= 39 + n(x, z, 8, 45) * 2 ? 14 : h >= 34 && rand(x, z) > 0.35 ? 3 : beach || desert ? 6 : 1
        const i = key(x, 0, z)
        this.heights[i] = h
        this.blocks[i] = 20
        for (let y = 1; y <= h; y++)
          this.blocks[i + y * W * W] =
            y === h ? top : y > h - 3 && top !== 3 ? (top === 6 ? 6 : 2) : stone(x, y, z)
        for (let y = h + 1; y <= SEA; y++) this.put(x, y, z, 7)
      }
    // Branching caverns. Entrances avoid the starting house and lake.
    for (let a = 0; a < 32; a++) {
      let x = rand(a, 52) * 194 - 97,
        z = rand(a, 57) * 194 - 97,
        y = 5 + rand(a, 59) * 9,
        angle = rand(a, 67) * 6.28
      if (a === 0) {
        x = 37
        z = 15
        y = 24
        angle = 0
      }
      if (a === 1) {
        x = -37
        z = 24
        y = 26
        angle = 2.5
      }
      for (let step = 0; step < 96; step++) {
        const size = 1.85 + rand(a, step >> 3) * 1.65
        for (let dx = -3; dx <= 3; dx++)
          for (let dz = -3; dz <= 3; dz++) {
            const xx = Math.floor(x) + dx,
              zz = Math.floor(z) + dz
            if (!inside(xx, 2, zz)) continue
            const cap = this.top(xx, zz)
            for (let dy = -3; dy <= 3; dy++) {
              const yy = Math.floor(y) + dy
              if (
                yy < 2 ||
                yy > cap ||
                (yy > cap - 4 && (cap <= SEA + 1 || Math.max(Math.abs(xx), Math.abs(zz)) < 32))
              )
                continue
              if (dx * dx + dz * dz + dy * dy * 1.5 < size * size) this.put(xx, yy, zz, 0)
            }
          }
        angle += 0.5 * (rand(step, a, 85) - 0.5)
        x += Math.cos(angle)
        z += Math.sin(angle)
        y = clamp(y + (rand(step, a, 45) - 0.5) * 1.32 + (a <= 1 && step < 24 ? -0.56 : 0), 4, 29)
      }
    }
    const tree = (x, y, z, type, tall = 0) => {
      const pine = type === 15
      const h = (pine ? 7 : 5) + Math.floor(rand(x, z, 5) * 3) + tall
      for (let dy = pine ? -5 : -3; dy <= (pine ? 2 : 1); dy++) {
        const r = pine ? [2, 2, 1, 2, 1, 1, 0, 0][dy + 5] : [2, 3, 3, 2, 1][dy + 3]
        for (let dx = -r; dx <= r; dx++)
          for (let dz = -r; dz <= r; dz++) {
            if (Math.hypot(dx, dz) > r + 0.28 + rand(x + dx, z + dz, dy) * 0.66) continue
            if (!this.get(x + dx, y + h + dy, z + dz)) this.put(x + dx, y + h + dy, z + dz, type)
          }
      }
      fill(x, y + 1, z, x, y + h - 1, z, 4)
    }
    for (let z = -R + 3; z < R - 3; z++)
      for (let x = -R + 3; x < R - 3; x++) {
        const y = this.top(x, z),
          b = this.get(x, y, z),
          r = rand(x, z, 27)
        if (b !== 1 && b !== 14) continue
        if (z >= 0 && z <= 32 && Math.abs(x - path(z)) <= 1 + rand(x, z, 50) * 0.8) {
          this.put(x, y, z, 26)
          continue
        }
        const clear =
          field(x, z) < 10 ||
          (z > -16 && z < 35 && Math.abs(x) < (z > 11 ? 16 : 20)) ||
          (z >= 0 && z <= 32 && Math.abs(x - path(z)) <= 4)
        const forest = n(x, z, 23, 23)
        if (!clear && r < 0.026 + forest * 0.018 && x % 2 === 0 && y < 43 && !this.get(x, y + 1, z)) {
          tree(
            x,
            y,
            z,
            y > 31 || forest < 0.02 ? 15 : rand(x, z, 72) < 0.15 ? 19 : forest > 0.52 && z > 26 ? 30 : 5
          )
        } else if (b === 1 && r > 0.74 && !this.get(x, y + 1, z)) {
          this.put(x, y + 1, z, r > 0.976 ? 24 : r > 0.949 ? 21 : r > 0.912 ? 23 : r > 0.865 ? 22 : 25)
        }
      }
    // Timber cottage with a stepped roof, open doorway, window boxes and hearth.
    const house = (x, y, z, roof) => {
      const box = (a, b, c, d, e, f, id) => fill(x + a, y + b, z + c, x + d, y + e, z + f, id)
      box(-5, 0, -4, 5, 0, 4, 18)
      box(-4, 1, -3, 4, 5, 3, 17)
      box(-3, 1, -2, 3, 5, 2, 0)
      for (const i of [-4, 4]) {
        for (const j of [-3, 3]) box(i, 1, j, i, 6, j, 4)
        box(i, 2, -1, i, 3, 1, 10)
        box(i, 4, -3, i, 4, 3, 8)
      }
      for (const k of [-3, 3]) {
        box(-3, 5, k, 3, 5, k, 4)
        for (const i of [-2, 2]) {
          box(i - 1, 2, k, i, 3, k, 10)
          box(i - 1, 1, k, i, 1, k, 4)
        }
      }
      box(0, 1, 3, 0, 3, 3, 0)
      box(-1, 4, 4, 1, 4, 4, roof)
      box(-4, 1, 4, -2, 1, 4, 8)
      box(2, 1, 4, 4, 1, 4, 8)
      for (const i of [-3, -2, 2, 3, 4]) box(i, 2, 4, i, 2, 4, i % 2 ? 21 : 23)
      for (let i = -5; i <= 5; i++) {
        const h = 10 - Math.abs(i)
        if (h > 6) box(i, 6, -3, i, h - 1, 3, 8)
        box(i, h, -4, i, h, 4, roof)
        if (i) box(i, h - 1, -4, i, h - 1, 4, roof)
        box(i, h - 1, 4, i, h - 1, 4, 4)
      }
      box(0, 6, 3, 0, 8, 3, 4)
      box(0, 7, 4, 0, 7, 4, 11)
      box(-1, 1, -1, -1, 1, -1, 11)
      box(3, 7, -2, 4, 11, -1, 9)
      box(3, 12, -2, 4, 12, -1, 18)
      box(1, 3, 4, 1, 3, 4, 11)
    }
    house(21, 24, -3, 16)
    // Waterfall cut into the west escarpment, and pools at its foot.
    for (let x = -25; x <= -22; x++) {
      for (let z = -11; z <= -3; z++) {
        fill(x, 18, z, x, 32, z, 3)
        fill(x, 33, z, x, 43, z, 0)
        this.put(x, 33, z, 7)
      }
      const front = x === -22 ? -2 : x === -25 ? -2 : -1
      for (let z = -2; z <= front; z++) fill(x, 19, z, x, 33, z, 31)
      for (let z = front + 1; z < 4; z++) {
        fill(x, 19, z, x, 32, z, 0)
        this.put(x, 19, z, 7)
      }
    }
    for (let x = -21; x < -7; x++)
      for (let z = 1; z <= 4; z++) {
        fill(x, 20, z, x, 29, z, 0)
        this.put(x, 19, z, 7)
      }
    // Small pier, viewpoint and hand-planted trees near the trail.
    for (let z = 7; z <= 15; z++) fill(-4, 20, z, -1, 20, z, 8)
    for (const x of [-4, -1])
      for (const z of [7, 12, 15]) {
        fill(x, 14, z, x, 21, z, 4)
        if (z === 7) this.put(x, 22, z, 11)
      }
    for (const [x, z, type, h] of [
      [-17, 11, 19, 0],
      [16, 21, 5, 1],
      [31, 3, 15, 2],
      [12, -11, 5, 0],
      [-15, -8, 15, 0],
      [-32, 0, 15, 1],
      [30, 12, 19, 1],
      [-10, 26, 5, 1],
      [14, 25, 5, 1]
    ]) {
      tree(x, this.top(x, z), z, type, h)
    }
    // A low timber pile on the trail is within reach of a fresh spawn.
    fill(6, 25, 16, 8, 26, 21, 0)
    fill(6, 20, 16, 8, 23, 16, 2)
    fill(6, 24, 16, 8, 24, 16, 1)
    this.put(7, 25, 16, 4)
    this.put(6, 25, 16, 23)
    for (let z = 22; z <= 24; z++) {
      for (let x = 5; x <= 7; x++) {
        const y = this.top(x, z) + 1
        if (flower(this.get(x, y, z))) this.put(x, y, z, 0)
      }
    }
    for (let i = 0; i < W * W; i++) this.scan((i % W) - R, Math.floor(i / W) - R)
  }
}
