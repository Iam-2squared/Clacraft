import { gearSpecs } from './expansion.js'
import { B, blockCategory, glassBlock } from './rules.js'

export const armorParts=['head','body','legs','feet']
export const spec=id=>gearSpecs[id]
export const life=slot=>spec(slot?.b)?.max-(slot?.wear||0)
export function retainedWear(slot,includeWorn=false){
  const g=spec(slot?.b)
  if(!g)return {}
  const wear=Number.isSafeInteger(slot.wear)&&slot.wear>0 ? Math.min(slot.wear,g.max-1) : 0
  return {...(wear?{wear}:{}),...(includeWorn&&g.armor&&slot.worn?{worn:true}:{})}
}
export function toggleArmor(stock,index){
  const s=stock.slots[index],g=spec(s?.b)
  if(!g?.armor)return false
  const putOn=!s.worn
  for(const other of stock.slots)if(other?.worn&&spec(other.b)?.role===g.role)delete other.worn
  if(putOn)s.worn=true
  return true
}
export function appearance(stock,creativeArmor,held){
  const ids=armorParts.map((role,i)=>{
    const id=stock?stock.slots.find(s=>s?.worn&&spec(s.b)?.role===role)?.b:creativeArmor?.[i]
    return Number.isInteger(id)&&spec(id)?.role===role?id:0
  })
  ids.push(spec(held)&&!spec(held).armor?held:0)
  return ids
}
export function gearSummary(cell){
  const g=spec(cell?.b)
  if(!g)return ''
  return (cell.worn?'装備中 ':'')+(g.armor?'防御'+g.armor:g.role==='sword'?'攻撃'+g.damage:'採取×'+(1/g.factor).toFixed(1))+'　'+life(cell)+'/'+g.max
}
export function wearOne(stock,index){
  const slot=stock?.slots[index]
  if(!spec(slot?.b))return
  if(life(slot)<=1){stock.slots[index]=null;return slot.b}
  slot.wear=(slot.wear||0)+1
}
export function absorb(stock,loss){
  const slots=stock.slots.flatMap((s,i)=>s?.worn&&spec(s.b)?.armor?[i]:[])
  const rating=slots.reduce((n,i)=>n+spec(stock.slots[i].b).armor,0)
  const saved=Math.min(loss,Math.ceil(loss*Math.min(.8,rating*.042)))
  return {saved,broken:slots.map(i=>wearOne(stock,i)).filter(Boolean)}
}
const shovel=new Set([B.soil,B.grass,B.farmland,B.sand,B.snow,B.path,B.snowBrick])
const axe=new Set([B.chest,B.workbench,B.crate,B.log,B.board])
const trim=new Set([B.leaf,B.pink,B.fir,B.gold,B.hedge,B.goldHedge,B.roseHedge])
export function roleFor(b){
  if(shovel.has(b))return 'spade'
  if(axe.has(b)||blockCategory(b)==='木材')return 'axe'
  if(trim.has(b))return 'sword'
  if(glassBlock(b)||blockCategory(b)==='自然')return null
  return 'pick'
}
export function miningTool(stock,slot,b){
  const role=roleFor(b)
  let choice=null
  if(!role||!stock)return null
  for(const [i,s] of stock.slots.entries()){
    const g=spec(s?.b)
    if(g?.role!==role)continue
    const candidate={i,b:s.b,factor:g.factor}
    if(i===slot)return candidate
    if(!choice||choice.factor>g.factor)choice=candidate
  }
  return choice
}
