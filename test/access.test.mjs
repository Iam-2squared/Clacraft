import test from 'node:test'
import assert from 'node:assert/strict'
import { build } from 'esbuild'
import { SHARED_WORLD, FLAT_WORLD, ONE_WORLD, worldSpec } from '../src/rules.js'
import { lobbyProtocol } from '../src/lobby.js'
import { roomNames } from '../server/presence.js'
import { World } from '../src/world.js'
import { kgsDisplayName } from '../server/kgs-name.js'

const artifact = await build({entryPoints:['server/worker.js'],format:'esm',bundle:true,write:false,external:['cloudflare:workers']})
const code = artifact.outputFiles[0].text.replace('import { DurableObject } from "cloudflare:workers";','class DurableObject {}')
const {default:worker,Valley} = await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'))
const origin = 'https://clacraft.test'
const expiresAt = new Date(Date.now()+60000).toISOString()
const cookie = t => '__Host-clacraft=gp1_'+t.repeat(39)
const result = (id='e',displayName='Ａｏ  太郎🌱') => Response.json({
 token:'q'.repeat(43),expiresAt,member:{id:id.repeat(64),name:'KGSプレイヤー a58510',displayName,attendanceNumber:8,avatar:'private'}
})
const room = (token,query, site=origin) => new Request(origin+'/api/room?'+query+(query.includes('display=')?'':'&display=kgs')+(query.includes('rev=')?'':'&rev='+lobbyProtocol),{headers:{Origin:site,Upgrade:'websocket',...(token?{Cookie:cookie(token)}:{})}})
const identity = (action, token, body) => new Request(origin+'/api/identity/'+action,{method:'POST',headers:{Origin:origin,'Content-Type':'application/json',...(token?{Cookie:cookie(token)}:{})},body:JSON.stringify(body)})
function fakeEnv(hops, names = {a:'あお',b:'みどり'}) {
 return {KGS_ORIGIN:'https://kgs.test',KGS_CLACRAFT_INTEGRATION_SECRET:'mock-relay-key',KGS_AUTH:{async fetch(req){
  const d=await req.json()
  assert.match(d.token,/^gp1_[A-Za-z0-9_-]{39}$/)
  if(d.token[4]==='z')return new Response(null,{status:401})
  return result(d.token[4],names[d.token[4]] ?? null)
 }},VALLEYS:{getByName(name){return {async fetch(req){hops.push({name,req});if(new URL(req.url).pathname==='/internal/presence')return Response.json({names:name===worldSpec(ONE_WORLD).storage?['あお']:['みどり']});return new Response('joined')}}}}}
}
test('both worlds require authentication and relay only the KGS display name',async()=>{
 const hops=[],env=fakeEnv(hops)
 assert.equal((await worker.fetch(room(null,'room='+SHARED_WORLD),env)).status,401)
 assert.equal((await worker.fetch(room('z','room='+FLAT_WORLD),env)).status,401)
 assert.equal((await worker.fetch(room('a','room='+SHARED_WORLD,'https://wrong.test'),env)).status,403)
 assert.equal((await worker.fetch(room('a','room=SFOO1AAA'),env)).status,404)
 assert.equal((await worker.fetch(room('a','room='+SHARED_WORLD),env)).status,404)
 assert.equal((await worker.fetch(room('a','room='+ONE_WORLD+'&display=old'),env)).status,409)
 assert.equal((await worker.fetch(room('a','room='+ONE_WORLD+'&rev=2'),env)).status,409)
 assert.equal(hops.length,0)
 for(const w of [ONE_WORLD,FLAT_WORLD]){
  assert.equal((await worker.fetch(room('a','room='+w+'&name=Spoof'),env)).status,200)
  assert.equal((await worker.fetch(room('b','room='+w+'&name=Spoof'),env)).status,200)
 }
 assert.equal(hops[0].name,hops[1].name);assert.equal(hops[2].name,hops[3].name);assert.notEqual(hops[0].name,hops[2].name)
 for(const [i,{req}] of hops.entries()){
  const u=new URL(req.url)
  assert.equal(u.searchParams.get('room'),i<2?ONE_WORLD:FLAT_WORLD)
  assert.equal(u.searchParams.get('name'),null)
  assert.equal(decodeURIComponent(req.headers.get('X-Clacraft-Name')),i%2===0?'あお':'みどり')
  assert.equal(req.headers.get('Cookie'),null)
  assert.equal(Number(req.headers.get('X-Clacraft-Expires')),Date.parse(expiresAt))
 }
})
test('login and session refresh use the KGS name without publishing other profile fields',async()=>{
 const hops=[],names={e:'Ａｏ  太郎🌱'},env=fakeEnv(hops,names)
 const request=site=>new Request(origin+'/api/kgs-play',{method:'POST',headers:{Origin:site,'Content-Type':'application/x-www-form-urlencoded'},body:'token=gp1_'+'e'.repeat(39)})
 assert.equal((await worker.fetch(identity('login',null,{}),env)).status,401)
 assert.equal((await worker.fetch(request('https://wrong.test'),env)).status,403)
 const entry=await worker.fetch(request('https://kgs01.yosuke-gw.workers.dev'),env)
 assert.equal(entry.status,303)
 assert.equal(entry.headers.get('Set-Cookie').split(';')[0],cookie('e'))
 assert.match(entry.headers.get('Set-Cookie'),/Secure; HttpOnly; SameSite=Lax/)
 const response=await worker.fetch(identity('verify','e',{}),env)
 assert.equal(response.status,200)
 assert.match(response.headers.get('Cache-Control'),/no-store/)
 assert.deepEqual(await response.json(),{member:{name:'Ａｏ  太郎🌱',hasDisplayName:true,saveKey:'e'.repeat(32)}})
 assert.equal((await worker.fetch(identity('profile','e',{name:'あお'}),env)).status,404)
 assert.equal((await worker.fetch(identity('verify',null,{}),env)).status,401)
 names.e='変更後の名前'
 const changed=await worker.fetch(identity('verify','e',{}),env)
 assert.deepEqual(await changed.json(),{member:{name:'変更後の名前',hasDisplayName:true,saveKey:'e'.repeat(32)}})
 const missing=await worker.fetch(identity('verify','f',{}),env)
 assert.deepEqual(await missing.json(),{member:{name:'KGSプレイヤー a58510',hasDisplayName:false,saveKey:'f'.repeat(32)}})
 assert.equal(hops.length,0)
})
test('KGS name keeps wide letters, spacing, and emoji while removing invisible control codes',()=>{
 assert.equal(kgsDisplayName('Ａｏ  太郎🌱'),'Ａｏ  太郎🌱')
 assert.equal(kgsDisplayName('a\u202eb\nc'),'abc')
 assert.equal(kgsDisplayName(null),'')
 assert.equal(kgsDisplayName('🌱'.repeat(90)),'🌱'.repeat(80))
})
test('creative world is flat and the existing survival seed stays unchanged',()=>{
 const flat=worldSpec(FLAT_WORLD),orig=worldSpec(SHARED_WORLD),w=new World(flat.seed,flat.flat)
 assert.equal(orig.flat,false);assert.equal(orig.storage,'shared-world:v1');assert.equal(flat.creative,true)
 for(const [x,z] of [[0,0],[80,80],[-103,80],[78,-100]]){assert.equal(w.floor(x,z),4);assert.equal(w.get(x,4,z),1);assert.equal(w.get(x,5,z),0);assert.equal(w.get(x,0,z),20)}
})

