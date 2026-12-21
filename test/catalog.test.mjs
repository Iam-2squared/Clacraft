import {animalDrops} from '../src/animals.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { blocks } from '../src/block-catalog.js'
import { B, blockCategories, blockCategory, cropVisual, glassBlock, lightBlock, names, palette, placeable, recipes, solid, storableItem } from '../src/rules.js'
import { smelting, restoreFurnace, furnaceBatch, furnaceOutput } from '../src/furnace.js'
import { oneMaterial } from '../src/one-block.js'
import { ATLAS_ROWS, tileFor, makeAtlas, tint } from '../src/tiles.js'

test('new catalog IDs and display groups are unique, placeable, solid and covered by atlas', () => {
  assert.equal(B.workbench,34)
  assert.equal(B.furnace,35)
  assert.equal(B.charcoal,41)
  assert.equal(B.stairSouth,84)
  assert.equal(palette.length,new Set(palette).size)
  for (const [id,key,title,group,color,,kind] of blocks) {
    assert.equal(B[key],id)
    assert.equal(names[id],title)
    assert.equal(tint[id],color)
    assert.equal(blockCategory(id),group)
    assert.ok(blockCategories.includes(group))
    if(kind==='item') assert.ok(storableItem(id) && !placeable(id) && !solid(id))
    else if(kind==='crop') assert.ok(cropVisual(id) && !placeable(id) && !storableItem(id) && !solid(id))
    else assert.ok(placeable(id) && solid(id))
    for(let face=0;face<6;face++) assert.ok(tileFor(id,face)<8*ATLAS_ROWS)
  }
  assert.ok([B.grass,B.log,B.workbench,B.furnace].every((id,i)=>tileFor(id,!i||i===3?0:2)<128))
  assert.equal(tileFor(B.slab,2),B.board)
  assert.equal(tileFor(B.stairNorth,0),B.board)
  assert.equal(tileFor(B.fence,1),B.board)
  assert.equal(glassBlock(B.amberGlass),true)
  assert.equal(glassBlock(B.riveted),false)
  assert.equal(lightBlock(B.crystalLamp),true)
  assert.equal(lightBlock(B.paperLamp),true)
})

test('late One Block alone provides renewable ingredients for all new workbench and furnace blocks', () => {
  const attainable = new Set(Array.from({length:100},(_,i)=>oneMaterial(72+i)))
  for(const b of Object.values(animalDrops))attainable.add(b)
  const fuels = [B.board,B.log,B.charcoal]
  let before
  do {
    before=attainable.size
    for(const [id,quantity,inputs] of recipes) {
      assert.ok(quantity>0 && inputs.every(([b,n])=>names[b] && n>0))
      assert.equal(inputs.length,new Set(inputs.map(([b])=>b)).size)
      if(inputs.every(([b])=>attainable.has(b))) attainable.add(id)
    }
    if(attainable.has(B.wheatSeed)){attainable.add(B.wheat); attainable.add(B.farmland)}
    if(attainable.has(B.radishSeed)) attainable.add(B.radish)
    if(fuels.some(id=>attainable.has(id))) for(const {input,output} of smelting) if(attainable.has(input)) attainable.add(output)
  } while (before < attainable.size)
  assert.ok(recipes.length>=53)
  for(const [id,,name,,,,kind] of blocks) if(kind!=='crop' && (id<B.stairWest || id>B.stairSouth))
    assert.ok(attainable.has(id), name + ' is missing a renewable ingredient')
})

test('legacy kiln jobs retain their IDs, and new recipes consume fuel and input exactly once', () => {
  assert.deepEqual(smelting.slice(0,5).map(r=>[r.input,r.output]),[[6,10],[2,37],[12,38],[3,39],[4,41]])
  for(let index=5;index<smelting.length;index++){
    const r=smelting[index]
    const bag={ [r.input]:r.amount??1, [B.charcoal]:1 }
    const batch=furnaceBatch(bag,index,B.charcoal,null,100000)
    assert.deepEqual(batch.charges,[[r.input,r.amount??1],[B.charcoal,1]])
    assert.deepEqual(restoreFurnace(batch.job),batch.job)
    assert.equal(furnaceOutput(batch.job,batch.job.readyAt-1),null)
    assert.equal(furnaceOutput(batch.job,batch.job.readyAt),r.output)
    assert.equal(furnaceBatch({},index,B.charcoal,null,100000),null)
  }
})

test('atlas paints different actual pixel motifs; stained windows include real cutouts', () => {
  const tiles = new Map()
  const original = globalThis.document
  const c={fillStyle:'',fillRect(x,y,w,h){
    for (let dy=0;dy<h;dy++) for(let dx=0;dx<w;dx++){
      const px=x+dx,py=y+dy
      if(px<0||px>=128||py<0||py>=ATLAS_ROWS*16) continue
      const id=(px>>4)+(py>>4)*8
      if(!tiles.has(id))tiles.set(id,new Map())
      tiles.get(id).set((px%16)+16*(py%16),c.fillStyle)
    }
  }}
  try {
    globalThis.document={createElement:()=>({getContext:()=>c})}
    assert.equal(makeAtlas().height,ATLAS_ROWS*16)
  } finally {
    if(original===undefined) delete globalThis.document
    else globalThis.document=original
  }
  const signature=id=>JSON.stringify([...tiles.get(id)])
  for(const [id,,,,,,kind] of blocks) assert.ok(tiles.get(id).size>(kind?12:32), 'empty atlas tile ' + id)
  const ids=blocks.filter(row=>row[0]<=79).map(row=>row[0])
  assert.equal(new Set(ids.map(signature)).size,ids.length)
  for(const id of [B.smokeGlass,B.aquaGlass,B.amberGlass,B.latticeGlass])
    assert.ok(tiles.get(id).size<256,'glass should not fill the tile')
})
