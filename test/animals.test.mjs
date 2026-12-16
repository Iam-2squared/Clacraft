import test from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { join, receive, initialize } from '../server/room.js'
import { hitAnimal, animalSnapshot } from '../server/animals.js'
import { animalAnchor, animalAnchors, animalDelayMs, animalRespawnMs, animalKinds } from '../src/animals.js'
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
  return [a.x, a.y + animalKinds[a.kind].center - 1.56, a.z+2, 0, 0]
}

test('every animal spawns above dry ground in both official worlds', () => {
  for (const code of [SHARED_WORLD, FLAT_WORLD]) {
    const spec = worldSpec(code), w = new World(spec.seed,spec.flat)
    const animals = animalAnchors(spec.flat)
    assert.ok(animals.length >= 9)
    assert.deepEqual(new Set(animals.map(a=>a.kind)),new Set(['sheep','rabbit','pig']))
    for (const {x,y,z} of animals) {
      assert.ok(solid(w.get(Math.floor(x),y-1,Math.floor(z))), JSON.stringify({code,x,y,z}))
      const feet = w.get(Math.floor(x),y,Math.floor(z))
      assert.ok(!solid(feet) && !wet(feet), JSON.stringify({code,x,y,z}))
    }
  }
})
test('server limits range, aim, attack rate and terrain; defeated fauna respawns', () => {
  const sql = room()
  const a = animalAnchor(1,true), point = aimedAt(a)
  const p = {pos: point.slice()}
  p.pos[2] += 10
  assert.equal(hitAnimal(sql,p,a.id,true,1000),null)
  p.pos = point.slice()
  p.pos[3] = 2
  assert.equal(hitAnimal(sql,p,a.id,true,1000),null)
  p.pos = point.slice()
  const cell = key(Math.floor(a.x),a.y,Math.floor(a.z))
  sql('INSERT INTO changes(i,b) VALUES(?,?)',cell,3)
  assert.equal(hitAnimal(sql,p,a.id,true,1000),null)
  sql('DELETE FROM changes WHERE i=?',cell)
  const hit = hitAnimal(sql,p,a.id,true,1000)
  assert.equal(hit.hp,a.hp-1)
  assert.equal(hitAnimal(sql,p,a.id,true,1001),null)
  const time = 1000+animalDelayMs
  const dead = hitAnimal(sql,p,a.id,true,time)
  assert.deepEqual([dead.hp,dead.respawn],[0,time+animalRespawnMs])
  assert.equal(hitAnimal(sql,p,a.id,true,time+1000),null)
  assert.equal(animalSnapshot(sql,true,time+1000).find(x=>x.id===a.id).hp,0)
  assert.equal(animalSnapshot(sql,true,time+animalRespawnMs).find(x=>x.id===a.id).hp,a.hp)
  assert.equal(animalSnapshot(room(),true,time+1000).find(x=>x.id===a.id).hp,a.hp)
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
})
