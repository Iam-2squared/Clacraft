import { gearSpecs, patterns as equipmentPatterns } from './expansion.js'
import { B } from './rules.js'

const patterns = new Map([
  ...equipmentPatterns,
  [B.workbench, [[B.board,B.board],[B.board,B.board]]],
  [B.pick, [[B.stone,B.stone,B.stone],[0,B.board,0],[0,B.board,0]]],
  [B.chest, [[B.board,B.board,B.board],[B.board,0,B.board],[B.board,B.board,B.board]]],
  [B.furnace, [[B.stone,B.stone,B.stone],[B.stone,0,B.stone],[B.stone,B.stone,B.stone]]],
  [B.slab, [[B.board,B.board,B.board]]],
  [B.stair, [[B.board,0,0],[B.board,B.board,0],[B.board,B.board,B.board]]]
])
// The recipe book uses the same patterns as the crafting matcher.
export function recipeDiagram(recipe,size) {
  const [out,,needs]=recipe, shape=patterns.get(out)
  const cells=Array(size*size).fill(null)
  if(shape){
    if(shape.length>size||shape[0].length>size)return null
    shape.forEach((row,y)=>row.forEach((b,x)=>{if(b)cells[y*size+x]={b,n:1}}))
  }else{
    if(needs.length>cells.length)return null
    needs.forEach(([b,n],i)=>{cells[i]={b,n}})
  }
  return {cells,shaped:!!shape}
}
function shapedDebit(cells,size,pattern) {
  const h=pattern.length,w=pattern[0].length
  for(let dy=0;dy<=size-h;dy++) for(let dx=0;dx<=size-w;dx++) for(const mirror of [false,true]) {
    const debit=Array(cells.length).fill(0)
    let valid=true
    for(let i=0;i<cells.length;i++){
      const y=(i/size|0)-dy,x=i%size-dx
      const expected=x>=0&&x<w&&y>=0&&y<h?pattern[y][mirror?w-x-1:x]:0
      const cell=cells[i]
      if((cell?.b||0)!==expected||(expected&&cell.n<1)){valid=false;break}
      if(expected)debit[i]=1
    }
    if(valid)return debit
  }
  return null
}
function shapelessDebit(cells, needs) {
  const quota=new Map(needs.map(([b,n])=>[b,n])), debit=Array(cells.length).fill(0)
  for(let i=0;i<cells.length;i++){
    const cell=cells[i]
    if(!cell)continue
    if(!quota.has(cell.b))return null
    debit[i]=Math.min(cell.n,quota.get(cell.b))
    quota.set(cell.b,quota.get(cell.b)-debit[i])
  }
  return [...quota.values()].every(n=>n===0)?debit:null
}
export function gridRecipes(cells,size,recipes) {
  if(![2,3].includes(size)||!Array.isArray(cells)||cells.length!==size*size||
    cells.some(c=>c&&(!Number.isInteger(c.b)||!Number.isInteger(c.n)||c.n<1)))return []
  return recipes.flatMap((recipe,index)=>{
    const [out,,need]=recipe, shape=patterns.get(out)
    const debit=shape?shapedDebit(cells,size,shape):shapelessDebit(cells,need)
    return debit ? [{recipe,index,debit}] : []
  })
}
export function applyGridDebit(cells,debit) {
  return cells.map((c,i)=>c&&c.n>debit[i]?{b:c.b,n:c.n-debit[i]}:null)
}
const esc = text => String(text??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c])
export function gridMarkup({cells,size,options,choice=0,selected=-1,draw,names}) {
  const current=options[choice]||options[0]
  const buttons=cells.map((c,i)=>'<button type="button" class="craft-grid-cell'+(selected===i?' selected':'')+
    '" data-craft-cell="'+i+'" aria-label="クラフト枠 '+(i+1)+(c?' '+esc(names[c.b])+' '+c.n:' 空')+'">'+
    (c?draw(c.b,31)+(c.n>1?'<b>'+c.n+'</b>':''):'')+'</button>').join('')
  const result=current?current.recipe[0]:0
  const output=current?draw(result,35)+(current.recipe[1]>1?'<b>'+current.recipe[1]+'</b>':''):''
  return '<section class="craft-pad" aria-label="クラフト"><span class="craft-pad-title">クラフト</span>'+
    '<div class="craft-pad-flow"><div class="craft-pad-inputs" style="--craft-size:'+size+'">'+buttons+
    '</div><span class="craft-pad-arrow" aria-hidden="true">➜</span>'+
    '<button type="button" id="gridCraftResult" class="craft-grid-cell" aria-label="'+
    (result?esc(names[result])+'を作る':'作れるものなし')+'"'+(result?'':' disabled')+'>'+output+'</button></div>'+
    '<div class="craft-pad-tools"><button type="button" id="recipeBook">レシピ</button>'+
    (options.length>1?'<button type="button" id="gridCraftVariant">候補 '+((options[choice]?choice:0)+1)+'/'+options.length+'</button>':'')+
    '</div></section>'
}
export function inventoryPortrait(color, gear='',worn=[]) {
  const cuts=['M14 5h32v9H14zM16 14h5v12h-5zM39 14h5v12h-5z','M16 40h28v18H16zM6 38h10v9H6zM44 38h10v9H44z','M18 58h24v6H18zM18 64h10v12H18zM32 64h10v12H32z','M16 76h13v10H16zM31 76h13v10H31z']
  const armor=cuts.map((d,i)=>gearSpecs[worn[i]]?.armor?'<path d="'+d+'" fill="'+gearSpecs[worn[i]].color+'" stroke="#283342" stroke-width="1"/>':'').join('')

  const suit = /^#[\da-f]{6}$/i.test(color) ? color : '#45a86b'
  return '<div class="inventory-portrait" aria-label="自分のキャラクター"><svg viewBox="0 0 60 92" aria-hidden="true" shape-rendering="crispEdges">'+
    '<path fill="#12171f" d="M7 87h46v3H7z"/><path fill="#25283a" d="M18 57h10v23H18zM32 57h10v23H32z"/>'+
    '<path fill="#874a32" d="M16 78h13v8H16zM31 78h13v8H31z"/><path fill="'+suit+'" d="M16 38h28v24H16zM7 39h9v22H7zM44 39h9v22h-9zM17 9h26v25H17z"/>'+
    '<path fill="#1b233866" d="M38 38h6v24h-6zM48 39h5v22h-5zM39 9h4v25h-4z"/><path fill="#ffe67b" d="M13 34h34v6H13z"/>'+
    '<path fill="#ffce94" d="M20 16h20v14H20z"/><path fill="#25283a" d="M23 21h3v5h-3zM34 21h3v5h-3z"/>'+
    '<path fill="#ffbe42" d="M14 6h32v7H14z"/><path fill="#fff095" d="M14 6h32v2H14z"/>'+armor+'</svg>'+gear+'</div>'
}

