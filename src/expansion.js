// IDs below 128 are managed in the base catalog, including food and reserved atlas slots.
// The catalog, kiln, crafting matcher, and recipe preview all consume these definitions.
export const additions = []
export const gearSpecs = {}
export const patterns = new Map()
export const kilnExtras = []
export const pigments = [
  ['Pearl','白','#f5f3e5',14], ['Ash','薄灰','#b0b7c6',3], ['Slate','灰','#627081',43],
  ['Black','黒','#343348',41], ['Red','赤','#c94742',37], ['Orange','橙','#f28441',12],
  ['Honey','黄','#f3cf54',19], ['Lime','黄緑','#add74d',5], ['Pine','深緑','#307b59',28],
  ['Teal','青緑','#279b9a',52], ['Sky','空','#7fc7ee',13], ['Blue','青','#345dba',50],
  ['Violet','紫','#7445bf',136], ['Rose','桃','#ec86a2',90], ['Wine','紅','#963952',135],
  ['Brown','茶','#8f5d42',57]
]
const row=(...data)=>additions.push(data)
const minerals = [
  ['iron','鉄','#c6cfdb','鉄の延べ棒','bar'],
  ['sun','金','#ffce40','金の延べ棒','bar'],
  ['ruby','ルビー','#f7486c','ルビー','gem'],
  ['sapphire','サファイア','#549efa','サファイア','gem'],
  ['jade','ヒスイ','#57ddb2','ヒスイ','gem']
]
for(const [i,[key,label,color,product,kind]] of minerals.entries()){
  row(128+i,key+'Ore',label+'鉱石','鉱石・素材',color,'ore')
  row(133+i,key,product,'鉱石・素材',color,kind,'item')
  kilnExtras.push({input:128+i,output:133+i,seconds:i<2?9:12})
}
row(138,'thread','繊維の糸','鉱石・素材','#ede5c9','thread','item')
row(139,'cloth','織物','鉱石・素材','#f1d6ba','cloth','item')
for(const [i,[key,label,color]] of pigments.entries()){
  row(140+i,'felt'+key,label+'のフェルト','織物',color,'felt')
  row(156+i,'glass'+key,label+'の色ガラス','ガラス',color,'stained')
  row(172+i,'glaze'+key,label+'の磁器','装飾',color,'glaze')
}
for(const [i,[key,label,color]] of minerals.entries())row(188+i,key+'Block',label+'ブロック','金属',color,'vault')
row(193,'oak','オークの板','木材','#aa6138','wood')
row(194,'cedar','ヒノキの板','木材','#edcf91','wood')
row(195,'walnut','クルミの板','木材','#714038','wood')
for(const [i,[key,name,tint]] of [minerals[2],minerals[3],minerals[4],minerals[1],['moon','月白','#e2edff'],['iris','紫水晶','#bc7cff']].entries()){
  row(196+i,key+'Beacon',name+'の照明','装飾',tint,'beacon')
}
// Material tables describe virtual equipment in the crafting grid.
export const tiers = [
  ['wood','木','#eeb276',8,42,.67,1],
  ['stone','石','#a4b3c4',3,92,.43,2],
  ['copper','銅','#f69760',38,158,.34,2],
  ['iron','鉄','#d3e1f0',133,242,.25,3],
  ['star','星','#61ffe7',13,425,.17,3]
]
const equipment = (id,key,name,color,role,stats)=>{
  if(id>=128)row(id,key,name,['head','body','legs','feet','guard'].includes(role)?'防具':'道具・剣',color,role,'item')
  gearSpecs[id]=Object.freeze({role,color,...stats})
}
let next=202
for(const [i,[key,label,color,material,max,factor,damage]] of tiers.entries()){
  for(const [role,suffix] of [['pick','つるはし'],['axe','斧'],['spade','シャベル'],['sword','剣']]){
    const id=role==='pick'&&i===1?32:role==='pick'&&i===4?33:next++
    equipment(id,key+role[0].toUpperCase()+role.slice(1),label+'の'+suffix,color,role,{max,factor,damage,material})
  }
}
equipment(254,'starGuard','星の盾','#4992c3','guard',{max:210,armor:3,material:13})
equipment(236,'rubySword','ルビーの剣','#ff476c','sword',{max:350,factor:.16,damage:4,material:135})
for(const [i,[key,name,tint,mat,hp]] of [
 ['cloth','布','#a37559',139,45],['copper','銅','#da8d58',38,90],
 ['iron','鉄','#d3e1f0',133,165],['jade','ヒスイ','#54dcb2',137,280]
].entries()){
  for(const [j,[role,label,points]] of [['head','帽子',1],['body','胸当て',3],['legs','レギンス',2],['feet','ブーツ',1]].entries()){
    equipment(220+i*4+j,key+role[0].toUpperCase()+role.slice(1),name+'の'+(role==='head'&&i?'兜':label),tint,role,
      {max:hp,armor:points+i,material:mat})
  }
}
// Keep the first 21 kiln recipes in their saved order.
const bedding=[
  [237,'bed','赤','#bd3c4d','feltRed'],[251,'blueBed','青','#3f6abf','feltBlue'],
  [252,'plumBed','紫','#8548ae','feltViolet'],[253,'mintBed','青緑','#22bda0','feltTeal']
]
for(const [i,k,label,tint] of bedding)row(i,k,label+'のベッド','設備',tint,'bed')
row(238,'trough','エサ箱','設備','#c98c46','trough')
row(250,'hay','干し草の俵','農業・食料','#f2b848','bale')
export const nutrition={}
for(const [i,k,label,tint,art,hp] of [
 [239,'flour','小麦粉','#f6efdb','flour',0],
 [240,'pieMix','ベリーパイの生地','#efb4b5','pie',0],
 [241,'pie','ベリーパイ','#df7f33','pie',8],
 [242,'salad','彩りサラダ','#98d948','bowl',4],
 [243,'broth','野菜スープの素','#d4b489','bowl',0],
 [244,'soup','野菜スープ','#eb9824','bowl',7],
 [245,'jam','木の実のジャム','#b92159','jar',4],
 [246,'toast','ジャムトースト','#e83f69','slice',7],
 [247,'sandwich','野菜サンド','#68b53d','slice',8],
 [248,'crisp','小麦ビスケット','#d19d4e','crisp',3],
 [249,'sunRoll','黄金のロールパン','#ffc520','crisp',10]
]){
  row(i,k,label,'農業・食料',tint,art,'item')
  if(hp)nutrition[i]=hp
}
kilnExtras.push({input:239,output:248,seconds:4},{input:240,output:241,seconds:9},
  {input:243,output:244,seconds:6},{input:24,amount:2,output:245,seconds:5})

