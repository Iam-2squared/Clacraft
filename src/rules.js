import { expansionRecipes,gearSpecs } from './expansion.js'
import { blocks, blockData } from './block-catalog.js'

// Save IDs are append-only. Coordinates are centred on the valley.
export const R = 112,
  W = R * 2,
  H = 80,
  SEA = 19,
  CHUNK = 16,
  MAX_PLAYERS = 24
export const B = Object.freeze({
  air: 0,
  grass: 1,
  soil: 2,
  stone: 3,
  log: 4,
  leaf: 5,
  sand: 6,
  water: 7,
  board: 8,
  brick: 9,
  window: 10,
  lamp: 11,
  copper: 12,
  crystal: 13,
  snow: 14,
  fir: 15,
  red: 16,
  white: 17,
  rock: 18,
  gold: 19,
  base: 20,
  rose: 21,
  reed: 22,
  daisy: 23,
  berry: 24,
  fern: 25,
  path: 26,
  blue: 27,
  moss: 28,
  ice: 29,
  pink: 30,
  flow: 31,
  pick: 32,
  drill: 33,
  workbench: 34,
  furnace: 35,
  sandstone: 36,
  terracotta: 37,
  copperTile: 38,
  basalt: 39,
  crate: 40,
  charcoal: 41,
  chest: 110,
  ...Object.fromEntries(blocks.map(([id,key])=>[key,id]))
})
export const names = [
  '空気',
  '草地',
  '土',
  '石',
  '丸太',
  '若葉',
  '砂',
  '水',
  '木の板',
  'レンガ',
  'ガラス',
  '灯り石',
  '銅鉱石',
  '星の結晶',
  '雪',
  '針葉',
  '赤い瓦',
  'しっくい',
  '石積み',
  '黄葉',
  '岩盤',
  'ポピー',
  'ススキ',
  'マーガレット',
  '木の実',
  'シダ',
  '小道',
  '藍色の瓦',
  '苔石',
  '氷',
  '桜の葉',
  '滝',
  '石のつるはし',
  '星のつるはし',
  '作業台',
  'かまど',
  '砂岩',
  '焼き粘土',
  '磨いた銅',
  '磨いた玄武岩',
  '木箱ブロック',
  '木炭',
]
for(const row of blocks)names[row[0]]=row[2]
names[B.chest] = 'チェスト'
export const palette = [
  1, 2, 3, 4, 5, 6, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 7,
  31, 34, 35, 36, 37, 38, 39, 40,
  B.chest, ...blocks.filter(row=>!row[6]).map(row=>row[0])
]
export const bar = [1, 4, 8, 3, 10, 11, 16, 5, 23]
export const tool = b => !!gearSpecs[b]
const placeableIds = new Set(palette)
export const placeable = b => placeableIds.has(b)
const quickFarmItems = new Set([B.wheatSeed,B.radishSeed,B.radish,B.bread,B.roastRadish])
export const quickItem = b => placeable(b) || quickFarmItems.has(b) || blockData[b]?.[6]==='item' || tool(b)
export const storableItem = b => quickItem(b) || tool(b) || b === B.wheat || b === B.charcoal
export const farmItems = Object.freeze([B.wheatSeed,B.radishSeed,B.wheat,B.radish,B.bread,B.roastRadish])
const glassIds = new Set([B.window,B.smokeGlass,B.aquaGlass,B.amberGlass,B.latticeGlass])
export const glassBlock = b => glassIds.has(b)||blockData[b]?.[5]==='stained'
const lightIds = new Set([B.lamp,B.crystalLamp,B.paperLamp])
export const lightBlock = b => lightIds.has(b)||blockData[b]?.[5]==='beacon'
const categories = {
  '自然': [1,2,5,6,7,14,15,19,20,21,22,23,24,25,29,30,31],
  '石材': [3,9,16,18,26,27,28,36,39],
  '木材': [4,8,40],
  '金属': [12,38],
  'ガラス': [10],
  '装飾': [11,13,17,37],
  '設備': [32,33,34,35,41,B.chest],
  '農業・食料': [],'鉱石・素材':[],'道具・剣':[32,33],'防具':[],'織物':[]
}
const basicCategory = Object.fromEntries(Object.entries(categories).flatMap(([category,ids])=>ids.map(id=>[id,category])))
export const blockCategory = b => blockData[b]?.[3] ?? basicCategory[b] ?? 'その他'
export const blockCategories = Object.freeze(Object.keys(categories))
const seedRecipes = [
  [B.wheatSeed, 3, [[B.grass, 1]]],
  [B.radishSeed, 3, [[B.soil, 1], [B.grass, 1]]]
]
export const recipes = [
  [8, 4, [[4, 1]]],
  [B.workbench, 1, [[B.board, 4]]],
  [
    32,
    1,
    [
      [8, 2],
      [3, 3]
    ]
  ],
  [18, 4, [[3, 4]]],
  [
    9,
    4,
    [
      [2, 3],
      [3, 1]
    ]
  ],
  [
    10,
    4,
    [
      [6, 3],
      [4, 1]
    ]
  ],
  [
    11,
    4,
    [
      [12, 1],
      [8, 1]
    ]
  ],
  [
    16,
    6,
    [
      [9, 2],
      [12, 1]
    ]
  ],
  [
    17,
    6,
    [
      [6, 2],
      [3, 1]
    ]
  ],
  [
    27,
    8,
    [
      [13, 1],
      [3, 2]
    ]
  ],
  [
    33,
    1,
    [
      [13, 3],
      [12, 2],
      [8, 2]
    ]
  ],
  [
    28,
    4,
    [
      [3, 3],
      [5, 1]
    ]
  ],
  [
    26,
    3,
    [
      [2, 2],
      [6, 1]
    ]
  ],
  [B.furnace, 1, [[B.stone, 8]]],
  [B.sandstone, 4, [[B.sand, 4]]],
  [B.crate, 2, [[B.board, 3], [B.log, 1]]],
  [B.chest, 1, [[B.board, 8]]],

  // Building catalog. None require survival drops unavailable in One Block.
  [B.stoneBrick, 4, [[B.stone, 4]]],
  [B.carvedStone, 2, [[B.stoneBrick, 2], [B.sand, 1]]],
  [B.sandBrick, 4, [[B.sandstone, 4]]],
  [B.carvedSand, 4, [[B.sandBrick, 4], [B.copper, 1]]],
  [B.blueTile, 4, [[B.chalkTile, 4], [B.crystal, 1]]],
  [B.copperPlate, 2, [[B.copperTile, 2]]],
  [B.patina, 2, [[B.copperPlate, 2], [B.leaf, 1]]],
  [B.riveted, 3, [[B.copperPlate, 2], [B.stone, 1]]],
  [B.goldInlay, 4, [[B.stoneBrick, 4], [B.gold, 1]]],
  [B.endwood, 4, [[B.log, 2]]],
  [B.cedarFrame, 2, [[B.board, 2], [B.log, 1]]],
  [B.whiteBoard, 4, [[B.board, 4], [B.sand, 1]]],
  [B.parquet, 4, [[B.darkBoard, 2], [B.whiteBoard, 2]]],
  [B.woven, 3, [[B.leaf, 2], [B.board, 1]]],
  [B.hedge, 4, [[B.leaf, 4]]],
  [B.goldHedge, 3, [[B.hedge, 3], [B.gold, 1]]],
  [B.roseHedge, 3, [[B.hedge, 3], [B.terracotta, 1], [B.snow, 1]]],
  [B.mossBrick, 4, [[B.stoneBrick, 3], [B.moss, 1]]],
  [B.smokeGlass, 4, [[B.window, 4], [B.charcoal, 1]]],
  [B.aquaGlass, 4, [[B.window, 4], [B.crystal, 1]]],
  [B.amberGlass, 4, [[B.window, 4], [B.copper, 1]]],
  [B.latticeGlass, 4, [[B.window, 3], [B.board, 1]]],
  [B.snowBrick, 4, [[B.snow, 4]]],
  [B.crystalLamp, 2, [[B.lamp, 1], [B.crystal, 1], [B.window, 1]]],
  [B.paperLamp, 2, [[B.lamp, 1], [B.whiteBoard, 1], [B.window, 1]]],
  [B.obsidian, 4, [[B.basalt, 4], [B.crystal, 1]]],
  [B.blueMosaic, 4, [[B.blueTile, 3], [B.chalkTile, 1]]],
  [B.redMosaic, 4, [[B.clinker, 3], [B.chalkTile, 1]]],
  [B.greenMosaic, 4, [[B.patina, 3], [B.chalkTile, 1]]],
  [B.tuff, 4, [[B.stone, 3], [B.sand, 1]]],
  [B.granite, 4, [[B.stone, 3], [B.copper, 1]]],
  [B.pillaredStone, 4, [[B.chalkTile, 2], [B.stoneBrick, 2]]],
  [B.stoneInlay, 4, [[B.slate, 3], [B.crystal, 1]]],

  // Small structural pieces: stair IDs 82–84 are rotated states of ID 81.
  [B.slab, 6, [[B.board, 3]]],
  [B.stair, 4, [[B.board, 6]]],
  [B.fence, 3, [[B.board, 4], [B.log, 1]]],

  // Useful alternate paths to existing rock, foliage and wood materials.
  [B.sand, 2, [[B.stone, 2]]],
  [B.leaf, 2, [[B.grass, 1], [B.log, 1]]],
  [B.white, 2, [[B.snow, 1], [B.sand, 1]]],
  [B.board, 4, [[B.crate, 2]]],
  ...seedRecipes,
  ...expansionRecipes(B)
]
export const handRecipes = [...recipes.slice(0, 3), ...seedRecipes]
export const isBed = b => blockData[b]?.[5]==='bed'
export const cropVisual = b => blockData[b]?.[6] === 'crop'
export const flower = (b) => (b >= 21 && b <= 25) || cropVisual(b)
export const wet = (b) => b === 7 || b === 31
export const solid = (b) => b > 0 && !wet(b) && !flower(b) && blockData[b]?.[6] !== 'item'
export const inside = (x, y, z) => x >= -R && x < R && z >= -R && z < R && y >= 0 && y < H
export const key = (x, y, z) => x + R + W * (z + R + y * W)
export function coords(i) {
  return [(i % W) - R, Math.floor(i / (W * W)), (Math.floor(i / W) % W) - R]
}
export const validRoom = (s) => typeof s === 'string' && /^[CS][A-Z2-9]{7}$/.test(s)
export const clean = (s, n) =>
  typeof s === 'string'
    ? s
        .replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/gu, '')
        .trim()
        .slice(0, n)
    : ''
export function seedOf(str) {
  let n = 2166136261
  for (const ch of str) n = Math.imul(n ^ ch.codePointAt(0), 16777619)
  return n >>> 0
}
export function canCraft(bag, recipe) {
  return recipe[2].every(([id, n]) => (bag[id] || 0) >= n)
}

export const SHARED_WORLD = 'SCLAWLD2'
export const FLAT_WORLD = 'CFLAT222'
export const ONE_WORLD = 'SONE2222'
const worlds = Object.freeze({
  [SHARED_WORLD]: Object.freeze({code:SHARED_WORLD,title:'サバイバル',flat:false,creative:false,seed:seedOf(SHARED_WORLD),storage:'shared-world:v1'}),
  [ONE_WORLD]: Object.freeze({code:ONE_WORLD,title:'ワンブロック',flat:false,one:true,creative:false,seed:seedOf(ONE_WORLD),storage:'oneblock:v1'}),
  [FLAT_WORLD]: Object.freeze({code:FLAT_WORLD,title:'クリエイティブ・フラット',flat:true,creative:true,seed:seedOf(FLAT_WORLD),storage:'creative-flat:v1'})
})
export const worldSpec = code => Object.hasOwn(worlds,code) ? worlds[code] : null
