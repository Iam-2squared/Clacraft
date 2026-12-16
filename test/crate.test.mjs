import test from 'node:test'
import assert from 'node:assert/strict'
import { B } from '../src/rules.js'
import { crateMove, restoreCrate } from '../src/crate.js'
test('a crate has bounded stacks and avoids moving more than the bag contains', () => {
  const bag={[B.log]:99,[B.pick]:1}, stash={[B.log]:62}
  assert.equal(crateMove(bag,stash,B.log,'store',true),2)
  assert.equal(crateMove(bag,stash,B.log,'store',false),1)
  assert.equal(crateMove(bag,stash,B.log,'take',true),62)
  assert.equal(crateMove(bag,stash,B.pick,'store',true),0)
  const full=Object.fromEntries([1,2,3,4,5,6,8,9,10,11,12,13].map(i=>[i,1]))
  assert.equal(crateMove(bag,full,B.window,'store',true),0)
  assert.equal(crateMove({[B.crate]:2},full,B.crate,'store',true),0)
})
test('crate restore ignores old missing data, invalid items and counts',()=>{
  assert.deepEqual(restoreCrate(undefined),{})
  assert.deepEqual(restoreCrate({[B.log]:128,[B.pick]:1,[B.charcoal]:-2,999:2}),{[B.log]:64})
})
