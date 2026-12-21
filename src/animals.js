import { B } from './rules.js'
export const animalDrops=Object.freeze({pig:B.pork,sheep:B.mutton,rabbit:B.rabbitMeat})
// Anchors sit on open ground in the survival seed. The flat world reuses the
// same locations at its single grass level. Names and health are game-only.
const anchors = [
  ['sheep', 6, 15, 23],
  ['rabbit', 10, 16, 25],
  ['pig', 13, 12, 25],
  ['rabbit', -4, 24, 25],
  ['sheep', 6, 22, 25],
  ['pig', -7, 18, 22],
  ['sheep', 26, 7, 25],
  ['rabbit', -17, 25, 27],
  ['pig', 9, 27, 27],
  ['rabbit', 2, 29, 27],
  ['sheep', -29, -17, 37]
]
export const animalKinds = {
  rabbit: { hp: 2, center: 0.43, radius: 0.52 },
  sheep: { hp: 3, center: 0.63, radius: 0.63 },
  pig: { hp: 3, center: 0.46, radius: 0.60 }
}
export const animalReach = 4
export const animalDelayMs = 470
export const animalRespawnMs = 23000
export function animalAnchor(id, flat) {
  if (!Number.isInteger(id) || !anchors[id]) return null
  const [kind, x, z, y] = anchors[id]
  return { id, kind, x: x + 0.5, y: flat ? 5 : y, z: z + 0.5, hp: animalKinds[kind].hp }
}
export const animalAnchors = flat => anchors.map((_, i) => animalAnchor(i, flat))
export const aliveAnimal = (animal, now) => animal.hp > 0 || (animal.respawn > 0 && animal.respawn <= now)
export function animalRay(origin, dir, a, reach = animalReach, padding = 0) {
  const scale=a.scale??1
  const center=animalKinds[a.kind].center*scale, radius=animalKinds[a.kind].radius*scale
  const v = [a.x - origin[0], a.y + center - origin[1], a.z - origin[2]]
  const proj = v[0] * dir[0] + v[1] * dir[1] + v[2] * dir[2]
  const miss = v[0] ** 2 + v[1] ** 2 + v[2] ** 2 - proj ** 2
  const q = (radius + padding) ** 2 - miss
  if (q < 0 || proj < 0) return Infinity
  const front = Math.max(0, proj - Math.sqrt(q))
  return front <= reach ? front : Infinity
}

// Walkable neighboring columns in the production survival seed. Flat shares
// the offsets, but at its own ground level. Each consecutive pair is a
// cardinal neighbor at the same elevation; no procedural terrain on Workers.
const patrolOffsets = [
  [[0,0],[1,0],[2,0],[2,-1]],
  [[0,0],[1,0],[2,0],[3,0],[3,-1],[4,-1],[4,-2],[3,-2],[2,-2]],
  [[0,0],[0,1],[0,2],[0,3],[0,4],[-1,4],[-2,4],[-3,4],[-3,3]],
  [[0,0],[-1,0],[-2,0],[-3,0],[-4,0],[-4,1],[-3,1],[-2,1],[-1,1]],
  [[0,0],[0,-1],[0,-2],[0,-3],[0,-4],[1,-4],[2,-4],[3,-4],[3,-3]],
  [[0,0],[-1,0],[-2,0],[-3,0],[-4,0],[-4,-1],[-3,-1],[-2,-1],[-1,-1]],
  [[0,0],[0,1],[0,2],[-1,2],[-2,2],[-2,3],[-3,3],[-3,2],[-4,2]],
  [[0,0],[-1,0],[-1,-1],[-1,-2],[0,-2],[0,-1],[1,-1],[2,-1],[2,0]],
  [[0,0],[0,-1],[1,-1],[1,0],[2,0],[3,0],[4,0],[4,1],[4,2]],
  [[0,0],[1,0],[2,0],[3,0],[4,0],[4,1],[4,2],[4,3],[3,3]],
  [[0,0],[0,1],[1,1],[2,1],[2,2],[2,3],[2,4],[1,4],[1,3]]
]
export const patrolCells = a => patrolOffsets[a.id].map(([x,z]) => [a.x+x,a.z+z])
const speed = { sheep:1110, pig:920, rabbit:650 }
const rest = { sheep:2400, pig:1740, rabbit:1000 }
const mod = (x,y) => ((x%y)+y)%y

// Client rendering and server attack validation use this exact continuous pose.
export function animalPose(a, now) {
  if(a.home){
    const t=now*.001+a.member*7
    const scale=a.grown>now?.58:1
    return {...a,scale,moving:false,hidden:false,yaw:Math.sin(t*.6)*.6+a.member*1.58,
      x:a.x+Math.sin(t*.9)*.055,z:a.z+Math.cos(t*.8)*.055}
  }
  const road = a.route
  if (!road?.length) return {...a, moving:false,yaw:a.id*2.539,hidden:road?.length===0}
  const [x,z] = road[0]
  if (road.length===1) return {...a,x,z,moving:false,yaw:a.id*2.539,hidden:false}
  const stepMs=speed[a.kind]+(a.id%3)*57, idle=rest[a.kind]+(a.id%4)*160
  const travel=(road.length-1)*stepMs
  const age=now-Math.max(a.start||0,a.respawn||0)
  // After respawning, start by grazing at the first safe point.
  const t=mod(Math.max(0,age)+(a.respawn ? 0 : a.id*1531),2*(idle+travel))
  const forward=t<idle+travel
  const phase=forward?t:t-(idle+travel)
  const d=Math.max(0,phase-idle)/stepMs
  const i=Math.min(road.length-2,Math.floor(d)), fraction=Math.min(1,d-i)
  const p=forward?i:road.length-1-i, q=forward?p+1:p-1
  const [ax,az]=road[p], [bx,bz]=road[q]
  return {...a,x:ax+(bx-ax)*fraction,z:az+(bz-az)*fraction,yaw:Math.atan2(bx-ax,bz-az),moving:phase>=idle,hidden:false}
}
