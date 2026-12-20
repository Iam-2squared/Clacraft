import { terrain,memo,invalidate } from './world-cache.js'
import { ONE_PLOTS, ONE_PREFERRED_GAP, oneMaterial, onePlot } from '../src/one-block.js'
import { R, coords, key } from '../src/rules.js'

const builtRadius=7, clearanceRadius=3, migrationVersion=1
const fields='slot,mined,physical,previous'
const ready = new WeakSet()
const sites=Array.from({length:ONE_PLOTS},(_,slot)=>{
  const {i,pad}=onePlot(slot), [x,y,z]=coords(i)
  return {slot,x,z,i,pad,clear:[0,1,2].flatMap(d=>[key(x,y+d,z),key(x,y+d,z+1)])}
})
const physicalOf=row=>row.physical ?? row.slot
const dist=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z)
const nearest=(site,others)=>{
  let d=Infinity
  for(const other of others) d=Math.min(d,dist(site,other))
  return d
}

function editedFootprint(sql) {
  const used = new Set(), columns = new Set()
  function touch(i) {
    const [x,,z]=coords(i)
    used.add(i)
    columns.add(key(x,0,z))
  }
  // Include removal records as well: terrain edited then rebuilt is not pristine.
  for(const i of terrain(sql).keys()) touch(i)
  for(const {i} of sql('SELECT i FROM farms')) touch(i)
  const near=(site,r)=>{
    for(let x=Math.max(-R,site.x-r); x<=Math.min(R-1,site.x+r); x++)
      for(let z=Math.max(-R,site.z-r); z<=Math.min(R-1,site.z+1+r); z++)
        if (columns.has(key(x,0,z))) return true
    return false
  }
  return {near, clear:site=>site.clear.every(i=>!used.has(i))}
}

function candidate(occupied, footprint, minimum=0, loose=false) {
  const ids=new Set(occupied.map(site=>site.slot))
  let best=null, score=-1
  for(const site of sites) {
    if(ids.has(site.slot)||!footprint.clear(site)||(!loose&&footprint.near(site,clearanceRadius))) continue
    const gap=nearest(site,occupied)
    // Sites are center-out; once comfortably separated, avoid placing a
    // player at the extreme edge merely to maximize an already-large gap.
    if(gap>=ONE_PREFERRED_GAP) return site
    if(gap>=minimum && gap>score){best=site;score=gap}
  }
  return best
}
export function initializeOneBlock(sql) {
  if(ready.has(sql)) return
  sql('CREATE TABLE IF NOT EXISTS one_block_plots (slot INTEGER PRIMARY KEY, account TEXT UNIQUE NOT NULL, mined INTEGER NOT NULL DEFAULT 0 CHECK(mined>=0), physical INTEGER, previous INTEGER)')
  const columns=new Set(Array.from(sql('PRAGMA table_info(one_block_plots)'),r=>r.name))
  if(!columns.has('physical'))sql('ALTER TABLE one_block_plots ADD COLUMN physical INTEGER')
  if(!columns.has('previous'))sql('ALTER TABLE one_block_plots ADD COLUMN previous INTEGER')
  sql('CREATE UNIQUE INDEX IF NOT EXISTS one_block_physical ON one_block_plots(physical)')
  sql('CREATE TABLE IF NOT EXISTS one_block_layout_version (id INTEGER PRIMARY KEY CHECK(id=1), version INTEGER NOT NULL)')
  ready.add(sql)
}
function upgradeLayout(sql) {
  const [state]=sql('SELECT version FROM one_block_layout_version WHERE id=1')
  if((state?.version??0)>=migrationVersion)return
  const rows=Array.from(sql('SELECT '+fields+' FROM one_block_plots ORDER BY slot'))
  if(rows.length>1){
    const footprint=editedFootprint(sql)
    const fixed=new Set(rows.filter(row=>row.physical!==null || row.mined>=4 || footprint.near(sites[row.slot],builtRadius)).map(row=>row.slot))
    const settled=rows.filter(row=>fixed.has(row.slot)).map(row=>sites[physicalOf(row)])
    const actual=new Map(rows.map(row=>[row.slot,sites[physicalOf(row)]]))
    for(const row of rows) {
      if(fixed.has(row.slot))continue
      const current=actual.get(row.slot)
      if(nearest(current,settled)<33){
        const occupied=[...actual.values()]
        // Never move an existing player to a site below the safety target.
        const next=candidate(occupied,footprint,33)
        if(next){
          sql('UPDATE one_block_plots SET physical=?,previous=? WHERE slot=? AND physical IS NULL',next.slot,row.slot,row.slot)
          actual.set(row.slot,next)
        }
      }
      settled.push(actual.get(row.slot))
    }
  }
  sql('INSERT INTO one_block_layout_version(id,version) VALUES(1,?) ON CONFLICT(id) DO UPDATE SET version=excluded.version',migrationVersion)
}
const pack = row => {
  const {mined,previous}=row
  return { ...onePlot(physicalOf(row)), mined, b:oneMaterial(mined), ...(Number.isInteger(previous) ? {previous:onePlot(previous).i} : {}) }
}
export function getOrCreatePlot(sql, account) {
  if (!/^[0-9a-f]{32}$/.test(account || '')) return null
  initializeOneBlock(sql)
  upgradeLayout(sql)
  const [existing] = sql('SELECT '+fields+' FROM one_block_plots WHERE account=?', account)
  if (existing) return { ...pack(existing), fresh:false }
  const rows=Array.from(sql('SELECT '+fields+' FROM one_block_plots ORDER BY slot'))
  let slot=0
  for(const row of rows) {
    if(row.slot!==slot)break
    slot++
  }
  if(slot>=ONE_PLOTS)return null
  const occupied=rows.map(row=>sites[physicalOf(row)])
  const footprint=editedFootprint(sql)
  const next=candidate(occupied,footprint) ?? candidate(occupied,footprint,0,true)
  if(!next)return null
  const [row] = sql('INSERT INTO one_block_plots(slot,account,physical) VALUES (?,?,?) RETURNING '+fields, slot, account,next.slot)
  invalidate(sql,'plots')
  return { ...pack(row), fresh:true }
}
export function publicOnePlots(sql) {
  return memo(sql,'plots',()=>Array.from(sql('SELECT '+fields+' FROM one_block_plots ORDER BY slot'), row => {
    const {i,pad,b} = pack(row)
    return {i,pad,b}
  }))
}
export function ownedPlot(sql, account) {
  const [row] = sql('SELECT '+fields+' FROM one_block_plots WHERE account=?', account)
  return row ? pack(row) : null
}
export function mineOneBlock(sql, account, expected) {
  if (!Number.isSafeInteger(expected) || expected < 0 || !Number.isSafeInteger(expected + 1)) return null
  const [row] = sql('UPDATE one_block_plots SET mined=mined+1 WHERE account=? AND mined=? RETURNING '+fields, account, expected)
  if(row)invalidate(sql,'plots')
  return row ? {...pack(row),reward:oneMaterial(expected)} : null
}
