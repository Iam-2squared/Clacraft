import { B, placeable } from './rules.js'
import { restoreStorageSlots } from './chest.js'

// In saves through 1.0.19 a personal box was a dictionary of at most 12
// block IDs. New saves contain fixed cells, including holes and tool wear.
// All wooden boxes in one world reference the same private record.
export function restorePersonalBox(value) {
  const items = Array.isArray(value?.slots) ? value.slots :
    Object.entries(restoreCrate(value)).map(([id,n])=>({b:Number(id),n}))
  return {slots:restoreStorageSlots(items)}
}

// Legacy dictionary format only.
const legacyKinds = 12
export const crateStack = 64
export const crateAccepts = b => Number.isInteger(b) && (placeable(b) || b === B.charcoal)

export function restoreCrate(value) {
  const stash = {}
  if (!value || typeof value !== 'object') return stash
  for (const [key,count] of Object.entries(value)) {
    if (Object.keys(stash).length >= legacyKinds) break
    const b = Number(key)
    if (crateAccepts(b) && Number.isSafeInteger(count) && count > 0) stash[b] = Math.min(crateStack,count)
  }
  return stash
}
export function crateMove(bag, stash, b, direction, all) {
  if (!crateAccepts(b)) return 0
  if (direction === 'take') return Math.min(stash[b] || 0,all ? crateStack : 1)
  if (direction !== 'store' || (!stash[b] && Object.keys(stash).length >= legacyKinds)) return 0
  return Math.min(bag[b] || 0, crateStack-(stash[b] || 0), all ? crateStack : 1)
}
