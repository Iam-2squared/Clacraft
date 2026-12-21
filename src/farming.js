import { nutrition } from './expansion.js'
import { B, H, W, cropVisual } from './rules.js'

const crops = [
  Object.freeze({seed:B.wheatSeed,produce:B.wheat,sprout:B.wheatShoot,ripe:B.wheatCrop,growMs:26_000}),
  Object.freeze({seed:B.radishSeed,produce:B.radish,sprout:B.radishShoot,ripe:B.radishCrop,growMs:17_000})
]
export const cropForSeed = seed => crops.find(crop=>crop.seed===seed)
export const farmSoil = b => b===B.grass || b===B.soil || b===B.farmland
export const cropBlock = (row,now) => {
  const crop = cropForSeed(row.seed)
  return crop ? (row.readyAt<=now ? crop.ripe : crop.sprout) : B.air
}
export const growthRemaining = (row,now) => Math.max(0,Math.ceil((row.readyAt-now)/1000))
export const cropSoilCell = cell => cell-W*W
export const cropAirCell = cell => cell+W*W
export const validFarmSoilCell = cell => Number.isInteger(cell) && cell>=W*W && cell<(H-1)*W*W
export const isCropBlock = cropVisual
export function foodHealing(id) {
  switch(id) {
    case B.pork: case B.mutton: case B.rabbitMeat: return 2
    case B.cookedPork: return 8
    case B.cookedMutton: return 6
    case B.cookedRabbit: return 5
    case B.berry: return 3
    case B.radish: return 2
    case B.roastRadish: return 4
    case B.bread: return 5
    default: return nutrition[id]||0
  }
}
export function eatFood(id,health,count) {
  const amount=foodHealing(id)
  return amount>0 && Number.isFinite(health) && health>0 && health<10 && count>0 ? Math.min(10,health+amount) : null
}
