import { B,coords } from './rules.js'
import { animalKinds } from './animals.js'

export const feeds={
  sheep:{food:B.wheat,name:'ヒツジ',yield:[B.thread,2]},
  pig:{food:B.berry,name:'ブタ',yield:[B.soil,2]},
  rabbit:{food:B.radish,name:'ウサギ',yield:[B.radishSeed,2]}
}
export const petFor=food=>Object.keys(feeds).find(k=>feeds[k].food===food)
export const maturityMs=90000, pairingMs=60000, restMs=45000
export const herdLimit=4
export function herdAnimals(pen){
  const [x,y,z]=coords(pen.i)
  return pen.members.map(({dx,dz,grown,fed},n)=>({
    id:64+pen.i*herdLimit+n,home:pen.i,member:n,kind:pen.kind,hp:animalKinds[pen.kind].hp,
    x:x+dx+.5,y,z:z+dz+.5,grown,fed
  }))
}
