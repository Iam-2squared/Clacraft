import test from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { B, key, worldSpec, ONE_WORLD, FLAT_WORLD } from '../src/rules.js'
import { feeds, herdAnimals, maturityMs, restMs, pairingMs } from '../src/pasture.js'
import { feedPasture, pastureSnapshot } from '../server/pasture.js'
import { initialize, join, receive } from '../server/room.js'

function farm(code=ONE_WORLD,platform=true){
 const db=new DatabaseSync(':memory:'), sql=(q,...args)=>db.prepare(q).all(...args)
 const opts=worldSpec(code),y=opts.one?47:5,pos=[5.5,y,7.5,0,-.6],i=key(5,y,5)
 const write=(i,b)=>sql('INSERT OR REPLACE INTO changes(i,b) VALUES(?,?)',i,b)
 initialize(sql);write(i,B.trough)
 if(opts.one&&platform)for(let x=4;x<=6;x++)for(let z=4;z<=6;z++)write(key(x,y-1,z),B.board)
 const p={pos}
 const feed=(t,food=B.wheat,member=-1,who=p,revision=pastureSnapshot(sql)[0]?.revision||0)=>
    feedPasture(sql,who,{i,food,member,revision},opts,t)
 return {feed,i,opts,sql,pos,write}
}
test('all three animal families persist, require two different fed adults and respect cooldown, growth, and capacity',()=>{
 for(const code of [ONE_WORLD,FLAT_WORLD])for(const [kind,{food,yield:product}] of Object.entries(feeds)){
  const {feed,sql}=farm(code)
  let t=10000
  const pair=feed(t,food)
  assert.equal(pair.event,'settled')
  assert.equal(pair.pen.kind,kind)
  assert.equal(pair.pen.members.length,2)
  assert.equal(feed(t+=500,food,0).event,'fed')
  assert.equal(feed(t+=500,food,0).error,'already')
  const birth=feed(t+=500,food,1)
  assert.equal(birth.event,'born')
  assert.deepEqual(birth.reward,product)
  assert.equal(birth.pen.members[2].grown,t+maturityMs)
  assert.equal(feed(t+500,food).error,'rest')
  initialize(sql)
  assert.deepEqual(pastureSnapshot(sql),[birth.pen])
  const herd=herdAnimals(birth.pen)
  assert.equal(new Set(herd.map(a=>a.id)).size,3)
  assert.equal(feed(t+restMs+500,food,2).error,'young')
  assert.equal(feed(t+=maturityMs,food,2).event,'fed')
  assert.equal(feed(t+=500,food,0).pen.members.length,4)
  feed(t+=restMs+500,food)
  const full=feed(t+=500,food)
  assert.equal(full.event,'produce')
  assert.equal(full.pen.members.length,4)
 }
})
test('failure never consumes food, expired pairings do not breed and stale taps cannot duplicate a birth',()=>{
 const bare=farm(ONE_WORLD,false)
 assert.deepEqual(bare.feed(10000),{error:'space'})
 const {feed,sql,pos,i,write}=farm()
 assert.deepEqual(feed(10000,B.wheat,-1,{pos:[5,47,77]}),{error:'range'})
 assert.equal(feed(10000,B.stone).error,'invalid')
 feed(10000)
 assert.deepEqual(feed(10500,B.radish),{error:'food'})
 feed(11000)
 const t=11000+pairingMs+1, first=feed(t,B.wheat,1)
 assert.equal(first.event,'fed')
 const rev=first.pen.revision
 assert.equal(feed(t+500,B.wheat,0,{pos},rev).event,'born')
 assert.deepEqual(feed(t+500,B.wheat,0,{pos},rev),{error:'changed'})
 assert.equal(pastureSnapshot(sql)[0].members.length,3)
 write(i,0)
 assert.deepEqual(feed(t+1000),{error:'missing'})
})
test('two online players see the same herd, just one gets the receipt, late join works and removal is broadcast',()=>{
 const {sql,opts,pos,i}=farm(), peers=[]
 function add(name){
   const options={...opts,account:name.repeat(32),kgsName:name}
   const peer={log:[],readyState:1,send(s){this.log.push(JSON.parse(s))},
    serializeAttachment(a){this.p=a},deserializeAttachment(){return this.p},
    emit(m){receive(this,JSON.stringify(m),peers,sql,options)}}
   peers.push(peer)
   join(peer,peers,sql,new URL('https://example.test'),undefined,true,options)
   peer.emit({t:'move',pos})
   return peer
 }
 const a=add('a'),b=add('b'),m={t:'feed',food:B.wheat,i,member:-1,revision:0}
 a.emit(m);b.emit(m)
 assert.equal(a.log.at(-1).consume,B.wheat)
 assert.equal(b.log.at(-1).error,'changed')
 assert.equal(b.log.some(e=>e.consume),false)
 const herd=a.log.find(e=>e.t==='pasture').pen
 assert.deepEqual(b.log.find(e=>e.t==='pasture').pen,herd)
 assert.deepEqual(add('c').log[0].pastures,[herd])
 b.emit({t:'edit',i,b:0,old:B.trough})
 assert.equal(a.log.filter(e=>e.t==='pasture').at(-1).pen,null)
 assert.deepEqual(pastureSnapshot(sql),[])
})
