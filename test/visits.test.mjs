import test from 'node:test'
import assert from 'node:assert/strict'
import { visitFor,quotaError } from '../server/visits.js'
import { join,receive } from '../server/room.js'
import { worldSpec,ONE_WORLD,FLAT_WORLD,B,key } from '../src/rules.js'

test('visits expire at the cutoff and are never an alternative save',()=>{
 const data={until:123,worlds:{[ONE_WORLD]:{epoch:12}}}
 assert.deepEqual(visitFor(ONE_WORLD,122,data),{epoch:12})
 assert.equal(visitFor(FLAT_WORLD,100,data),null)
 assert.equal(visitFor(ONE_WORLD,123,data),null)
 assert.equal(visitFor(ONE_WORLD,1,null),null)
 assert.ok(quotaError(Error('Exceeded allowed rows read in Durable Objects free tier.')))
 assert.ok(!quotaError(Error('network')))
})
test('two visitors share terrain, movement and chat without any SQL reads or writes; all mutations are forbidden',()=>{
 for(const code of [ONE_WORLD,FLAT_WORLD]){
   const visit={changes:[[key(5,4,4),B.bed]],epoch:Date.now(),farms:[],onePlots:[{i:key(0,46,0),pad:key(0,46,1),b:B.stone}]}
   const opts={...worldSpec(code),visit,visitUntil:Date.now()+8000,kgsName:'テスト',account:'a'.repeat(32)}
   const peers=[],sql=()=>assert.fail('visit touched database')
   function add(){
     const p={readyState:1,log:[],send(s){this.log.push(JSON.parse(s))},close(c){this.closed=c},
      serializeAttachment(state){this.p=state},deserializeAttachment(){return this.p},
      emit(m){receive(this,JSON.stringify(m),peers,sql,opts)}}
     peers.push(p)
     join(p,peers,sql,new URL('https://test/'),Date.now()+10000,true,opts)
     return p
   }
   const a=add(),b=add()
   assert.deepEqual(a.log[0].changes,visit.changes)
   assert.equal(b.log[0].visitUntil,opts.visitUntil)
   a.emit({t:'move',pos:[0,47,1,0,-1]})
   assert.deepEqual(b.log.at(-1).pos,[0,47,1,0,-1])
   for(const t of ['edit','feed','farm','attack'])a.emit({t,i:key(0,46,0),b:0,old:3})
   assert.equal(b.log.at(-1).t,'move')
   a.emit({t:'chat',text:'こんにちは'})
   assert.equal(b.log.at(-1).text,'こんにちは')
   a.p.visitUntil=100
   a.emit({t:'ping'})
   assert.equal(a.closed,4012)
 }
})
