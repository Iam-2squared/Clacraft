import { appearance } from '../src/equipment.js'
import { B, R, H, W, coords, palette, clean, MAX_PLAYERS } from '../src/rules.js'

import { mineralBonus } from '../src/expansion.js'
import { oneReserved } from '../src/one-block.js'
import { getOrCreatePlot, mineOneBlock, ownedPlot, publicOnePlots } from './one-block.js'
import { initFarms, farmSnapshot, farmAction, occupiedFarmCell, isFarmWorld } from './farming.js'
import { initAnimals, animalSnapshot, hitAnimal, refreshAnimalRoutes } from './animals.js'

// The adapter supplies an iterable of open peers plus synchronous SQLite operations.
// All edits for one room are serialized before broadcasting, including to the author.
export function initialize(sql) {
  sql('CREATE TABLE IF NOT EXISTS valley (id INTEGER PRIMARY KEY, sunrise INTEGER NOT NULL)')
  sql('INSERT OR IGNORE INTO valley (id,sunrise) VALUES (1,?)', Date.now())
  sql('CREATE TABLE IF NOT EXISTS changes (i INTEGER PRIMARY KEY, b INTEGER NOT NULL)')
  initAnimals(sql)
  initFarms(sql)
}
export const snapshot = (sql) => Array.from(sql('SELECT i,b FROM changes'), (r) => [r.i, r.b])

