import { gearSpecs } from './expansion.js'
import { B, blockCategory, glassBlock, isBed } from './rules.js'

export const armorParts=['head','body','legs','feet','guard']
export const spec=id=>gearSpecs[id]
export const life=slot=>spec(slot?.b)?.max-(slot?.wear||0)
export function retainedWear(slot){
  const g=spec(slot?.b)
  if(!g)return {}
  const wear=Number.isSafeInteger(slot.wear)&&slot.wear>0 ? Math.min(slot.wear,g.max-1) : 0
  return wear?{wear}:{}
}
export const armorIndex=cell=>armorParts.indexOf(spec(cell?.b)?.role)
// A slot owns the actual piece, never a copy. A direct swap is safe even in a full bag.
export function equipArmor(stock,index,part){
  const s=stock.slots[index]
  if(!Number.isInteger(index)||!Number.isInteger(part)||part<0||s?.n!==1||armorIndex(s)!==part)return false
  stock.slots[index]=stock.armor[part]
  stock.armor[part]=s
  return true
}
export function removeArmor(stock,part){
  const s=stock.armor[part]
  if(!Number.isInteger(part)||!s)return false
  let i=stock.slots.findIndex((v,i)=>!v&&i>=9)
  if(i<0)i=stock.slots.indexOf(null)
  if(i<0)return false
  stock.slots[i]=s
  stock.armor[part]=null
  return true
}
export function appearance(stock,creativeArmor,held){
  const ids=armorParts.map((role,i)=>{
    const id=stock?stock.armor[i]?.b:creativeArmor?.[i]
    return Number.isInteger(id)&&spec(id)?.role===role?id:0
  })
  ids.push(spec(held)&&!spec(held).armor?held:0)
  return ids
}
export function gearSummary(cell){
  const g=spec(cell?.b)
  if(!g)return ''
  return (g.armor?'防御'+g.armor:g.role==='sword'?'攻撃'+g.damage:'採取×'+(1/g.factor).toFixed(1))+'　'+life(cell)+'/'+g.max
}
export function wearOne(stock,index){
  return useDurability(stock?.slots,index)
}
function useDurability(items,index){
  const slot=items?.[index]
  if(!spec(slot?.b))return
  if(life(slot)<=1){items[index]=null;return slot.b}
  slot.wear=(slot.wear||0)+1
}
export function absorb(stock,loss){
  const slots=stock.armor.flatMap((s,i)=>s&&armorIndex(s)===i?[i]:[])
  const rating=slots.reduce((n,i)=>n+spec(stock.armor[i].b).armor,0)
  const saved=Math.min(loss,Math.ceil(loss*Math.min(.8,rating*.042)))
  return {saved,broken:slots.map(i=>useDurability(stock.armor,i)).filter(Boolean)}
}
const shovel=new Set([B.soil,B.grass,B.farmland,B.sand,B.snow,B.path,B.snowBrick])
const axe=new Set([B.chest,B.workbench,B.crate,B.log,B.board])
const trim=new Set([B.leaf,B.pink,B.fir,B.gold,B.hedge,B.goldHedge,B.roseHedge])
export function roleFor(b){
  if(shovel.has(b))return 'spade'
  if(isBed(b)||b===B.trough||axe.has(b)||blockCategory(b)==='木材')return 'axe'
  if(trim.has(b))return 'sword'
  if(glassBlock(b)||blockCategory(b)==='自然')return null
  return 'pick'
}
export function miningTool(stock,slot,b){
  if(!stock||!Number.isInteger(slot)||slot<0||slot>=9)return null
  const id=stock.slots[slot]?.b,g=spec(id)
  return g&&!g.armor&&g.role===roleFor(b)?{i:slot,b:id,factor:g.factor}:null
}
