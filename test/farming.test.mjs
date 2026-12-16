import test from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { B, FLAT_WORLD, ONE_WORLD, key, worldSpec, quickItem, storableItem, handRecipes } from '../src/rules.js'
import { cropAirCell, cropBlock, cropForSeed, eatFood, growthRemaining } from '../src/farming.js'
import { furnaceBatch, furnaceOutput, smelting } from '../src/furnace.js'
import { farmAction, farmSnapshot } from '../server/farming.js'
import { initialize, join, receive } from '../server/room.js'

const a='a'.repeat(32), b='b'.repeat(32)
const flat={...worldSpec(FLAT_WORLD)}
const one={...worldSpec(ONE_WORLD)}
function room() {
  const db=new DatabaseSync(':memory:'), sql=(q,...args)=>db.prepare(q).all(...args)
  initialize(sql)
  return {db,sql}
}
function player(account,x,y,z) {return {account,pos:[x,y,z,0,0]}}
const plant=(i,seed)=>({t:'farm',action:'plant',i,seed})
const harvest=i=>({t:'farm',action:'harvest',i})

test('One Block dirt can be tilled, but void and protected core or landing tiles cannot', () => {
  const {db,sql}=room()
  const i=key(2,46,2), p=player(a,2.5,47,1.5)
  assert.equal(farmAction(sql,p,plant(i,B.wheatSeed),one,1000).error,'soil')
  assert.equal(farmAction(sql,p,plant(key(0,46,0),B.wheatSeed),one,1000).error,'reserved')
  sql('INSERT INTO changes(i,b) VALUES(?,?)',i,B.soil)
  sql('INSERT INTO changes(i,b) VALUES(?,?)',cropAirCell(i),B.board)
  assert.equal(farmAction(sql,p,plant(i,B.wheatSeed),one,1000).error,'soil')
  sql('DELETE FROM changes WHERE i=?',cropAirCell(i))
  const planted=farmAction(sql,p,plant(i,B.wheatSeed),one,1000)
  assert.equal(planted.consume,B.wheatSeed)
  assert.equal(farmSnapshot(sql)[0].i,i)
  assert.equal(sql('SELECT b FROM changes WHERE i=?',i)[0].b,B.farmland)
  db.close()
})

test('server deadline persists through reinitialization; only owner receives a single harvest', () => {
  const {db,sql}=room(), i=key(3,4,2)
  const p=player(a,3.5,5,3.5), visitor=player(b,3.5,5,3.5)
  const planted=farmAction(sql,p,plant(i,B.radishSeed),flat,10_000)
  const readyAt=10_000+cropForSeed(B.radishSeed).growMs
  assert.deepEqual(planted.row,{i,seed:B.radishSeed,readyAt})
  assert.equal(cropBlock(planted.row,readyAt-1),B.radishShoot)
  assert.equal(cropBlock(planted.row,readyAt),B.radishCrop)
  assert.equal(growthRemaining(planted.row,readyAt-1100),2)
  assert.equal(farmAction(sql,p,harvest(i),flat,readyAt-1).error,'growing')
  assert.equal(farmAction(sql,visitor,harvest(i),flat,readyAt+1).error,'owner')
  initialize(sql)
  assert.deepEqual(farmSnapshot(sql),[{i,seed:B.radishSeed,readyAt}])
  assert.deepEqual(farmAction(sql,p,harvest(i),flat,readyAt+1).reward,[[B.radish,2],[B.radishSeed,2]])
  assert.equal(farmAction(sql,p,harvest(i),flat,readyAt+230).error,'empty')
  assert.equal(sql('SELECT b FROM changes WHERE i=?',i)[0].b,B.farmland)
  db.close()
})

test('two room clients see the same crop and harvest, but never each other’s seed costs, rewards, or account keys', () => {
  const {db,sql}=room(), peers=new Set(), i=key(1,4,-3)
  function add(account){
    const options={...flat,account}
    const ws={readyState:1,log:[],send(raw){this.log.push(JSON.parse(raw))},serializeAttachment(p){this.p=p},deserializeAttachment(){return this.p}, close(){this.closed=true}}
    join(ws,peers,sql,new URL('https://test/'),undefined,true,options)
    peers.add(ws)
    const emit=m=>receive(ws,JSON.stringify(m),peers,sql,options)
    emit({t:'move',pos:[1.5,5,-2.5,0,0]})
    return {ws,emit}
  }
  const owner=add(a), other=add(b)
  owner.emit(plant(i,B.wheatSeed))
  const planted=owner.ws.log.at(-1)
  assert.equal(planted.consume,B.wheatSeed)
  assert.deepEqual(other.ws.log.at(-1),{t:'farm',i,row:planted.row})
  other.emit({t:'edit',i,b:B.air,old:B.farmland})
  assert.deepEqual(other.ws.log.at(-1),{t:'farm-deny',i,error:'occupied'})
  const returning=add(a)
  assert.deepEqual(returning.ws.log[0].farms,[planted.row])
  sql('UPDATE farms SET ready_at=? WHERE i=?',Date.now()-1,i)
  returning.emit(harvest(i))
  assert.deepEqual(returning.ws.log.at(-1).reward,[[B.wheat,3],[B.wheatSeed,2]])
  assert.deepEqual(other.ws.log.at(-1),{t:'farm',i,row:null})
  assert.equal(JSON.stringify(other.ws.log).includes(a),false)
  db.close()
})

test('seeds are hand-craftable and equippable; both foods cook and heal without overfill', () => {
  for(const id of [B.wheatSeed,B.radishSeed]) {
    assert.ok(handRecipes.some(r=>r[0]===id))
    assert.ok(quickItem(id)&&storableItem(id))
  }
  assert.ok(storableItem(B.wheat))
  const bread=smelting.findIndex(x=>x.output===B.bread), roasted=smelting.findIndex(x=>x.output===B.roastRadish)
  assert.equal(furnaceBatch({[B.wheat]:2,[B.board]:1},bread,B.board,null,50_000),null)
  const cooked=furnaceBatch({[B.wheat]:3,[B.board]:1},bread,B.board,null,50_000)
  assert.deepEqual(cooked.charges,[[B.wheat,3],[B.board,1]])
  assert.equal(furnaceOutput(cooked.job,58_000),B.bread)
  assert.deepEqual(furnaceBatch({[B.radish]:1,[B.board]:1},roasted,B.board,null,50_000).charges,[[B.radish,1],[B.board,1]])
  assert.equal(eatFood(B.radish,6,1),8)
  assert.equal(eatFood(B.bread,6,1),10)
  assert.equal(eatFood(B.roastRadish,2,1),6)
  assert.equal(eatFood(B.bread,10,1),null)
  assert.equal(eatFood(B.bread,1,0),null)
})
