import { B, R, coords, key } from './rules.js'

// The original 11-cell address lattice is immutable for existing plots. The
// server assigns a sparse subset of available addresses with wider spacing.
export const ONE_Y = 46
export const ONE_VOID = 22
const spacing = 11
const extent = Math.floor((R - 2) / spacing)
const plots = []
for (let z = -extent; z <= extent; z++)
  for (let x = -extent; x <= extent; x++) plots.push([x, z])
plots.sort((a,b) => (a[0]**2 + a[1]**2) - (b[0]**2 + b[1]**2) || a[1]-b[1] || b[0]-a[0])
export const ONE_PLOTS = plots.length
export const ONE_PREFERRED_GAP = 44
export function onePlot(slot) {
  const p = Number.isInteger(slot) && plots[slot]
  if (!p) return null
  const [x,z] = p.map(n=>n*spacing)
  return { i:key(x,ONE_Y,z), pad:key(x,ONE_Y,z+1) }
}
export function oneSpawn(core) {
  const [x,,z] = coords(core)
  return {x:x+0.5,y:ONE_Y+1.01,z:z+1.5,yaw:0,pitch:-1.08}
}
export function adjustedOnePosition(player, one, lastCore) {
  if (!player || !Number.isInteger(one?.previous) || one.previous === one.i ||
      (Number.isInteger(lastCore) && lastCore !== one.previous)) return player
  const old=oneSpawn(one.previous)
  // Only reset a device saved on its former small starter site. A player
  // visiting someone else's bridge/build keeps that saved position.
  return Math.abs(player.x-old.x)<=1.8 && Math.abs(player.z-old.z)<=2.3 &&
    Math.abs(player.y-old.y)<=5 ? null : player
}
export function oneReserved(i) {
  const [x,y,z] = coords(i)
  return x % spacing === 0 && Math.abs(x) <= extent*spacing && (
    (y === ONE_Y && z % spacing === 0 && Math.abs(z) <= extent*spacing) ||
    (y >= ONE_Y && y <= ONE_Y+2 && (z-1) % spacing === 0 && Math.abs(z-1) <= extent*spacing)
  )
}

const stages = [
  { title:'はじまり', at:0, blocks:[B.log,B.log,B.stone,B.soil,B.log,B.stone,B.sand,B.soil,B.stone,B.log,B.stone,B.grass] },
  { title:'木立', at:12, blocks:[B.log,B.soil,B.leaf,B.stone,B.board,B.log,B.stone,B.gold,B.sand,B.stone,B.sand,B.grass] },
  { title:'鉱脈', at:36, blocks:[B.stone,B.copper,B.stone,B.log,B.crystal,B.stone,B.moss,B.copper,B.soil,B.stone,B.rock,B.log] },
  { title:'空の宝庫', at:72, blocks:[B.log,B.crystal,B.copper,B.sandstone,B.stone,B.terracotta,B.sand,B.snow,B.crate,B.log,B.moss,B.lamp,B.stone,B.copperTile,B.log,B.gold,B.leaf,B.soil,B.grass,B.stone] }
]
export function oneStage(mined) {
  const i = stages.findLastIndex(({at}) => mined >= at)
  const stage = stages[Math.max(0,i)]
  return { title:stage.title, next:stages[i+1]?.at ?? null, at:stage.at }
}
export function oneMaterial(mined) {
  const count = Number.isSafeInteger(mined) && mined >= 0 ? mined : 0
  const stage = stages.findLast(({at})=>count>=at)
  return stage.blocks[(count-stage.at)%stage.blocks.length]
}
