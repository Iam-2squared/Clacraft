import { DurableObject } from 'cloudflare:workers'
import { SHARED_WORLD, worldSpec } from '../src/rules.js'
import { kgsDisplayName } from './kgs-name.js'
import { initialize, join, leave, receive } from './room.js'

export class Valley extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env)
    this.sql = (q, ...values) => ctx.storage.sql.exec(q, ...values)
    initialize(this.sql)
  }
  async fetch(request) {
    const u = new URL(request.url)
    const account = request.headers.get('X-Clacraft-Account')
    if (!/^[a-f0-9]{32}$/.test(account || '')) return new Response('Sign-in required', {status:401})
    const expiresAt = Number(request.headers.get('X-Clacraft-Expires'))
    const spec = worldSpec(u.searchParams.get('room'))
    if (!Number.isFinite(expiresAt) || expiresAt <= Date.now() || !spec)
      return new Response('Sign-in required', { status: 401 })
    const name = kgsDisplayName(decodeURIComponent(request.headers.get('X-Clacraft-Name') || ''))
    if (!name) return new Response('Invalid display name',{status:400})
    const peers = this.ctx.getWebSockets()
    const compatible = peers.filter(peer => {
      const player = peer.deserializeAttachment()
      if (player?.kgsName && player.protocol === 2) return true
      if (peer.readyState === 1) peer.close(4005, 'refresh to join')
      return false
    })
    const [client, server] = Object.values(new WebSocketPair())
    this.ctx.acceptWebSocket(server)
    join(server, compatible, this.sql, u, expiresAt, true, {animals:true,...spec,kgsName:name,protocol:2})
    return new Response(null, { status: 101, webSocket: client })
  }
  webSocketMessage(ws, message) {
    const player = ws.deserializeAttachment()
    if (!player?.kgsName || player.protocol !== 2) { ws.close(4005, 'refresh to join'); return }
    if ((player.expiresAt ?? 0) <= Date.now()) {
      ws.close(4004, 'sign-in expired')
      return
    }
    const spec = worldSpec(player.code)
    if (!spec) { ws.close(4005, 'rejoin world'); return }
    receive(ws, message, this.ctx.getWebSockets(), this.sql, {animals:true,...spec})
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

const sessionCookie = request => request.headers.get('Cookie')?.match(/(?:^|;\s*)__Host-clacraft=([A-Za-z0-9_-]{43})(?:;|$)/)?.[1]
async function lookupKgs(env, action, body) {
  const origin = new URL(env.KGS_ORIGIN)
  if (origin.protocol !== 'https:' || !env.KGS_CLACRAFT_INTEGRATION_SECRET) throw new Error('KGS unavailable')
  const relay = new Request(new URL('/api/integrations/clacraft/' + action, origin), {
    method:'POST', redirect:'manual', headers:{'Content-Type':'application/json',Authorization:'Bearer '+env.KGS_CLACRAFT_INTEGRATION_SECRET}, body:JSON.stringify(body)
  })
  return env.KGS_AUTH ? env.KGS_AUTH.fetch(relay) : fetch(relay)
}
function kgsMember(data) {
  const expiresAt = Date.parse(data?.expiresAt)
  if (!/^[0-9a-f]{64}$/.test(data?.member?.id || '') || typeof data?.member?.name !== 'string' || expiresAt <= Date.now() || !Number.isFinite(expiresAt)) return null
  if (data.member.displayName !== null && typeof data.member.displayName !== 'string') return null
  const name = kgsDisplayName(data.member.displayName)
  const fallback = /^KGSプレイヤー [0-9a-f]{6}$/.test(data.member.name) ? data.member.name : 'KGSプレイヤー'
  return { name:name || fallback, hasDisplayName:!!name, saveKey:data.member.id.slice(0,32), expiresAt }
}
function world(env, code = SHARED_WORLD) { return env.VALLEYS.getByName(worldSpec(code).storage) }
async function identity(request, env, action) {
  const u = new URL(request.url)
  const headers = {'Cache-Control':'no-store'}
  const reply = (body,status=200,extra={}) => Response.json(body,{status,headers:{...headers,...extra}})
  if(request.method !== 'POST' || request.headers.get('Origin') !== u.origin) return reply({error:'Forbidden'},403)
  if(!env.KGS_CLACRAFT_INTEGRATION_SECRET || !env.KGS_ORIGIN) return reply({error:'認証連携の設定待ち'},503)
  const token = sessionCookie(request)
  const cookie='; Path=/; Secure; HttpOnly; SameSite=Strict'
  if (action === 'logout') {
    if (token) try { await lookupKgs(env, 'logout', {token}) } catch {}
    return reply({ok:true},200,{'Set-Cookie':'__Host-clacraft='+cookie+'; Max-Age=0'})
  }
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
    const upstream = await lookupKgs(env, action, body)
    if(!upstream.ok) return reply({error:upstream.status===429?'試行回数の上限です':'認証できませんでした'},upstream.status===429?429:upstream.status===401?401:upstream.status===400?400:503)
    const data = await upstream.json()
    const member = kgsMember(data)
    if(!member) return reply({error:'認証応答エラー'},502)
    if(action==='login' && !/^[A-Za-z0-9_-]{43}$/.test(data.token)) return reply({error:'認証応答エラー'},502)
    return reply({member:{name:member.name,hasDisplayName:member.hasDisplayName,saveKey:member.saveKey}},200,action==='login'?{'Set-Cookie':'__Host-clacraft='+data.token+cookie+'; Max-Age=604800'}:{})
  } catch {return reply({error:'認証サービスに接続できません'},503)}
}

export default {
  async fetch(request, env) {
    const u = new URL(request.url)
    const action = /^\/api\/identity\/(login|verify|logout)$/.exec(u.pathname)?.[1]
    if(action) return identity(request,env,action)
    if (u.pathname === '/api/health')
      return Response.json({ game: 'Clacraft', version: '1.0.7', rooms: !!env.VALLEYS })
    if (u.pathname !== '/api/room') return new Response('Not found', { status: 404 })
    if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket')
      return new Response('WebSocket required', { status: 426 })
    if (request.headers.get('Origin') !== u.origin) return new Response('Invalid origin', { status: 403 })
    const token = sessionCookie(request)
    if (!token) return new Response('Sign-in required', {status:401})
    let member
    try {
      const check = await lookupKgs(env,'verify',{token})
      if (!check.ok) return new Response(check.status===401?'Sign-in required':'KGS unavailable',{status:check.status===401?401:503})
      member = kgsMember(await check.json())
      if (!member) return new Response('Sign-in required',{status:401})
    } catch {
      return new Response('KGS unavailable',{status:503})
    }
    const selected = worldSpec(u.searchParams.get('room'))
    if (!selected) return new Response('Unknown world',{status:404})
    if (u.searchParams.get('display') !== 'kgs' || u.searchParams.get('rev') !== '2') return new Response('Refresh to join',{status:409})
    const shared = new URL(u)
    shared.search = new URLSearchParams({room:selected.code,skin:String(Number(u.searchParams.get('skin'))&7)})
    const hop = new Request(shared,{headers:{Upgrade:'websocket','X-Clacraft-Expires':String(member.expiresAt),'X-Clacraft-Account':member.saveKey,'X-Clacraft-Name':encodeURIComponent(member.name)}})
    return world(env,selected.code).fetch(hop)
  }
}
