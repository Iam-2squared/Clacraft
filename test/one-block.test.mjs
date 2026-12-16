import test from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { B, FLAT_WORLD, ONE_WORLD, SHARED_WORLD, coords, key, solid, worldSpec } from '../src/rules.js'
import { ONE_PLOTS, ONE_Y, ONE_VOID, oneMaterial, onePlot, oneReserved, oneSpawn, oneStage } from '../src/one-block.js'
import { World } from '../src/world.js'
import { blocked, createPlayer, step, trace } from '../src/player.js'
import { initialize, join, leave, receive, snapshot } from '../server/room.js'
import { getOrCreatePlot, ownedPlot } from '../server/one-block.js'

const spec = worldSpec(ONE_WORLD)
const account = char => char.repeat(32)
function setup() {
  const db = new DatabaseSync(':memory:')
  const sql = (query,...args)=>db.prepare(query).all(...args)
  initialize(sql)
  const peers = new Set()
  const add = (id, name) => {
    const options = { ...spec, account:id, kgsName:name }
    const ws = {
      readyState:1, log:[],
      serializeAttachment(p){this.state={...p,account:id}},
      deserializeAttachment(){return this.state},
      send(raw){this.log.push(JSON.parse(raw))},
      close(code){this.readyState=3;this.closed=code},
      emit(message){receive(this,JSON.stringify(message),peers,sql,options)}
    }
    join(ws,peers,sql,new URL('https://game.test'),Date.now()+60000,true,options)
    peers.add(ws)
    return ws
  }
  return {db,sql,peers,add}
}
const last = ws=>ws.log.at(-1)
const moveTo = (ws,i)=>{
  const {x,y,z,yaw,pitch}=oneSpawn(i)
  ws.emit({t:'move',pos:[x,y,z,yaw,pitch]})
}
const dig = (ws,i,mined,old) => ws.emit({t:'edit',i,b:B.air,old,mined})

test('plots are centered and numerous; unallocated world is void, and the spawn looks at its core', () => {
  const core=onePlot(0)
  assert.equal(ONE_PLOTS,441)
  assert.equal(onePlot(ONE_PLOTS),null)
  assert.deepEqual(coords(core.i),[0,ONE_Y,0])
  const cells = new Set()
  for(let i=0;i<ONE_PLOTS;i++){
    const {i:cell,pad}=onePlot(i)
    cells.add(cell);cells.add(pad)
    assert.ok(oneReserved(cell) && oneReserved(pad))
  }
  assert.equal(cells.size, ONE_PLOTS*2)
  const world = new World(spec.seed,false,true)
  world.oneCore=core.i
  world.addOnePlot({...core,b:oneMaterial(0)})
  assert.equal(world.blocks.reduce((n,b)=>n+Number(!!b),0),2)
  const p=createPlayer(world)
  assert.equal(blocked(world,p.x,p.y-0.025,p.z),true)
  assert.equal(trace(world,p).i,core.i)
  assert.equal(world.get(0,0,0),B.air)
  const input={f:0,s:0,jump:false,run:false,sneak:false}
  const falling={...p,x:3.5,y:ONE_VOID-0.1,z:3.5}
  step(world,falling,input,0.01,false,true)
  assert.equal(falling.health,0)
  assert.deepEqual(createPlayer(world,falling),p)
  assert.equal(worldSpec(SHARED_WORLD).storage,'shared-world:v1')
  assert.equal(worldSpec(FLAT_WORLD).storage,'creative-flat:v1')
  assert.equal(spec.storage,'oneblock:v1')
})

test('two accounts see the same plots, but mining, rewards and progression are independent', () => {
  const {db,sql,add,peers}=setup()
  const a=add(account('a'),'アオ')
  const aCore=a.log[0].one.i
  moveTo(a,aCore)
  dig(a,aCore,0,B.log)
  assert.deepEqual(last(a),{t:'one-core',i:aCore,b:B.log,mined:1,reward:B.log})
  a.state.edit=0
  dig(a,aCore,1,B.log)
  assert.deepEqual(last(a),{t:'one-core',i:aCore,b:B.stone,mined:2,reward:B.log})
  const b=add(account('b'),'ミドリ')
  const bCore=b.log[0].one.i
  assert.notEqual(bCore,aCore)
  assert.equal(b.log[0].one.mined,0)
  assert.deepEqual(b.log[0].onePlots.map(p=>p.b),[B.stone,B.log])
  assert.equal(b.log[0].onePlots.some(p=>p.account || Object.hasOwn(p,'mined')),false)
  assert.equal(a.log.some(m=>m.t==='one-plot' && m.i===bCore),true)

  moveTo(b,aCore)
  dig(b,aCore,2,B.stone)
  assert.deepEqual(last(b),{t:'one-deny',i:aCore})
  assert.equal(ownedPlot(sql,account('a')).mined,2)
  moveTo(b,bCore)
  dig(b,bCore,0,B.log)
  assert.deepEqual(last(b),{t:'one-core',i:bCore,b:B.log,mined:1,reward:B.log})
  assert.deepEqual(last(a),{t:'one-core',i:bCore,b:B.log})
  b.state.edit=0
  dig(b,bCore,0,B.log)
  assert.deepEqual(last(b),{t:'one-core',i:bCore,b:B.log,mined:1})
  assert.equal(ownedPlot(sql,account('a')).mined,2)

  // Shared building close to the personal footholds, but protected spawn cells.
  const i = key(coords(bCore)[0]+1,ONE_Y,coords(bCore)[2]+1)
  b.emit({t:'edit',i,b:B.board,old:B.air})
  assert.equal(new Map(snapshot(sql)).get(i), B.board)
  assert.equal(last(a).b,B.board)
  const vacant = onePlot(4).pad
  b.emit({t:'edit',i:vacant,b:B.stone,old:B.air})
  assert.deepEqual(last(b),{t:'one-deny',i:vacant})
  assert.equal(new Map(snapshot(sql)).has(vacant), false)

  peers.delete(a)
  leave(a,peers)
  const again=add(account('a'),'アオ')
  assert.deepEqual(again.log[0].one,{i:aCore,mined:2})
  assert.equal(again.log[0].changes.some(([cell,block])=>cell===i && block===B.board),true)
  assert.equal(JSON.stringify(b.log).includes(account('a')),false)
  db.close()
})

test('another tab on the same account gets the revision but not a duplicated reward', () => {
  const {db,add}=setup()
  const id=account('c')
  const a=add(id,'クロ'), b=add(id,'クロ')
  assert.equal(a.log[0].one.i,b.log[0].one.i)
  const i=a.log[0].one.i
  moveTo(a,i)
  dig(a,i,0,B.log)
  assert.equal(last(a).reward,B.log)
  assert.deepEqual(last(b),{t:'one-core',i,b:B.log,mined:1})
  db.close()
})

test('starter materials can build a bridge and distinct themes unlock richer resources', () => {
  assert.equal(oneStage(0).next,12)
  assert.equal(oneStage(36).title,'鉱脈')
  assert.ok(Array.from({length:12},(_,i)=>oneMaterial(i)).filter(b=>b===B.log).length>=3)
  assert.ok(Array.from({length:12},(_,i)=>oneMaterial(36+i)).includes(B.crystal))
  assert.equal(oneStage(72).next,null)
  for(let i=0;i<200;i++) assert.ok(solid(oneMaterial(i)), 'the rotating block is always solid underfoot')
})
