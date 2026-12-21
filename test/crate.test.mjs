import test from 'node:test'
import assert from 'node:assert/strict'
import { B } from '../src/rules.js'
import { crateMove, restoreCrate, restorePersonalBox } from '../src/crate.js'
import { stationHTML, stationMove, quickStation } from '../src/stations.js'
import { restoreSlots } from '../src/item-slots.js'
import { saveGame, read } from '../src/storage.js'
test('a legacy crate has bounded stacks and avoids moving more than the bag contains', () => {
  const bag={[B.log]:99,[B.pick]:1}, stash={[B.log]:62}
  assert.equal(crateMove(bag,stash,B.log,'store',true),2)
  assert.equal(crateMove(bag,stash,B.log,'store',false),1)
  assert.equal(crateMove(bag,stash,B.log,'take',true),62)
  assert.equal(crateMove(bag,stash,B.pick,'store',true),0)
  const full=Object.fromEntries([1,2,3,4,5,6,8,9,10,11,12,13].map(i=>[i,1]))
  assert.equal(crateMove(bag,full,B.window,'store',true),0)
  assert.equal(crateMove({[B.crate]:2},full,B.crate,'store',true),0)
})
test('crate restore ignores old missing data, invalid items and counts',()=>{
  assert.deepEqual(restoreCrate(undefined),{})
  assert.deepEqual(restoreCrate({[B.log]:128,[B.pick]:1,[B.charcoal]:-2,999:2}),{[B.log]:64})
})

test('all twelve legacy contents migrate once into a private 27-slot box',()=>{
  const legacy=Object.fromEntries([1,2,3,4,5,6,8,9,10,11,B.crate,B.charcoal].map((b,i)=>[b,64-i]))
  const box=restorePersonalBox(legacy)
  assert.equal(box.slots.length,27)
  assert.equal(box.slots.filter(Boolean).length,12)
  assert.deepEqual(Object.fromEntries(box.slots.filter(Boolean).map(c=>[c.b,c.n])),legacy)
  assert.deepEqual(restorePersonalBox(JSON.parse(JSON.stringify(box))),box)
  assert.ok(restorePersonalBox(null).slots.every(s=>s===null))
})

test('box and recovery have the same 9 by 3 layout, backpack and separate hotbar',()=>{
  for(const [kind,zone] of [['crate','crate'],['chestRecovery','chest']]){
    const html=stationHTML(123,null,kind)
    assert.equal(html.split('data-'+zone+'-slot=').length-1,27)
    assert.equal(html.split('data-bag-slot=').length-1,36)
    assert.ok(html.indexOf('data-bag-slot="35"')<html.indexOf('data-bag-slot="0"'))
    assert.ok(html.includes('aria-label="閉じる"'))
    assert.ok(!html.includes('crate-columns'))
    assert.equal(html.includes('id="quickItems"'),kind==='crate')
    assert.equal(html.includes('id="takeMode"'),kind==='chestRecovery')
  }
})

test('a save retains holes, stack splits and worn items in the last box cell without sharing with another player',t=>{
  const db=new Map()
  globalThis.localStorage={setItem:(k,v)=>db.set(k,v),getItem:k=>db.get(k)}
  t.after(()=>{delete globalThis.localStorage})
  const stash=restorePersonalBox({[B.stone]:63}), stock=restoreSlots()
  stock.slots[0]={b:B.ironSword,n:1,wear:19}
  stock.slots[1]={b:B.stone,n:7}
  stock.slots[2]={b:B.pork,n:8}
  const bag=i=>({bag:true,i}), box=i=>({bag:false,i})
  assert.equal(stationMove(stock.slots,stash.slots,false,bag(0),box(26)),1)
  assert.equal(quickStation(stock.slots,stash.slots,false,bag(1),3),3)
  assert.equal(stationMove(stock.slots,stash.slots,false,bag(2),box(12),4),4)
  assert.equal(stock.slots[1].n,4)
  assert.deepEqual(stash.slots[0],{b:B.stone,n:64})
  assert.deepEqual(stash.slots[1],{b:B.stone,n:2})
  assert.equal(saveGame({id:'one:a',room:true,stock,stash,chests:{}},{}),true)
  assert.equal(saveGame({id:'one:b',room:true,stash:restorePersonalBox()},{}),true)
  const loaded=restorePersonalBox(read('save:one:a').stash)
  assert.equal(loaded.slots[11],null)
  assert.deepEqual(loaded.slots[12],{b:B.pork,n:4})
  assert.equal(loaded.slots[26].wear,19)
  assert.deepEqual(read('save:one:a').chests,{})
  assert.ok(restorePersonalBox(read('save:one:b').stash).slots.every(c=>c===null))
  assert.equal(quickStation(stock.slots,loaded.slots,false,box(26)),1)
  assert.deepEqual(stock.slots[9],{b:B.ironSword,n:1,wear:19})
})
