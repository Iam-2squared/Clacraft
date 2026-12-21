import test from 'node:test'
import assert from 'node:assert/strict'
import { Room } from '../src/network.js'
import { FLAT_WORLD, key, B } from '../src/rules.js'
import { initialize, join, receive, snapshot } from '../server/room.js'
import { DatabaseSync } from 'node:sqlite'

function client(t, players = [], actionPos = true) {
  const original = { location: globalThis.location, WebSocket: globalThis.WebSocket }
  globalThis.location = new URL('https://test.invalid/')
  globalThis.WebSocket = class {
    static OPEN = 1
    readyState = 1
    bufferedAmount = 0
    sent = []
    send(data) { this.sent.push(JSON.parse(data)) }
    emit(data) { this.onmessage({data:JSON.stringify(data)}) }
    close() { this.onclose({code:1000}) }
  }
  const room = new Room(FLAT_WORLD, 0, () => {})
  const hello = () => room.socket.emit({ t:'hello', id:'a', players, actionPos, time:Date.now() })
  hello()
  t.after(() => {
    room.close()
    Object.assign(globalThis, original)
  })
  return {room, socket:room.socket, hello, p:{x:0, y:5, z:1, yaw:0, pitch:0}}
}

test('solo motion stays local, including turns, then publishes immediately on join and stops on last leave', t => {
  const {room, socket, p} = client(t)
  for(let i=0;i<600;i++) {
    p.x = i / 10
    p.pitch = i / 1000
    room.tick(p,i/60)
  }
  assert.equal(socket.sent.length,0)
  room.lastPing -= 61000
  room.tick(p,11)
  assert.deepEqual(socket.sent,[{t:'ping'}])
  p.x = 60
  socket.emit({t:'join',id:'b'})
  assert.deepEqual(socket.sent[1], {t:'move',pos:[60,5,1,0,599*0.001]})
  const sentAt=room.lastTick
  p.x = 61
  room.tick(p,sentAt+0.139)
  assert.equal(socket.sent.length,2)
  room.tick(p,sentAt+0.141)
  assert.equal(socket.sent.length,3)
  socket.emit({t:'join',id:'c'})
  socket.emit({t:'leave',id:'b'})
  socket.emit({t:'leave',id:'b'})
  p.x = 62
  room.tick(p,sentAt+0.31)
  assert.equal(socket.sent.length,4)
  socket.emit({t:'leave',id:'c'})
  p.x = 63
  room.tick(p,sentAt+0.5)
  assert.equal(socket.sent.length,4)
  socket.emit({t:'join',id:'d'})
  assert.equal(socket.sent[4].pos[0],63)
})

test('an action carries the current pose once, even inside the movement interval, with retry after backpressure', t => {
  const {room, socket, p} = client(t,[{id:'b'}])
  room.tick(p,0)
  for (const [i,type] of ['edit','farm','feed','attack'].entries()) {
    p.x += 0.5
    const time=(i+1)*0.05
    socket.bufferedAmount=70000
    assert.equal(room.action(p,time,{t:type}),false)
    socket.bufferedAmount=0
    assert.equal(room.action(p,time,{t:type}),true)
    room.tick(p,time)
    assert.equal(socket.sent.length,i+2)
    assert.deepEqual(socket.sent.at(-1),{t:type,pos:[p.x,5,1,0,0]})
  }
  room.action(p,0.6,{t:'edit'})
  assert.deepEqual(socket.sent.at(-1),{t:'edit'})
  room.connect()
  room.socket.emit({t:'hello',id:'next',players:[],actionPos:true,time:Date.now()})
  room.tick(p,1)
  assert.equal(room.socket.sent.length,0)
  room.action(p,1,{t:'edit'})
  assert.equal(room.socket.sent[0].pos[0],2)
})

test('a connection to the previous server keeps standalone positions including forced action updates', t => {
  const {room, socket, p} = client(t,[],false)
  room.tick(p,0)
  p.x = 1
  room.action(p,0.05,{t:'edit'})
  assert.deepEqual(socket.sent.map(m=>m.t),['move','move','edit'])
})

test('server validates the attached pose before edits, including cold attachments and old clients',t=>{
  const db=new DatabaseSync(':memory:'), peers=[]
  t.after(()=>db.close())
  const sql=(q,...args)=>db.prepare(q).all(...args)
  initialize(sql)
  function add(modern) {
    const peer={
      readyState:1,log:[],
      send(data){this.log.push(JSON.parse(data))},
      close(code){this.closed=code},
      serializeAttachment(a){this.p=structuredClone(a)},
      deserializeAttachment(){return structuredClone(this.p)},
      emit(m){receive(this,JSON.stringify(m),peers,sql)}
    }
    join(peer,peers,sql,new URL('https://test.invalid/?actionPos='+Number(modern)),Infinity)
    peers.push(peer)
    return peer
  }
  const a=add(true), pos=[1,5,1,0,0], i=key(1,5,2)
  a.emit({t:'edit',i,b:B.stone,old:0,pos})
  assert.deepEqual(snapshot(sql),[[i,B.stone]])
  assert.deepEqual(a.p.pos,pos)
  const b=add(false)
  assert.equal(b.log[0].players[0].pos,null)
  assert.equal(b.log[0].actionPos,false)
  a.emit({t:'move',pos})
  assert.deepEqual(b.log.at(-1).pos,pos)
  a.p.edit=0
  const far=[60,5,0,0,0]
  a.emit({t:'edit',i,b:0,old:B.stone,pos:far})
  assert.equal(a.log.at(-1).t,'deny')
  assert.deepEqual(b.log.at(-1).pos,far)
  a.emit({t:'edit',i,b:0,old:B.stone,pos})
  assert.deepEqual(b.log.slice(-2).map(m=>m.t),['move','edit'])
  assert.equal(b.log.at(-1).b,0)
  a.p.edit=0
  a.emit({t:'edit',i,b:8,old:0,pos:[null,5,1,0,0]})
  assert.equal(a.closed,4002)
  assert.deepEqual(snapshot(sql),[[i,0]])
})
