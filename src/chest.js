import { H, W, coords, storableItem } from './rules.js'
import { retainedWear } from './equipment.js'
import { stackLimit } from './item-slots.js'
import { inventoryShape } from './block-shapes.js'

export const chestSlots = 27
export const maxChestRecords = 96
export const canStoreChest = storableItem
export const chestStackLimit = stackLimit
export const validChestCell = i => Number.isInteger(i) && i >= W * W && i < W * W * H
export const emptyChest = () => Array(chestSlots).fill(null)

export function restoreStorageSlots(items) {
  const slots = emptyChest()
  // Preserve valid counts on old saves, rather than clipping records when an
  // item-specific stack limit changes. New transfers obey the limit.
  for (let j = 0; j < chestSlots; j++) {
    const item=items[j], b=inventoryShape(item?.b)
    if (canStoreChest(b) && Number.isSafeInteger(item?.n) && item.n>0) slots[j]={b,n:item.n,...retainedWear(item)}
  }
  return slots
}

// An account's inventory and these records are stored in the same world save.
// One record is tied to a block index, not to a global shared stash.
export function restoreChests(data) {
  const result = {}
  if (!data || typeof data !== 'object' || Array.isArray(data)) return result
  for (const [key, record] of Object.entries(data)) {
    const i = Number(key)
    if (!validChestCell(i) || !record || !Array.isArray(record.slots)) continue
    const slots = restoreStorageSlots(record.slots)
    if (slots.some(Boolean)) result[i]={slots,recover:record.recover === true}
  }
  return result
}

export function chestDistance(position, i) {
  if (!validChestCell(i) || !position) return Infinity
  const [x,y,z] = coords(i)
  return Math.hypot(position.x - x - .5, position.y + 1.5 - y - .5, position.z - z - .5)
}
export function chestPut(slots, slot, b, n, limit = chestStackLimit, source = null) {
  b=inventoryShape(b)
  if (!canStoreChest(b)||!Number.isSafeInteger(n)||n<1||
    !Number.isInteger(slot)||slot<0||slot>=slots.length) return 0
  const target=slots[slot], cap=limit(b)
  if (!Number.isSafeInteger(cap)||cap<1||(target&&target.b!==b)) return 0
  const moved=Math.min(n,Math.max(0,cap-(target?.n??0)))
  if (moved) slots[slot]={b,n:(target?.n??0)+moved,...(source?.b===b?retainedWear(source):{})}
  return moved
}
export function chestExtract(slots, slot, amount, limit = chestStackLimit) {
  if (!Number.isInteger(slot)||slot<0||slot>=slots.length||!Number.isSafeInteger(amount)||amount<=0) return null
  const cell = slots[slot]
  if (!cell || !canStoreChest(cell.b)) return null
  const cap = limit(cell.b)
  if (!Number.isSafeInteger(cap) || cap < 1) return null
  const n = Math.min(amount,cell.n,cap)
  cell.n -= n
  if (!cell.n) slots[slot] = null
  return {b:cell.b,n,...retainedWear(cell)}
}
export function markRecovered(chests, i) {
  if (chests[i]) chests[i].recover = true
}
export function reconcileChests(chests, hasPlacedChest) {
  for (const i of Object.keys(chests)) {
    if (!hasPlacedChest(Number(i))) markRecovered(chests,i)
  }
}
