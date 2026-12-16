import * as T from 'three'
import { key, H, W, R, CHUNK, solid, flower, wet } from './rules.js'
import { hash } from './world.js'
import { ATLAS_ROWS, tileFor } from './tiles.js'

// Outward normal, lower left, horizontal and vertical unit vectors.
const planes = [
  [
    [1, 0, 0],
    [1, 0, 1],
    [0, 0, -1],
    [0, 1, 0]
  ],
  [
    [-1, 0, 0],
    [0, 0, 0],
    [0, 0, 1],
    [0, 1, 0]
  ],
  [
    [0, 1, 0],
    [0, 1, 1],
    [1, 0, 0],
    [0, 0, -1]
  ],
  [
    [0, -1, 0],
    [0, 0, 0],
    [1, 0, 0],
    [0, 0, 1]
  ],
  [
    [0, 0, 1],
    [0, 0, 1],
    [1, 0, 0],
    [0, 1, 0]
  ],
  [
    [0, 0, -1],
    [1, 0, 0],
    [-1, 0, 0],
    [0, 1, 0]
  ],
  [
    [0, 0, 0],
    [0, 0, 0],
    [1, 0, 1],
    [0, 1, 0]
  ],
  [
    [0, 0, 0],
    [1, 0, 0],
    [-1, 0, 1],
    [0, 1, 0]
  ]
]
const corner = [
  [0, 0],
  [1, 0],
  [1, 1],
  [0, 1]
]
const brightness = [0.53, 0.89, 1.12, 0.37, 0.77, 0.58, 1.04, 1.04]
const opaque = (b) => solid(b) && b !== 10
class Batch {
  xyz = []
  uv = []
  rgb = []
  indices = []
  mesh(material) {
    if (!this.indices.length) return
    const geo = new T.BufferGeometry()
    for (const [name, data, width] of [
      ['position', this.xyz, 3],
      ['uv', this.uv, 2],
      ['color', this.rgb, 3]
    ]) {
      geo.setAttribute(name, new T.Float32BufferAttribute(data, width))
    }
    geo.setIndex(this.indices)
    geo.computeBoundingSphere()
    return new T.Mesh(geo, material)
  }
}
export function buildChunk(w, x0, z0, materials) {
  const land = new Batch(),
    water = new Batch()
  const lights = []
  for (let z = z0; z < z0 + CHUNK; z++)
    for (let x = x0; x < x0 + CHUNK; x++) {
      const max = w.top(x, z)
      for (let y = 0; y <= max; y++) {
        const b = w.blocks[key(x, y, z)]
        if (!b) continue
        const plant = flower(b),
          liquid = wet(b),
          bright = b === 11 || b === 13
        if (b === 11) lights.push([x + 0.5, y + 0.5, z + 0.5])
        const batch = liquid ? water : land
        const tint = 0.93 + 0.13 * hash(x, z, y)
        let shadow
        for (let f = plant ? 6 : 0; f < (plant ? 8 : 6); f++) {
          const [n, start, u, v] = planes[f],
            nx = x + n[0],
            ny = y + n[1],
            nz = z + n[2]
          const neighbor = w.get(nx, ny, nz)
          if (
            !plant &&
            (ny < 0 || opaque(neighbor) || (liquid && wet(neighbor)) || (b === 10 && neighbor === 10))
          )
            continue
          if (shadow === undefined) {
            shadow = 1
            // Sun shines from the upper left. Directional light and corner occlusion
            // are baked once into each chunk, leaving only time of day to the GPU.
            for (let j = 1; j <= 10; j++) {
              if (opaque(w.get(x - Math.round(j * 0.79), y + j, z - Math.round(j * 0.47)))) {
                shadow = 0.56
                break
              }
            }
            if (y < max - 4 && opaque(w.get(x, y + 3, z))) shadow *= 0.66
          }
          const base = batch.xyz.length / 3,
            tile = tileFor(b, f)
          const lum = brightness[f] * tint
          for (let k = 0; k < 4; k++) {
            const [s, t] = corner[k],
              du = s * 2 - 1,
              dv = t * 2 - 1
            const X = x + start[0] + s * u[0] + t * v[0],
              Y = y + start[1] + s * u[1] + t * v[1],
              Z = z + start[2] + s * u[2] + t * v[2]
            batch.xyz.push(X, Y - (b === 7 && Y > y && !wet(w.get(x, y + 1, z)) ? 0.13 : 0), Z)
            batch.uv.push(((tile & 7) + (s ? 0.997 : 0.003)) / 8, 1 - ((tile >> 3) + (t ? 0.003 : 0.997)) / ATLAS_ROWS)
            let l = lum
            if (!plant && !bright) {
              const a = opaque(w.get(nx + du * u[0], ny + du * u[1], nz + du * u[2])) ? 1 : 0
              const c = opaque(w.get(nx + dv * v[0], ny + dv * v[1], nz + dv * v[2])) ? 1 : 0
              const d = opaque(
                w.get(nx + du * u[0] + dv * v[0], ny + du * u[1] + dv * v[1], nz + du * u[2] + dv * v[2])
              )
                ? 1
                : 0
              l *= 1 - (a && c ? 3 : a + c + d) * 0.156
            }
            if (bright) batch.rgb.push(1.9, 1.7, 1.4)
            else if (liquid) batch.rgb.push(l * shadow, l * shadow, b === 31 ? 1.3 : 0.6)
            else batch.rgb.push(l * shadow * 1.04, l * (shadow * 0.9 + 0.1), l * (shadow * 0.62 + 0.34))
          }
          batch.indices.push(base, base + 1, base + 2, base, base + 2, base + 3)
        }
      }
    }
  const meshes = [land.mesh(materials.land), water.mesh(materials.water)].filter(Boolean)
  return { meshes, lights }
}
export function terrainMaterials(atlas) {
  const texture = new T.CanvasTexture(atlas)
  texture.magFilter = T.NearestFilter
  texture.minFilter = T.NearestMipmapLinearFilter
  texture.colorSpace = T.SRGBColorSpace
  const land = new T.MeshBasicMaterial({
    map: texture,
    vertexColors: true,
    alphaTest: 0.42,
    side: T.DoubleSide
  })
  const water = new T.MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    opacity: 0.88,
    depthWrite: false,
    side: T.DoubleSide,
    forceSinglePass: true
  })
  const uniforms = {
    sunlight: { value: new T.Vector3(1, 1, 1) },
    seconds: { value: 0 },
    lamps: { value: Array.from({ length: 6 }, () => new T.Vector3(0, -400, 0)) }
  }
  for (const mat of [land, water]) {
    mat.customProgramCacheKey = () => (mat === land ? 'stone' : 'water')
    mat.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, uniforms)
      shader.vertexShader =
        'varying vec3 vWorld;\n' +
        shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvWorld=position;')
      shader.fragmentShader =
        'varying vec3 vWorld; uniform vec3 sunlight; uniform float seconds; uniform vec3 lamps[6];\n' +
        shader.fragmentShader.replace(
          '#include <color_fragment>',
          mat === land
            ? `
        #include <color_fragment>
        vec3 light = sunlight;
        float warm = 0.;
        for (int j=0;j<6;j++) {
          vec3 d=lamps[j]-vWorld;
          warm+=max(0.,1.-dot(d,d)/31.)*.72;
        }
        light+=vec3(1.,.55,.20)*warm;
        if(vColor.r>1.65) light=max(light,vec3(.94));
        float closeUp=1.-smoothstep(1.,8.,distance(vWorld,cameraPosition));
        diffuseColor.rgb *= max(light,vec3(.32,.34,.45)*closeUp);
        `
            : `
        vec3 q=floor(vWorld*10.)*.1;
        float a=sin(q.x*3.3+q.z*4.+seconds*1.4)+sin(q.z*12.-seconds+q.x*1.4);
        float f=sin(q.x*5.+q.y*4.+seconds*5.)+sin(q.x*12.+q.y*1.7+seconds*4.);
        vec3 col=mix(vec3(.018,.39,.53),vec3(.09,.78,.84),.44+.11*a);
        col+=vec3(.57,.47,.36)*smoothstep(1.68,2.,a);
        if(vColor.b>1.) col=mix(vec3(.09,.61,.78),vec3(.91,1.,1.),.56+.23*f);
        diffuseColor.rgb=col*sunlight*(.53+.54*vColor.r);
        `
        )
    }
  }
  return { land, water, uniforms, texture }
}
export class Terrain {
  constructor(scene, w, mats) {
    this.scene = scene
    this.world = w
    this.mats = mats
    this.dirty = new Set()
    this.chunks = new Map()
  }
  update(x, z, range, limit = 4, menu = false) {
    const candidates = []
    for (let a = -R; a < R; a += CHUNK)
      for (let b = -R; b < R; b += CHUNK) {
        const d = Math.hypot(a + 8 - x, b + 8 - z)
        const id = key(a, 0, b)
        const visible = d <= range + 13 && (!menu || (b < z && Math.abs(a + 8) < (z - b) * 1.6 + 14))
        const built = this.chunks.get(id)
        if (built) for (const m of built.meshes) m.visible = visible
        if (visible && (!built || this.dirty.has(id))) candidates.push([d, a, b, id])
      }
    candidates.sort((a, b) => a[0] - b[0])
    for (const [, a, b, id] of candidates.slice(0, limit)) {
      this.free(id)
      const chunk = buildChunk(this.world, a, b, this.mats)
      this.chunks.set(id, chunk)
      this.dirty.delete(id)
      for (const m of chunk.meshes) this.scene.add(m)
    }
    return candidates.length
  }
  invalidate(x, z) {
    for (let a = x - 2; a <= x + 10; a++)
      for (let b = z - 2; b <= z + 6; b++) {
        if (a >= -R && a < R && b >= -R && b < R)
          this.dirty.add(key(Math.floor(a / 16) * 16, 0, Math.floor(b / 16) * 16))
      }
  }
  free(id) {
    const c = this.chunks.get(id)
    if (c)
      for (const m of c.meshes) {
        m.removeFromParent()
        m.geometry.dispose()
      }
    this.chunks.delete(id)
  }
  dispose() {
    for (const id of this.chunks.keys()) this.free(id)
  }
}
