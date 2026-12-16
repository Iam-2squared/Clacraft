import test from 'node:test'
import assert from 'node:assert/strict'
import { B, canCraft, handRecipes, names, palette, recipes, tool } from '../src/rules.js'
import { furnaceBatch, furnaceOutput, restoreFurnace, smelting } from '../src/furnace.js'
import { ATLAS_ROWS, tileFor } from '../src/tiles.js'
import { read, saveGame } from '../src/storage.js'

test('survival progression: gather logs, craft a workbench, then make a furnace from stone', () => {
  const bag = { [B.log]: 1, [B.stone]: 8 }
  const craft = recipe => {
    assert.equal(canCraft(bag, recipe), true)
    for (const [id, amount] of recipe[2]) bag[id] -= amount
    bag[recipe[0]] = (bag[recipe[0]] || 0) + recipe[1]
  }
  craft(handRecipes.find(r => r[0] === B.board))
  craft(handRecipes.find(r => r[0] === B.workbench))
  assert.equal(handRecipes.some(r => r[0] === B.furnace), false)
  craft(recipes.find(r => r[0] === B.furnace))
  assert.equal(bag[B.board], 0)
  assert.equal(bag[B.log], 0)
  assert.equal(bag[B.stone], 0)
  assert.equal(bag[B.workbench], 1)
  assert.equal(bag[B.furnace], 1)
})

test('new blocks keep old tool IDs, can be placed, and use atlas tiles within the allocated rows', () => {
  assert.equal(B.pick, 32)
  assert.equal(B.drill, 33)
  assert.equal(tool(B.workbench), false)
  assert.ok(!palette.includes(B.charcoal) && !palette.includes(B.pick))
  for (const block of [B.workbench, B.furnace, B.sandstone, B.terracotta, B.copperTile, B.basalt, B.crate]) {
    assert.ok(palette.includes(block))
    assert.ok(names[block])
    for (let face = 0; face < 6; face++) assert.ok(tileFor(block, face) < ATLAS_ROWS * 8)
  }
  assert.notEqual(tileFor(B.grass, 0), tileFor(B.workbench, 0))
  assert.notEqual(tileFor(B.log, 2), tileFor(B.furnace, 0))
})

test('furnace checks and combines fuel cost, and output cannot be taken early', () => {
  const t = 100_000
  const i = smelting.findIndex(x => x.output === B.charcoal)
  assert.equal(furnaceBatch({ [B.log]: 1 }, i, B.log, null, t), null)
  const batch = furnaceBatch({ [B.log]: 2 }, i, B.log, null, t)
  assert.deepEqual(batch.charges, [[B.log, 2]])
  assert.equal(furnaceBatch({ [B.log]: 3 }, i, B.log, batch.job, t), null)
  assert.equal(furnaceOutput(batch.job, batch.job.readyAt - 1), null)
  assert.equal(furnaceOutput(batch.job, batch.job.readyAt), B.charcoal)
  assert.equal(furnaceBatch({ [B.log]: 9 }, i, B.sand, null, t), null)
  assert.deepEqual(furnaceBatch({}, i, B.board, null, t, true).charges, [])
})

test('a saved batch restores for the same player and world and keeps its wall-clock deadline', () => {
  const slots = new Map()
  globalThis.localStorage = { getItem: k => slots.get(k), setItem: (k, v) => slots.set(k, v) }
  const t = 200_000
  const i = smelting.findIndex(x => x.output === B.terracotta)
  const batch = furnaceBatch({ [B.soil]: 1, [B.board]: 1 }, i, B.board, null, t)
  assert.deepEqual(batch.charges, [[B.soil, 1], [B.board, 1]])
  assert.equal(saveGame({ id:'survival:user-a', name:'会場', room:true, furnace:batch.job }, {}), true)
  assert.equal(read('save:survival:user-b'), null)
  assert.equal(read('save:creative:user-a'), null)
  const job = restoreFurnace(read('save:survival:user-a').furnace)
  assert.deepEqual(job, batch.job)
  assert.equal(furnaceOutput(job, t + 60_000), B.terracotta)
  assert.equal(restoreFurnace({ index: 800, readyAt: t }), null)
  assert.equal(restoreFurnace({ index: i, readyAt: NaN }), null)
})
