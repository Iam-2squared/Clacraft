import { H, coords, isBed, wet } from './rules.js'
import { ONE_VOID } from './one-block.js'
import { blocked } from './player.js'

// Never trust a stored coordinate without checking the current shared world.
// The half-height cot supports the player even on a one-cell floating island.
export function bedSpawn(world,i) {
  if(!Number.isSafeInteger(i)||!isBed(world.blocks[i]))return null
  const [x,y,z]=coords(i)
  if(y<1||y+2>=H||(world.one&&y<=ONE_VOID))return null
  if(wet(world.get(x,y+1,z))||wet(world.get(x,y+2,z)))return null
  const p={x:x+.5,y:y+.501,z:z+.5,yaw:Math.PI,pitch:-.18}
  return blocked(world,p.x,p.y,p.z)?null:p
}
