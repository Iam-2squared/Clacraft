import { kilnExtras } from './expansion.js'
import { B, H, W } from './rules.js'

// A kiln batch belongs to the existing per-account/per-world inventory.
// The physical station is shared; other players cannot claim this batch.
export const smelting = [
  { input: B.sand, output: B.window, seconds: 8 },
  { input: B.soil, output: B.terracotta, seconds: 9 },
  { input: B.copper, output: B.copperTile, seconds: 11 },
  { input: B.stone, output: B.basalt, seconds: 9 },
  { input: B.log, output: B.charcoal, seconds: 7 },
  // The first five indices are part of persisted furnace jobs.
  { input: B.basalt, output: B.slate, seconds: 8 },
  { input: B.brick, output: B.clinker, seconds: 10 },
  { input: B.white, output: B.chalkTile, seconds: 9 },
  { input: B.terracotta, output: B.inkTile, seconds: 11 },
  { input: B.board, output: B.darkBoard, seconds: 6 },
  { input: B.sandBrick, output: B.carvedSand, seconds: 10 },
  { input: B.hedge, output: B.charcoal, seconds: 7 },
  { input: B.copperPlate, output: B.riveted, seconds: 9 },
  { input: B.sandstone, output: B.white, seconds: 8 },
  { input: B.wheat, amount: 3, output: B.bread, seconds: 8 },
  { input: B.radish, output: B.roastRadish, seconds: 5 },
  ...kilnExtras,
  {input:B.pork,output:B.cookedPork,seconds:10},
  {input:B.mutton,output:B.cookedMutton,seconds:10},
  {input:B.rabbitMeat,output:B.cookedRabbit,seconds:10}
]
export const fuels = [[B.board, 1], [B.log, 1], [B.charcoal, 1], [B.darkBoard, 1], [B.whiteBoard, 1]]

export function restoreFurnace(value) {
  if (!value || !Number.isInteger(value.index) || !smelting[value.index] ||
      !Number.isSafeInteger(value.readyAt) || value.readyAt < smelting[value.index].seconds * 1000)
    return null
  return { index: value.index, readyAt: value.readyAt, ...(fuels.some(([id])=>id===value.fuel) ? {fuel:value.fuel} : {}) }
}

export function furnaceBatch(bag, index, fuel, current, now, creative = false) {
  if (current || !Number.isInteger(index) || !smelting[index] || !Number.isSafeInteger(now)) return null
  const selected = fuels.find(([id]) => id === fuel)
  if (!selected) return null
  const { input, amount = 1, seconds } = smelting[index]
  const charges = new Map([[input, amount]])
  charges.set(fuel, selected[1] + (charges.get(fuel) ?? 0))
  if (!creative && [...charges].some(([id, amount]) => !(bag[id] >= amount))) return null
  return { job: { index, readyAt: now + seconds * 1000 }, charges: creative ? [] : [...charges] }
}

export function furnaceOutput(value, now) {
  const job = restoreFurnace(value)
  return job && now >= job.readyAt ? smelting[job.index].output : null
}

// Each placed station has input, fuel and output slots. Time advances only
// on interaction or while visible. No per-furnace timers or network polling.
export const fuelMs = b => b === B.charcoal ? 80000 : fuels.some(([id])=>id===b) ? 15000 : 0
export const recipeFor = b => smelting.findIndex(r=>r.input===b)
export const emptyKiln = () => ({slots:[null,null,null],until:0,duration:0,job:null})
export const hasKiln = k => !!(k.job || k.until || k.slots.some(Boolean))
export const accepts = (j,b) => j===0 ? recipeFor(b)>=0 : j===1 && fuelMs(b)>0
export function restoreKilns(value) {
  const result={}
  for(const [key,record] of Object.entries(value||{})){
    const i=Number(key)
    if(!Number.isInteger(i)||i<W*W||i>=W*W*H||!Array.isArray(record?.slots))continue
    const k=emptyKiln()
    for(const [j,s] of record.slots.slice(0,3).entries()){
      if(Number.isInteger(s?.n)&&s.n>0&&s.n<=64&&
        (j===2?smelting.some(r=>r.output===s.b):accepts(j,s.b)))k.slots[j]={b:s.b,n:s.n}
    }
    if(Number.isSafeInteger(record.until)&&record.until>0&&[15000,80000].includes(record.duration)){
      k.until=record.until
      k.duration=record.duration
    }
    k.job=restoreFurnace(record.job)
    if(k.job&&record.job.prepaid===true)k.job.prepaid=true
    if(hasKiln(k))result[i]=k
  }
  return result
}
function consume(slots,j,n){
  slots[j].n-=n
  if(!slots[j].n)slots[j]=null
}
export function advanceKiln(k,now){
  const s=k.slots
  let start=now,changed=false
  function light(at){
    const duration=fuelMs(s[1]?.b)
    if(!duration)return false
    consume(s,1,1)
    k.duration=duration
    k.until=at+duration
    changed=true
    return true
  }
  // Jump from completion to completion, including fuel changes while away.
  // A legacy job already paid for both its input and fuel in the old UI.
  while(true){
    const index=k.job?.index??recipeFor(s[0]?.b), r=smelting[index], amount=r?.amount||1
    if(!r||(!k.job?.prepaid&&(s[0]?.b!==r.input||s[0].n<amount))||
       (s[2]&&(s[2].b!==r.output||s[2].n>=64))){
      if(!k.job||k.job.prepaid)break
      k.job=null
      changed=true
      continue
    }
    if(!k.job){
      if(k.until<=start&&!light(start))break
      k.job={index,readyAt:start+r.seconds*1000}
      changed=true
    }
    if(!k.job.prepaid&&k.until<k.job.readyAt&&now>=k.until){
      if(!k.until||!light(k.until)){
        k.job=null
        changed=true
        break
      }
      continue
    }
    if(now<k.job.readyAt)break
    if(!k.job.prepaid)consume(s,0,amount)
    s[2]={b:r.output,n:(s[2]?.n||0)+1}
    start=k.job.readyAt
    k.job=null
    changed=true
  }
  if(k.until&&k.until<=now){
    k.until=k.duration=0
    changed=true
  }
  return changed
}
export function reclaimKiln(k,now){
  advanceKiln(k,now)
  const items=k.slots.filter(Boolean)
  if(k.job?.prepaid){
    const r=smelting[k.job.index]
    items.push({b:r.input,n:r.amount||1})
  }
  return items
}

// Predict the last visible flame without running a timer or touching the save.
export function burnDeadline(k){
  if(k.job?.prepaid)return k.job.readyAt
  const [input,fuel,out]=k.slots, ms=fuelMs(fuel?.b)
  if(!k.job||!ms||!input)return k.until
  const r=smelting[k.job.index]
  const count=Math.min(Math.floor(input.n/(r.amount||1)),64-(out?.n||0))
  const finish=k.job.readyAt+(count-1)*r.seconds*1000
  const extra=Math.max(0,Math.ceil((finish-k.until)/ms))
  return k.until+Math.min(extra,fuel.n)*ms
}
