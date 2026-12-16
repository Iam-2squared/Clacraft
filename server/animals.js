import { gearSpecs } from '../src/expansion.js'
import { H, key, solid, wet } from '../src/rules.js'
import { animalAnchors, animalAnchor, aliveAnimal, animalRay, animalDelayMs, animalRespawnMs, patrolCells, animalPose } from '../src/animals.js'

export function initAnimals(sql) {
  sql('CREATE TABLE IF NOT EXISTS fauna (id INTEGER PRIMARY KEY, hp INTEGER NOT NULL, respawn INTEGER NOT NULL)')
}
const accountChange = (sql, x, y, z) =>
  Array.from(sql('SELECT b FROM changes WHERE i=?', key(x, y, z)))[0]?.b
export function validAnimalGround(sql, a) {
  if (a.y <= 0 || a.y >= H - 1) return false
  const x = Math.floor(a.x), z = Math.floor(a.z)
  const base = accountChange(sql, x, a.y - 1, z), at = accountChange(sql, x, a.y, z), upper = accountChange(sql,x,a.y+1,z)
  const open=b=>b===undefined || (!solid(b)&&!wet(b))
  return (base === undefined || solid(base)) && open(at) && open(upper)
}
const cache = new WeakMap()
function book(sql, flat, epoch) {
  let b=cache.get(sql)
  if(b?.flat!==flat) b=undefined
  if(b) return b
  const start=epoch??Array.from(sql('SELECT sunrise FROM valley WHERE id=1'))[0]?.sunrise??Date.now()
  const anchors=animalAnchors(flat), paths=anchors.map(patrolCells), byBlock=new Map()
  for(const a of anchors) for(const point of paths[a.id]) {
    const x=Math.floor(point[0]),z=Math.floor(point[1])
    for(const y of [a.y-1,a.y,a.y+1]){
      const i=key(x,y,z)
      if(!byBlock.has(i))byBlock.set(i,new Set())
      byBlock.get(i).add(a.id)
    }
  }
  b={flat,start,anchors,paths,byBlock,routes:new Map()}
  cache.set(sql,b)
  return b
}
function safeRoute(sql,b,a) {
  if(b.routes.has(a.id)) return b.routes.get(a.id)
  const points=b.paths[a.id], xs=[], ids=[]
  for(const [x,z] of points){
    const row=[a.y-1,a.y,a.y+1].map(y=>key(Math.floor(x),y,Math.floor(z)))
    ids.push(...row);xs.push(row)
  }
  const changed=new Map(Array.from(sql('SELECT i,b FROM changes WHERE i IN ('+ids.map(()=>'?').join(',')+')',...ids),r=>[r.i,r.b]))
  const open=block=>block===undefined || (!solid(block)&&!wet(block))
  // Pick the longest contiguous run of open points. We never interpolate
  // across a gap, and animals enclosed by edits stand still or disappear
  // until an open square becomes available again.
  let route=[],run=[]
  for(let j=0;j<points.length;j++){
    const [base,feet,head]=xs[j].map(i=>changed.get(i))
    if((base!==undefined&&!solid(base))||!open(feet)||!open(head)){run=[];continue}
    run.push(points[j])
    if(run.length>route.length)route=run.slice()
  }
  b.routes.set(a.id,route)
  return route
}
function pack(sql,b,a,row,now){
  const hp=row&&(row.hp||row.respawn>now)?row.hp:a.hp
  return {...a,hp,respawn:row?.respawn||0,route:safeRoute(sql,b,a),start:b.start}
}
export function animalSnapshot(sql, flat, now = Date.now(), epoch) {
  const b=book(sql,flat,epoch)
  const saved = new Map(Array.from(sql('SELECT id,hp,respawn FROM fauna'), r => [r.id, r]))
  return b.anchors.map(a=>pack(sql,b,a,saved.get(a.id),now))
}
export function refreshAnimalRoutes(sql, flat, cell, now = Date.now()) {
  const b=book(sql,flat), ids=b.byBlock.get(cell)
  if(!ids) return []
  return [...ids].flatMap(id=>{
    const previous=b.routes.get(id)
    b.routes.delete(id)
    const next=pack(sql,b,b.anchors[id],Array.from(sql('SELECT hp,respawn FROM fauna WHERE id=?',id))[0],now)
    if(previous&&previous.length===next.route.length&&previous.every((p,j)=>p===next.route[j])) return []
    return [next]
  })
}
function occludedByEdit(sql, origin, dir, distance) {
  const cells = new Set()
  for(let d=0.12;d<distance;d+=0.12){
    const [x,y,z]=origin.map((v,j)=>Math.floor(v+dir[j]*d))
    if(y>0 && y<H) cells.add(key(x,y,z))
  }
  if(!cells.size) return false
  const ids=[...cells]
  return Array.from(sql('SELECT b FROM changes WHERE i IN ('+ids.map(()=>'?').join(',')+')',...ids)).some(r=>solid(r.b))
}
export function hitAnimal(sql, player, id, flat, now = Date.now(), held = 0) {
  if (!player.pos || now - (player.attack ?? 0) < animalDelayMs) return null
  const a = animalAnchor(id, flat)
  if (!a) return null
  const row = Array.from(sql('SELECT hp,respawn FROM fauna WHERE id=?', id))[0]
  if (row && !aliveAnimal(row, now)) return null
  const state=pack(sql,book(sql,flat),a,row,now)
  const [x, y, z, yaw, pitch] = player.pos
  const origin=[x,y+1.56,z]
  const dir = [-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)]
  // Test a short, server-bounded latency window against canonical poses.
  let hit=false
  for(const lag of [0,100,220]){
    const pose=animalPose(state,now-lag)
    if(pose.hidden||!validAnimalGround(sql,pose)) continue
    const dist=animalRay(origin,dir,pose,undefined,0.19)
    if(Number.isFinite(dist)&&!occludedByEdit(sql,origin,dir,dist)){hit=true;break}
  }
  if(!hit) return null
  const blade=Number.isInteger(held)&&gearSpecs[held]?.role==='sword'?gearSpecs[held]:null
  const hp=Math.max(0,state.hp-(blade?.damage??1))
  const respawn=hp?state.respawn:now+animalRespawnMs
  sql('INSERT INTO fauna (id,hp,respawn) VALUES (?,?,?) ON CONFLICT(id) DO UPDATE SET hp=excluded.hp,respawn=excluded.respawn', id, hp, respawn)
  player.attack=now
  return {...state,hp,respawn}
}
