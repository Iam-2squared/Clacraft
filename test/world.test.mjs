import { test } from 'node:test'
import assert from 'node:assert/strict'
import { World } from '../src/world.js'
import { R, W, H, key, solid, flower, wet } from '../src/rules.js'
const valley = new World(217)
test('consistent landscape and independent seeds', () => {
  assert.deepEqual(valley.blocks, new World(217).blocks)
  assert.notDeepEqual(valley.blocks, new World(432).blocks)
  assert.ok(valley.blocks.includes(13))
  assert.equal(valley.blocks.length, W * W * H)
})
test('clear spawn, protected floor and valid height cache', () => {
  for (let x = -R; x < R; x++)
    for (let z = -R; z < R; z++) {
      assert.equal(valley.get(x, 0, z), 20)
      assert.ok(solid(valley.get(x, valley.floor(x, z), z)))
    }
  assert.equal(valley.floor(7, 20), 24)
  assert.ok(!solid(valley.get(7, 25, 20)))
  assert.ok(wet(7) && !solid(7) && flower(25))
})
test('restoring elevation after breaking a placed block', () => {
  const i = key(7, 27, 20)
  valley.edit(i, 8)
  assert.equal(valley.floor(7, 20), 27)
  valley.edit(i, 0)
  assert.equal(valley.floor(7, 20), 24)
})
