// A single Durable Object serializes writes to each world. These maps only
// live as long as that instance, and are never the authoritative save.
import { H,W } from '../src/rules.js'
const caches=new WeakMap()
const maximum=60000
export function enableWorldCache(sql) {
  if(caches.has(sql))return
  const cache={values:new Map(),checkpoint:false,dirty:false}
  caches.set(sql,cache)
  // Keep the original changes table for recovery/older releases. SQLite
  // invalidates the packed copy in the same transaction as ANY terrain edit.
  try {
    sql('CREATE TABLE IF NOT EXISTS terrain_copy_v1 (id INTEGER PRIMARY KEY, n INTEGER NOT NULL, cells BLOB NOT NULL)')
    for(const op of ['INSERT','UPDATE','DELETE']){
      sql('CREATE TRIGGER IF NOT EXISTS terrain_copy_clear_'+op+' AFTER '+op+' ON changes BEGIN DELETE FROM terrain_copy_v1 WHERE id=1; END')
    }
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
export function terrain(sql){
  return memo(sql,'terrain',()=>{
    const cache=caches.get(sql)
    if(cache?.checkpoint){
      const saved=unpack(Array.from(sql('SELECT n,cells FROM terrain_copy_v1 WHERE id=1'))[0])
      if(saved)return saved
      cache.dirty=true
    }
    return new Map(Array.from(sql('SELECT i,b FROM changes'),r=>[r.i,r.b]))
  })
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
  // This optional row is written when play ends, never on each block.
  sql('INSERT OR REPLACE INTO terrain_copy_v1(id,n,cells) VALUES(1,?,?)',map.size,new Uint8Array(data.buffer))
  cache.dirty=false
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
