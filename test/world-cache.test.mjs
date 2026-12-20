import test from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { initialize,join,receive,snapshot } from '../server/room.js'
import { blockAt,canAdd,enableWorldCache,storeBlock,checkpoint } from '../server/world-cache.js'
import { farmAction,occupiedFarmCell } from '../server/farming.js'
import { B,key,worldSpec,FLAT_WORLD } from '../src/rules.js'

function fixture(){
 const db=new DatabaseSync(':memory:'),calls=[]
 function connect(){
   const sql=(q,...params)=>{
     const rows=db.prepare(q).all(...params)
     calls.push([q,rows.length])
     return rows
   }
   initialize(sql);enableWorldCache(sql)
   return sql
 }
 return {db,calls,connect}
}
test('repeated joins, new blocks and farming share one terrain read per active object',()=>{
 const {db,connect,calls}=fixture()
 const sql=connect()
 db.exec('WITH RECURSIVE seq(n) AS (VALUES(1) UNION ALL SELECT n+1 FROM seq WHERE n<7991) INSERT INTO changes SELECT 500000+n, 8 FROM seq')
 const spec=worldSpec(FLAT_WORLD)
 const peers=[]
 for(let n=0;n<6;n++){
   const ws={readyState:1,send(){},serializeAttachment(a){this.p=a},deserializeAttachment(){return this.p}}
   peers.push(ws)
   join(ws,peers,sql,new URL('https://test/'),Date.now()+50000,true,{...spec,account:'a'.repeat(32)})
 }
 const p=peers[0]
 for(let i=0;i<1000;i++){
   const x=i%50,z=i/50|0
   p.p.pos=[x+.5,5,z+.5,0,0];p.p.edit=0;p.p.budget=40
   receive(p,JSON.stringify({t:'edit',i:key(x,5,z),b:B.stone,old:0}),peers,sql,spec)
 }
 assert.equal(snapshot(sql).length,8991)
 const plant=key(65,4,55)
 p.p.pos=[65.5,5,55.5,0,0]
 assert.ok(farmAction(sql,p.p,{action:'plant',seed:B.wheatSeed,i:plant},spec,100000).row)
 assert.ok(occupiedFarmCell(sql,plant))
 assert.equal(blockAt(sql,plant),B.farmland)
 assert.ok(farmAction(sql,p.p,{action:'harvest',i:plant},spec,150000).reward)
 assert.ok(!occupiedFarmCell(sql,plant))
 assert.equal(calls.filter(([q])=>q.includes('FROM changes')).length,1)
 assert.equal(calls.filter(([q])=>q.includes('COUNT(')).length,0)
 assert.equal(checkpoint(sql),true)
 assert.equal(checkpoint(sql),false)
 calls.length=0
 const cold=connect()
 assert.equal(snapshot(cold).length,8992)
 assert.equal(calls.filter(([q])=>q.includes('FROM changes')).length,0)
 assert.equal(calls.filter(([q])=>q.startsWith('SELECT n,cells FROM terrain_copy')).length,1)
 assert.equal(blockAt(cold,plant),B.farmland)
 db.close()
})
test('packed copies preserve air and high IDs and are invalidated by ordinary SQL and older releases',()=>{
 const {db,connect}=fixture()
 let sql=connect()
 const a=key(-100,79,110),b=key(0,4,0)
 storeBlock(sql,a,B.mintBed);storeBlock(sql,b,0)
 assert.deepEqual(new Map(snapshot(sql)),new Map([[a,B.mintBed],[b,0]]))
 assert.ok(checkpoint(sql))
 sql=connect()
 assert.equal(blockAt(sql,a),B.mintBed)
 assert.equal(blockAt(sql,b),0)
 db.prepare('UPDATE changes SET b=3 WHERE i=?').run(a)
 sql=connect()
 assert.equal(blockAt(sql,a),3)
 checkpoint(sql)
 db.prepare('DELETE FROM changes WHERE i=?').run(a)
 sql=connect()
 assert.equal(blockAt(sql,a),undefined)
 checkpoint(sql)
 db.prepare('INSERT INTO changes VALUES(?,?)').run(a,10)
 assert.equal(blockAt(connect(),a),10)
 db.close()
})
test('a full world permits edits to existing cells but never allocates cell 60001',()=>{
 const {db,connect}=fixture()
 const sql=connect()
 db.exec('WITH RECURSIVE seq(n) AS (VALUES(1) UNION ALL SELECT n+1 FROM seq WHERE n<60000) INSERT INTO changes SELECT 500000+n,0 FROM seq')
 assert.equal(canAdd(sql,500001),true)
 assert.equal(canAdd(sql,600001),false)
 db.close()
})