test('presence stays behind verified sign-in and never includes account keys or closed worlds',async()=>{
 const hops=[],env=fakeEnv(hops)
 const req=(token,site=origin,method='POST')=>new Request(origin+'/api/presence',{method,headers:{Origin:site,...(token?{Cookie:cookie(token)}:{})}})
 assert.equal((await worker.fetch(req(null),env)).status,401)
 assert.equal((await worker.fetch(req('z'),env)).status,401)
 assert.equal((await worker.fetch(req('a','https://wrong.test'),env)).status,403)
 assert.equal((await worker.fetch(req('a',origin,'GET'),env)).status,405)
 assert.equal(hops.length,0)
 const response=await worker.fetch(req('a'),env)
 assert.match(response.headers.get('Cache-Control'),/no-store/)
 assert.deepEqual(await response.json(),{worlds:[{code:ONE_WORLD,names:['あお']},{code:FLAT_WORLD,names:['みどり']}]})
 assert.equal(hops[0].req.headers.get('Cookie'),null)
 assert.notEqual(hops[0].name,hops[1].name)
})
test('presence lists live opted-in peers once per account from WebSocket attachments',async()=>{
 const now=Date.now(), base={kgsName:true,protocol:lobbyProtocol,expiresAt:now+10000,code:ONE_WORLD,account:'a'.repeat(32),name:'Ｃ  青'}
 const p=(fields={},readyState=1)=>({readyState,deserializeAttachment:()=>({...base,...fields})})
 const peers=[p(),p(),p({account:'b'.repeat(32),name:'Ｂ'}),p({account:'c'.repeat(32),name:'old',protocol:2}),
  p({account:'d'.repeat(32),name:'expired',expiresAt:now-1}),p({account:'e'.repeat(32),code:FLAT_WORLD}),p({account:'f'.repeat(32)},3)]
 assert.deepEqual(roomNames(peers,ONE_WORLD,now),['Ｂ','Ｃ  青'])
 const target={ctx:{getWebSockets:()=>peers}}
 const request=new Request(origin+'/internal/presence?room='+ONE_WORLD,{headers:{'X-Clacraft-Account':'f'.repeat(32),'X-Clacraft-Expires':String(now+2000)}})
 const res=await Valley.prototype.fetch.call(target,request)
 assert.equal(res.status,200)
 assert.deepEqual(await res.json(),{names:['Ｂ','Ｃ  青']})
})
