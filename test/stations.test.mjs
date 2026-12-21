import test from 'node:test'
import assert from 'node:assert/strict'
import {B,key} from '../src/rules.js'
import {burnDeadline,emptyKiln,advanceKiln,reclaimKiln,restoreKilns,restoreFurnace} from '../src/furnace.js'
import {stationMove,quickStation,stationHTML} from '../src/stations.js'
import {emptyChest,restoreChests} from '../src/chest.js'
import {restoreSlots} from '../src/item-slots.js'
import {foodHealing} from '../src/farming.js'

const cell=(b,n=1)=>({b,n})
const addr=(i,bag=false)=>({bag,i})
const t=100000, i=key(1,47,1)
const roundTrip=data=>JSON.parse(JSON.stringify(data))
function loaded(input,n,fuel=B.charcoal,count=1){
  const k=emptyKiln()
  k.slots=[cell(input,n),cell(fuel,count),null]
  advanceKiln(k,t)
  return k
}
test('chest shows 27 cells, backpack, then the actual hotbar. Tap/quick/split moves preserve durability',()=>{
  const html=stationHTML(i,null)
  assert.equal(html.match(/data-chest-slot=/g).length,27)
  assert.equal(html.match(/data-bag-slot=/g).length,36)
  assert.ok(html.indexOf('data-bag-slot="35"')<html.indexOf('data-bag-slot="0"'))
  const bag=restoreSlots().slots,slots=emptyChest()
  bag[1]=cell(B.board,14)
  bag[0]={...cell(B.ironSword),wear:31}
  assert.equal(stationMove(bag,slots,false,addr(1,true),addr(0),7),7)
  assert.equal(quickStation(bag,slots,false,addr(1,true),1),1)
  assert.deepEqual(slots[0],cell(B.board,8))
  assert.deepEqual(bag[1],cell(B.board,6))
  assert.equal(stationMove(bag,slots,false,addr(0,true),addr(2)),1)
  const saved=restoreChests(roundTrip({[i]:{slots}}))[i]
  assert.equal(quickStation(bag,saved.slots,false,addr(2)),1)
  assert.deepEqual(bag[9],{b:B.ironSword,n:1,wear:31})
  assert.equal(saved.slots[2],null)
})
test('two furnaces cook independently across a save and long sleep, capped by available fuel',()=>{
  const a=loaded(B.pork,10),b=loaded(B.sand,2,B.log,2)
  assert.equal(a.slots[1],null)
  assert.deepEqual(b.slots[1],cell(B.log))
  assert.equal(burnDeadline(a),t+80000)
  assert.equal(burnDeadline(b),t+30000)
  assert.equal(a.job.readyAt,t+10000)
  const saved=restoreKilns(roundTrip({[i]:a,[i+1]:b}))
  for(const k of Object.values(saved))advanceKiln(k,t+8000)
  assert.equal(saved[i].slots[2],null)
  assert.deepEqual(saved[i+1].slots[2],cell(B.window))
  for(const k of Object.values(saved))advanceKiln(k,t+200000)
  assert.deepEqual(saved[i].slots,[cell(B.pork,2),null,cell(B.cookedPork,8)])
  assert.deepEqual(saved[i+1].slots,[null,null,cell(B.window,2)])
  assert.equal(advanceKiln(saved[i],t+300000),false)
  assert.equal(saved[i].until,0)
})
test('a furnace does not burn fuel without enough ingredients or space and returns contents on break',()=>{
  const k=loaded(B.wheat,2)
  assert.equal(k.job,null)
  k.slots[0].n=6
  k.slots[2]=cell(B.bread,64)
  advanceKiln(k,t)
  assert.deepEqual(k.slots[1],cell(B.charcoal))
  k.slots[2].n=63
  advanceKiln(k,t)
  assert.deepEqual(reclaimKiln(k,t+100000),[cell(B.wheat,3),cell(B.bread,64)])
  assert.equal(k.job,null)
  assert.deepEqual(reclaimKiln(loaded(B.mutton,2,B.board,2),t+5000),[cell(B.mutton,2),cell(B.board)])
})
test('expired prepaid legacy jobs pay out once and do not consume new contents',()=>{
  const k=emptyKiln()
  k.job={...restoreFurnace({index:0,readyAt:t+5000}),prepaid:true}
  const result=restoreKilns(roundTrip({[i]:k}))[i]
  advanceKiln(result,t+5000)
  advanceKiln(result,t+20000)
  assert.deepEqual(result.slots,[null,null,cell(B.window)])
  assert.equal(result.job,null)
})
test('smelting inputs and fuels are typed, output is take-only, all three cooked meats heal more',()=>{
  const bag=restoreSlots().slots, k=emptyKiln()
  bag[0]=cell(B.pork)
  assert.equal(stationMove(bag,k.slots,true,addr(0,true),addr(1)),0)
  assert.equal(stationMove(bag,k.slots,true,addr(0,true),addr(2)),0)
  assert.equal(quickStation(bag,k.slots,true,addr(0,true)),1)
  assert.deepEqual(k.slots[0],cell(B.pork))
  for(const [raw,cooked] of [[B.pork,B.cookedPork],[B.rabbitMeat,B.cookedRabbit],[B.mutton,B.cookedMutton]]){
    const station=loaded(raw,1)
    advanceKiln(station,t+10000)
    assert.deepEqual(station.slots[2],cell(cooked))
    assert.ok(foodHealing(cooked)>foodHealing(raw)&&foodHealing(raw)>0)
  }
})
