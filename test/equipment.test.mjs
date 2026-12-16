import test from 'node:test'
import assert from 'node:assert/strict'
import {B,recipes,placeable,storableItem,names} from '../src/rules.js'
import {spec,life,wearOne,equipArmor,removeArmor,appearance,miningTool,absorb} from '../src/equipment.js'
import {restoreSlots,quickStock,moveStock,stackLimit,stockTotals} from '../src/item-slots.js'
import {emptyChest,restoreChests,chestPut,chestExtract} from '../src/chest.js'
import {gearSpecs, mineralBonus, additions} from '../src/expansion.js'
import {recipeDiagram,gridRecipes} from '../src/craft-grid.js'
test('append-only IDs, one-per-slot equipment and exact preview/debit match',()=>{
 assert.equal(B.chest,110)
 assert.equal(B.wheat,89)
 assert.ok(additions.length>=109)
 assert.equal(new Set(additions.map(([id])=>id)).size,additions.length)
 for(const [id] of additions){
  assert.ok(id>=128&&id<=255&&names[id]&&storableItem(id))
  if(gearSpecs[id])assert.equal(stackLimit(id),1)
 }
 for(const id of Object.keys(gearSpecs).map(Number)){
  assert.equal(placeable(id),false)
  const recipe=recipes.find(([b])=>b===id)
  const {cells}=recipeDiagram(recipe,3)
  const match=gridRecipes(cells,3,recipes).find(m=>m.recipe===recipe)
  assert.ok(match,names[id])
  assert.equal(match.debit.reduce((a,b)=>a+b),recipe[2].reduce((n,[,k])=>n+k,0))
 }
 assert.deepEqual([0,23,24,36,49,66].map(mineralBonus),[0,0,B.ironOre,B.sunOre,0,B.jadeOre])
})
test('damage follows the physical item through moves, quick move, local chest, and reload',()=>{
 const id=B.ironPick, s=restoreSlots({bag:{[id]:2},belt:[id]})
 wearOne(s,0);wearOne(s,0)
 assert.ok(quickStock(s,0))
 const i=s.slots.findIndex(a=>a?.wear)
 assert.equal(s.slots[i].wear,2)
 assert.equal(moveStock(s,i,1),1)
 assert.equal(life(restoreSlots({stock:s}).slots[1]),spec(id).max-2)
 const c=emptyChest()
 assert.equal(chestPut(c,0,id,1,stackLimit,s.slots[1]),1)
 const restored=restoreChests({55000:{slots:c}})
 assert.deepEqual(chestExtract(restored[55000].slots,0,1),{b:id,n:1,wear:2})
 s.slots[1].wear=spec(id).max-1
 assert.equal(wearOne(s,1),id)
 assert.equal(stockTotals(s)[id],1)
})
const loadout = ids => restoreSlots({belt:ids,bag:Object.fromEntries(ids.map(id=>[id,1]))})
test('only the selected matching hand tool speeds up work or takes wear',()=>{
 const s=loadout([B.ironPick,B.pick,B.woodAxe,B.starSpade,B.starSword,B.jadeHead,B.soil])
 for(const [block,hand] of [[B.stone,0],[B.stone,1],[B.log,2],[B.soil,3],[B.leaf,4]]){
   assert.equal(miningTool(s,hand,block).i,hand)
   for(const other of [5,6,7,8,9,-1])assert.equal(miningTool(s,other,block),null)
 }
 assert.equal(miningTool(s,1,B.stone).b,B.pick)
 assert.equal(miningTool(s,4,B.stone),null)
 assert.equal(miningTool(s,0,B.log),null)
 quickStock(s,0)
 assert.equal(miningTool(s,0,B.stone),null)
 assert.equal(miningTool(s,9,B.stone),null)
})
test('armor slot swaps, damage, offhand, breakage and full bags conserve pieces',()=>{
 const s=loadout([B.ironBody,B.jadeBody,B.ironFeet,B.starGuard])
 assert.equal(equipArmor(s,0,2),false)
 assert.equal(equipArmor(s,0,1),true)
 assert.equal(s.slots[0],null)
 assert.equal(equipArmor(s,1,1),true)
 assert.equal(s.slots[1].b,B.ironBody)
 assert.ok(equipArmor(s,2,3)&&equipArmor(s,3,4))
 assert.deepEqual(appearance(s,null,B.starSword),[0,B.jadeBody,0,B.ironFeet,B.starGuard,B.starSword])
 assert.ok(absorb(s,7).saved>0)
 assert.equal(s.slots[1].wear,undefined)
 assert.equal(s.armor[1].wear,1)
 assert.deepEqual(restoreSlots({stock:s}),s)
 assert.equal(removeArmor(s,1),true)
 assert.deepEqual(s.slots[9],{b:B.jadeBody,n:1,wear:1})
 s.armor[3].wear=spec(B.ironFeet).max-1
 assert.deepEqual(absorb(s,3).broken,[B.ironFeet])
 assert.equal(s.armor[3],null)
 assert.equal(equipArmor(s,9,1),true)
 for(let i=0;i<s.slots.length;i++)s.slots[i]??={b:B.board,n:64}
 const prev=structuredClone(s)
 assert.equal(removeArmor(s,1),false)
 assert.deepEqual(s,prev)
 assert.equal(equipArmor(s,1,1),true)
 assert.equal(s.slots[1].wear,1)
})
test('v1.0.15 worn flags migrate once without deleting other sets or resetting wear',()=>{
 const slots=[{b:B.ironHead,n:1,worn:true,wear:19},{b:B.jadeHead,n:1,worn:true,wear:4},{b:B.log,n:28}]
 const s=restoreSlots({stock:{version:1,slots}})
 assert.deepEqual(s.armor[0],{b:B.ironHead,n:1,wear:19})
 assert.equal(s.slots[0],null)
 assert.deepEqual(s.slots[1],{b:B.jadeHead,n:1,wear:4})
 assert.deepEqual(s.slots[2],slots[2])
 assert.deepEqual(restoreSlots({stock:s}),s)
})
