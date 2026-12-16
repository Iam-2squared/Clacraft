import test from 'node:test'
import assert from 'node:assert/strict'
import { B } from '../src/rules.js'
import { SLOT_COUNT, stackLimit, restoreSlots, stockTotals, stockBelt, addStock, takeStock, moveStock, quickStock, pullOverflow } from '../src/item-slots.js'
import { read, saveGame } from '../src/storage.js'

test('legacy hotbar, selected slot and totals migrate without leaking counts',()=>{
  const belt=[B.rose,0,B.log,B.rose,0,0,0,0,0]
  const bag={[B.rose]:1,[B.log]:191,[B.pick]:2,[B.charcoal]:12}
  const stock=restoreSlots({bag,belt,slot:3})
  assert.equal(stock.slots.length,36)
  assert.equal(stock.slots[0],null)
  assert.deepEqual(stock.slots[3],{b:B.rose,n:1})
  assert.deepEqual(stock.slots[2],{b:B.log,n:64})
  assert.deepEqual(stockBelt(stock),[0,0,B.log,B.rose,0,0,0,0,0])
  assert.deepEqual(stockTotals(stock),bag)
  assert.equal(stock.slots.filter(s=>s?.b===B.pick).length,2)
  assert.deepEqual(restoreSlots({stock}),stock)
})
test('tap slot moves, splits, merges at the cap, and swaps instead of discarding',()=>{
  const slots=restoreSlots()
  addStock(slots,B.board,75)
  addStock(slots,B.stone,4)
  const totals=stockTotals(slots)
  assert.equal(moveStock(slots,0,9,32),32)
  assert.deepEqual(slots.slots[9],{b:B.board,n:32})
  assert.equal(moveStock(slots,1,9),11)
  assert.deepEqual(slots.slots[9],{b:B.board,n:43})
  assert.equal(moveStock(slots,0,9),21)
  assert.equal(slots.slots[9].n,64)
  assert.equal(slots.slots[0].n,11)
  assert.equal(moveStock(slots,9,2,32),0)
  assert.equal(moveStock(slots,9,2),64)
  assert.deepEqual(slots.slots[9],{b:B.stone,n:4})
  assert.equal(quickStock(slots,9),4)
  assert.deepEqual(stockTotals(slots),totals)
})
test('tool stacks are capped at one and full-inventory pickups survive a reload',()=>{
  assert.equal(stackLimit(B.pick),1)
  assert.equal(stackLimit(B.board),64)
  const stock=restoreSlots()
  assert.equal(addStock(stock,B.pick,SLOT_COUNT),0)
  assert.equal(addStock(stock,B.log,180),180)
  assert.equal(stock.slots.filter(s=>s?.n===1).length,SLOT_COUNT)
  assert.equal(pullOverflow(stock,B.log),0)
  const restored=restoreSlots({stock:JSON.parse(JSON.stringify(stock))})
  assert.equal(stockTotals(restored)[B.log],180)
  assert.ok(takeStock(restored,B.pick,1,0))
  assert.equal(pullOverflow(restored,B.log),64)
  assert.equal(restored.slots[0].n,64)
  assert.equal(restored.overflow[B.log],116)
  assert.equal(stockTotals(restored)[B.log],180)
})
test('consume from the selected stack first, preserve same-item stacks elsewhere',()=>{
  const stock=restoreSlots()
  addStock(stock,B.board,66)
  assert.ok(takeStock(stock,B.board,1,1))
  assert.equal(stock.slots[0].n,64)
  assert.equal(stock.slots[1].n,1)
  assert.equal(takeStock(stock,B.board,66,1),false)
  assert.equal(stockTotals(stock)[B.board],65)
})
test('save writes per-slot stock and legacy mirrors without touching other world state',()=>{
  const cache=new Map()
  globalThis.localStorage={setItem:(k,v)=>cache.set(k,v),getItem:k=>cache.get(k)}
  try{
    const stock=restoreSlots({bag:{[B.log]:65},belt:[B.log]})
    assert.ok(moveStock(stock,9,17))
    const state={id:'S-test',name:'テスト',creative:false,room:true,world:{changes:[]},stock,bag:stockTotals(stock),belt:stockBelt(stock),slot:7,stash:{[B.board]:40},furnace:{foo:123}}
    assert.ok(saveGame(state,{x:1,y:2,z:3}))
    const saved=read('save:S-test')
    assert.deepEqual(restoreSlots(saved),stock)
    assert.equal(saved.slot,7)
    assert.deepEqual(saved.stash,state.stash)
    assert.deepEqual(saved.furnace,state.furnace)
    assert.deepEqual(saved.bag,state.bag)
  }finally{delete globalThis.localStorage}
})
