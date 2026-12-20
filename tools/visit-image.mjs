// Run on integrity-checked, private exports only. Do not add these files to Git.
// Reads public terrain and plant visuals only. No KGS keys, player names,
// inventories, plot owner IDs, mining counters or farm owner fields are included.
import { DatabaseSync } from 'node:sqlite'
import { writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { FLAT_WORLD, ONE_WORLD } from '../src/rules.js'
import { publicOnePlots } from '../server/one-block.js'
import { animalSnapshot } from '../server/animals.js'
const dir=resolve(process.argv[2]||'.local/recovery')
if(!dir.startsWith(resolve('.local')+'/'))throw Error('Use a private directory under .local')
const now=Date.now(),until=(Math.floor(now/86400000)+1)*86400000
const worlds={}
for(const [code,folder] of [[FLAT_WORLD,'flat'],[ONE_WORLD,'one']]){
  const db=new DatabaseSync(resolve(dir,folder,'main.sqlite'),{readOnly:true})
  const sql=(q,...a)=>db.prepare(q).all(...a)
  if(sql('PRAGMA quick_check')[0].quick_check!=='ok')throw Error('Invalid database')
  const changes=sql('SELECT i,b FROM changes').map(({i,b})=>[i,b])
  const farms=sql('SELECT i,seed,ready_at AS readyAt FROM farms')
  const epoch=sql('SELECT sunrise FROM valley WHERE id=1')[0].sunrise
  const media=code===ONE_WORLD?{onePlots:publicOnePlots(sql)}:{animals:animalSnapshot(sql,true,now,epoch)}
  if(code===ONE_WORLD&&!media.onePlots.length)throw Error('No safe spawn')
  worlds[code]={changes,farms,epoch,...media}
  db.close()
}
const json=JSON.stringify({until,worlds})
if(/owner|account|token|[a-f0-9]{32}/i.test(json))throw Error('Unexpected private field')
writeFileSync(resolve(dir,'visit.json'),json,{mode:0o600})
console.log('Public world graphics only, server-side until',new Date(until).toISOString())
