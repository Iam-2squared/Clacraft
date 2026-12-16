import { test } from 'node:test'
import assert from 'node:assert/strict'
import { saveGame, read } from '../src/storage.js'
test('save solo edits locally, retain personal gear beyond the recent rooms list', () => {
  const data = new Map()
  globalThis.localStorage = {
    setItem: (k, v) => data.set(k, v),
    getItem: (k) => data.get(k),
    removeItem: (k) => data.delete(k)
  }
  const world = { changes: new Map([[452001, 8]]) }
  const bag = { 4: 12 }
  saveGame({ id: 'solo', room: false, world, bag }, { x: 7 })
  assert.deepEqual(read('save:solo').changes, [[452001, 8]])
  for (const suffix of ['A', 'B', 'C', 'D', 'E', 'F'])
    saveGame({ id: 'CTEST22' + suffix, room: true, world, bag }, { x: 10 })
  assert.deepEqual(read('save:CTEST22A').changes, [])
  assert.deepEqual(read('save:CTEST22A').bag, bag)
  assert.equal(read('recent').length, 5)
  assert.equal(read('worlds')[0].id, 'solo')
  delete globalThis.localStorage
})
