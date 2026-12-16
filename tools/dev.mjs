import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { DatabaseSync } from 'node:sqlite'
import { mkdirSync } from 'node:fs'
import { WebSocketServer } from 'ws'
import { join, leave, receive, initialize } from '../server/room.js'
import { validRoom } from '../src/rules.js'
const types = {
  js: 'text/javascript',
  css: 'text/css',
  html: 'text/html',
  svg: 'image/svg+xml',
  txt: 'text/plain',
  woff2: 'font/woff2'
}
const server = createServer(async (req, res) => {
  const path = new URL(req.url, 'http://localhost').pathname
  const file = path === '/' ? 'index.html' : path.slice(1)
  if (path === '/api/health') {
    res.end('{"game":"Clacraft","rooms":true}')
    return
  }
  try {
    if (!/^[\w.-]+$/.test(file)) throw Error()
    const content = await readFile('dist/site/' + file)
    res.setHeader(
      'content-type',
      (types[file.split('.').pop()] || 'application/octet-stream') + '; charset=utf-8'
    )
    res.end(content)
  } catch {
    res.writeHead(404).end()
  }
})
mkdirSync('.local', { recursive: true })
const rooms = new Map()
new WebSocketServer({ server, path: '/api/room', maxPayload: 2048 }).on('connection', (ws, req) => {
  const u = new URL(req.url, 'http://localhost')
  const code = u.searchParams.get('room')
  if (!validRoom(code) || req.headers.origin !== 'http://' + req.headers.host) return ws.close(4002)
  if (!rooms.has(code)) {
    const db = new DatabaseSync('.local/' + code + '.db')
    const sql = (q, ...args) => db.prepare(q).all(...args)
    initialize(sql)
    rooms.set(code, { peers: new Set(), db, sql })
  }
  const { peers, db, sql } = rooms.get(code)
  let state
  ws.serializeAttachment = (v) => (state = v)
  ws.deserializeAttachment = () => state
  peers.add(ws)
  join(ws, peers, sql, u)
  ws.on('message', (buf) => receive(ws, String(buf), peers, sql))
  ws.on('close', () => {
    peers.delete(ws)
    leave(ws, peers)
    if (!peers.size) {
      db.close()
      rooms.delete(code)
    }
  })
  ws.on('error', () => ws.terminate())
})
server.listen(Number(process.env.PORT || 4173), '127.0.0.1', () =>
  console.log('Clacraft http://127.0.0.1:' + server.address().port)
)