// The five outlines are touch targets, independent of the 36 storage slots.
const parts=['頭','胴','脚','足','盾']
const outlines=[
 'M3 12V6H5V4H11V6H13V12H10V9H6V12Z',
 'M6 3L7 5H9L10 3L14 5V9H12V14H4V9H2V5Z',
 'M4 3H12V14H9V8H7V14H4Z',
 'M4 4H7V13H2V10H4ZM9 4H12V10H14V13H9Z',
 'M3 4L8 2L13 4V10L8 14L3 10Z'
]
export function equipmentPanel(portrait, pieces, selected, draw, label){
  const button=(s,i)=>{
    const text=parts[i]+'の装備枠　'+(s?label(s)+'　外す':'空')
    const art=s?draw(s):'<svg viewBox="0 0 16 16" shape-rendering="crispEdges" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="1.3" d="'+outlines[i]+'"/></svg>'
    return '<button type="button" class="stock-cell armor-slot'+(selected===i?' compatible':'')+
      '" data-armor="'+i+'" aria-label="'+esc(text)+'" title="'+esc(text)+'">'+art+'</button>'
  }
  return '<section class="equipment-panel" aria-label="装備"><div class="armor-column">'+
    pieces.slice(0,4).map(button).join('')+'</div>'+portrait+button(pieces[4],4)+'</section>'
}