// One cache per Durable Object, populated only on join. SQLite remains authoritative
// on restart, and both terrain writers update the cache only after a successful upsert.
export function createTerrainCache() {
  let cells, sorted
  return {
    snapshot(sql) {
      cells ??= new Map(snapshot(sql))
      return sorted ??= Array.from(cells).sort(([a],[b]) => a-b)
    },
    get(sql, i) {
      return cells ? cells.get(i) : Array.from(sql('SELECT b FROM changes WHERE i=?',i))[0]?.b
    },
    full(sql) {
      return (cells ? cells.size : Array.from(sql('SELECT COUNT(*) AS n FROM changes'))[0].n) >= 60000
    },
    record(i, b) { if (cells) { cells.set(i,b); sorted = undefined } }
  }
}
export function send(ws, m) {
  if (ws.readyState === 1)
    try {
      ws.send(JSON.stringify(m))
    } catch {
      /* disappearing peer */
    }
}
const view = (p) => ({ id: p.id, name: p.name, skin: p.skin, pos: p.pos, gear:p.gear })
function broadcast(peers, msg, except) {
  for (const peer of peers) if (peer !== except) send(peer, msg)
}
export function join(ws, peers, sql, url, expiresAt, named = false, options = {}) {
  const others = [...peers].filter((p) => p !== ws && p.readyState === 1)
  if (others.length >= MAX_PLAYERS) {
    ws.close(4001, 'full')
    return
  }
  const one = options.one ? getOrCreatePlot(sql, options.account) : null
  if (options.one && !one) {
    ws.close(4001, 'no free sites')
    return
  }
  const p = {
    id: crypto.randomUUID().slice(0, 12),
    name: options.kgsName || clean(url.searchParams.get('name'), 14) || '旅人',
    kgsName: !!options.kgsName,
    protocol: options.protocol,
    account: options.account,
    skin: Number(url.searchParams.get('skin')) & 7,
    pos: null,
    expiresAt,
    named,
    code:options.code,
    at: Date.now(),
    budget: 40,
    chat: 0,
    edit: 0
  }
  ws.serializeAttachment(p)
  const epoch = Array.from(sql('SELECT sunrise FROM valley WHERE id=1'))[0].sunrise
  send(ws, {
    t: 'hello',
    id: p.id,
    name: p.name,
    time: Date.now(),
    epoch,
    players: others
      .map((o) => o.deserializeAttachment())
      .filter(Boolean)
      .map(view),
    changes: options.terrain ? options.terrain.snapshot(sql) : snapshot(sql),
    ...(isFarmWorld(options) ? {farms:farmSnapshot(sql)} : {}),
    ...(one ? {one:{i:one.i,mined:one.mined,...(Number.isInteger(one.previous) ? {previous:one.previous} : {})},onePlots:publicOnePlots(sql)} : {}),
    ...(options.animals && !options.one ? { animals: animalSnapshot(sql, !!options.flat, Date.now(), epoch) } : {})
  })
  if (one?.fresh) broadcast(others, {t:'one-plot',i:one.i,pad:one.pad,b:one.b})
  broadcast(others, { t: 'join', ...view(p) })
}
export function leave(ws, peers) {
  const p = ws.deserializeAttachment()
  if (p) broadcast(peers, { t: 'leave', id: p.id }, ws)
}
export function receive(ws, data, peers, sql, options = {}) {
  const p = ws.deserializeAttachment()
  if (!p || typeof data !== 'string' || data.length > 512) {
    ws.close(4002, 'invalid')
    return
  }
  const time = Date.now()
  p.budget = Math.min(40, p.budget + (time - p.at) * 0.022) - 1
  p.at = time
  if (p.budget < 0) {
    ws.close(4003, 'too fast')
    return
  }
  let m
  try {
    m = JSON.parse(data)
  } catch {
    ws.close(4002, 'invalid')
    return
  }
  if (m?.t === 'move') {
    const a = m.pos
    if (
      Array.isArray(a) &&
      a.length === 5 &&
      a.every(Number.isFinite) &&
      Math.abs(a[0]) <= R &&
      a[1] >= 0 &&
      a[1] <= H + 4 &&
      Math.abs(a[2]) <= R &&
      Math.abs(a[3]) < 7 &&
      Math.abs(a[4]) < 2
    ) {
      p.pos = a
      broadcast(peers, { t: 'move', id: p.id, pos: a }, ws)
    }
  } else if(m?.t==='gear' && Array.isArray(m.items)&&m.items.length===6){
    p.gear=appearance(null,m.items,m.items[5])
    broadcast(peers,{t:'gear',id:p.id,items:p.gear},ws)
  } else if (m?.t === 'farm' && isFarmWorld(options)) {
    const r = farmAction(sql,p,m,options,time)
    if (r.error) send(ws,{t:'farm-deny',i:m.i,error:r.error,...(r.seconds ? {seconds:r.seconds} : {})})
    else {
      const common = {t:'farm',i:m.i,row:r.row}
      send(ws,{...common,consume:r.consume,reward:r.reward})
      broadcast(peers,common,ws)
      if(options.animals && !options.one && r.row) for(const animal of refreshAnimalRoutes(sql,!!options.flat,m.i,time))
        broadcast(peers,{t:'animal',animal})
    }
  } else if (m?.t === 'edit') {
    const { i, b, old } = m
    if (isFarmWorld(options) && Number.isInteger(i) && i>=W*W && i<W*W*H && occupiedFarmCell(sql,i)) {
      send(ws,{t:'farm-deny',i,error:'occupied'})
      ws.serializeAttachment(p)
      return
    }
    if (options.one && Number.isInteger(i) && i >= W * W && i < W * W * H && oneReserved(i)) {
      const account = p.account || options.account
      const plot = ownedPlot(sql, account)
      if (plot?.i === i) {
        const [x,y,z] = coords(i)
        const near = p.pos && Math.hypot(x+0.5-p.pos[0],y-p.pos[1],z+0.5-p.pos[2]) < 6.4
        const next = b === 0 && near && old === plot.b && time - p.edit >= 100
          ? mineOneBlock(sql, account, m.mined) : null
        if (!next) send(ws,{t:'one-core',i,b:plot.b,mined:plot.mined})
        else {
          p.edit = time
          send(ws,{t:'one-core',i,b:next.b,mined:next.mined,reward:next.reward,...(mineralBonus(next.mined)?{bonus:mineralBonus(next.mined)}:{})})
          for (const peer of peers) if (peer !== ws) {
            const own = peer.deserializeAttachment()?.account === account
            send(peer,{t:'one-core',i,b:next.b,...(own ? {mined:next.mined} : {})})
          }
        }
      } else {
        // No member can overwrite another core or obstruct a present/future spawn.
        // A denied edit leaves the peer's current authoritative terrain unchanged.
        send(ws,{t:'one-deny',i})
      }
      ws.serializeAttachment(p)
      return
    }
    const valid =
      Number.isInteger(i) &&
      i >= W * W &&
      i < W * W * H &&
      (b === 0 || palette.includes(b)) &&
      Number.isInteger(old) &&
      (old === 0 || palette.includes(old))
    if (!valid) {
      ws.close(4002, 'invalid')
      return
    }
    const [x, y, z] = coords(i)
    const terrain = options.terrain
    const prev = terrain ? terrain.get(sql,i) : Array.from(sql('SELECT b FROM changes WHERE i=?',i))[0]?.b
    const near = p.pos && Math.hypot(x + 0.5 - p.pos[0], y - 0.95 - p.pos[1], z + 0.5 - p.pos[2]) < 9.5
    const actual = prev ?? (options.one ? B.air : old)
    if (!near || time - p.edit < 65 || actual !== old) {
      send(ws, { t: 'deny', i, b: actual })
    } else if (prev === undefined && (terrain ? terrain.full(sql) : Array.from(sql('SELECT COUNT(*) AS n FROM changes'))[0].n >= 60000)) {
      send(ws, { t: 'deny', i, b: old, full: true })
    } else {
      sql('INSERT INTO changes(i,b) VALUES(?,?) ON CONFLICT(i) DO UPDATE SET b=excluded.b', i, b)
      terrain?.record(i,b)
      p.edit = time
      broadcast(peers, { t: 'edit', id: p.id, i, b })
      if(options.animals && !options.one) for(const animal of refreshAnimalRoutes(sql,!!options.flat,i,time))
        broadcast(peers,{t:'animal',animal})
    }
  } else if (m?.t === 'attack' && options.animals && !options.one) {
    const animal = hitAnimal(sql, p, m.id, !!options.flat, time,m.held)
    if (animal) broadcast(peers, { t:'animal', animal, hurt:true, by:p.id })
    if(Number.isInteger(m.seq))send(ws,{t:'strike',seq:m.seq,ok:!!animal})
  } else if (m?.t === 'chat' && time - p.chat > 750) {
    const text = clean(m.text, 100)
    if (text) {
      p.chat = time
      broadcast(peers, { t: 'chat', id: p.id, name: p.name, text })
    }
  } else if (m?.t === 'ping') send(ws, { t: 'pong', time })
  ws.serializeAttachment(p)
}
