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


async function limitedJson(request) {
  const reader=request.body?.getReader()
  if(!reader) return null
  let size=0
  const chunks=[]
  try {
    for (;;) {
      const {done,value}=await reader.read()
      if(done) break
      size+=value.byteLength
      if(size>4096){await reader.cancel();return null}
      chunks.push(value)
    }
    const bytes=new Uint8Array(size)
    let offset=0
    for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength}
    return JSON.parse(new TextDecoder().decode(bytes))
  } catch {return null}
}

async function identity(request, env, action) {
  const u = new URL(request.url)
  const headers = {'Cache-Control':'no-store'}
  const reply = (body,status=200,extra={}) => Response.json(body,{status,headers:{...headers,...extra}})
  if(request.method !== 'POST' || request.headers.get('Origin') !== u.origin) return reply({error:'Forbidden'},403)
  if(!env.KGS_CLACRAFT_INTEGRATION_SECRET || !env.KGS_ORIGIN) return reply({error:'認証連携の設定待ち'},503)
  const origin = new URL(env.KGS_ORIGIN)
  if(origin.protocol !== 'https:') return reply({error:'認証設定エラー'},503)
  const token = request.headers.get('Cookie')?.match(/(?:^|;\s*)__Host-clacraft=([A-Za-z0-9_-]{43})(?:;|$)/)?.[1]
  let body
  if(action==='login'){
    if(!request.headers.get('Content-Type')?.startsWith('application/json')) return reply({error:'Invalid input'},400)
    body=await limitedJson(request)
    if(!body || !/^20\d{4}$/.test(body.cohortCode) || !/^\d{1,2}$/.test(body.attendanceNumber) || !/^\d{4}$/.test(body.accountPin) || !/^[A-Za-z0-9_-]{43}$/.test(body.attemptId)) return reply({error:'入力を確認してください'},400)
    body={cohortCode:body.cohortCode,attendanceNumber:Number(body.attendanceNumber),accountPin:body.accountPin,attemptId:body.attemptId}
  } else {
    if(!token) return reply({error:'ログインしてください'},401)
    body={token}
  }
  try {
    const relay=new Request(new URL('/api/integrations/clacraft/'+action,origin),{method:'POST',redirect:'error',headers:{'Content-Type':'application/json',Authorization:'Bearer '+env.KGS_CLACRAFT_INTEGRATION_SECRET},body:JSON.stringify(body),signal:AbortSignal.timeout(10000)})
    const upstream=env.KGS_AUTH ? await env.KGS_AUTH.fetch(relay) : await fetch(relay)
    if(!upstream.ok) return reply({error:upstream.status===429?'試行回数の上限です':'認証できませんでした'},upstream.status===429?429:upstream.status===401?401:upstream.status===400?400:503)
    const data=await upstream.json()
    const cookie='; Path=/; Secure; HttpOnly; SameSite=Strict'
    if(action==='logout') return reply({ok:true},200,{'Set-Cookie':'__Host-clacraft='+cookie+'; Max-Age=0'})
    if(!data.member || typeof data.member.id!=='string' || typeof data.member.name!=='string') return reply({error:'認証応答エラー'},502)
    if(action==='login' && !/^[A-Za-z0-9_-]{43}$/.test(data.token)) return reply({error:'認証応答エラー'},502)
    return reply({member:{name:data.member.name}},200,action==='login'?{'Set-Cookie':'__Host-clacraft='+data.token+cookie+'; Max-Age=604800'}:{})
  } catch {return reply({error:'認証サービスに接続できません'},503)}
}

export default {
  fetch(request, env) {
    const u = new URL(request.url)
    const action = /^\/api\/identity\/(login|verify|logout)$/.exec(u.pathname)?.[1]
    if(action) return identity(request,env,action)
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
