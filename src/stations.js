import {names, storableItem, coords} from './rules.js'
import {chestSlots} from './chest.js'
import {transfer,stackLimit} from './item-slots.js'
import {accepts,advanceKiln,smelting,recipeFor,fuelMs} from './furnace.js'

const bagOrder=Array.from({length:36},(_,i)=>(i+9)%36)
const gridOrder=Array.from({length:chestSlots},(_,i)=>i)
export function stationMove(bag,slots,kiln,from,to,count=Infinity){
  const source=from.bag?bag:slots, target=to.bag?bag:slots
  const a=source[from.i], b=target[to.i]
  if(!a||!storableItem(a.b)||to.i<0||to.i>=target.length||!Number.isInteger(to.i))return 0
  if(kiln){
    if(!to.bag&&!accepts(to.i,a.b))return 0
    if(!from.bag&&b&&a.b!==b.b&&!accepts(from.i,b.b))return 0
  }
  if(b&&a.b!==b.b&&(a.n>stackLimit(a.b)||b.n>stackLimit(b.b)))return 0
  if(b&&b.b===a.b&&b.n>=stackLimit(a.b))return 0
  return transfer(source,from.i,target,to.i,count)
}
export function quickStation(bag,slots,kiln,from,count=Infinity){
  const source=from.bag?bag:slots, target=from.bag?slots:bag
  const entry=source[from.i]
  if(!entry)return 0
  const order=!from.bag?bagOrder:!kiln?gridOrder:
    fuelMs(entry.b)&&slots[0]?[1,0]:[0,1]
  let moved=0
  for(const merge of [true,false])for(const i of order){
    if(!source[from.i]||moved>=count)return moved
    if(merge?target[i]?.b!==entry.b:!!target[i])continue
    moved+=stationMove(bag,slots,kiln,from,{bag:!from.bag,i},count-moved)
  }
  return moved
}
const same=(a,b)=>a?.bag===b.bag&&a?.i===b.i
const address=el=>({bag:el.dataset.zone==='bag',i:Number(el.dataset.index)})
const cell=(i,bag=false,extra='')=>'<button type="button" class="bin" data-zone="'+(bag?'bag':'machine')+
  '" data-index="'+i+'" '+(bag?'data-bag-slot="'+i+'"':extra)+'></button>'
const grid=(ids,zone='bag')=>'<div class="bin-grid">'+ids.map(i=>cell(i,zone==='bag','data-'+zone+'-slot="'+i+'"')).join('')+'</div>'
const furnaceLayout='<div class="smelter"><div class="hopper">'+cell(0,false,'id="furnaceInput"')+
  '<div class="fire"><i></i></div>'+cell(1,false,'id="furnaceFuel"')+'</div>'+
  '<div class="heat-arrow" role="progressbar" aria-label="精錬の進み具合" aria-valuemin="0" aria-valuemax="100"><i></i></div>'+
  cell(2,false,'id="collectFurnace"')+'</div>'
export const stationTitles={chest:'チェスト',crate:'木箱',furnace:'かまど',chestRecovery:'中身の回収'}
const moveControls='<button id="oneItem">1個</button><button id="halfItems">半分</button><button id="quickItems">移動</button>'
const recoveryControls='<button id="takeMode"></button><button id="prevBox" aria-label="前のチェスト">◀</button>'+
  '<span id="boxPage"></span><button id="nextBox" aria-label="次のチェスト">▶</button>'
