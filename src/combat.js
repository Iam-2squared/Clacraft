import {rayBox} from './block-shapes.js'

export const meleeReach=3.1
export function playerRay(origin,dir,[x,y,z],pad=0){
  const r=.31+pad
  const hit=rayBox(origin,dir,[-r,-pad,-r,r,1.79+pad,r],x,y,z)
  return hit&&hit.dist<=meleeReach?hit.dist:Infinity
}
