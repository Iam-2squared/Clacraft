import {B,coords,inside,key,solid} from '../src/rules.js'
import {onePlot,ONE_PLOTS,ONE_Y} from '../src/one-block.js'
import {isPartial} from '../src/block-shapes.js'
import {animalKinds,animalPose,animalRay,animalDelayMs,animalRespawnMs,animalDrops,aliveAnimal} from '../src/animals.js'
import {memo,terrain} from './world-cache.js'
import {publicOnePlots} from './one-block.js'
import {aim,clearSight,strength} from './combat.js'

const kinds=Object.keys(animalDrops)
const ids=new Map(Array.from({length:ONE_PLOTS},(_,j)=>[onePlot(j).i,1000+j]))
const directions=[[1,0],[0,1],[-1,0],[0,-1]]
const offsets=[]
for(let x=-4;x<=4;x++)for(let z=-4;z<=4;z++)
  if(x||!(z===0||z===1))offsets.push([x,z])
offsets.sort(([a,b],[c,d])=>a*a+b*b-c*c-d*d)
export function initWild(sql){
  sql('CREATE TABLE IF NOT EXISTS island_fauna(id INTEGER PRIMARY KEY, hp INTEGER NOT NULL, respawn INTEGER NOT NULL, cycle INTEGER NOT NULL)')
}
// No terrain is generated for wildlife. Only walk between adjacent floor
// cells with headroom, away from the player's core and return pad.
function route(map,core){
  const [cx,y,cz]=coords(core)
  function open(x,z){
    if(!inside(x,y,z)||Math.abs(x-cx)>4||Math.abs(z-cz)>4||(x===cx&&(z===cz||z===cz+1)))return false
    const b=map.get(key(x,y,z))
    return solid(b)&&!isPartial(b)&&![B.farmland,B.chest,B.furnace,B.workbench,B.trough].includes(b)&&
      !map.get(key(x,y+1,z))&&!map.get(key(x,y+2,z))
  }
  const first=offsets.find(([dx,dz])=>open(cx+dx,cz+dz))
  if(!first)return []
  let x=cx+first[0],z=cz+first[1]
  const road=[[x+.5,z+.5]]
  while(road.length<5){
    const step=directions.find(([dx,dz])=>open(x+dx,z+dz)&&!road.some(([a,b])=>a===x+dx+.5&&b===z+dz+.5))
    if(!step)break
    x+=step[0];z+=step[1]
    road.push([x+.5,z+.5])
  }
  return road
}
function animals(sql){
  return memo(sql,'wild',()=>{
    const state=new Map(Array.from(sql('SELECT id,hp,respawn,cycle FROM island_fauna'),r=>[r.id,r]))
    const map=terrain(sql)
    return new Map(publicOnePlots(sql).map(({i})=>{
      const id=ids.get(i), row=state.get(id), cycle=row?.cycle??0, kind=kinds[cycle]
      return [id,{id,kind,cycle,hp:row?.hp??animalKinds[kind].hp,respawn:row?.respawn??0,
        y:ONE_Y+1,wild:true,route:route(map,i)}]
    }))
  })
}
export const wildSnapshot=sql=>[...animals(sql).values()].filter(a=>a.route.length)
export function beforeWildEdit(sql,i){
  const [x,y,z]=coords(i)
  if(y<ONE_Y||y>ONE_Y+2)return
  const cx=Math.round(x/11)*11,cz=Math.round(z/11)*11
  if(Math.abs(x-cx)>4||Math.abs(z-cz)>4)return
  const core=key(cx,ONE_Y,cz),id=ids.get(core)
  if(id===undefined)return
  const a=animals(sql).get(id)
  if(!a)return
  return ()=>{
    const next=route(terrain(sql),core)
    if(next.length===a.route.length&&next.every(([x,z],j)=>x===a.route[j][0]&&z===a.route[j][1]))return
    a.route=next
    return a
  }
}
export function hitWild(sql,p,id,now){
  if(!Number.isInteger(id)||!p.pos||now-(p.attack||0)<animalDelayMs)return
  const a=animals(sql).get(id)
  if(!a?.route.length||!aliveAnimal(a,now))return
  const {origin,dir}=aim(p.pos)
  if(![0,100,220].some(lag=>{
    const d=animalRay(origin,dir,animalPose(a,now-lag),undefined,.16)
    return Number.isFinite(d)&&clearSight(sql,true,p.pos,d)
  }))return
  const hp=Math.max(0,(a.hp||animalKinds[a.kind].hp)-strength(p))
  const drop=hp?null:{b:animalDrops[a.kind],n:a.kind==='rabbit'?1:2}
  const cycle=hp?a.cycle:(a.cycle+1)%kinds.length,respawn=hp?a.respawn:now+animalRespawnMs
  sql('INSERT OR REPLACE INTO island_fauna(id,hp,respawn,cycle) VALUES(?,?,?,?)',id,hp,respawn,cycle)
  p.attack=now
  Object.assign(a,{hp,cycle,respawn,kind:kinds[cycle]})
  return {animal:a,drop}
}
