import {B,inside,key} from '../src/rules.js'
import {trace} from '../src/player.js'
import {playerRay} from '../src/combat.js'
import {animalDelayMs} from '../src/animals.js'
import {spec} from '../src/equipment.js'
import {memo,terrain} from './world-cache.js'
import {publicOnePlots} from './one-block.js'

export function aim([x,y,z,yaw,pitch]){
  return {origin:[x,y+1.56,z],dir:[-Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),-Math.cos(yaw)*Math.cos(pitch)]}
}
export function clearSight(sql,one,[x,y,z,yaw,pitch],dist){
  // All rotating cores and spawn pads are solid irrespective of the ore.
  const map=terrain(sql), fixed=one&&memo(sql,'fixed',()=>new Set(publicOnePlots(sql).flatMap(p=>[p.i,p.pad])))
  const get=(a,b,c)=>{
    if(!inside(a,b,c))return B.air
    const i=key(a,b,c)
    if(one&&fixed.has(i))return B.base
    return map.get(i)??(!one&&b<=4?B.stone:B.air)
  }
  return !trace({get},{x,y,z,yaw,pitch},false,dist)
}
export function strength(p){
  const blade=spec(p.gear?.[5])
  return blade?.role==='sword'?blade.damage:1
}
export function hitPlayer(sql,one,p,peers,id,now){
  if(!p.pvp||!p.pos||p.visitUntil||p.expiresAt<=now||now-(p.attack||0)<animalDelayMs)return
  for(const ws of peers){
    if(ws.readyState!==1)continue
    const other=ws.deserializeAttachment()
    if(other?.id!==id)continue
    if(!other.pvp||!other.pos||p.id===id||other.account===p.account||other.visitUntil||
      other.expiresAt<=now||now-(other.lastHit||0)<500)return
    const {origin,dir}=aim(p.pos)
    const distance=playerRay(origin,dir,other.pos,.09)
    if(!Number.isFinite(distance)||!clearSight(sql,one,p.pos,distance))return
    p.attack=other.lastHit=now
    ws.serializeAttachment(other)
    const power=strength(p)
    const armor=(other.gear||[]).slice(0,5).reduce((total,b)=>total+(spec(b)?.armor||0),0)
    const damage=Math.max(1,power-Math.ceil(power*Math.min(.8,armor*.042)))
    return {t:'player-hit',id,by:p.id,damage,power}
  }
}
