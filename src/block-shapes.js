// Block-space AABBs: minimum XYZ then maximum XYZ. Shape IDs are append-only.
import { solid, isBed } from './rules.js'
export const SLAB=80, STAIR=81, FENCE=85
export const isPartial = b => Number.isInteger(b) && ((b>=SLAB && b<=FENCE) || isBed(b))
const stair=b=>b>=81&&b<=84
export const inventoryShape=b=>stair(b)?STAIR:b
export function placedShape(b,yaw){
  if(b!==STAIR||!Number.isFinite(yaw))return b
  // Ascend in the direction the player is facing.
  const x=-Math.sin(yaw), z=-Math.cos(yaw)
  return Math.abs(x)>Math.abs(z)?(x>0?81:82):(z>0?84:83)
}

export const UNIT=[0,0,0,1,1,1]
const base=[0,0,0,1,.5,1]
const mattress=[base]
const models={
  80:[base],
  81:[base,[.5,.5,0,1,1,1]],
  82:[base,[0,.5,0,.5,1,1]],
  83:[base,[0,.5,0,1,1,.5]],
  84:[base,[0,.5,.5,1,1,1]]
}
const full=[UNIT],post=[.3671875,0,.3671875,.6328125,1,.6328125]
const joins=b=>b===FENCE||(solid(b)&&!isPartial(b))
export function shapeBoxes(w,b,x,y,z){
  if(isBed(b))return mattress
  if (b!==FENCE) return models[b] || full
  const boxes=[post]
  for(const [dx,dz] of [[-1,0],[1,0],[0,-1],[0,1]]){
    if(!joins(w?.get(x+dx,y,z+dz)))continue
    const left=dx<0?0:dx>0?.6328125:.4375, right=dx<0?.3671875:dx>0?1:.5625
    const near=dz<0?0:dz>0?.6328125:.4375, far=dz<0?.3671875:dz>0?1:.5625
    boxes.push([left,.3125,near,right,.4375,far],[left,.6875,near,right,.8125,far])
  }
  return boxes
}

const EPS=1e-7
export function intersectsBox(p,radius,height,box,x,y,z){
  return (
    p.x+radius>x+box[0]+EPS && p.x-radius<x+box[3]-EPS &&
    p.y+height>y+box[1]+EPS && p.y<y+box[4]-EPS &&
    p.z+radius>z+box[2]+EPS && p.z-radius<z+box[5]-EPS
  )
}

export function rayBox(start,dir,box,x,y,z){
  let enter=-Infinity, exit=Infinity, axis=-1
  const at=[x,y,z]
  for(let i=0;i<3;i++){
    const lo=at[i]+box[i], hi=at[i]+box[i+3], q=start[i], d=dir[i]
    if(Math.abs(d)<EPS){if(q<lo||q>hi)return null;continue}
    const a=(lo-q)/d, b=(hi-q)/d
    const near=Math.min(a,b), far=Math.max(a,b)
    if(near>enter){enter=near;axis=i}
    if(far<exit)exit=far
    if(exit<enter)return null
  }
  if(exit<-EPS)return null
  return {dist:Math.max(0,enter),axis:enter>=0?axis:-1}
}

// Split the shape's faces at overlapping box boundaries. Only exposed surface
// rectangles remain, including along neighboring blocks and fence rails.
const contained=(v,b)=>v.every((p,i)=>p>b[i]-EPS&&p<b[i+3]+EPS)
export function exposedRects(boxes,axis,sign,neighbors=[]){
  const uv=[0,1,2].filter(i=>i!==axis), [u,v]=uv
  const results=[]
  for(const box of boxes){
    const f=box[axis+(sign>0?3:0)]
    const boundary=f===(sign>0?1:0)
    const blockers=boundary?[...boxes,...neighbors]:boxes
    const cuts=i=>[...new Set([box[i],box[i+3],...blockers.flatMap(p=>[p[i],p[i+3]]).filter(q=>q>box[i]&&q<box[i+3])])].sort((a,b)=>a-b)
    const us=cuts(u),vs=cuts(v)
    for(let i=1;i<us.length;i++)for(let j=1;j<vs.length;j++){
      const probe=[0,0,0]
      probe[axis]=f+sign*EPS*8
      probe[u]=(us[i-1]+us[i])/2
      probe[v]=(vs[j-1]+vs[j])/2
      if(boxes.some(other=>other!==box&&contained(probe,other)))continue
      if(boundary){
        probe[axis]-=sign
        if(neighbors.some(other=>contained(probe,other)))continue
      }
      const a=[0,0,0,0,0,0]
      a[axis]=a[axis+3]=f
      a[u]=us[i-1];a[u+3]=us[i]
      a[v]=vs[j-1];a[v+3]=vs[j]
      results.push(a)
    }
  }
  return results
}
