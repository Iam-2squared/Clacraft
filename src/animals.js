// Anchors sit on open ground in the survival seed. The flat world reuses the
// same locations at its single grass level. Names and health are game-only.
const anchors = [
  ['sheep', 6, 15, 23],
  ['rabbit', 10, 16, 25],
  ['pig', 13, 12, 25],
  ['rabbit', -4, 24, 25],
  ['sheep', 6, 22, 25],
  ['pig', -7, 18, 22],
  ['sheep', 26, 7, 25],
  ['rabbit', -17, 25, 27],
  ['pig', 9, 27, 27],
  ['rabbit', 2, 29, 27],
  ['sheep', -29, -17, 37]
]
export const animalKinds = {
  rabbit: { hp: 2, center: 0.43, radius: 0.52 },
  sheep: { hp: 3, center: 0.63, radius: 0.63 },
  pig: { hp: 3, center: 0.46, radius: 0.60 }
}
export const animalReach = 4
export const animalDelayMs = 470
export const animalRespawnMs = 23000
export function animalAnchor(id, flat) {
  if (!Number.isInteger(id) || !anchors[id]) return null
  const [kind, x, z, y] = anchors[id]
  return { id, kind, x: x + 0.5, y: flat ? 5 : y, z: z + 0.5, hp: animalKinds[kind].hp }
}
export const animalAnchors = flat => anchors.map((_, i) => animalAnchor(i, flat))
export const aliveAnimal = (animal, now) => animal.hp > 0 || (animal.respawn > 0 && animal.respawn <= now)
export function animalRay(origin, dir, a, reach = animalReach, padding = 0) {
  const { center, radius } = animalKinds[a.kind]
  const v = [a.x - origin[0], a.y + center - origin[1], a.z - origin[2]]
  const proj = v[0] * dir[0] + v[1] * dir[1] + v[2] * dir[2]
  const miss = v[0] ** 2 + v[1] ** 2 + v[2] ** 2 - proj ** 2
  const q = (radius + padding) ** 2 - miss
  if (q < 0 || proj < 0) return Infinity
  const front = Math.max(0, proj - Math.sqrt(q))
  return front <= reach ? front : Infinity
}
