import test from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { join, receive, initialize } from '../server/room.js'
import { hitAnimal, animalSnapshot, refreshAnimalRoutes } from '../server/animals.js'
import { animalAnchor, animalAnchors, animalDelayMs, animalRespawnMs, animalKinds, animalPose, patrolCells } from '../src/animals.js'
import { World } from '../src/world.js'
import { key, solid, wet, worldSpec, SHARED_WORLD, FLAT_WORLD } from '../src/rules.js'

function room() {
  const db = new DatabaseSync(':memory:')
  const sql = (query, ...args) => db.prepare(query).all(...args)
  initialize(sql)
  return sql
}
function fakePeer() {
  return {
    readyState: 1,
    log: [],
    send(text) { this.log.push(JSON.parse(text)) },
    deserializeAttachment() { return this.state },
    serializeAttachment(p) { this.state = p }
  }
}
function aimedAt(a) {
  return [a.x,a.y,a.z+2,0,Math.atan2(animalKinds[a.kind].center-1.56,2)]
}

test('every animal spawns above dry ground in both official worlds', () => {
  for (const code of [SHARED_WORLD, FLAT_WORLD]) {
    const spec = worldSpec(code), w = new World(spec.seed,spec.flat)
    const animals = animalAnchors(spec.flat)
    assert.ok(animals.length >= 9)
    assert.deepEqual(new Set(animals.map(a=>a.kind)),new Set(['sheep','rabbit','pig']))
    for (const animal of animals) {
      const {y} = animal
      const cells=patrolCells(animal)
      for(const [[x,z],j] of cells.map((point,j)=>[point,j])) {
        const why=JSON.stringify({code,x,y,z})
        assert.ok(solid(w.get(Math.floor(x),y-1,Math.floor(z))),why)
        for (const h of [y,y+1]) {
          const b=w.get(Math.floor(x),h,Math.floor(z))
          assert.ok(!solid(b)&&!wet(b),why)
        }
        if(j) assert.equal(Math.hypot(x-cells[j-1][0],z-cells[j-1][1]),1)
      }
    }
  }
})
test('the same server-clock route gives visibly different walk positions without packets', () => {
  const sql=room()
  const a=animalSnapshot(sql,true)[0], s=a.start
  const p=animalPose(a,s+2800), q=animalPose(a,s+4900)
  assert.ok(p.moving&&q.moving)
  assert.notEqual(p.x,q.x)
  assert.deepEqual(p,animalPose(structuredClone(a),s+2800))
  assert.equal(animalPose(a,s+200).moving,false)
})
test('a block or missing floor splits a route; removing it restores the path',()=>{
  const sql=room()
  const a=animalSnapshot(sql,false)[1], old=a.route, cell=old[2]
  const block=key(Math.floor(cell[0]),a.y,Math.floor(cell[1]))
  sql('INSERT INTO changes(i,b) VALUES(?,?)',block,3)
  const short=refreshAnimalRoutes(sql,false,block).find(x=>x.id===a.id)
  assert.ok(short.route.length<old.length&&short.route.length>1)
  assert.ok(!short.route.some(([x,z])=>x===cell[0]&&z===cell[1]))
  const floor=key(Math.floor(short.route[0][0]),a.y-1,Math.floor(short.route[0][1]))
  sql('INSERT INTO changes(i,b) VALUES(?,?)',floor,0)
  const shorter=refreshAnimalRoutes(sql,false,floor).find(x=>x.id===a.id)
  assert.equal(shorter.route.length,short.route.length-1)
  sql('DELETE FROM changes WHERE i=?',floor)
  refreshAnimalRoutes(sql,false,floor)
  sql('DELETE FROM changes WHERE i=?',block)
  assert.deepEqual(refreshAnimalRoutes(sql,false,block).find(x=>x.id===a.id).route,old)
})
test('server limits range, aim, attack rate and edited walls; defeated fauna respawns', () => {
  const sql=room()
  const a=animalSnapshot(sql,true)[1], start=a.start+630
  const aim=time=>aimedAt(animalPose(a,time))
  const p={pos:aim(start)}
  p.pos[2]+=10
  assert.equal(hitAnimal(sql,p,a.id,true,start),null)
  p.pos=aim(start);p.pos[3]=2
  assert.equal(hitAnimal(sql,p,a.id,true,start),null)
  p.pos=aim(start)
  const v=animalPose(a,start), wall=key(Math.floor(v.x),a.y,Math.floor(v.z+1))
  sql('INSERT INTO changes(i,b) VALUES(?,?)',wall,3)
  assert.equal(hitAnimal(sql,p,a.id,true,start),null)
  sql('DELETE FROM changes WHERE i=?',wall)
  assert.equal(hitAnimal(sql,p,a.id,true,start).hp,a.hp-1)
  assert.equal(hitAnimal(sql,p,a.id,true,start+1),null)
  const time=start+animalDelayMs
  p.pos=aim(time)
  const dead=hitAnimal(sql,p,a.id,true,time)
  assert.deepEqual([dead.hp,dead.respawn],[0,time+animalRespawnMs])
  assert.equal(hitAnimal(sql,p,a.id,true,time+1000),null)
  assert.equal(animalSnapshot(sql,true,time+1000)[a.id].hp,0)
  const late=animalSnapshot(sql,true,time+animalRespawnMs)[a.id]
  assert.equal(late.hp,a.hp)
  assert.deepEqual(animalPose(late,time+animalRespawnMs+1650),animalPose({...dead,hp:a.hp},time+animalRespawnMs+1650))
  assert.equal(animalSnapshot(room(),true,time+1000)[a.id].hp,a.hp)
})

test('joining and attacks synchronize one server-owned animal to all peers', () => {
  const sql = room()
  const options = {animals:true,...worldSpec(FLAT_WORLD)}
  const a = fakePeer(), b = fakePeer(), peers = [a,b]
  join(a,peers,sql,new URL('https://example.invalid/?name=One'),Infinity,true,options)
  join(b,peers,sql,new URL('https://example.invalid/?name=Two'),Infinity,true,options)
  const animal = b.log.find(m=>m.t==='hello').animals[0]
  assert.equal(b.state.code,FLAT_WORLD)
  assert.equal(animal.y,5)
  receive(a,JSON.stringify({t:'move',pos:aimedAt(animal)}),peers,sql,options)
  receive(a,JSON.stringify({t:'attack',id:animal.id}),peers,sql,options)
  const last = b.log.at(-1)
  assert.equal(last.t,'animal')
  assert.equal(last.animal.hp,animal.hp-1)
  assert.deepEqual(a.log.at(-1), last)
  assert.equal(last.hurt,true)
  const before=animal.route
  const i=key(Math.floor(before[1][0]),animal.y,Math.floor(before[1][1]))
  receive(a,JSON.stringify({t:'edit',i,b:3,old:0}),peers,sql,options)
  const change=b.log.at(-1)
  assert.equal(change.t,'animal')
  assert.equal(change.hurt,undefined)
  assert.ok(change.animal.route.length<before.length)
  assert.deepEqual(a.log.at(-1),change)
})
