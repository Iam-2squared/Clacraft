import test from 'node:test'
import assert from 'node:assert/strict'
import { B, key, names, palette, recipes } from '../src/rules.js'
import { saveGame,read } from '../src/storage.js'
import { chestExtract,chestPut,emptyChest,chestDistance,markRecovered,reconcileChests,restoreChests } from '../src/chest.js'

test('the chest is a real craftable, placeable block distinct from the global wooden box',()=>{
  assert.equal(B.chest,110)
  assert.equal(names[B.chest],'チェスト')
  assert.ok(palette.includes(B.chest))
  assert.notEqual(B.chest,B.crate)
  assert.deepEqual(recipes.find(([id])=>id===B.chest),[110,1,[[B.board,8]]])
})

test('27 independent slots enforce stack caps, spills stay with the original inventory',()=>{
  const slots=emptyChest()
  assert.equal(slots.length,27)
  assert.equal(chestPut(slots,0,B.board,70),64)
  assert.equal(chestPut(slots,0,B.board,6),0)
  assert.equal(chestPut(slots,1,B.board,6),6)
  assert.equal(chestPut(slots,1,B.log,64),0)
  assert.equal(chestPut(slots,2,B.pick,4),1)
  assert.equal(chestPut(slots,3,B.log,70,()=>16),16)
  assert.equal(chestPut(slots,27,B.log,2),0)
  assert.equal(chestPut(slots,4,B.base,2),0)
  assert.deepEqual(chestExtract(slots,0,7),{b:B.board,n:7})
  assert.deepEqual(chestExtract(slots,1,64),{b:B.board,n:6})
  assert.equal(slots[1],null)
  assert.deepEqual(chestExtract(slots,2,64),{b:B.pick,n:1})
})

test('chests remain separate across coordinates and accounts; destruction preserves recovery',()=>{
  const a=key(0,12,0),b=key(2,12,0)
  const data=new Map()
  globalThis.localStorage={setItem:(k,v)=>data.set(k,v),getItem:k=>data.get(k)}
  const world={changes:new Map()}
  const alice={[a]:{slots:emptyChest(),recover:false},[b]:{slots:emptyChest(),recover:false}}
  chestPut(alice[a].slots,2,B.log,54)
  chestPut(alice[b].slots,2,B.stone,35)
  saveGame({id:'same-world:alice',room:true,world,bag:{700:1},chests:alice},{x:0})
  saveGame({id:'same-world:bob',room:true,world,bag:{},chests:{}},{x:0})
  const loaded=restoreChests(read('save:same-world:alice').chests)
  assert.deepEqual(loaded[a].slots[2],{b:B.log,n:54})
  assert.deepEqual(loaded[b].slots[2],{b:B.stone,n:35})
  assert.deepEqual(read('save:same-world:bob').chests,{})
  assert.equal(chestDistance({x:0,y:12,z:0},a)<7.2,true)
  assert.equal(chestDistance({x:0,y:21,z:0},a)<7.2,false)
  reconcileChests(loaded,i=>i===b)
  assert.equal(loaded[a].recover,true)
  assert.equal(loaded[b].recover,false)
  markRecovered(loaded,b)
  assert.deepEqual(chestExtract(loaded[b].slots,2,64),{b:B.stone,n:35})
  assert.deepEqual(chestExtract(loaded[a].slots,2,64),{b:B.log,n:54})
  delete globalThis.localStorage
})
