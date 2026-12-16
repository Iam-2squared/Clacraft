import test from 'node:test'
import assert from 'node:assert/strict'
import { B,recipes,names,key,isBed,H } from '../src/rules.js'
import { World } from '../src/world.js'
import { bedSpawn } from '../src/bed.js'
import { blocked,createPlayer,step } from '../src/player.js'
import { ONE_VOID } from '../src/one-block.js'
import { isPartial } from '../src/block-shapes.js'
import { eatFood } from '../src/farming.js'
import { recipeDiagram,gridRecipes } from '../src/craft-grid.js'
import { smelting,furnaceBatch,furnaceOutput } from '../src/furnace.js'
import { read,saveGame } from '../src/storage.js'

test('a safe bed supports respawn, never inside a ceiling, water, void or a removed block',()=>{
 const w=new World(33,false,true)
 const i=key(4,47,4)
 for(const b of [B.bed,B.mintBed,B.blueBed,B.plumBed]){
  assert.ok(isBed(b)&&isPartial(b))
  w.edit(i,b)
  const spawn=bedSpawn(w,i)
  assert.ok(spawn)
  const p=createPlayer(w,spawn)
  assert.equal(p.y,47.501)
  assert.equal(blocked(w,p.x,p.y,p.z),false)
  assert.equal(blocked(w,p.x,p.y-.01,p.z),true)
  for(let t=0;t<100;t++)step(w,p,{s:0,f:0},.01,false,false)
  assert.ok(p.y>=47.5&&p.y<47.51)
  for(const obstacle of [B.stone,B.water]){
    w.edit(key(4,49,4),obstacle)
    assert.equal(bedSpawn(w,i),null)
    w.edit(key(4,49,4),0)
  }
  w.edit(i,0)
  assert.equal(bedSpawn(w,i),null)
 }
 for(const y of [ONE_VOID,1,H-1]){
   w.edit(key(4,y,4),B.bed)
   assert.equal(bedSpawn(w,key(4,y,4)),null)
 }
 assert.equal(bedSpawn(w,NaN),null)
})
test('bed preference stays on the member save and can be cleared without touching other saves',()=>{
 const old=globalThis.localStorage,store=new Map()
 globalThis.localStorage={getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v)}
 try{
  const g={id:'SONE2222:alpha',room:true,bed:1234}
  assert.ok(saveGame(g,{}))
  assert.equal(read('save:'+g.id).bed,1234)
  assert.equal(read('save:SONE2222:beta'),null)
  g.bed=null
  assert.ok(saveGame(g,{}))
  assert.equal(read('save:'+g.id).bed,undefined)
 }finally{globalThis.localStorage=old}
})
test('homestead recipes can be assembled exactly as shown and original furnace indices stay valid',()=>{
 for(const recipe of recipes.filter(([id])=>id>=237||id===B.berry||id===B.wheat)){
  const diagram=recipeDiagram(recipe,3)
  assert.ok(gridRecipes(diagram.cells,3,recipes).some(m=>m.recipe===recipe),names[recipe[0]])
 }
 assert.equal(smelting[14].output,B.bread)
 assert.equal(smelting[16].output,B.iron)
 for(const [input,quantity,dish] of [[B.berry,2,B.jam],[B.flour,1,B.crisp],[B.pieMix,1,B.pie],[B.broth,1,B.soup]]){
  const idx=smelting.findIndex(r=>r.input===input)
  const batch=furnaceBatch({[input]:quantity,[B.charcoal]:1},idx,B.charcoal,null,99999)
  assert.deepEqual(batch.charges,[[input,quantity],[B.charcoal,1]])
  assert.equal(furnaceOutput(batch.job,batch.job.readyAt),dish)
  assert.ok(eatFood(dish,1,1)>1)
  assert.equal(eatFood(dish,10,1),null)
 }
 assert.equal(eatFood(B.pieMix,2,1),null)
 assert.equal(eatFood(B.sunRoll,1,1),10)
})
