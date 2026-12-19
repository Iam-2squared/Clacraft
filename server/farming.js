import { B, coords } from '../src/rules.js'
import { oneReserved } from '../src/one-block.js'
import { cropAirCell, cropForSeed, cropSoilCell, farmSoil, growthRemaining, validFarmSoilCell } from '../src/farming.js'

const cropLimit = 384
const playerCropLimit = 48
export function initFarms(sql) {
  sql('CREATE TABLE IF NOT EXISTS farms (i INTEGER PRIMARY KEY, seed INTEGER NOT NULL, ready_at INTEGER NOT NULL, owner TEXT NOT NULL)')
  sql('CREATE INDEX IF NOT EXISTS farms_owner ON farms(owner)')
}
const plantRecord = ({i,seed,ready_at}) => ({i,seed,readyAt:ready_at})
const statement = 'SELECT i,seed,ready_at,owner FROM farms WHERE i=?'
export const farmSnapshot = sql => Array.from(sql('SELECT i,seed,ready_at FROM farms ORDER BY i'),plantRecord)
export function isFarmWorld(options) {
  return !!(options.one || options.flat)
}
export function occupiedFarmCell(sql,i) {
  return !!Array.from(sql('SELECT i FROM farms WHERE i=? OR i=?',i,cropSoilCell(i)))[0]
}
function soilBlock(sql, i, options) {
  const block=options.terrain ? options.terrain.get(sql,i) : Array.from(sql('SELECT b FROM changes WHERE i=?',i))[0]?.b
  if(block!==undefined) return block
  // Farm worlds are either the empty One Block void or the exact flat seed.
  if(!options.flat)return B.air
  const y=coords(i)[1]
  return y===4 ? B.grass : y>=2 && y<=3 ? B.soil : y===1 ? B.stone : y===0 ? B.base : B.air
}
export function farmAction(sql,p,m,options,now) {
  const i=m.i, account=p.account
  if(!/^[0-9a-f]{32}$/.test(account||'') || !validFarmSoilCell(i) || !['plant','harvest'].includes(m.action))
    return {error:'invalid'}
  if(options.one && (oneReserved(i) || oneReserved(cropAirCell(i)))) return {error:'reserved'}
  const [x,y,z]=coords(i)
  if(!p.pos || Math.hypot(x+0.5-p.pos[0], y+0.86-p.pos[1], z+0.5-p.pos[2])>6.6) return {error:'range'}
  if(now-(p.farm||0)<220) return {error:'wait'}
  const row=Array.from(sql(statement,i))[0]
  if(m.action==='plant') {
    const crop=cropForSeed(m.seed)
    if(!crop || row || !farmSoil(soilBlock(sql,i,options)) || soilBlock(sql,cropAirCell(i),options)!==B.air)
      return {error:'soil'}
    const [counts]=sql('SELECT COUNT(*) AS total,SUM(CASE WHEN owner=? THEN 1 ELSE 0 END) AS owned FROM farms',account)
    if(counts.total>=cropLimit || counts.owned>=playerCropLimit) return {error:'limit'}
    const terrain=options.terrain
    const prev=terrain ? terrain.get(sql,i) : Array.from(sql('SELECT b FROM changes WHERE i=?',i))[0]?.b
    if(prev===undefined && (terrain ? terrain.full(sql) : Array.from(sql('SELECT COUNT(*) AS n FROM changes'))[0].n>=60000)) return {error:'limit'}
    const readyAt=now+crop.growMs
    sql('INSERT INTO changes(i,b) VALUES(?,?) ON CONFLICT(i) DO UPDATE SET b=excluded.b',i,B.farmland)
    terrain?.record(i,B.farmland)
    sql('INSERT INTO farms(i,seed,ready_at,owner) VALUES(?,?,?,?)',i,crop.seed,readyAt,account)
    p.farm=now
    return {row:{i,seed:crop.seed,readyAt}, consume:crop.seed}
  }
  if(!row) return {error:'empty'}
  if(row.owner!==account) return {error:'owner'}
  if(row.ready_at>now) return {error:'growing',seconds:growthRemaining(plantRecord(row),now)}
  const crop=cropForSeed(row.seed)
  if(!crop || !Array.from(sql('DELETE FROM farms WHERE i=? AND owner=? RETURNING i',i,account))[0]) return {error:'empty'}
  p.farm=now
  return {row:null, reward:[[crop.produce,crop.seed===B.wheatSeed ? 3 : 2],[crop.seed,2]]}
}
