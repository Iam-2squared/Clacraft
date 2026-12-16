import test from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import {B,ONE_WORLD,coords,key,worldSpec} from '../src/rules.js'
import {ONE_PLOTS,ONE_Y,ONE_PREFERRED_GAP,adjustedOnePosition,onePlot,oneSpawn} from '../src/one-block.js'
import {initialize,join,receive} from '../server/room.js'
import {getOrCreatePlot,ownedPlot,publicOnePlots} from '../server/one-block.js'
import {read,saveGame} from '../src/storage.js'

const a='a'.repeat(32), b='b'.repeat(32), c='c'.repeat(32), d='d'.repeat(32), e='e'.repeat(32)
const gap=(i,j)=>{const [x,,z]=coords(i),[u,,v]=coords(j);return Math.hypot(x-u,z-v)}
function dbOf(){
 const db=new DatabaseSync(':memory:'), sql=(text,...args)=>db.prepare(text).all(...args)
 initialize(sql)
 return {db,sql}
}
function legacy(sql, players) {
 sql('CREATE TABLE one_block_plots (slot INTEGER PRIMARY KEY, account TEXT UNIQUE NOT NULL, mined INTEGER NOT NULL DEFAULT 0 CHECK(mined>=0))')
 for (const [slot,account,mined] of players)sql('INSERT INTO one_block_plots(slot,account,mined) VALUES (?,?,?)',slot,account,mined)
}

test('migration pins mined and built plots, moves only clean close beginners, and preserves progress and rows over retries', () => {
 const {db,sql}=dbOf()
 legacy(sql,[[0,a,9],[1,b,1],[2,c,2],[3,d,0],[4,e,3]])
 const [cx,,cz]=coords(onePlot(2).i),[dx,,dz]=coords(onePlot(3).i)
 sql('INSERT INTO changes(i,b) VALUES (?,?),(?,?),(?,?)',key(cx+2,ONE_Y+5,cz),B.crate,key(cx+1,ONE_Y-3,cz+1),0,key(dx+2,ONE_Y,dz),B.farmland)
 sql('INSERT INTO farms(i,seed,ready_at,owner) VALUES(?,?,?,?)',key(dx+2,ONE_Y,dz),B.wheatSeed,1743029098000,d)
 const before=sql('SELECT i,b FROM changes ORDER BY i'), farms=sql('SELECT * FROM farms')
 const moved=getOrCreatePlot(sql,b)
 assert.equal(moved.mined,1)
 assert.equal(moved.previous,onePlot(1).i)
 assert.ok(gap(moved.i,onePlot(0).i)>=33)
 assert.equal(ownedPlot(sql,a).i,onePlot(0).i)
 assert.equal(ownedPlot(sql,c).i,onePlot(2).i)
 assert.equal(ownedPlot(sql,d).i,onePlot(3).i)
 assert.equal(ownedPlot(sql,e).mined,3)
 assert.deepEqual(sql('SELECT i,b FROM changes ORDER BY i'),before)
 assert.deepEqual(sql('SELECT * FROM farms'),farms)
 const restart=(text,...args)=>db.prepare(text).all(...args)
 assert.deepEqual(getOrCreatePlot(restart,b),moved)
 assert.equal(new Set(publicOnePlots(sql).map(p=>p.i)).size,5)
 assert.equal(JSON.stringify(publicOnePlots(sql)).includes('previous'),false)
 assert.equal(JSON.stringify(publicOnePlots(sql)).includes(a),false)
 db.close()
})

test('new sites have 44-block centers where possible and never overwrite built pads, cores, or headroom', () => {
 const {db,sql}=dbOf()
 sql('INSERT INTO changes(i,b) VALUES (?,?)',onePlot(0).pad+224*224,B.board)
 const rows=[]
 for(let id=0;id<12;id++) rows.push(getOrCreatePlot(sql,id.toString(16).padStart(32,'0')))
 assert.equal(new Set(rows.map(p=>p.i)).size,rows.length)
 assert.ok(rows.every(p=>p.i!==onePlot(0).i))
 for(const [k,p] of rows.entries())
   for(const q of rows.slice(k+1)) assert.ok(gap(p.i,q.i)>=ONE_PREFERRED_GAP)
 db.close()
})

