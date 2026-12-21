// A single Durable Object serializes writes to each world. These maps only
// live as long as that instance, and are never the authoritative save.
import { H,W } from '../src/rules.js'
const caches=new WeakMap()
const maximum=60000
// Row 0 holds a packed base. Positive IDs mark ranges of 1024 cell keys
// edited since that base. Each range costs one marker, even for many edits.
// The range width is part of the persistent format.
const rangeSize=1024
function markRange(row){
  const id='(1 + '+row+'.i / '+rangeSize+')'
  return 'INSERT INTO terrain_copy_v2(id) VALUES('+id+') ON CONFLICT(id) DO NOTHING;'
}
export function enableWorldCache(sql) {
  if(caches.has(sql))return
  const cache={values:new Map(),checkpoint:false,dirty:false}
  caches.set(sql,cache)
  // Keep v1 invalidation working during a rollback. SQLite runs the v2
  // triggers in the same transaction as changes, including writes by v1.
  try {
    sql('CREATE TABLE IF NOT EXISTS terrain_copy_v1 (id INTEGER PRIMARY KEY, n INTEGER NOT NULL, cells BLOB NOT NULL)')
    for(const op of ['INSERT','UPDATE','DELETE']){
      sql('CREATE TRIGGER IF NOT EXISTS terrain_copy_clear_'+op+' AFTER '+op+' ON changes BEGIN DELETE FROM terrain_copy_v1 WHERE id=1; END')
    }
    sql('CREATE TABLE IF NOT EXISTS terrain_copy_v2 (id INTEGER PRIMARY KEY, n INTEGER, cells BLOB)')
    for(const op of ['INSERT','UPDATE','DELETE']){
      const mark=op==='DELETE'?markRange('OLD'):markRange('NEW')
      sql('CREATE TRIGGER IF NOT EXISTS terrain_range_'+op+' AFTER '+op+' ON changes BEGIN '+mark+' END')
    }
    sql('CREATE TRIGGER IF NOT EXISTS terrain_range_move AFTER UPDATE OF i ON changes WHEN OLD.i != NEW.i BEGIN '+markRange('OLD')+' END')
    cache.checkpoint=true
  } catch(e) {
    if(!/trigger|not authorized|not supported/i.test(String(e)))throw e
    // Some SQLite hosts restrict triggers. Only cache in memory in that case.
  }
}
export function memo(sql,key,load){
  const cache=caches.get(sql)?.values
  if(!cache)return load()
  if(!cache.has(key))cache.set(key,load())
  return cache.get(key)
}
export function invalidate(sql,key){
  caches.get(sql)?.values.delete(key)
}
function unpack(row){
  if(!row||!Number.isSafeInteger(row.n)||row.n<1||row.n>maximum)return null
  const bytes=new Uint8Array(row.cells)
  if(bytes.byteLength!==row.n*4)return null
  const data=new DataView(bytes.buffer),result=new Map()
  for(let j=0;j<row.n;j++){
    const raw=data.getUint32(j*4,true),i=raw>>>8
    if(i<W*W||i>=H*W*W||result.has(i))return null
    result.set(i,raw&255)
  }
  return result
}
function restore(sql,cache){
  const saved=unpack(Array.from(sql('SELECT n,cells FROM terrain_copy_v2 WHERE id=0'))[0])
  if(!saved)return null
  const dirty=new Set(Array.from(sql('SELECT id FROM terrain_copy_v2 WHERE id>0'),r=>r.id))
  if(!dirty.size)return saved
  // Also remove cells deleted or moved by an older release. CROSS JOIN
  // keeps the small range list on the outside of each primary key lookup.
  for(const i of saved.keys())if(dirty.has(1+Math.floor(i/rangeSize)))saved.delete(i)
  let refreshed=0
  for(const {i,b} of sql('SELECT c.i,c.b FROM terrain_copy_v2 d CROSS JOIN changes c '+
    'WHERE d.id>0 AND c.i>=(d.id-1)*? AND c.i<d.id*?',rangeSize,rangeSize)){
    saved.set(i,b)
    refreshed++
  }
  cache.dirty=true
  // Long-running worlds may sleep repeatedly with no final socket close.
  cache.repack=refreshed>=rangeSize || dirty.size>=32
  return saved
}
export function terrain(sql){
  const cache=caches.get(sql)
  if(cache?.values.has('terrain'))return cache.values.get('terrain')
  const restored=cache?.checkpoint && restore(sql,cache)
  const map=restored || (cache?.checkpoint && unpack(Array.from(sql('SELECT n,cells FROM terrain_copy_v1 WHERE id=1'))[0])) ||
    new Map(Array.from(sql('SELECT i,b FROM changes'),r=>[r.i,r.b]))
  if(cache){
    cache.values.set('terrain',map)
    // Bootstrap once, before an idle connection can hibernate without a close.
    if(cache.checkpoint&&(!restored||cache.repack)){
      cache.dirty=true
      if(map.size>=rangeSize)checkpoint(sql)
    }
  }
  return map
}
export function checkpoint(sql){
  const cache=caches.get(sql), map=cache?.values.get('terrain')
  if(!cache?.checkpoint||!cache.dirty||!map?.size||map.size>maximum)return false
  const data=new DataView(new ArrayBuffer(map.size*4))
  let offset=0
  for(const [i,b] of map){
    if(i<W*W||i>=H*W*W||b<0||b>255)return false
    data.setUint32(offset,i*256+b,true)
    offset+=4
  }
  // Replace the base before clearing markers. Replaying an extra range
  // against the new base is harmless, even after an interrupted checkpoint.
  sql('INSERT OR REPLACE INTO terrain_copy_v2(id,n,cells) VALUES(0,?,?)',map.size,new Uint8Array(data.buffer))
  sql('DELETE FROM terrain_copy_v2 WHERE id>0')
  cache.dirty=false
  cache.repack=false
  return true
}
export function blockAt(sql,i){
  if(caches.has(sql))return terrain(sql).get(i)
  return Array.from(sql('SELECT b FROM changes WHERE i=?',i))[0]?.b
}
export function canAdd(sql,i){
  const map=terrain(sql)
  return map.size<maximum||map.has(i)
}
export function storeBlock(sql,i,b){
  sql('INSERT INTO changes(i,b) VALUES(?,?) ON CONFLICT(i) DO UPDATE SET b=excluded.b',i,b)
  const cache=caches.get(sql)
  if(cache){
    cache.values.get('terrain')?.set(i,b)
    cache.dirty=true
  }
}
