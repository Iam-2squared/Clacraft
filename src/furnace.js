import { B } from './rules.js'

// A kiln batch belongs to the existing per-account/per-world inventory.
// The physical station is shared; other players cannot claim this batch.
export const smelting = [
  { input: B.sand, output: B.window, seconds: 8 },
  { input: B.soil, output: B.terracotta, seconds: 9 },
  { input: B.copper, output: B.copperTile, seconds: 11 },
  { input: B.stone, output: B.basalt, seconds: 9 },
  { input: B.log, output: B.charcoal, seconds: 7 }
]
export const fuels = [[B.board, 1], [B.log, 1], [B.charcoal, 1]]

export function restoreFurnace(value) {
  if (!value || !Number.isInteger(value.index) || !smelting[value.index] ||
      !Number.isSafeInteger(value.readyAt) || value.readyAt < smelting[value.index].seconds * 1000)
    return null
  return { index: value.index, readyAt: value.readyAt }
}

export function furnaceBatch(bag, index, fuel, current, now, creative = false) {
  if (current || !Number.isInteger(index) || !smelting[index] || !Number.isSafeInteger(now)) return null
  const selected = fuels.find(([id]) => id === fuel)
  if (!selected) return null
  const { input, seconds } = smelting[index]
  const charges = new Map([[input, 1]])
  charges.set(fuel, selected[1] + (charges.get(fuel) ?? 0))
  if (!creative && [...charges].some(([id, amount]) => !(bag[id] >= amount))) return null
  return { job: { index, readyAt: now + seconds * 1000 }, charges: creative ? [] : [...charges] }
}

export function furnaceOutput(value, now) {
  const job = restoreFurnace(value)
  return job && now >= job.readyAt ? smelting[job.index].output : null
}