export function expansionRecipes(B){
  const list=[]
  const add=(b,n,...ingredients)=>list.push([b,n,ingredients])
  const shape=(b,rows)=>{
    const counts=new Map()
    for(const id of rows.flat())if(id)counts.set(id,(counts.get(id)||0)+1)
    patterns.set(b,rows)
    add(b,1,...counts)
  }
  // There are also renewable bonus drops. These alternate routes work on old islands.
  add(B.ironOre,1,[B.stone,3],[B.charcoal,1])
  add(B.sunOre,1,[B.stone,3],[B.gold,2])
  for(const [i,base] of [B.terracotta,B.slate,B.moss].entries())add(130+i,1,[base,2],[B.crystal,1])
  add(B.thread,4,[B.wheat,1])
  add(B.thread,2,[B.leaf,2])
  add(B.cloth,2,[B.thread,3])
  for(const [i,[,,,dye]] of pigments.entries()){
    add(140+i,4,[B.cloth,2],[dye,1])
    add(156+i,4,[B.window,4],[dye,1])
    add(172+i,4,[B.chalkTile,4],[dye,1])
  }
  for(let i=0;i<5;i++){
    add(188+i,1,[133+i,4])
    add(133+i,4,[188+i,1])
  }
  for(const [i,dye] of [B.terracotta,B.sand,B.charcoal].entries())add(193+i,4,[B.board,4],[dye,1])
  for(const [i,dye] of [B.ruby,B.sapphire,B.jade,B.sun,B.snow,B.glazeViolet].entries())
    add(196+i,3,[B.lamp,1],[B.window,2],[dye,1])
  for(const [id,g] of Object.entries(gearSpecs)){
    if(+id<128)continue
    const m=g.material,h=B.board
    const rows={
      pick:[[m,m,m],[0,h,0],[0,h,0]],axe:[[m,m],[m,h],[0,h]],
      spade:[[m],[h],[h]],sword:[[m],[m],[h]],
      head:[[m,m,m],[m,0,m]],body:[[m,0,m],[m,m,m],[m,m,m]],
      guard:[[h,m,h],[h,h,h],[0,h,0]],
      legs:[[m,m,m],[m,0,m],[m,0,m]],feet:[[m,0,m],[m,0,m]]
    }[g.role]
    shape(+id,rows)
  }
  for(const [id,,,,fabric] of bedding){
    const f=B[fabric],h=B.board
    shape(id,[[f,f,f],[h,h,h]])
  }
  shape(B.trough,[[B.board,0,B.board],[B.board,B.wheat,B.board]])
  add(B.hay,1,[B.wheat,9])
  add(B.wheat,9,[B.hay,1])
  add(B.berry,3,[B.leaf,1],[B.radish,1])
  add(B.flour,2,[B.wheat,2])
  add(B.pieMix,1,[B.flour,2],[B.jam,1])
  add(B.salad,1,[B.radish,1],[B.leaf,1],[B.wheat,1])
  add(B.broth,1,[B.roastRadish,1],[B.flour,1])
  add(B.toast,1,[B.bread,1],[B.jam,1])
  add(B.sandwich,1,[B.bread,1],[B.salad,1])
  add(B.sunRoll,1,[B.bread,1],[B.sun,1],[B.berry,2])
  return list
}
// An ore bonus never replaces the original block or changes the saved mining counter.
export function mineralBonus(mined){
  if(!Number.isSafeInteger(mined)||mined<24||mined%6!==0)return 0
  return [128,128,129,128,130,128,131,132][((mined-24)/6)%8]
}
