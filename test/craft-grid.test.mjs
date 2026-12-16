import test from 'node:test'
import assert from 'node:assert/strict'
import { B, handRecipes, recipes } from '../src/rules.js'
import { gridRecipes, applyGridDebit, recipeDiagram } from '../src/craft-grid.js'
const slot=(b,n=1)=>({b,n})
test('2x2 workbench needs boards in all four cells and only consumes one from each',()=>{
  const cells=[slot(B.board,8),slot(B.board),slot(B.board),slot(B.board)]
  const plan=gridRecipes(cells,2,handRecipes).find(x=>x.recipe[0]===B.workbench)
  assert.deepEqual(plan.debit,[1,1,1,1])
  assert.deepEqual(applyGridDebit(cells,plan.debit),[slot(B.board,7),null,null,null])
  assert.equal(gridRecipes([slot(B.board,4),null,null,null],2,handRecipes).length,0)
})
test('3x3 furnace ring and both stair orientations match; unrelated items invalidate the pattern',()=>{
  const ring=Array.from({length:9},(_,i)=>i===4?null:slot(B.stone))
  assert.ok(gridRecipes(ring,3,recipes).some(x=>x.recipe[0]===B.furnace))
  assert.equal(gridRecipes(ring.map((c,i)=>i===4?slot(B.stone):c),3,recipes).some(x=>x.recipe[0]===B.furnace),false)
  for(const direction of [0,2]){
    const stairs=Array.from({length:9},(_,i)=>Math.abs(direction-i%3)<=Math.floor(i/3)?slot(B.board):null)
    assert.ok(gridRecipes(stairs,3,recipes).some(x=>x.recipe[0]===B.stair))
  }
})
test('ordinary shapeless recipe works anywhere and never debits more than its required input',()=>{
  const input=[null,null,null,slot(B.log,9)]
  const plank=gridRecipes(input,2,handRecipes).find(x=>x.recipe[0]===B.board)
  assert.deepEqual(plank.debit,[0,0,0,1])
  assert.equal(applyGridDebit(input,plank.debit)[3].n,8)
  assert.equal(gridRecipes([slot(B.stone),null,null,slot(B.log)],2,handRecipes).length,0)
})
test('recipe-book diagrams match every supported recipe without changing the ingredients',()=>{
  for(const [size,list] of [[2,handRecipes],[3,recipes]]) {
    for(const recipe of list) {
      const before=JSON.stringify(recipe)
      const plan=recipeDiagram(recipe,size)||recipeDiagram(recipe,3)
      assert.ok(plan,'missing diagram for '+recipe[0])
      assert.ok(gridRecipes(plan.cells,Math.sqrt(plan.cells.length),list).some(x=>x.recipe===recipe),'invalid diagram for '+recipe[0])
      assert.equal(JSON.stringify(recipe),before)
    }
  }
})
