import test from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { join, receive, leave, initialize, snapshot, createTerrainCache } from '../server/room.js'
import { B, key, coords, validRoom, MAX_PLAYERS } from '../src/rules.js'
function room(initialTerrain) {
  let terrain = initialTerrain
  const statements = []
  const db = new DatabaseSync(':memory:'),
    sql = (q, ...args) => { statements.push(q); return db.prepare(q).all(...args) }
  initialize(sql)
  const peers = []
  function add(name, kgsName, options = {}) {
    const peer = {
      readyState: 1,
      log: [],
      serializeAttachment(p) {
        this.p = p
      },
      deserializeAttachment() {
        return this.p
      },
      close(code) {
        this.closed = code
      },
      send(m) {
        this.log.push(JSON.parse(m))
      },
      emit(m) {
        receive(this, JSON.stringify(m), peers, sql, {...options,terrain})
      }
    }
    peers.push(peer)
    join(peer, peers, sql, new URL('https://test/?name=' + name), undefined, !!kgsName, {...options,kgsName,terrain})
    return peer
  }
  return { peers, sql, add, statements, restart: () => { terrain = createTerrainCache() } }
}
test('coordinate and room validation', () => {
  assert.deepEqual(coords(key(-10, 70, 111)), [-10, 70, 111])
  assert.ok(validRoom('CABCDE98'))
  assert.ok(!validRoom('X<body>'))
})
test('peers, optimistic conflicts, SQL restoration and ephemeral chat', () => {
  const { add, peers, sql } = room(),
    a = add('A'),
    b = add('B')
  assert.equal(b.log[0].players[0].id, a.p.id)
  assert.equal(b.log[0].epoch, a.log[0].epoch)
  for (const p of peers) p.emit({ t: 'move', pos: [0, 20, 1, 0, 0] })
  const i = key(2, 21, 3)
  a.emit({ t: 'edit', i, b: 3, old: 0 })
  assert.equal(b.log.at(-1).b, 3)
  b.emit({ t: 'edit', i, b: 8, old: 0 })
  assert.deepEqual(b.log.at(-1), { t: 'deny', i, b: 3 })
  b.emit({ t: 'chat', text: 'こんにちは' })
  assert.equal(a.log.at(-1).text, 'こんにちは')
  leave(a, peers)
  assert.equal(b.log.at(-1).t, 'leave')
  initialize(sql)
  assert.deepEqual(snapshot(sql), [[i, 3]])
  assert.deepEqual(add('C').log[0].changes, [[i, 3]])
})
test('room limit, bounds, distance and invalid payloads', () => {
  const { add, sql } = room(),
    a = add('A')
  a.emit({ t: 'move', pos: [0, 20, 1, 0, 0] })
  a.emit({ t: 'edit', i: key(70, 20, 1), b: 3, old: 0 })
  assert.equal(a.log.at(-1).t, 'deny')
  a.emit({ t: 'edit', i: 1, b: 1, old: 3 })
  assert.equal(a.closed, 4002)
  assert.deepEqual(snapshot(sql), [])
  for (let i = 1; i < MAX_PLAYERS; i++) add('user')
  assert.equal(add('extra').closed, 4001)
})
test('each room has a separate ledger, chat and presence', () => {
  const first = room(),
    other = room()
  const a = first.add('A'),
    b = other.add('B')
  a.emit({ t: 'move', pos: [0, 25, 0, 0, 0] })
  a.emit({ t: 'edit', i: key(2, 25, -1), b: 8, old: 0 })
  a.emit({ t: 'chat', text: 'abc' })
  assert.deepEqual(snapshot(other.sql), [])
  assert.equal(b.log.length, 1)
  assert.equal(b.log[0].players.length, 0)
})