export function stationHTML(i,kiln,kind=kiln?'furnace':'chest'){
  return '<div class="station-panel" data-station-cell="'+i+'"><div class="panel-title"><span>'+stationTitles[kind]+
    '</span><span class="station-info" role="status"></span><button id="done" aria-label="閉じる">×</button></div>'+
    (kiln?furnaceLayout:grid(gridOrder,kind==='crate'?'crate':'chest'))+
    '<div class="bag-title">インベントリ<span class="panel-choice" hidden>'+
    (kind==='chestRecovery'?recoveryControls:moveControls)+'</span></div>'+
    grid(bagOrder.slice(0,27))+'<div class="bar-gap"></div>'+grid(bagOrder.slice(27))+'</div>'
}
export function bindStation({dlg,bag,slots,kiln,item,durability,close,valid,commit,toast,creative,kind='chest',recovery}){
  const buttons=[...dlg.querySelectorAll('.bin')], info=dlg.querySelector('.station-info')
  const choices=dlg.querySelector('.panel-choice')
  const get=addr=>(addr.bag?bag:slots)[addr.i]
  const one=dlg.querySelector('#oneItem'),half=dlg.querySelector('#halfItems')
  let picked=null,amount=Infinity,drag=null,split=null
  const unpick=()=>{picked=null;amount=Infinity;split=null}
  const text=(el,s)=>{if(el.textContent!==s)el.textContent=s}
  function paint(){
    if(picked&&!get(picked))unpick()
    choices.hidden=!picked&&!recovery
    if(!choices.hidden&&!recovery){
      one.setAttribute('aria-pressed',String(split===one))
      half.setAttribute('aria-pressed',String(split===half))
    }
    const src=picked&&get(picked)
    for(const button of buttons){
      const addr=address(button),s=get(addr)
      const label=addr.bag?'持ち物 '+(addr.i+1):kiln?['材料','燃料','完成品'][addr.i]:stationTitles[kind]+' '+(addr.i+1)
      const title=label+' ・ '+(s?names[s.b]+' ×'+s.n:'空')
      if(button.title!==title||button.dataset.wear!==String(s?.wear)){
        button.title=title
        button.dataset.wear=String(s?.wear)
        button.setAttribute('aria-label',title)
        button.innerHTML=s?item(s.b,42)+(s.n>1?'<b>'+s.n+'</b>':'')+durability(s):''
      }
      button.classList.toggle('picked',same(picked,addr))
      button.classList.toggle('possible',!!(src&&kiln&&!addr.bag&&accepts(addr.i,src.b)&&!same(picked,addr)))
    }
    if(src)text(info,names[src.b]+' ×'+Math.min(amount,src.n))
    else if(kind==='crate')text(info,'自分専用　'+slots.filter(Boolean).length+' / '+slots.length)
    else if(recovery)text(info,'座標 '+coords(recovery.i).join(' / '))
    else if(!kiln)text(info,'')
    if(kiln)meter()
  }
  function meter(){
    const r=smelting[kiln.job?.index??recipeFor(slots[0]?.b)], left=kiln.job?Math.max(0,kiln.job.readyAt-Date.now()):0
    const pct=kiln.job?Math.floor(100*(1-Math.min(1,left/(r.seconds*1000)))):0
    const arrow=dlg.querySelector('.heat-arrow')
    arrow.style.setProperty('--fill',pct+'%')
    arrow.setAttribute('aria-valuenow',String(pct))
    const flame=dlg.querySelector('.fire')
    const burn=kiln.job?.prepaid?1-pct/100:kiln.duration?(kiln.until-Date.now())/kiln.duration:0
    flame.style.setProperty('--fire',Math.ceil(Math.min(1,Math.max(0,burn))*100)+'%')
    if(!picked)text(info,kiln.job?names[r.output]+'　'+Math.ceil(left/1000)+'秒':
      slots[2]?'完成品を受け取る':!r?'材料と燃料を入れる':slots[0].n<(r.amount||1)?'材料が'+r.amount+'個必要です':'燃料を入れる')
  }
  let nextPaint=0
  function tick(force=false){
    if(!kiln||(!force&&performance.now()<nextPaint))return
    nextPaint=performance.now()+85
    if(advanceKiln(kiln,Date.now())){unpick();commit();paint()}
    else meter()
  }
  function select(addr,part=null){
    const s=get(addr)
    if(!s)return
    split=part===split?null:part
    picked=addr
    amount=split===one?1:split===half?Math.ceil(s.n/2):Infinity
    paint()
  }
  function move(from,to,quick=false,n=Infinity){
    if(!valid())return
    const before=get(from)
    if(!before)return
    const clone=creative&&from.bag&&!to?.bag?{...before}:null
    if(clone&&to&&get(to)&&get(to).b!==clone.b)return toast('空き枠を選んでください')
    const moved=quick?quickStation(bag,slots,!!kiln,from,n):stationMove(bag,slots,!!kiln,from,to,n)
    if(!moved){toast('この枠には移せません');return}
    if(clone)bag[from.i]=clone
    if(kiln)advanceKiln(kiln,Date.now())
    unpick()
    commit(!from.bag?before.b:null)
    paint()
  }
  function activate(addr,quick=false,right=false){
    tick(true)
    if(quick||(!picked&&kiln&&!addr.bag&&addr.i===2))return move(addr,null,true)
    if(same(picked,addr)){unpick();paint();return}
    if(!picked)return select(addr,right?half:null)
    move(picked,addr,false,right?1:amount)
  }
  dlg.querySelector('#done').onclick=close
  if(recovery){
    // Recovery only takes items out. Do not allow deposits or swaps here.
    let bulk=recovery.bulk
    const mode=dlg.querySelector('#takeMode')
    const indicate=()=>{
      mode.textContent=bulk?'まとめて':'1個ずつ'
      mode.setAttribute('aria-pressed',String(bulk))
    }
    mode.onclick=()=>{bulk=!bulk;indicate()}
    indicate()
    const page=dlg.querySelector('#boxPage')
    page.textContent=(recovery.page+1)+'/'+recovery.count
    page.hidden=recovery.count===1
    for(const [selector,delta] of [['#prevBox',-1],['#nextBox',1]]){
      const button=dlg.querySelector(selector)
      button.hidden=page.hidden
      button.onclick=()=>recovery.turn(delta,bulk)
    }
    for(const button of buttons){
      const addr=address(button)
      if(addr.bag||!slots[addr.i])button.disabled=true
      else button.onclick=e=>recovery.take(addr.i,bulk||e.shiftKey)
    }
    paint()
    return
  }
  for(const button of buttons){
    const addr=address(button)
    button.onpointerdown=e=>{
      if(e.button!==0)return
      drag={addr,id:e.pointerId,x:e.clientX,y:e.clientY}
      button.setPointerCapture?.(e.pointerId)
    }
    button.onpointercancel=()=>{drag=null}
    button.onpointerup=e=>{
      if(!drag||drag.id!==e.pointerId)return
      const start=drag
      drag=null
      if(Math.hypot(e.clientX-start.x,e.clientY-start.y)<6)return
      const dest=document.elementFromPoint(e.clientX,e.clientY)?.closest('.bin')
      if(!dest||!dlg.contains(dest)||dest===button)return
      button.dataset.skip=String(performance.now())
      tick(true)
      move(start.addr,address(dest),false,same(picked,start.addr)?amount:Infinity)
    }
    button.onclick=e=>{
      if(performance.now()-Number(button.dataset.skip)<350){delete button.dataset.skip;return}
      activate(addr,e.shiftKey)
    }
    button.oncontextmenu=e=>{e.preventDefault();activate(addr,false,true)}
  }
  one.onclick=()=>{if(picked)select(picked,one)}
  half.onclick=()=>{if(picked)select(picked,half)}
  dlg.querySelector('#quickItems').onclick=()=>{if(picked)move(picked,null,true,amount)}
  paint()
  return tick
}
