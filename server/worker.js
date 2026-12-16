import { DurableObject } from 'cloudflare:workers'
import { validRoom } from '../src/rules.js'
import { initialize, join, leave, receive } from './room.js'

export class Valley extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env)
    this.sql = (q, ...values) => ctx.storage.sql.exec(q, ...values)
    initialize(this.sql)
  }
  fetch(request) {
    const [client, server] = Object.values(new WebSocketPair())
    this.ctx.acceptWebSocket(server)
    join(server, this.ctx.getWebSockets(), this.sql, new URL(request.url))
    return new Response(null, { status: 101, webSocket: client })
  }
  webSocketMessage(ws, message) {
    receive(ws, message, this.ctx.getWebSockets(), this.sql)
  }
  webSocketClose(ws, code, reason) {
    leave(ws, this.ctx.getWebSockets())
    if (code >= 1000 && code < 5000 && ![1004, 1005, 1006, 1015].includes(code)) ws.close(code, reason)
    else ws.close()
  }
  webSocketError(ws) {
    ws.close(1011, 'connection')
  }
}

export default {
  fetch(request, env) {
    const u = new URL(request.url)
    if (u.pathname === '/api/health')
      return Response.json({ game: 'Clacraft', version: '1.0.0', rooms: !!env.VALLEYS })
    if (u.pathname !== '/api/room') return new Response('Not found', { status: 404 })
    if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket')
      return new Response('WebSocket required', { status: 426 })
    const code = u.searchParams.get('room')
    if (!validRoom(code) || request.headers.get('Origin') !== u.origin)
      return new Response('Invalid room or origin', { status: 403 })
    return env.VALLEYS.getByName('valley1:' + code).fetch(request)
  }
}
