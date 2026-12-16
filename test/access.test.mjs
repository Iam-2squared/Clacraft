import test from 'node:test'
import assert from 'node:assert/strict'
import { build } from 'esbuild'
import { SHARED_WORLD, FLAT_WORLD, worldSpec } from '../src/rules.js'
import { World } from '../src/world.js'
import { kgsDisplayName } from '../server/kgs-name.js'

const artifact = await build({entryPoints:['server/worker.js'],format:'esm',bundle:true,write:false,external:['cloudflare:workers']})
const code = artifact.outputFiles[0].text.replace('import { DurableObject } from "cloudflare:workers";','class DurableObject {}')
const {default:worker} = await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'))
const origin = 'https://clacraft.test'
const expiresAt = new Date(Date.now()+60000).toISOString()
const cookie = t => '__Host-clacraft='+t.repeat(43)
const result = (id='e',displayName='Ａｏ  太郎🌱') => Response.json({
 token:'q'.repeat(43),expiresAt,member:{id:id.repeat(64),name:'KGSプレイヤー a58510',displayName,attendanceNumber:8,avatar:'private'}
})
const room = (token,query, site=origin) => new Request(origin+'/api/room?'+query+(query.includes('display=')?'':'&display=kgs')+(query.includes('rev=')?'':'&rev=2'),{headers:{Origin:site,Upgrade:'websocket',...(token?{Cookie:cookie(token)}:{})}})
const identity = (action, token, body) => new Request(origin+'/api/identity/'+action,{method:'POST',headers:{Origin:origin,'Content-Type':'application/json',...(token?{Cookie:cookie(token)}:{})},body:JSON.stringify(body)})
function fakeEnv(hops, names = {a:'あお',b:'みどり'}) {
 return {KGS_ORIGIN:'https://kgs.test',KGS_CLACRAFT_INTEGRATION_SECRET:'mock-relay-key',KGS_AUTH:{async fetch(req){
  const d=await req.json()
  if(new URL(req.url).pathname.endsWith('/login')){assert.equal(d.accountPin,'0134');return result()}
  if(d.token[0]==='z')return new Response(null,{status:401})
  return result(d.token[0],names[d.token[0]] ?? null)
 }},VALLEYS:{getByName(name){return {async fetch(req){hops.push({name,req});return new Response('joined')}}}}}
}
test('both worlds require authentication and relay only the KGS display name',async()=>{
 const hops=[],env=fakeEnv(hops)
 assert.equal((await worker.fetch(room(null,'room='+SHARED_WORLD),env)).status,401)
 assert.equal((await worker.fetch(room('z','room='+FLAT_WORLD),env)).status,401)
 assert.equal((await worker.fetch(room('a','room='+SHARED_WORLD,'https://wrong.test'),env)).status,403)
 assert.equal((await worker.fetch(room('a','room=SFOO1AAA'),env)).status,404)
 assert.equal((await worker.fetch(room('a','room='+SHARED_WORLD+'&display=old'),env)).status,409)
 assert.equal((await worker.fetch(room('a','room='+SHARED_WORLD+'&rev=1'),env)).status,409)
 assert.equal(hops.length,0)
 for(const w of [SHARED_WORLD,FLAT_WORLD]){
  assert.equal((await worker.fetch(room('a','room='+w+'&name=Spoof'),env)).status,200)
  assert.equal((await worker.fetch(room('b','room='+w+'&name=Spoof'),env)).status,200)
 }
 assert.equal(hops[0].name,hops[1].name);assert.equal(hops[2].name,hops[3].name);assert.notEqual(hops[0].name,hops[2].name)
 for(const [i,{req}] of hops.entries()){
  const u=new URL(req.url)
  assert.equal(u.searchParams.get('room'),i<2?SHARED_WORLD:FLAT_WORLD)
  assert.equal(u.searchParams.get('name'),null)
  assert.equal(decodeURIComponent(req.headers.get('X-Clacraft-Name')),i%2===0?'あお':'みどり')
  assert.equal(req.headers.get('Cookie'),null)
  assert.equal(Number(req.headers.get('X-Clacraft-Expires')),Date.parse(expiresAt))
 }
})
test('login and session refresh use the KGS name without publishing other profile fields',async()=>{
 const hops=[],names={e:'Ａｏ  太郎🌱'},env=fakeEnv(hops,names)
 const response=await worker.fetch(identity('login',null,{cohortCode:'202511',attendanceNumber:'8',accountPin:'0134',attemptId:'a'.repeat(43)}),env)
 assert.equal(response.status,200);assert.match(response.headers.get('Set-Cookie'),/HttpOnly; SameSite=Strict/)
 assert.equal(response.headers.get('Cache-Control'),'no-store')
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
