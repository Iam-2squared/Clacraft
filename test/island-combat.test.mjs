import test from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {B,key,worldSpec,ONE_WORLD,FLAT_WORLD} from '../src/rules.js'
import {initialize,join,receive} from '../server/room.js'
import {enableWorldCache,storeBlock} from '../server/world-cache.js'
import {wildSnapshot,hitWild} from '../server/island-animals.js'
import {animalRespawnMs} from '../src/animals.js'

function fixture(t,code=ONE_WORLD){
  const db=new DatabaseSync(':memory:')
  t.after(()=>db.close())
  const sql=(q,...args)=>db.prepare(q).all(...args)
  initialize(sql)
  enableWorldCache(sql)
  const peers=new Set()
  function add(id){
    const opts={...worldSpec(code),account:id.repeat(32),kgsName:id}
    const ws={log:[],readyState:1,
      serializeAttachment(p){this.p=structuredClone(p)},
      deserializeAttachment(){return structuredClone(this.p)},
      send(v){this.log.push(JSON.parse(v))},
      emit(m){receive(ws,JSON.stringify(m),peers,sql,opts)},
      last(type){return this.log.findLast(m=>m.t===type)}}
    join(ws,peers,sql,new URL('https://game.test/?actionPos=1'),Date.now()+60000,true,opts)
    peers.add(ws)
    return ws
  }
  return {add,sql}
}
const gear=held=>({t:'gear',items:[0,0,0,0,0,held]})
const enable={t:'pvp',enabled:true}
const floor=key(0,46,-1), eye=[.5,47,1.5,0,-.5]
test('wildlife follows safe land, never covers the spawn, stays dead across reload, awards meat only to killer',t=>{
  const {sql,add}=fixture(t), a=add('a'), b=add('b')
  assert.deepEqual(a.last('hello').animals,[])
  a.emit({t:'edit',pos:eye,i:floor,b:B.board,old:0})
  const pig=a.last('animal').animal
  assert.deepEqual(pig.route,[[.5,-.5]])
  assert.equal(pig.kind,'pig')
  assert.equal(b.last('animal').animal.id,pig.id)
  a.emit(gear(B.rubySword))
  a.emit({t:'attack',id:pig.id,seq:1})
  assert.deepEqual(a.last('strike').drop,{b:B.pork,n:2})
  assert.equal(b.last('strike'),undefined)
  const dead=b.last('animal').animal
  assert.equal(dead.hp,0)
  b.emit({t:'attack',pos:eye,id:pig.id,seq:2})
  assert.equal(b.last('strike').ok,false)
  const fresh=(...args)=>sql(...args)
  assert.equal(wildSnapshot(fresh)[0].respawn,dead.respawn)
  const player={pos:eye,gear:gear(B.rubySword).items}
  assert.equal(hitWild(fresh,player,pig.id,dead.respawn-1),undefined)
  const sheep=hitWild(fresh,player,pig.id,dead.respawn)
  assert.equal(sheep.drop.b,B.mutton)
  assert.equal(hitWild(fresh,player,pig.id,dead.respawn+animalRespawnMs).drop.b,B.rabbitMeat)
})
test('island headroom changes hide and restore wildlife without altering the core or player buildings',t=>{
  const {add}=fixture(t),a=add('a')
  function edit(i,old,b){
    a.p.edit=0
    a.emit({t:'edit',pos:eye,i,old,b})
    return a.last('animal').animal.route.length
  }
  assert.equal(edit(floor,0,B.board),1)
  assert.equal(edit(key(0,48,-1),0,B.stone),0)
  assert.equal(edit(key(0,48,-1),B.stone,0),1)
  assert.equal(edit(floor,B.board,0),0)
})
test('melee checks aim, wall, distance, equipment, peer identity and both cooldowns',t=>{
  const {sql,add}=fixture(t),a=add('a'),b=add('b'),c=add('c')
  for(const ws of [a,b,c])ws.emit(enable)
  b.emit({t:'gear',items:[0,B.ironBody,0,0,0,0]})
  b.emit({t:'move',pos:[.5,47,-.5,0,0]})
  a.emit(gear(B.rubySword))
  const attack=(ws,z,pitch=0,peer=b.p.id)=>{
    ws.emit({t:'attack',peer,seq:1,pos:[.5,47,z,0,pitch]})
    return ws.last('strike').ok
  }
  assert.equal(attack(a,5),false)
  assert.equal(attack(a,1.5,1.5),false)
  assert.equal(attack(a,1.5,0,a.p.id),false)
  const wall=key(0,48,0)
  storeBlock(sql,wall,B.stone)
  assert.equal(attack(a,1.5),false)
  storeBlock(sql,wall,B.air)
  assert.equal(attack(a,1.5),true)
  assert.ok(b.last('player-hit').damage<4&&b.last('player-hit').damage>=1)
  assert.equal(attack(a,1.5),false)
  assert.equal(attack(c,1.5),false)
  b.p.lastHit=0
  assert.equal(attack(c,1.5),true)
  assert.equal(b.last('player-hit').damage,1)
})
test('creative requires mutual opt-in and does not accept client-provided damage or another session of the same account',t=>{
  const {add}=fixture(t,FLAT_WORLD),a=add('a'),b=add('b'),dup=add('a')
  a.emit(enable)
  b.emit({t:'move',pos:[.5,5,.5,0,0]})
  const attack=(peer=b)=>{
    a.emit({t:'attack',peer:peer.p.id,power:999,held:B.rubySword,seq:3,pos:[.5,5,2.5,0,0]})
    return a.last('strike').ok
  }
  assert.equal(attack(),false)
  dup.emit(enable)
  dup.emit({t:'move',pos:[.5,5,.5,0,0]})
  assert.equal(attack(dup),false)
  b.emit(enable)
  assert.equal(attack(),true)
  assert.equal(b.last('player-hit').damage,1)
  b.emit({t:'pvp',enabled:false})
  b.p.lastHit=a.p.attack=0
  assert.equal(attack(),false)
})
