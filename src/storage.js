const prefix = 'clacraft:1:'
export function read(id, fallback = null) {
  try {
    return JSON.parse(localStorage.getItem(prefix + id)) ?? fallback
  } catch {
    return fallback
  }
}
export function write(id, value) {
  try {
    localStorage.setItem(prefix + id, JSON.stringify(value))
    return true
  } catch {
    return false
  }
}
export function discard(id) {
  try {
    localStorage.removeItem(prefix + id)
  } catch {
    return false
  }
  return true
}
export function saveGame(game, player) {
  const { id, name, creative, seed, slot, bag, belt, phase, world } = game
  const info = { id, name, creative, seed, updated: Date.now() }
  const ok = write('save:' + id, {
    ...info,
    player,
    ...(Number.isInteger(game.one?.i) ? {oneCore:game.one.i} : {}),
    bag,
    belt,
    ...(game.stock ? {stock:game.stock} : {}),
    slot,
    phase,
    creativeArmor:game.creativeArmor,
    ...(Number.isInteger(game.bed)?{bed:game.bed}:{}),
    furnace: game.furnace ?? null,
    kilns: game.kilns,
    utility: game.utility,
    ...(game.chests ? {chests:game.chests} : {}),
    ...(game.stash ? {stash:game.stash} : {}),
    changes: game.room ? [] : [...world.changes]
  })
  if (!ok) return false
  const index = game.room ? 'recent' : 'worlds'
  const list = read(index, []).filter((item) => item.id !== id)
  list.unshift(info)
  // Only shorten the recent list. An older invite must still restore its owner's bag.
  if (game.room && list.length > 5) list.length = 5
  return write(index, list)
}
