import { H, key, solid, wet } from '../src/rules.js'
import { animalAnchors, animalAnchor, aliveAnimal, animalRay, animalDelayMs, animalRespawnMs } from '../src/animals.js'

export function initAnimals(sql) {
  sql('CREATE TABLE IF NOT EXISTS fauna (id INTEGER PRIMARY KEY, hp INTEGER NOT NULL, respawn INTEGER NOT NULL)')
}
const accountChange = (sql, x, y, z) =>
  Array.from(sql('SELECT b FROM changes WHERE i=?', key(x, y, z)))[0]?.b
export function validAnimalGround(sql, a) {
  if (a.y <= 0 || a.y >= H - 1) return false
  const x = Math.floor(a.x), z = Math.floor(a.z)
  const base = accountChange(sql, x, a.y - 1, z), at = accountChange(sql, x, a.y, z)
  return (base === undefined || solid(base)) && (at === undefined || (!solid(at) && !wet(at)))
}
export function animalSnapshot(sql, flat, now = Date.now()) {
  const saved = new Map(Array.from(sql('SELECT id,hp,respawn FROM fauna'), r => [r.id, r]))
  return animalAnchors(flat).map(a => {
    const row = saved.get(a.id)
    return row && !(row.hp === 0 && row.respawn <= now) ? { ...a, hp: row.hp, respawn: row.respawn } : a
  })
}
export function hitAnimal(sql, player, id, flat, now = Date.now()) {
  if (!player.pos || now - (player.attack ?? 0) < animalDelayMs) return null
  const a = animalAnchor(id, flat)
  if (!a || !validAnimalGround(sql, a)) return null
  const [x, y, z, yaw, pitch] = player.pos
  const dir = [-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)]
  if (!Number.isFinite(animalRay([x, y + 1.56, z], dir, a, undefined, 0.19))) return null
  const row = Array.from(sql('SELECT hp,respawn FROM fauna WHERE id=?', id))[0]
  if (row && !aliveAnimal(row, now)) return null
  const hp = Math.max(0, (row && row.hp > 0 ? row.hp : a.hp) - 1)
  const respawn = hp ? 0 : now + animalRespawnMs
  sql('INSERT INTO fauna (id,hp,respawn) VALUES (?,?,?) ON CONFLICT(id) DO UPDATE SET hp=excluded.hp,respawn=excluded.respawn', id, hp, respawn)
  player.attack = now
  return { ...a, hp, respawn }
}
