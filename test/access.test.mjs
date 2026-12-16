import test from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { build } from 'esbuild'
import { SHARED_WORLD, FLAT_WORLD, worldSpec } from '../src/rules.js'
import { World } from '../src/world.js'
import { initProfiles, normalizeName, profile, saveProfile } from '../server/profiles.js'

const artifact = await build({entryPoints:['server/worker.js'],format:'esm',bundle:true,write:false,external:['cloudflare:workers']})
const code = artifact.outputFiles[0].text.replace('import { DurableObject } from "cloudflare:workers";','class DurableObject {}')
const {default:worker} = await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'))
const origin = 'https://clacraft.test'
const expiresAt = new Date(Date.now()+60000).toISOString()
const cookie = t => '__Host-clacraft='+t.repeat(43)
const result = (id='e',name='KGS private display') => Response.json({token:'q'.repeat(43),expiresAt,member:{id:id.repeat(64),name}})
const room = (token,query, site=origin) => new Request(origin+'/api/room?'+query,{headers:{Origin:site,Upgrade:'websocket',...(token?{Cookie:cookie(token)}:{})}})
const identity = (action, token, body) => new Request(origin+'/api/identity/'+action,{method:'POST',headers:{Origin:origin,'Content-Type':'application/json',...(token?{Cookie:cookie(token)}:{})},body:JSON.stringify(body)})
function fakeEnv(hops, profiles) {
 return {KGS_ORIGIN:'https://kgs.test',KGS_CLACRAFT_INTEGRATION_SECRET:'mock-relay-key',KGS_AUTH:{async fetch(req){
  const d=await req.json()
  if(new URL(req.url).pathname.endsWith('/login')){assert.equal(d.accountPin,'0134');return result()}
  if(d.token[0]==='z')return new Response(null,{status:401})
  return result(d.token[0])
 }},VALLEYS:{getByName(name){return {async fetch(req){
  if(new URL(req.url).pathname==='/internal/nickname'){
   assert.equal(name,worldSpec(SHARED_WORLD).storage)
   const key=req.headers.get('X-Clacraft-Account')
   if(req.method==='POST')profiles.set(key,(await req.json()).name)
   return Response.json({name:profiles.get(key)??null})
  }
  hops.push({name,req});return new Response('joined')
 }}}}}
}
test('login is required for the two allowed worlds and neither room nor name can be impersonated',async()=>{
 const hops=[],profiles=new Map([['a'.repeat(32),'あお'],['b'.repeat(32),'みどり']])
 const env=fakeEnv(hops,profiles)
 assert.equal((await worker.fetch(room(null,'room='+SHARED_WORLD),env)).status,401)
 assert.equal((await worker.fetch(room('z','room='+FLAT_WORLD),env)).status,401)
 assert.equal((await worker.fetch(room('a','room='+SHARED_WORLD,'https://wrong.test'),env)).status,403)
 assert.equal((await worker.fetch(room('a','room=SFOO1AAA'),env)).status,404)
 assert.equal((await worker.fetch(room('c','room='+SHARED_WORLD),env)).status,409)
 assert.equal(hops.length,0)
 for(const w of [SHARED_WORLD,FLAT_WORLD]){
  assert.equal((await worker.fetch(room('a','room='+w+'&name=Spoof'),env)).status,200)
  assert.equal((await worker.fetch(room('b','room='+w+'&name=Spoof'),env)).status,200)
 }
 assert.equal(hops[0].name,hops[1].name);assert.equal(hops[2].name,hops[3].name);assert.notEqual(hops[0].name,hops[2].name)
 for(const [i,{req}] of hops.entries()){const u=new URL(req.url);assert.equal(u.searchParams.get('room'),i<2?SHARED_WORLD:FLAT_WORLD);assert.equal(u.searchParams.get('name'),null);assert.equal(decodeURIComponent(req.headers.get('X-Clacraft-Name')),i%2===0?'あお':'みどり');assert.equal(req.headers.get('Cookie'),null);assert.equal(Number(req.headers.get('X-Clacraft-Expires')),Date.parse(expiresAt))}
})
test('an authenticated account sets its own nickname and original identity is not returned',async()=>{
 const profiles=new Map(),env=fakeEnv([],profiles)
 const response=await worker.fetch(identity('login',null,{cohortCode:'202511',attendanceNumber:'8',accountPin:'0134',attemptId:'a'.repeat(43)}),env)
 assert.equal(response.status,200);assert.match(response.headers.get('Set-Cookie'),/HttpOnly; SameSite=Strict/)
 assert.deepEqual(await response.json(),{member:{name:null,saveKey:'e'.repeat(32)}})
 assert.equal((await worker.fetch(identity('profile',null,{name:'あお'}),env)).status,401)
 assert.equal((await worker.fetch(identity('profile','e',{name:'<script>bad'}),env)).status,400)
 const stored=await worker.fetch(identity('profile','e',{name:'あお',account:'f'.repeat(32)}),env)
 assert.deepEqual(await stored.json(),{member:{name:'あお',saveKey:'e'.repeat(32)}})
 assert.equal(profiles.has('f'.repeat(32)),false)
 const verified=await worker.fetch(identity('verify','e',{}),env)
 assert.deepEqual(await verified.json(),{member:{name:'あお',saveKey:'e'.repeat(32)}})
})
test('nicknames are persistent per account and unique across both worlds',()=>{
 const db=new DatabaseSync(':memory:'),sql=(q,...d)=>db.prepare(q).all(...d)
 initProfiles(sql);assert.equal(normalizeName(' Ｓｋｙ  くん '),'Sky くん');assert.equal(normalizeName('A\u202eX'),null)
 assert.equal(normalizeName('KGSプレイヤー a58510'),null)
 assert.equal(saveProfile(sql,'a','Sky'),true);assert.equal(saveProfile(sql,'b','sky'),false);assert.equal(profile(sql,'b'),null)
 assert.equal(saveProfile(sql,'a','あお'),true);assert.equal(saveProfile(sql,'b','Sky'),true);assert.equal(profile(sql,'a'),'あお')
 db.close()
})
test('creative world is flat and the existing survival seed stays unchanged',()=>{
 const flat=worldSpec(FLAT_WORLD),orig=worldSpec(SHARED_WORLD),w=new World(flat.seed,flat.flat)
 assert.equal(orig.flat,false);assert.equal(orig.storage,'shared-world:v1');assert.equal(flat.creative,true)
 for(const [x,z] of [[0,0],[80,80],[-103,80],[78,-100]]){assert.equal(w.floor(x,z),4);assert.equal(w.get(x,4,z),1);assert.equal(w.get(x,5,z),0);assert.equal(w.get(x,0,z),20)}
})
