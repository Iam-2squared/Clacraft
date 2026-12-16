import { kilnExtras } from './expansion.js'
import { B } from './rules.js'

// A kiln batch belongs to the existing per-account/per-world inventory.
// The physical station is shared; other players cannot claim this batch.
export const smelting = [
  { input: B.sand, output: B.window, seconds: 8 },
  { input: B.soil, output: B.terracotta, seconds: 9 },
  { input: B.copper, output: B.copperTile, seconds: 11 },
  { input: B.stone, output: B.basalt, seconds: 9 },
  { input: B.log, output: B.charcoal, seconds: 7 },
  // The first five indices are part of persisted furnace jobs.
  { input: B.basalt, output: B.slate, seconds: 8 },
  { input: B.brick, output: B.clinker, seconds: 10 },
  { input: B.white, output: B.chalkTile, seconds: 9 },
  { input: B.terracotta, output: B.inkTile, seconds: 11 },
  { input: B.board, output: B.darkBoard, seconds: 6 },
  { input: B.sandBrick, output: B.carvedSand, seconds: 10 },
  { input: B.hedge, output: B.charcoal, seconds: 7 },
  { input: B.copperPlate, output: B.riveted, seconds: 9 },
  { input: B.sandstone, output: B.white, seconds: 8 },
  { input: B.wheat, amount: 3, output: B.bread, seconds: 8 },
  { input: B.radish, output: B.roastRadish, seconds: 5 },
  ...kilnExtras
]
export const fuels = [[B.board, 1], [B.log, 1], [B.charcoal, 1], [B.darkBoard, 1], [B.whiteBoard, 1]]

export function restoreFurnace(value) {
  if (!value || !Number.isInteger(value.index) || !smelting[value.index] ||
      !Number.isSafeInteger(value.readyAt) || value.readyAt < smelting[value.index].seconds * 1000)
    return null
  return { index: value.index, readyAt: value.readyAt, ...(fuels.some(([id])=>id===value.fuel) ? {fuel:value.fuel} : {}) }
}

export function furnaceBatch(bag, index, fuel, current, now, creative = false) {
  if (current || !Number.isInteger(index) || !smelting[index] || !Number.isSafeInteger(now)) return null
  const selected = fuels.find(([id]) => id === fuel)
  if (!selected) return null
  const { input, amount = 1, seconds } = smelting[index]
  const charges = new Map([[input, amount]])
  charges.set(fuel, selected[1] + (charges.get(fuel) ?? 0))
  if (!creative && [...charges].some(([id, amount]) => !(bag[id] >= amount))) return null
  return { job: { index, readyAt: now + seconds * 1000 }, charges: creative ? [] : [...charges] }
}

export function furnaceOutput(value, now) {
  const job = restoreFurnace(value)
  return job && now >= job.readyAt ? smelting[job.index].output : null
}
