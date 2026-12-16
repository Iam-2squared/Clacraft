import test from 'node:test'
import assert from 'node:assert/strict'
import { build } from 'esbuild'
import { SHARED_WORLD } from '../src/rules.js'

const artifact = await build({entryPoints:['server/worker.js'],format:'esm',bundle:true,write:false,external:['cloudflare:workers']})
const code = artifact.outputFiles[0].text.replace('import { DurableObject } from "cloudflare:workers";','class DurableObject {}')
const {default:worker} = await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'))
const origin = 'https://clacraft.test'
const expiresAt = new Date(Date.now()+60000).toISOString()
const cookie = token => '__Host-clacraft='+token.repeat(43)
const result = (id='e',name='KGS player') => Response.json({token:'q'.repeat(43),expiresAt,member:{id:id.repeat(64),name}})
const room = (token,query, site=origin) => new Request(origin+'/api/room?'+query,{headers:{Origin:site,Upgrade:'websocket',...(token?{Cookie:cookie(token)}:{})}})

test('only signed-in accounts enter; arbitrary room and name are ignored',async()=>{
 const hops=[]
 const env={KGS_ORIGIN:'https://kgs.test',KGS_CLACRAFT_INTEGRATION_SECRET:'mock-relay-key',KGS_AUTH:{async fetch(req){
  assert.equal(new URL(req.url).pathname,'/api/integrations/clacraft/verify')
  const {token}=await req.json()
  if(token[0]==='z')return new Response(null,{status:401})
  return result(token[0],token[0]==='a'?'KGS甲':'KGS乙')
 }},VALLEYS:{getByName(name){return {fetch(req){hops.push({name,req});return new Response('joined')}}}}}
 assert.equal((await worker.fetch(room(null,'room=SFOO1AAA&name=Spoof'),env)).status,401)
 assert.equal((await worker.fetch(room('z','room=SFOO1AAA'),env)).status,401)
 assert.equal((await worker.fetch(room('a','room=SFOO1AAA','https://wrong.test'),env)).status,403)
 assert.equal(hops.length,0)
 assert.equal((await worker.fetch(room('a','room=SFOO1AAA&name=Spoof'),env)).status,200)
 assert.equal((await worker.fetch(room('b','room=CFOO1AAA&name=Spoof'),env)).status,200)
 assert.equal(hops[0].name,hops[1].name)
 for(const {req} of hops){const u=new URL(req.url);assert.equal(u.searchParams.get('room'),SHARED_WORLD);assert.notEqual(u.searchParams.get('name'),'Spoof');assert.equal(req.headers.get('Cookie'),null);assert.equal(Number(req.headers.get('X-Clacraft-Expires')),Date.parse(expiresAt))}
})
test('successful login sets a private cookie; session response omits original identity',async()=>{
 const env={KGS_ORIGIN:'https://kgs.test',KGS_CLACRAFT_INTEGRATION_SECRET:'mock-relay-key',KGS_AUTH:{async fetch(req){const x=await req.json();assert.equal(x.accountPin,'0134');return result()}}}
 const response=await worker.fetch(new Request(origin+'/api/identity/login',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({cohortCode:'202511',attendanceNumber:'8',accountPin:'0134',attemptId:'a'.repeat(43)})}),env)
 assert.equal(response.status,200)
 assert.match(response.headers.get('Set-Cookie'),/HttpOnly; SameSite=Strict/)
 assert.deepEqual(await response.json(),{member:{name:'KGS player',saveKey:'e'.repeat(32)}})
})
