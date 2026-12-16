import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createPlayer, step, trace, blocked, overlaps } from '../src/player.js'
import { World } from '../src/world.js'
import { key } from '../src/rules.js'
const w = new World(501)
const input = { s: 0, f: 0, jump: false, sneak: false }
test('spawn, collision, gravity and jump', () => {
  const p = createPlayer(w)
  for (let j = 0; j < 30; j++) step(w, p, input, 1 / 100, false, true)
  assert.ok(p.ground && !blocked(w, p.x, p.y, p.z))
  assert.ok(overlaps(p, 7, 25, 20))
  const floor = p.y
  for (let j = 0; j < 32; j++) step(w, p, { ...input, jump: true }, 0.01, false, true)
  assert.ok(p.y > floor + 1)
  for (let j = 0; j < 60; j++) step(w, p, input, 0.01, false, true)
  assert.ok(Math.abs(p.y - floor) < 0.001)
})
test('raycast returns correct adjacent cell on negative side of zero', () => {
  const p = { x: -0.5, y: 66, z: 2.5, bob: 0, yaw: 0, pitch: 0 }
  w.edit(key(-1, 67, -2), 4)
  const hit = trace(w, p)
  assert.equal(hit.b, 4)
  assert.deepEqual(hit.place, [-1, 67, -1])
  w.edit(hit.i, 0)
  assert.equal(trace(w, p), null)
})
test('survival takes fall damage, creative does not', () => {
  for (const creative of [true, false]) {
    const p = createPlayer(w)
    p.y += 10
    for (let j = 0; j < 200; j++) step(w, p, input, 0.01, creative, true)
    assert.equal(p.health < 10, !creative)
  }
})
test('the trail offers wood and an unobstructed placement on first entry', () => {
  const p = createPlayer(w),
    hit = trace(w, p)
  assert.equal(hit.b, 4)
  assert.equal(w.get(...hit.place), 0)
  assert.ok(!overlaps(p, ...hit.place))
})
test('sneak stops before the edge but allows walking along it and ends on release',()=>{
  const world={floor:()=>47,get:(x,y,z)=>x===0&&y===47&&z>=0&&z<4?4:0}
  const p=createPlayer(world)
  Object.assign(p,{x:.5,y:48.01,z:.5,yaw:0,pitch:0})
  for(let j=0;j<100;j++)step(world,p,{...input,s:1,f:-1,sneak:true},0.01,false,true)
  assert.ok(p.ground&&p.x<1.29&&p.x>1.2&&Math.abs(p.y-48)<.01)
  assert.ok(p.z>1.6,'can still sidestep along the edge')
  assert.ok(p.eyeDip>.16)
  for(let j=0;j<50;j++)step(world,p,{...input,s:1},0.01,false,true)
  assert.ok(p.x>1.3&&p.y<48&&p.eyeDip<.001)
})
