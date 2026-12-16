import { R, H, key, solid, wet, inside, flower } from './rules.js'
import { clamp } from './world.js'
import { oneSpawn, ONE_VOID } from './one-block.js'
import { FENCE, isPartial, shapeBoxes, intersectsBox, rayBox } from './block-shapes.js'
const RAD = 0.29,
  HEIGHT = 1.79
export function overlaps(p,x,y,z,b=1,w) {
  return shapeBoxes(w,b,x,y,z).some(box=>intersectsBox(p,RAD,HEIGHT,box,x,y,z))
}
export function blocked(w,x,y,z) {
  if (Math.abs(x)>R-RAD-0.01 || Math.abs(z)>R-RAD-0.01 || y<0.1 || y>H+2) return true
  const p={x,y,z}
  for(let i=Math.floor(x-RAD);i<=Math.floor(x+RAD);i++)
    for(let j=Math.floor(y);j<=Math.floor(y+HEIGHT-0.00001);j++)
      for(let k=Math.floor(z-RAD);k<=Math.floor(z+RAD);k++){
        const b=w.get(i,j,k)
        if(solid(b)&&overlaps(p,i,j,k,b,w)) return true
      }
  return false
}
function stepSurface(w,x,y,z){
  // Reach the next half step without jumping, but do not step blindly into
  // a full wall or through a fence rail.
  const limit=y+.5301
  let highest=y
  for(let i=Math.floor(x-RAD);i<=Math.floor(x+RAD);i++)
    for(let j=Math.floor(y);j<=Math.floor(limit);j++)
      for(let k=Math.floor(z-RAD);k<=Math.floor(z+RAD);k++){
        const b=w.get(i,j,k)
        if(!solid(b)||b===FENCE)continue
        for(const box of shapeBoxes(w,b,i,j,k)){
          const top=j+box[4]
          if(top>highest+0.0001&&top<=limit&&x+RAD>i+box[0]&&x-RAD<i+box[3]&&z+RAD>k+box[2]&&z-RAD<k+box[5])highest=top
        }
      }
  return highest
}
export function createPlayer(world, last) {
  const p = {
    x: 7.5,
    y: world.floor(7, 20) + 1.01,
    z: 20.5,
    yaw: 0.075,
    pitch: -0.145,
    vy: 0,
    ground: false,
    bob: 0,
    stride: 0,
    flight: false,
    health: 10,
    air: 10,
    hurt: 0,
    ...(world.one && Number.isInteger(world.oneCore) ? oneSpawn(world.oneCore) : {})
  }
  if (
    last &&
    [last.x, last.y, last.z, last.yaw, last.pitch].every(Number.isFinite) &&
    (!world.one || last.y > ONE_VOID) &&
    !blocked(world, last.x, last.y, last.z)
  ) {
    for (const k of ['x', 'y', 'z', 'yaw', 'pitch', 'flight', 'health']) p[k] = last[k] ?? p[k]
  }
  return p
}
export function snapshotPlayer(p) {
  const { x, y, z, yaw, pitch, flight, health } = p
  return { x, y, z, yaw, pitch, flight, health }
}
export function look(p, dx, dy) {
  p.yaw = (p.yaw - dx) % (2 * Math.PI)
  p.pitch = clamp(p.pitch - dy, -1.565, 1.565)
}
// Fixed-size simulation steps bound the displacement of each axis.
export function step(w, p, input, dt, creative, auto) {
  const { x, y, z } = p
  const water = wet(w.get(Math.floor(x), Math.floor(y + 0.42), Math.floor(z)))
  const swimming = wet(w.get(Math.floor(x), Math.floor(y + 1.55), Math.floor(z)))
  if (!creative) {
    if (swimming) p.air = Math.max(0, p.air - dt)
    else p.air = Math.min(10, p.air + dt * 4)
    p.hurt = Math.max(0, p.hurt - dt)
    if (!p.air && !p.hurt) {
      p.hurt = 1
      p.health -= 1
    }
    if (y < (w.one ? ONE_VOID : 1)) p.health = 0
  }
  const speed = p.flight ? (input.run ? 16 : 10) : water ? 3.7 : input.sneak ? 1.8 : input.run ? 7.6 : 5.1
  const mult = (dt * speed) / Math.max(1, Math.hypot(input.f, input.s))
  const sin = Math.sin(p.yaw),
    cos = Math.cos(p.yaw)
  const dx = (input.s * cos - input.f * sin) * mult,
    dz = (-input.f * cos - input.s * sin) * mult
  const grounded = blocked(w, x, y - 0.025, z)
  p.ground = grounded
  const crouched = input.sneak && !p.flight && !water
  p.eyeDip = (p.eyeDip || 0) + ((crouched ? 0.17 : 0) - (p.eyeDip || 0)) * Math.min(1,dt*18)
  if (p.flight) p.vy = (Number(input.jump) - Number(input.sneak)) * 7.6
  else if (water) p.vy = input.jump ? 4.9 : Math.max(-2, p.vy - 11 * dt)
  else {
    if (grounded && input.jump) p.vy = 8.65
    p.vy = Math.max(-31, p.vy - 25.5 * dt)
  }
  const guardEdge = crouched && grounded && !input.jump
  for (const [axis, d] of [
    ['x', dx],
    ['z', dz]
  ]) {
    if (!d) continue
    const a = p.x + (axis === 'x' ? d : 0),
      b = p.z + (axis === 'z' ? d : 0)
    if (!blocked(w,a,p.y,b)) {
      if (!guardEdge || blocked(w,a,p.y-0.025,b)) p[axis]+=d
      continue
    }
    if (grounded && !p.flight && !water && p.vy <= 0) {
      const top=stepSurface(w,a,p.y,b)
      if(top>p.y && !blocked(w,p.x,top+0.0001,p.z) && !blocked(w,a,top+0.0001,b)){
        p.y=top+0.0001
        p.vy=0
        p[axis]+=d
        continue
      }
    }
    if (
      (grounded || water) &&
      auto &&
      !p.flight &&
      !input.sneak &&
      p.vy < 1 &&
      !blocked(w, a, p.y + 1.01, b) &&
      !blocked(w, p.x, p.y + 1.01, p.z)
    ) {
      p.vy = 8.52
    }
  }
  const height=p.y, dy=p.vy*dt
  if (!blocked(w,p.x,height+dy,p.z)) p.y+=dy
  else {
    if (p.vy < 0 && !creative && !water && p.vy < -15 && p.hurt <= 0) {
      p.health -= Math.floor((-p.vy - 12) / 2.65)
      p.hurt = 0.65
    }
    let lo = 0,
      hi = 1
    for (let j = 0; j < 12; j++) {
      const mid = (lo + hi) / 2
      if (blocked(w,p.x,height+dy*mid,p.z)) hi = mid
      else lo = mid
    }
    p.y=height+dy*lo
    p.vy = 0
  }
  const walk = grounded && !p.flight ? Math.hypot(p.x - x, p.z - z) : 0
  p.stride += walk
  p.bob = walk ? Math.sin(p.stride * 3.6) * 0.037 : 0
}
// Grid traversal returns the exact face crossed, including at negative coordinates.
export const eyeY = p => p.y + 1.56 + (p.bob || 0) - (p.eyeDip || 0)
export function trace(world, p, liquid = false, reach = 6.7) {
  const start = [p.x, eyeY(p), p.z]
  const dir = [-Math.sin(p.yaw) * Math.cos(p.pitch), Math.sin(p.pitch), -Math.cos(p.yaw) * Math.cos(p.pitch)]
  const pos = start.map(Math.floor),
    sign = dir.map(Math.sign),
    inc = dir.map((v) => (v === 0 ? Infinity : Math.abs(1 / v)))
  const next = dir.map((v, i) => (v === 0 ? Infinity : Math.abs((pos[i] + (v > 0 ? 1 : 0) - start[i]) / v)))
  let dist = 0,
    axis = -1
  while (dist <= reach) {
    const [x, y, z] = pos,
      b = world.get(x, y, z)
    if(b&&(!wet(b)||(liquid&&axis!==-1))){
      let match={dist,axis}
      if(isPartial(b)){
        const leave=Math.min(...next)
        match=null
        for(const box of shapeBoxes(world,b,x,y,z)){
          const q=rayBox(start,dir,box,x,y,z)
          if(q&&q.dist>=dist-0.000001&&q.dist<=leave+0.000001&&q.dist<=reach&&(!match||q.dist<match.dist))match=q
        }
      }
      if(match){
        const place=pos.slice(), face=match.axis
        if(face>=0&&!flower(b))place[face]-=sign[face]
        return {x,y,z,i:key(x,y,z),b,place:inside(...place)?place:null,dist:match.dist}
      }
    }
    axis = next[0] < next[1] ? (next[0] < next[2] ? 0 : 2) : next[1] < next[2] ? 1 : 2
    pos[axis] += sign[axis]
    dist = next[axis]
    next[axis] += inc[axis]
  }
  return null
}
export function hardness(b, bag) {
  if (isPartial(b)) return 0.47
  if (flower(b)) return 0.08
  if ([5, 15, 19, 30, 10].includes(b)) return 0.17
  if ([1, 2, 6, 14, 26].includes(b)) return 0.3
  if ([4, 8].includes(b)) return 0.52
  return (b === 13 ? 1.9 : b === 12 ? 1.45 : 0.86) * (bag[33] ? 0.17 : bag[32] ? 0.43 : 1)
}
