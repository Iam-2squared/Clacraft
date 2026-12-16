import { retainedWear, armorIndex, armorParts } from './equipment.js'
import { tool } from './rules.js'

export const QUICK_SLOTS = 9
export const BAG_SLOTS = 27
export const SLOT_COUNT = QUICK_SLOTS + BAG_SLOTS
const validB = b => Number.isSafeInteger(b) && b > 0 && b <= 255
const validN = n => Number.isSafeInteger(n) && n > 0
const validSlot = i => Number.isInteger(i) && i >= 0 && i < SLOT_COUNT
export const stackLimit = b => tool(b) ? 1 : 64
const blank = () => ({version:1,slots:Array(SLOT_COUNT).fill(null),armor:armorParts.map(()=>null),overflow:{}})
const order = Array.from({length:SLOT_COUNT},(_,i)=>i)
const normalized = (id,n) => validB(id) && validN(n)
function overflow(stock,b,n) { if(n>0) stock.overflow[b]=(stock.overflow[b]||0)+n }

export function stockTotals(stock) {
  const counts = {...stock.overflow}
  for (const slot of stock.slots) if(slot) counts[slot.b]=(counts[slot.b]||0)+slot.n
  return counts
}
export const stockBelt = stock => stock.slots.slice(0,QUICK_SLOTS).map(slot=>slot?.b||0)
export function addStock(stock,b,n) {
  if(!normalized(b,n))return 0
  const left=fill(stock,b,n,order)
  overflow(stock,b,left)
  return left
}
function fill(stock,b,n,indices){
  const cap=stackLimit(b)
  for(const i of indices){
    const slot=stock.slots[i]
    if(slot?.b!==b||slot.n>=cap)continue
    const amount=Math.min(n,cap-slot.n)
    slot.n+=amount;n-=amount
    if(!n)return 0
  }
  for(const i of indices){
    if(stock.slots[i])continue
    const amount=Math.min(n,cap)
    stock.slots[i]={b,n:amount};n-=amount
    if(!n)return 0
  }
  return n
}
export function pullOverflow(stock,b){
  const current=stock.overflow[b]
  if(!validN(current))return 0
  const left=fill(stock,b,current,order)
  if(left)stock.overflow[b]=left
  else delete stock.overflow[b]
  return current-left
}
export function takeStock(stock,b,n,preferred){
  if(!normalized(b,n)||(stockTotals(stock)[b]||0)<n)return false
  if(validSlot(preferred)) {
    const entry=stock.slots[preferred]
    if(entry?.b===b){
      const taken=Math.min(n,entry.n)
      entry.n-=taken;n-=taken
      if(!entry.n)stock.slots[preferred]=null
    }
  }
  if(n&&stock.overflow[b]){
    const taken=Math.min(n,stock.overflow[b])
    stock.overflow[b]-=taken;n-=taken
    if(!stock.overflow[b])delete stock.overflow[b]
  }
  // Ordinary crafting consumes backpack stacks first to preserve the equipped bar.
  for(let j=SLOT_COUNT-1;n&&j>=0;j--){
    const slot=stock.slots[j]
    if(slot?.b!==b)continue
    const taken=Math.min(n,slot.n)
    slot.n-=taken;n-=taken
    if(!slot.n)stock.slots[j]=null
  }
  return true
}
export function moveStock(stock,from,to,count=Infinity){
  if(!validSlot(from)||!validSlot(to)||from===to)return 0
  return transfer(stock.slots,from,stock.slots,to,count)
}
export function transfer(source,from,target,to,count=Infinity){
  const a=source[from],b=target[to]
  if(!a||!(count>0)||(source===target&&from===to))return 0
  const wanted=Math.min(a.n,Math.floor(count))
  if(b&&a.b!==b.b){
    if(wanted!==a.n)return 0
    source[from]=b;target[to]=a
    return a.n
  }
  const n=Math.min(wanted,stackLimit(a.b)-(b?.n||0))
  if(!n)return 0
  if(b)b.n+=n
  else target[to]={b:a.b,n,...retainedWear(a)}
  a.n-=n
  if(!a.n)source[from]=null
  return n
}
export function quickStock(stock,from){
  if(!validSlot(from))return 0
  const s=stock.slots[from]
  if(!s)return 0
  const indices=from<QUICK_SLOTS?order.slice(QUICK_SLOTS):order.slice(0,QUICK_SLOTS)
  if(tool(s.b)){
    const empty=indices.find(i=>!stock.slots[i])
    return empty===undefined?0:moveStock(stock,from,empty)
  }
  const left=fill(stock,s.b,s.n,indices),moved=s.n-left
  s.n=left
  if(!left)stock.slots[from]=null
  return moved
}
export function restoreSlots(data={}){
  const stock=blank()
  if(data.stock?.version===1&&Array.isArray(data.stock.slots)){
    for(let i=0;i<armorParts.length;i++){
      const piece=data.stock.armor?.[i]
      if(piece?.n===1&&armorIndex(piece)===i)stock.armor[i]={b:piece.b,n:1,...retainedWear(piece)}
    }
    for(const [i,s] of data.stock.slots.entries()){
      if(!s||!normalized(s.b,s.n))continue
      if(i>=SLOT_COUNT){overflow(stock,s.b,s.n);continue}
      const n=Math.min(s.n,stackLimit(s.b))
      const part=armorIndex(s),piece={b:s.b,n,...retainedWear(s)}
      // v1.0.15 kept equipped pieces in ordinary slots. Move each one only once.
      if(s.worn&&part>=0&&!stock.armor[part])stock.armor[part]=piece
      else stock.slots[i]=piece
      overflow(stock,s.b,s.n-n)
    }
    for(const [id,n] of Object.entries(data.stock.overflow||{}))if(normalized(+id,n))overflow(stock,+id,n)
    return stock
  }
  const totals={}
  for(const [id,n] of Object.entries(data.bag||{}))if(normalized(+id,n))totals[id]=n
  const legacy=data.belt||[]
  // Reserve one actual item for each compatible old shortcut, then fill stacks
  // without ever cloning a legacy aggregate count into multiple quick slots.
  const selected=Number.isInteger(data.slot)&&data.slot>=0&&data.slot<QUICK_SLOTS?data.slot:0
  const keys=[selected,...order.slice(0,QUICK_SLOTS).filter(i=>i!==selected)]
  for(const i of keys){
    const b=legacy[i]
    if(!validB(b)||!totals[b])continue
    stock.slots[i]={b,n:1}
    totals[b]--
  }
  // Never assign an item to a previously empty legacy quick slot during migration.
  for(const [id,n] of Object.entries(totals)){
    const b=+id
    if(!n)continue
    const existing=keys.filter(i=>stock.slots[i]?.b===b)
    overflow(stock,b,fill(stock,b,n,[...existing,...order.slice(QUICK_SLOTS)]))
  }
  return stock
}
