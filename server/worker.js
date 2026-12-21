import {playGate} from './play-gate.mjs'
import { visitFor,visitUntil,quotaError } from './visits.js'
import { enableWorldCache,checkpoint } from './world-cache.js'
import { DurableObject } from 'cloudflare:workers'
import { MAX_PLAYERS, worldSpec } from '../src/rules.js'
import { lobbyProtocol, lobbyWorlds } from '../src/lobby.js'
import { roomNames } from './presence.js'
import { kgsDisplayName } from './kgs-name.js'
import { initialize, join, leave, receive } from './room.js'

export class Valley extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env)
    // Presence, chat, movement and read-only visits must not wake SQLite.
    // First real query (also after hibernation) enables the per-world cache.
    let ready=false
    this.sql=(q,...values)=>{
      if(!ready){
        ready=true
        try{ initialize(this.sql);enableWorldCache(this.sql) }
        catch(e){ready=false;throw e}
      }
      return ctx.storage.sql.exec(q,...values)
    }
  }
  async fetch(request) {
    const u = new URL(request.url)
    if(u.pathname==='/internal/ready')return new Response(null,{status:204})
    const account = request.headers.get('X-Clacraft-Account')
    if (!/^[a-f0-9]{32}$/.test(account || '')) return new Response('Sign-in required', {status:401})
    const expiresAt = Number(request.headers.get('X-Clacraft-Expires'))
    const spec = worldSpec(u.searchParams.get('room'))
    if (!Number.isFinite(expiresAt) || expiresAt <= Date.now() || !spec || !lobbyWorlds.includes(spec.code))
      return new Response('Sign-in required', { status: 401 })
    if (u.pathname === '/internal/presence' && request.method === 'GET') {
      return Response.json({names:roomNames(this.ctx.getWebSockets(),spec.code)}, {headers:{'Cache-Control':'no-store'}})
    }
    const name = kgsDisplayName(decodeURIComponent(request.headers.get('X-Clacraft-Name') || ''))
    if (!name) return new Response('Invalid display name',{status:400})
    const peers = this.ctx.getWebSockets()
    const compatible = peers.filter(peer => {
      const player = peer.deserializeAttachment()
      if(player?.visitUntil&&player.visitUntil<=Date.now()){
        if(peer.readyState===1)peer.close(4012,'resume live')
        return false
      }
      if (player?.kgsName && player.protocol === lobbyProtocol) return true
      if (peer.readyState === 1) peer.close(4005, 'refresh to join')
      return false
    })
    const [client, server] = Object.values(new WebSocketPair())
    this.ctx.acceptWebSocket(server)
    const until=visitUntil()
    try {
      join(server,compatible,this.sql,u,expiresAt,true,{animals:!spec.one,...spec,kgsName:name,protocol:lobbyProtocol,account,
        visit:until?visitFor(spec.code):null,visitUntil:until})
    }catch(e){
      if(!quotaError(e))throw e
      server.close(4013,'storage quota')
    }
    return new Response(null, { status: 101, webSocket: client })
  }
  webSocketMessage(ws, message) {
    const player = ws.deserializeAttachment()
    if (!player?.kgsName || player.protocol !== lobbyProtocol) { ws.close(4005, 'refresh to join'); return }
    if ((player.expiresAt ?? 0) <= Date.now()) {
      ws.close(4004, 'sign-in expired')
      return
    }
    const spec = worldSpec(player.code)
    if (!spec || !lobbyWorlds.includes(spec.code)) { ws.close(4005, 'rejoin world'); return }
    try{
      receive(ws,message,this.ctx.getWebSockets(),this.sql,{animals:!spec.one,...spec,account:player.account},player)
    }catch(e){
      if(!quotaError(e))throw e
      ws.close(4013,'storage quota')
    }
  }
  webSocketClose(ws, code, reason) {
    const peers=this.ctx.getWebSockets()
    leave(ws,peers)
    if(!peers.some(peer=>peer!==ws&&peer.readyState===1))checkpoint(this.sql)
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
function world(env, code) { return env.VALLEYS.getByName(worldSpec(code).storage) }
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

async function presence(env, member) {
  const worlds = await Promise.all(lobbyWorlds.map(async code => {
    try {
      const path = new URL('https://clacraft.internal/internal/presence')
      path.searchParams.set('room',code)
      const reply = await world(env,code).fetch(new Request(path,{headers:{
        'X-Clacraft-Account':member.saveKey,
        'X-Clacraft-Expires':String(member.expiresAt)
      }}))
      if (!reply.ok) return {code,names:null}
      const {names} = await reply.json()
      if (!Array.isArray(names)) return {code,names:null}
      return {code,names:names.slice(0,MAX_PLAYERS).map(kgsDisplayName).filter(Boolean)}
    } catch {
      return {code,names:null}
    }
  }))
  return Response.json({worlds,...(visitUntil()?{visitUntil:visitUntil()}:{})},{headers:{'Cache-Control':'private, no-store','Vary':'Cookie'}})
}

let probe
async function checkVisits(env){
  // No player identity, world content or database reads in monitoring.
  if(!visitUntil())return {}
  if(!probe||Date.now()-probe.time>300000){
    const status=Promise.all(lobbyWorlds.map(async code=>{
      try{return (await world(env,code).fetch('https://clacraft.internal/internal/ready')).ok&&!!visitFor(code)}
      catch{return false}
    }))
    probe={time:Date.now(),status}
  }
  return {visitUntil:visitUntil(),visitReady:(await probe.status).every(Boolean)}
}
const gameWorker = {
  async fetch(request, env) {
    const u = new URL(request.url)
    const action = /^\/api\/identity\/(login|verify|logout)$/.exec(u.pathname)?.[1]
    if(action) return identity(request,env,action)
    if (u.pathname === '/api/health')
      return Response.json({ game: 'Clacraft', version: '1.0.20', rooms: !!env.VALLEYS, ...await checkVisits(env) },{headers:{'Cache-Control':'no-store'}})
    const wantPresence = u.pathname === '/api/presence'
    if (u.pathname !== '/api/room' && !wantPresence) return new Response('Not found', { status: 404 })
    if (wantPresence && request.method !== 'POST') return new Response('POST required',{status:405,headers:{Allow:'POST','Cache-Control':'no-store'}})
    if (!wantPresence && request.headers.get('Upgrade')?.toLowerCase() !== 'websocket')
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
    if (wantPresence) return presence(env,member)
    const selected = worldSpec(u.searchParams.get('room'))
    if (!selected || !lobbyWorlds.includes(selected.code)) return new Response('Unknown world',{status:404})
    if (u.searchParams.get('display') !== 'kgs' || u.searchParams.get('rev') !== String(lobbyProtocol)) return new Response('Refresh to join',{status:409})
    const shared = new URL(u)
    shared.search = new URLSearchParams({room:selected.code,skin:String(Number(u.searchParams.get('skin'))&7)})
    if (u.searchParams.get('actionPos') === '1') shared.searchParams.set('actionPos','1')
    const hop = new Request(shared,{headers:{Upgrade:'websocket','X-Clacraft-Expires':String(member.expiresAt),'X-Clacraft-Account':member.saveKey,'X-Clacraft-Name':encodeURIComponent(member.name)}})
    return world(env,selected.code).fetch(hop)
  }
}
export default {fetch(req,env){return playGate(req,env,()=>gameWorker.fetch(req,env))}}