test('join, roster and chat use untruncated KGS names supplied by the server', () => {
  const { add } = room()
  const name = 'Ａｏ  太郎🌱 — 星を見にいこう'
  const a = add('Spoof', name), b = add('Spoof2', 'みどり')
  assert.equal(a.log[0].name, name)
  assert.equal(b.log[0].players[0].name, name)
  assert.equal(a.log.at(-1).name, 'みどり')
  a.emit({ t: 'chat', name: 'Spoof', text: 'こんにちは' })
  assert.equal(b.log.at(-1).name, name)
})

test('stations and new building blocks can be placed, broadcast, and removed by another peer', () => {
  const { add, sql } = room()
  const a = add('A'), b = add('B')
  a.emit({ t: 'move', pos: [0, 20, 1, 0, 0] })
  b.emit({ t: 'move', pos: [0, 20, 1, 0, 0] })
  for (const [num, block] of [B.workbench, B.furnace, B.copperTile].entries()) {
    const i = key(0, 21 + num, 1)
    a.p.edit = 0
    b.p.edit = 0
    a.emit({ t: 'edit', i, b: block, old: 0 })
    assert.equal(b.log.at(-1).b, block)
    assert.equal(new Map(snapshot(sql)).get(i), block)
    b.emit({ t: 'edit', i, b: 0, old: block })
    assert.equal(a.log.at(-1).b, 0)
    assert.equal(new Map(snapshot(sql)).get(i), 0)
  }
})
test('equipped pieces and selected tool reach the next player and late joiners',()=>{
 const {add}=room(), a=add('A'), b=add('B')
 a.emit({t:'gear',items:[B.ironHead,B.starSword,0,B.clothFeet,B.starGuard,B.ironPick]})
 const valid=[B.ironHead,0,0,B.clothFeet,B.starGuard,B.ironPick]
 assert.deepEqual(b.log.at(-1).items,valid)
 assert.deepEqual(add('C').log[0].players[0].gear,valid)
 a.emit({t:'gear',items:[0,0,0,0,0,B.ironHead]})
 assert.deepEqual(b.log.at(-1).items,[0,0,0,0,0,0])
})

test('cached join reuses the SQLite snapshot, writes through to peers and survives a wake', () => {
  const {add,sql,statements,restart} = room(createTerrainCache())
  const existing = key(1,21,1), placement = key(2,21,1)
  sql('INSERT INTO changes(i,b) VALUES(?,?)',existing,0)
  const a=add('A'), b=add('B')
  assert.deepEqual(b.log[0].changes, [[existing,0]])
  assert.equal(statements.filter(q=>q==='SELECT i,b FROM changes').length,1)
  a.emit({t:'move',pos:[0,20,1,0,0]})
  a.emit({t:'edit',i:placement,b:B.workbench,old:0})
  assert.equal(b.log.at(-1).b,B.workbench)
  assert.deepEqual(add('C').log[0].changes,[[existing,0],[placement,B.workbench]])
  assert.equal(statements.filter(q=>q==='SELECT i,b FROM changes').length,1)
  assert.equal(statements.filter(q=>q==='SELECT COUNT(*) AS n FROM changes').length,0)
  restart()
  assert.deepEqual(add('D').log[0].changes, [[existing,0],[placement,B.workbench]])
  assert.equal(statements.filter(q=>q==='SELECT i,b FROM changes').length,2)
})

test('farmland survives the cached join path without a repeated terrain scan',()=>{
  const {add,statements} = room(createTerrainCache())
  const i=key(0,4,1)
  const a=add('A','A',{flat:true,account:'a'.repeat(32)})
  a.emit({t:'move',pos:[0,5,1,0,0]})
  a.emit({t:'farm',i,action:'plant',seed:B.wheatSeed})
  assert.equal(a.log.at(-1).t,'farm')
  assert.deepEqual(add('B','B',{flat:true}).log[0].changes,[[i,B.farmland]])
  assert.equal(statements.filter(q=>q==='SELECT i,b FROM changes').length,1)
  assert.equal(statements.filter(q=>q==='SELECT COUNT(*) AS n FROM changes').length,0)
})
