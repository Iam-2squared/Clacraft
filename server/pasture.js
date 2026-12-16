import { B,coords,key,W,H,inside,solid } from '../src/rules.js'
import { oneReserved,ONE_VOID } from '../src/one-block.js'
import { isPartial } from '../src/block-shapes.js'
import { feeds,petFor,maturityMs,pairingMs,restMs,herdLimit } from '../src/pasture.js'
import { soilBlock,occupiedFarmCell } from './farming.js'

export function initPastures(sql){
  sql('CREATE TABLE IF NOT EXISTS pastures (i INTEGER PRIMARY KEY, state TEXT NOT NULL)')
}
export const pastureSnapshot=sql=>Array.from(sql('SELECT state FROM pastures ORDER BY i'),r=>JSON.parse(r.state))
export function removePasture(sql,i){
  return Array.from(sql('DELETE FROM pastures WHERE i=? RETURNING i',i)).length>0
}
const pads=[[-1,0],[1,0],[0,-1],[0,1],[-1,-1],[1,1],[1,-1],[-1,1]]
function openPad(sql,opts,x,y,z){
  if(!inside(x,y+1,z)||y<2||(opts.one&&(y<=ONE_VOID||oneReserved(key(x,y,z)))))return false
  const i=key(x,y,z)
  const floor=soilBlock(sql,i-W*W,opts)
  return solid(floor)&&!isPartial(floor)&&floor!==B.trough&&
    !soilBlock(sql,i,opts)&&!soilBlock(sql,i+W*W,opts)&&!occupiedFarmCell(sql,i)
}
function neighbor(sql,opts,pen,grown){
  const [x,y,z]=coords(pen.i)
  for(const [dx,dz] of pads){
    if(!pen.members.some(a=>a.dx===dx&&a.dz===dz)&&openPad(sql,opts,x+dx,y,z+dz)){
      pen.members.push({dx,dz,grown,fed:0})
      return true
    }
  }
  return false
}
// Each action is synchronous in the world's Durable Object. The expected revision
// makes concurrent taps on the same state consume at most one player's food.
export function feedPasture(sql,p,m,opts,now){
  const {i,food,revision,member}=m,kind=petFor(food)
  if(!kind||!Number.isInteger(i)||i<W*W||i>=(H-1)*W*W||!Number.isSafeInteger(revision)||
    !Number.isInteger(member)||member< -1||member>=herdLimit)return {error:'invalid'}
  const [x,y,z]=coords(i)
  if(!p.pos||Math.hypot(p.pos[0]-x-.5,p.pos[1]-y,p.pos[2]-z-.5)>6.6)return {error:'range'}
  if(soilBlock(sql,i,opts)!==B.trough)return {error:'missing'}
  if(now-(p.fedAt??0)<300)return {error:'wait'}
  const row=Array.from(sql('SELECT state FROM pastures WHERE i=?',i))[0]
  const pen=row?JSON.parse(row.state):{i,kind,revision:0,members:[],rest:0}
  if(pen.revision!==revision)return {error:'changed'}
  if(pen.kind!==kind)return {error:'food'}
  let event='fed',reward
  if(!row){
    if(member!==-1)return {error:'invalid'}
    const pens=Array.from(sql('SELECT i FROM pastures'))
    if(pens.length>=48)return {error:'limit'}
    for(const other of pens){
      const [ox,oy,oz]=coords(other.i)
      if(Math.abs(oy-y)<3&&Math.abs(x-ox)<3&&Math.abs(z-oz)<3)return {error:'near'}
    }
    if(!neighbor(sql,opts,pen,0)||!neighbor(sql,opts,pen,0))return {error:'space'}
    event='settled'
  }else{
    if(now<pen.rest)return {error:'rest',seconds:Math.ceil((pen.rest-now)/1000)}
    const adult=a=>a.grown<=now&&openPad(sql,opts,x+a.dx,y,z+a.dz)
    const a=member===-1?pen.members.find(a=>a.fed<=now&&adult(a)):pen.members[member]
    if(!a)return {error:'space'}
    if(a.grown>now)return {error:'young',seconds:Math.ceil((a.grown-now)/1000)}
    if(!adult(a))return {error:'space'}
    if(a.fed>now)return {error:'already'}
    const mate=pen.members.find(b=>a!==b&&b.fed>now&&adult(b))
    if(mate){
      if(pen.members.length<herdLimit){
        if(!neighbor(sql,opts,pen,now+maturityMs))return {error:'space'}
        event='born'
      }else event='produce'
      for(const b of pen.members)b.fed=0
      pen.rest=now+restMs
      reward=feeds[kind].yield
    }else a.fed=now+pairingMs
  }
  pen.revision=Math.max(now,pen.revision+1)
  sql('INSERT INTO pastures(i,state) VALUES(?,?) ON CONFLICT(i) DO UPDATE SET state=excluded.state',i,JSON.stringify(pen))
  p.fedAt=now
  return {pen,consume:food,reward,event}
}
