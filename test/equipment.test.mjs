import test from 'node:test'
import assert from 'node:assert/strict'
import {B,recipes,placeable,storableItem,names} from '../src/rules.js'
import {spec,life,wearOne,toggleArmor,appearance,miningTool,absorb} from '../src/equipment.js'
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
test('one armor piece per body part, damage, correct auto tool and manual selection',()=>{
 const ids=[B.ironPick,B.pick,B.woodAxe,B.starSpade,B.ironBody,B.jadeBody,B.ironFeet,B.starSword]
 const s=restoreSlots({belt:ids,bag:Object.fromEntries(ids.map(id=>[id,1]))})
 assert.equal(miningTool(s,7,B.stone).b,B.ironPick)
 assert.equal(miningTool(s,1,B.stone).b,B.pick)
 assert.equal(miningTool(s,7,B.log).i,2)
 assert.equal(miningTool(s,7,B.soil).i,3)
 assert.equal(miningTool(s,7,B.leaf).i,7)
 for(const i of [4,5,6])toggleArmor(s,i)
 assert.deepEqual(appearance(s,null,B.starSword),[0,B.jadeBody,0,B.ironFeet,B.starSword])
 assert.ok(absorb(s,7).saved>0)
 assert.equal(s.slots[4].wear,undefined)
 assert.equal(s.slots[5].wear,1)
 assert.equal(restoreSlots({stock:s}).slots[5].worn,true)
})
