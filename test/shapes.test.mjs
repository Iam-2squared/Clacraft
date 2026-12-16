import test from 'node:test'
import assert from 'node:assert/strict'
import { key, R, H, W } from '../src/rules.js'
import { blocked, overlaps, step, trace } from '../src/player.js'
import { buildChunk } from '../src/mesh.js'
import { FENCE, SLAB, STAIR, inventoryShape, placedShape, shapeBoxes, exposedRects } from '../src/block-shapes.js'

const fixture=(base=false)=>{
  const blocks=new Uint8Array(W*W*H), tops=new Map()
  const w={blocks,get(x,y,z){return x>=-R&&x<R&&z>=-R&&z<R&&y>=0&&y<H?(this.blocks[key(x,y,z)]||(!y&&base?3:0)):0},
    top(x,z){return tops.get(key(x,0,z))??0},
    put(x,y,z,b){this.blocks[key(x,y,z)]=b; tops.set(key(x,0,z),Math.max(this.top(x,z),y))}}
  return w
}
const aim=(x,eye,z,yaw=-Math.PI/2,pitch=0)=>({x,y:eye-1.56,z,yaw,pitch,bob:0})
const moving=()=>({x:-.6,y:1.0001,z:.5,yaw:0,pitch:0,vy:0,health:10,air:10,hurt:0,bob:0,stride:0})
const input={s:1,f:0,jump:false,run:false,sneak:false}
const walk=(w,p,frames)=>{for(let j=0;j<frames;j++)step(w,p,input,1/120,false,false)}

test('slab mesh, collision and selecting through empty upper half agree',()=>{
  const w=fixture()
  w.put(0,2,0,SLAB)
  w.put(2,2,0,8)
  const {meshes}=buildChunk(w,0,0,{})
  const points=meshes[0].geometry.attributes.position.array
  assert.ok(points.some((v,i)=>i%3===1&&v===2.5))
  assert.equal(trace(w,aim(-1,2.75,.5)).x,2)
  const h=trace(w,aim(-1,2.35,.5))
  assert.equal(h.b,SLAB)
  assert.equal(h.dist,1)
  assert.deepEqual(h.place,[-1,2,0])
  const down=trace(w,aim(.5,4,.5,0,-Math.PI/2))
  assert.equal(down.dist,1.5)
  assert.deepEqual(down.place,[0,3,0])
  assert.equal(blocked(w,.5,2.49,.5),true)
  assert.equal(blocked(w,.5,2.5,.5),false)
  assert.equal(overlaps({x:.5,y:2.7,z:.5},0,2,0,SLAB,w),false)
})
test('four stair placements face the player, share the inventory ID, and preserve the openings',()=>{
  const w=fixture()
  assert.deepEqual([0,Math.PI/2,-Math.PI/2,Math.PI].map(yaw=>placedShape(STAIR,yaw)),[83,82,81,84])
  assert.deepEqual([81,82,83,84].map(inventoryShape),[81,81,81,81])
  for(const [b,low,high] of [
    [81,[.02,.5],[.98,.5]],[82,[.98,.5],[.02,.5]],
    [83,[.5,.98],[.5,.02]],[84,[.5,.02],[.5,.98]]
  ]){
    w.put(0,1,0,b)
    assert.ok(!blocked(w,low[0],1.52,low[1]))
    assert.ok(blocked(w,high[0],1.52,high[1]))
    assert.equal(trace(w,aim(low[0],3,low[1],0,-Math.PI/2)).dist,1.5)
    assert.equal(trace(w,aim(high[0],3,high[1],0,-Math.PI/2)).dist,1)
  }
  assert.equal(exposedRects(shapeBoxes(w,81,0,1,0),1,1).filter(r=>r[1]===.5).reduce((a,s)=>a+(s[3]-s[0])*(s[5]-s[2]),0),.5)
})
test('walking steps onto slabs and stairs without enabling auto-jump; full walls stay blocking',()=>{
  const w=fixture(true), p=moving()
  w.put(0,1,0,SLAB)
  walk(w,p,24)
  assert.ok(p.x>.25)
  assert.ok(Math.abs(p.y-1.5)<.02)
  const q=moving()
  w.put(0,1,0,STAIR)
  walk(w,q,26)
  assert.ok(q.x>.45)
  assert.ok(Math.abs(q.y-2)<.02)
  const r=moving()
  w.put(0,1,0,8)
  walk(w,r,24)
  assert.ok(r.x<=-.289)
  assert.ok(Math.abs(r.y-1)<.02)
})
test('fence rails connect, retain their openings in the mesh and block crossing',()=>{
  const w=fixture(true)
  w.put(0,1,0,FENCE)
  assert.equal(shapeBoxes(w,FENCE,0,1,0).length,1)
  w.put(0,1,1,FENCE)
  assert.equal(shapeBoxes(w,FENCE,0,1,0).length,3)
  const {meshes}=buildChunk(w,0,0,{})
  const points=meshes[0].geometry.attributes.position.array
  assert.ok(points.some((v,i)=>i%3===1&&v===1.6875))
  assert.equal(trace(w,aim(-1,1.75,.9)).b,FENCE)
  assert.equal(trace(w,aim(-1,1.52,.9)),null)
  const p=moving();p.z=.91
  walk(w,p,32)
  assert.ok(p.x<.2)
  assert.ok(Math.abs(p.y-1)<.02)
})