test('allocation degrades safely near capacity without erasing the old 441 address slots', () => {
 const {db,sql}=dbOf()
 legacy(sql,Array.from({length:ONE_PLOTS-2},(_,i)=>[i,i.toString(16).padStart(32,'0'),5]))
 const initial=publicOnePlotsAfterMigration()
 function publicOnePlotsAfterMigration(){
   getOrCreatePlot(sql,'00000000000000000000000000000000')
   return publicOnePlots(sql)
 }
 assert.equal(initial.length,ONE_PLOTS-2)
 const [badX,badY,badZ]=coords(onePlot(ONE_PLOTS-2).i)
 sql('INSERT INTO changes(i,b) VALUES (?,?)',key(badX,badY+2,badZ),B.stone)
 const newPlot=getOrCreatePlot(sql,a)
 assert.equal(newPlot.i,onePlot(ONE_PLOTS-1).i)
 assert.equal(getOrCreatePlot(sql,b),null)
 assert.deepEqual(publicOnePlots(sql).slice(0,-1),initial)
 db.close()
})

test('moving one stale device spawn leaves its inventory, furnace, and visiting positions alone', () => {
 const before=onePlot(1).i, after=onePlot(45).i, old=oneSpawn(before)
 const one={i:after,previous:before,mined:2}
 const visiting={...old,x:old.x+7}
 assert.equal(adjustedOnePosition(old,one),null)
 assert.equal(adjustedOnePosition(old,one,before),null)
 assert.deepEqual(adjustedOnePosition(old,one,after),old)
 assert.deepEqual(adjustedOnePosition(visiting,one),visiting)
 const store=new Map()
 const prior=globalThis.localStorage
 globalThis.localStorage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v)}
 try{
   const inv={id:'test',name:'ワンブロック',world:{changes:[]},room:true,one,bag:{4:8},belt:[B.log],furnace:{index:1,readyAt:70000}}
   saveGame(inv,oneSpawn(after))
   const saved=read('save:test')
   assert.deepEqual(saved.bag,{4:8})
   assert.equal(saved.furnace.readyAt,70000)
   assert.equal(saved.oneCore,after)
 }finally{if(prior===undefined)delete globalThis.localStorage;else globalThis.localStorage=prior}
})

test('actual room exit and rejoin preserves the migrated core address and revision; old core is not mineable', () => {
 const {db,sql}=dbOf()
 legacy(sql,[[0,a,7],[1,b,1]])
 const opts={...worldSpec(ONE_WORLD),account:b}
 const old=onePlot(1).i
 const ws={readyState:1,log:[],send(raw){this.log.push(JSON.parse(raw))},serializeAttachment(p){this.p=p},deserializeAttachment(){return this.p},close(){}}
 const peers=new Set([ws]), url=new URL('https://test/')
 join(ws,peers,sql,url,Date.now()+60000,true,opts)
 const one=ws.log[0].one
 assert.equal(one.previous,old)
 assert.equal(one.mined,1)
 function mine(i, revision) {
   const p=oneSpawn(i)
   receive(ws,JSON.stringify({t:'move',pos:[p.x,p.y,p.z,p.yaw,p.pitch]}),peers,sql,opts)
   receive(ws,JSON.stringify({t:'edit',i,b:B.air,old:B.log,mined:revision}),peers,sql,opts)
 }
 mine(old,1)
 assert.equal(ws.log.at(-1).t,'one-deny')
 mine(one.i,1)
 assert.equal(ws.log.at(-1).mined,2)
 assert.equal(ws.log.at(-1).reward,B.log)
 join(ws,peers,sql,url,Date.now()+60000,true,opts)
 assert.deepEqual(ws.log.at(-1).one,{i:one.i,mined:2,previous:old})
 db.close()
})
