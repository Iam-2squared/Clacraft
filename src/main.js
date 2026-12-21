import { feeds,petFor } from './pasture.js'
import { bedSpawn } from './bed.js'
import { equipArmor, removeArmor, armorIndex, gearSummary, spec, appearance, armorParts, miningTool, absorb, life, wearOne } from './equipment.js'
import { World, clamp } from './world.js'
import { View, suits } from './view.js'
import { icon, makeAtlas, tint } from './tiles.js'
import { wordmark, decorate, svg } from './art.js'
import {
  B, isBed,
  bar,
  canCraft,
  clean,
  coords,
  flower,
  H,
  key,
  names,
  palette,
  blockCategory,
  blockCategories,
  placeable,storableItem,
  handRecipes,
  recipes,
  tool,
  solid,
  ONE_WORLD,
  FLAT_WORLD,
  worldSpec,
  wet,
  MAX_PLAYERS
} from './rules.js'
import { createPlayer, step, trace, look, blocked, overlaps, snapshotPlayer, hardness } from './player.js'
import { Room } from './network.js'
import { bindTouchUi } from './touch-ui.js'
import { catalogMatches } from './catalog-search.js'
import { canStoreChest, chestDistance, chestExtract, chestPut, emptyChest, maxChestRecords, markRecovered, reconcileChests, restoreChests } from './chest.js'
import { crateAccepts, crateMove, crateSlots, restoreCrate } from './crate.js'
import { inventoryShape, placedShape } from './block-shapes.js'
import { read, write, saveGame } from './storage.js'
import { gridRecipes,applyGridDebit,recipeDiagram,gridMarkup,inventoryPortrait,equipmentPanel } from './craft-grid.js'
import { QUICK_SLOTS, SLOT_COUNT, restoreSlots, stockTotals, stockBelt, stackLimit, addStock, takeStock, moveStock, quickStock, pullOverflow } from './item-slots.js'
import { audio, sound, unlock } from './audio.js'
import { fuels, furnaceBatch, furnaceOutput, restoreFurnace, smelting } from './furnace.js'
import { adjustedOnePosition, oneReserved, oneStage, ONE_VOID } from './one-block.js'

import { cropAirCell, cropBlock, cropForSeed, cropSoilCell, eatFood, farmSoil, foodHealing, growthRemaining, isCropBlock } from './farming.js'
const $ = (s) => document.getElementById(s),
  canvas = $('viewport'),
  dlg = $('dialog')
const touch = matchMedia('(pointer:coarse)').matches || navigator.maxTouchPoints > 0
document.body.classList.toggle('mobile', touch)
const opts = {
  quality: 1,
  sound: true,
  sense: 50,
  auto: touch,
  name: '旅人' + Math.floor(Math.random() * 900 + 100),
  skin: Math.floor(Math.random() * 8),
  ...read('options', {})
}
const atlas = makeAtlas()
const icons = names.map((_, i) => (i ? icon(atlas, i, 64) : ''))
const item = (i, size = 38) =>
  '<img width="' + size + '" height="' + size + '" src="' + icons[i] + '" alt="">'
const esc = (t) =>
  String(t).replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]
  )
const labelMode = (c) => (c ? 'クリエイティブ' : '探検')
const now = () => performance.now() / 1000
const DAY = 1200
let view,
  homeWorld,
  game,
  room,
  dialogBack,
  screen = '',
  hit,
  toastTimer,
  tipTimer,
  selectedNameTimer
let kgsMember = null,
  signInEpoch = 0,
  caughtLock = false,
  slow = 0,
  last = 0,
  sim = 0,
  lastRender = 0,
  lastSave = 0,
  changed = false,
  firstSaveError = false,
  joining = false
const pending = new Map(), pendingSlot = new Map(),pendingWear=new Map()
let strikeId=0
function durability(cell){
  const g=spec(cell?.b)
  if(!g)return ''
  const ratio=life(cell)/g.max
  return '<i class="wear" style="--dur:'+Math.round(ratio*100)+'%;--hue:'+Math.round(ratio*117)+'"></i>'
}
function chargeWear(key,accepted){
  const tool=pendingWear.get(key)
  pendingWear.delete(key)
  if(!accepted||!tool||game.stock?.slots[tool.i]?.b!==tool.b)return
  const broken=wearOne(game.stock,tool.i)
  syncStock()
  if(broken)toast(names[broken]+' が壊れました')
  renderBelt()
  save(true)
}
function updateAppearance(){
  if(!game||!room?.online)return
  const items=appearance(game.stock,game.creativeArmor,chosen())
  const code=items.join(',')
  if(code!==game.wearing&&room.send({t:'gear',items}))game.wearing=code
}
function retrieve(slots,j,all){
  const cell=slots[j]
  if(!cell)return false
  const idx=game.stock.slots.indexOf(null)
  if(tool(cell.b)&&idx<0){toast('持ち物に空きを作ってください');return false}
  const result=chestExtract(slots,j,all?64:1)
  if(!result)return false
  if(tool(result.b)){game.stock.slots[idx]=result;syncStock()}
  else give(result.b,result.n)
  return true
}
const controls = {
  keys: new Set(),
  f: 0,
  s: 0,
  jump: false,
  sneak: false,
  mine: false,
  place: false,
  progress: 0,
  target: -1,
  next: 0
}
const active = () => game && !screen && !joining && $('chat').hidden
const sneakPressed = () => controls.sneak || ['ShiftLeft','ShiftRight','ControlLeft','KeyC'].some(k=>controls.keys.has(k))
function syncDownButton(){
  const button=$('down'), descending=!!game?.p.flight
  button.hidden=false
  const label=descending?'下降':'しゃがむ', glyph=descending?'▼':'屈'
  if(button.textContent!==glyph)button.textContent=glyph
  if(button.getAttribute('aria-label')!==label)button.setAttribute('aria-label',label)
  const pressed=String(sneakPressed())
  if(button.getAttribute('aria-pressed')!==pressed)button.setAttribute('aria-pressed',pressed)
  button.classList.toggle('on',pressed==='true')
}
const chosen = () => game.belt[game.slot] || 0
const mobileClass = () => touch || document.body.classList.contains('mobile')
const infoText = (b) => (b ? names[b] : '空きスロット')
function toast(s, ms = 2100) {
  $('notice').textContent = s
  $('notice').classList.add('show')
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => $('notice').classList.remove('show'), ms)
}
function tip(s, ms = 4400) {
  $('tip').textContent = s
  clearTimeout(tipTimer)
  tipTimer = setTimeout(() => ($('tip').textContent = ''), ms)
}
function updateSound() {
  audio(opts.sound)
  $('sound').innerHTML = svg(opts.sound ? 'sound' : 'mute')
  $('sound').setAttribute('aria-pressed', opts.sound)
  write('options', opts)
}
function release() {
  controls.keys.clear()
  Object.assign(controls, {
    f: 0,
    s: 0,
    jump: false,
    sneak: false,
    mine: false,
    place: false,
    progress: 0,
    target: -1
  })
  $('stick').firstElementChild.style.transform = ''
  $('progress').hidden = true
  syncDownButton()
  drag = null
  stickId = null
  if (document.pointerLockElement) document.exitPointerLock?.()
}
function lock() {
  if (!active() || mobileClass() || document.pointerLockElement) return
  try {
    canvas.requestPointerLock?.()?.catch(() => {})
  } catch {}
}
function show(id, title, body, back) {
  screen = id
  dialogBack = back
  release()
  $('shade').hidden = false
  $('home').hidden = true
  dlg.className = id
  dlg.innerHTML =
    '<header>' +
    (back ? '<button id="back" class="square" aria-label="戻る">' + svg('back') + '</button>' : '') +
    '<h2>' +
    title +
    '</h2></header><div class="content">' +
    body +
    '</div>'
  if (back) $('back').onclick = back
  decorate(dlg)
  dlg.scrollTop = 0
}
function hide() {
  screen = ''
  dialogBack = null
  $('shade').hidden = true
  dlg.replaceChildren()
  $('home').hidden = !!game
}
function save(force = false) {
  if (!game || game.visitUntil || (!changed && !force)) return true
  lastSave = now()
  const ok = saveGame(game, snapshotPlayer(game.p))
  if (!ok && !firstSaveError) {
    toast('端末に保存できません。空き容量を確認してください。', 5500)
    firstSaveError = true
  }
  if (ok) changed = false
  return ok
}
function confirmLeave() {
  if (pending.size && room?.online) {
    toast('ブロックの保存を待っています')
    return
  }
  if (!save(true)) {
    show(
      'confirm',
      '端末の保存に失敗しました',
      '<p>保存せずに戻ると、端末に残っていない進行状況が失われます。</p><button id="quit" class="danger">保存せずに戻る</button>',
      pause
    )
    $('quit').onclick = home
    return
  }
  home()
}
function home() {
  room?.close()
  room = null
  joining = false
  game = null
  pending.clear(); pendingSlot.clear();pendingWear.clear()
  release()
  hide()
  clearTimeout(tipTimer)
  $('tip').textContent = ''
  $('hud').hidden = true
  $('labels').hidden = true
  $('chat').querySelector('input').blur()
  $('chat').hidden = true
  $('chatLog').replaceChildren()
  $('notice').classList.remove('show')
  if (location.search) history.replaceState(null, '', location.pathname)
  view?.clear()
  if (view && !view.menu) view.setWorld(homeWorld, true)
  lastRender = 0
  queuePresence(0)
}
function resume() {
  hide()
  last = now()
  sim = 0
  lock()
}
function pause() {
  if (!game) return
  const ok = save(true)
  show(
    'pauseMenu',
    'メニュー',
    '<div class="meta">' +
      esc(game.name) +
      ' ・ ' +
      labelMode(game.creative) +
      '</div>' +
      '<button id="resume" class="primary">ゲームに戻る</button>' +
      (room ? '<button id="share" data-icon="multi">参加中のプレイヤー</button>' : '') +
      '<div class="row"><button id="settings" data-icon="gear">設定</button><button id="instructions" data-icon="book">遊び方</button></div>' +
      '<button id="spawn">スタート地点へ戻る</button>' +
      (!game.visitUntil&&Object.values(game.chests).some(r=>r.recover) ? '<button id="recoverChests">壊れたチェストの中身を回収</button>' : '') +
      '<button id="leave" class="blue">保存してタイトルへ</button><button id="signOutInGame">ログアウト</button>' +
      '<p class="fine">' +
      (game.visitUntil?'見学中の変更は保存されません':ok ? '自動保存済み' : '端末への保存に失敗') +
      (room ? ' ・ ルーム内の時間は進みます' : '') +
      '</p>',
    resume
  )
  if(game.visitUntil)$('leave').textContent='タイトルへ戻る'
  $('resume').onclick = resume
  $('leave').onclick = confirmLeave
  $('signOutInGame').onclick = signOut
  if ($('recoverChests')) $('recoverChests').onclick = () => openChestRecovery()
  $('settings').onclick = () => settings(pause)
  $('instructions').onclick = () => help(pause)
  $('spawn').onclick = () => {
    respawn(false)
    resume()
  }
  if (room) $('share').onclick = () => invite(pause)
}
function respawn(heal) {
  const hp = game.p.health
  const bed=heal?bedSpawn(game.world,game.bed):null
  game.p = createPlayer(game.world,bed)
  if(game.visitUntil)game.p.flight=true
  if (!heal) game.p.health = hp
  room?.tick(game.p, now(), true)
  changed = true
  save()
  return !!bed
}
function setBed(i){
  if(!bedSpawn(game.world,i)){toast('ベッドの上に2ブロック分の空間が必要です');return}
  game.bed=i
  changed=true
  if(save(true)){sound('craft');toast('ここを復活地点にしました')}
}
function settings(back) {
  show(
    'settings',
    '設定',
    '<label>描画品質<select id="quality">' +
      ['軽量', '標準', '高画質'].map((n, i) => '<option value="' + i + '">' + n + '</option>').join('') +
      '</select></label>' +
      '<label>視点の感度 <output id="senseValue">' +
      opts.sense +
      '</output><input type="range" min="10" max="100" id="sense" value="' +
      opts.sense +
      '"></label>' +
      '<label>サウンド<input id="sfx" type="checkbox"></label><label>段差で自動ジャンプ<input type="checkbox" id="auto"></label>' +
      '<button id="done" class="primary">完了</button>',
    back
  )
  $('quality').value = opts.quality
  $('sfx').checked = opts.sound
  $('auto').checked = opts.auto
  $('quality').onchange = () => {
    opts.quality = +$('quality').value
    view.quality = opts.quality
    view.scale = 1
    view.resize()
    write('options', opts)
  }
  $('sense').oninput = () => {
    opts.sense = +$('sense').value
    $('senseValue').textContent = opts.sense
    write('options', opts)
  }
  $('sfx').onchange = () => {
    opts.sound = $('sfx').checked
    updateSound()
    unlock()
    sound('tap')
  }
  $('auto').onchange = () => {
    opts.auto = $('auto').checked
    write('options', opts)
  }
  $('done').onclick = back
}
function help(back) {
  const rows = mobileClass()
    ? [
        ['左スティック', '移動'],
        ['右側をスワイプ', '視点を動かす'],
        ['つるはしを押す', '掘る・採取／動物に攻撃'],
        ['＋', '置く・木の実を食べる'],
        ['▲ / 屈', 'ジャンプ / しゃがむ（タップ切り替え）。飛行中は▲で上昇、▼で下降'],
        ['飛', '飛行の切り替え'],
        ['バッグ', '持ち物・クラフト']
      ]
    : [
        ['W A S D ・ マウス', '移動・視点'],
        ['Space ・ X', 'ジャンプ・ダッシュ'],
        ['Shift（長押し）', 'しゃがむ・足場からの落下を防ぐ'],
        ['左クリック / 右クリック', '掘る・攻撃 / 置く・使う・作業台を開く'],
        ['1～9 ・ ホイール', 'アイテム切り替え'],
        ['E ・ T', '持ち物・チャット'],
        ['F ・ Space / Shift', '飛行・上昇 / 下降'],
        ['Esc / P', 'メニュー']
      ]
  show(
    'help',
    '遊び方',
    '<div class="helpGrid">' +
      rows.map(([k, v]) => '<b>' + k + '</b><span>' + v + '</span>').join('') +
      '</div>' +
      (game?.one ? '<p><strong>ワンブロック</strong>　自分の目の前のブロックを掘ると、次の資材に変わります。採掘回数に応じて新しい資材が出ます。木の板や石で足場を広げて、近くの人の足場と橋でつなげます。落ちても持ち物はなくなりません。</p>'
        : '<p><strong>探検</strong>　木を採り、木の板と石でつるはしを作ろう。洞窟の奥には星の結晶がある。赤い木の実は体力を回復する。</p>') +
      '<p><strong>作業台とかまど</strong>　木の板4枚で作業台。置いて照準を合わせ、右クリックか「開く」で使います。作業台で石8個からかまどを作れます。PCでは Ctrl を押しながら右クリックすると、台の隣にも置けます。</p>' +
      '<p><strong>装備</strong>　道具はホットバーで選んで手に持ったときだけ有効。石にはつるはし、木には斧、土にはシャベル。防具を選んで光る枠に入れ、外すときは装備枠をタップ。盾はキャラの右下。緑のゲージは残り耐久です。</p>'+
      '<p><strong>ベッド</strong>　作業台で同じ色のフェルト3個と木の板3枚を並べます。置いたベッドを右クリック、または「復活地点にする」。壊れたり上が塞がれたりした場合はスタート地点に戻ります。</p>'+
      '<p><strong>飼育</strong>　平らな3×3の中心にエサ箱を置きます。小麦でヒツジ、木の実でブタ、ラディッシュでウサギが2匹来ます。親2匹に60秒以内にエサをあげると子どもが生まれ、90秒で成長します。箱を壊すと動物は帰ります。</p>'+
      '<p><strong>料理</strong>　小麦を小麦粉にして、かまどでビスケットに。赤い木の実を加熱したジャムと小麦粉で生地を作ると、ベリーパイが焼けます。食べるには手に持ち、右クリックか「＋」。</p>'+
      '<p><strong>農業</strong>　草地から小麦の種、土と草地からラディッシュの種を作れます。種を選び、土に照準を合わせて右クリックか「＋」。育ったら「収穫」。かまどで小麦3個をパンにできます。</p>' +
      '<p><strong>クリエイティブ</strong>　全ブロックが使い放題。飛行可能。水を消すときは水を選んで掘ろう。</p>' +
      '<p>ワールドはサーバーに自動保存。KGSにログインした人が、それぞれのワールドをみんなで共有します。</p>' +
      '<button id="done" class="primary">閉じる</button>',
    back
  )
  $('done').onclick = back
}
function connect(world) {
  if (!kgsMember?.name || joining || !view) return
  const code = world.code
  const saveId = code + ':' + kgsMember.saveKey
  joining = true
  const cancel = () => {
    room?.close()
    room = null
    joining = false
    home()
  }
  show(
    'connecting',
    '接続中',
    '<p>「' + esc(world.title) + '」に参加しています。</p><button id="cancel">キャンセル</button>',
    cancel
  )
  $('cancel').onclick = cancel
  room = new Room(code, opts.skin, (m) => {
    if (m.t === 'hello') {
      if (m.name && kgsMember) {
        opts.name = kgsMember.name = m.name
        $('memberName').textContent = m.name
      }
      const reconnect = !!game && !!game.visitUntil===!!m.visitUntil
      const saved = read('save:' + saveId, {})
      const state = {
        ...saved,
        visitUntil:m.visitUntil||0,
        peers: m.players.length,
        id: saveId,
        seed: world.seed,
        flat: world.flat,
        one: world.one ? m.one : null,
        onePlots: world.one ? m.onePlots : null,
        name: world.title,
        creative: world.creative,
        farms: m.farms,
        changes: m.changes
      }
      if(m.visitUntil&&state.one&&m.onePlots?.some(plot=>plot.i===saved.oneCore)){
        state.one={i:saved.oneCore,mined:0}
      }
      if (reconnect)
        Object.assign(state, {
          player: snapshotPlayer(game.p),
          bag: game.bag,
          belt: game.belt,
          stock: game.stock,creativeArmor:game.creativeArmor,bed:game.bed,
          slot: game.slot,
          furnace: game.furnace,
          stash: game.stash,
          chests: game.chests
        })
      joining = false
      pending.clear(); pendingSlot.clear();pendingWear.clear()
      view.clear()
      state.player = adjustedOnePosition(state.player, state.one, reconnect ? game?.one?.i : saved.oneCore)
      startGame(state)
      view.animals(m.animals||[],m.time)
      for(const pen of m.pastures||[])updatePasture(pen.i,pen)
      if (!reconnect) save(true)
      for (const p of m.players) view.peer(p.id, p)
      room.tick(game.p, now(), true)
      if (location.search) history.replaceState(null, '', location.pathname)
      if (!reconnect) {
        hide()
        tip(game.visitUntil?'見学中　移動・飛行・チャットができます。日本時間9時に再接続します。':game.one ? '目の前のブロックを掘ろう。出てきた資材で足場を広げよう。' : mobileClass() ? world.title + 'に参加しました' : '画面をクリックして視点を操作 ・ T チャット', game.one ? 6800 : 4400)
      } else {
        if (screen === 'inventory') inventory()
        toast('再接続しました')
      }
    } else if (m.t === 'failed') {
      if (game) save(true)
      home()
      if (m.code === 4004 || m.status === 401) setSession(null)
      if (m.code === 4005 && kgsMember) {
        const epoch = signInEpoch
        kgsRequest('verify').then(({member}) => { if (epoch === signInEpoch) setSession(member) }).catch(() => {})
      }
      $('kgsError').textContent = m.reason
    } else if (m.t === 'lost') {
      pending.clear(); pendingSlot.clear();pendingWear.clear()
      toast('接続が切れました。再接続中…', 14000)
    } else if (m.t === 'join') {
      view.peer(m.id, m)
      chatLine(m.name + ' が参加しました')
    } else if (m.t === 'leave') {
      view.drop(m.id)
    } else if (m.t === 'move') view.move(m.id, m.pos)
    else if(m.t==='gear')view.gear(m.id,m.items)
    else if(m.t==='strike')chargeWear('s'+m.seq,m.ok)
    else if (m.t==='pasture')updatePasture(m.i,m.pen)
    else if (m.t==='feed-result')finishFeed(m)
    else if (m.t === 'animal') view.animal(m.animal, m.hurt === true)
    else if (m.t === 'chat') chatLine(m.name + '　' + m.text)
    else if (m.t === 'one-plot' && game?.one) {
      apply(m.pad, B.base, false)
      apply(m.i, m.b, false)
    } else if (m.t === 'one-core' && game?.one) {
      if (m.i === game.one.i) {
        pending.delete(m.i); pendingSlot.delete(m.i)
        if (Number.isInteger(m.mined)) game.one.mined = m.mined
        if (placeable(m.reward)) {
          chargeWear(m.i,true)
          give(m.reward, 1)
          if(placeable(m.bonus))give(m.bonus,1)
          renderBelt()
          sound('mine')
          toast('+1　' + names[m.reward]+(m.bonus?'　＋ '+names[m.bonus]:''), 850)
          save(true)
        }else chargeWear(m.i,false)
      }
      apply(m.i, m.b, false)
    } else if (m.t === 'one-deny' && game?.one) {
      pending.delete(m.i); pendingSlot.delete(m.i)
      chargeWear(m.i,false)
      toast('この場所はみんなの足場を守るため編集できません。')
    } else if (m.t === 'farm' && game?.farms) {
      pending.delete(m.i)
      const preferred = game.farmSlots.get(m.i)
      game.farmSlots.delete(m.i)
      if (m.row) {
        game.farms.set(m.i,m.row)
        apply(m.i,B.farmland,false)
        apply(cropAirCell(m.i),cropBlock(m.row,Date.now()+room.timeShift),false)
      } else {
        game.farms.delete(m.i)
        apply(cropAirCell(m.i),B.air,false)
      }
      if (m.consume && !game.creative && (game.bag[m.consume]||0)>0) {
        give(m.consume,-1,preferred)
        renderBelt()
        toast('種を植えました')
        save(true)
      }
      if (m.reward && !game.creative) {
        for (const [item,n] of m.reward) give(item,n)
        renderBelt()
        sound('craft')
        toast(names[m.reward[0][0]] + ' ×' + m.reward[0][1] + 'を収穫')
        save(true)
      } else if (m.reward) toast('収穫しました')
    } else if (m.t === 'farm-deny') {
      pending.delete(m.i)
      game?.farmSlots.delete(m.i)
      const msgs = {soil:'土・草地・畑の上が空いている場所に植えられます。',owner:'植えた人が収穫できます。',reserved:'この場所は足場を守るため使えません。',occupied:'作物があるので、先に収穫してください。',limit:'この農地は上限です。先に作物を収穫してください。'}
      if (m.error==='growing') farmNotice('育成中 ・ あと' + m.seconds + '秒')
      else if(msgs[m.error]) farmNotice(msgs[m.error])
    } else if (m.t === 'edit' || m.t === 'deny') {
      const own = m.id === room.id && m.t === 'edit'
      const from=own ? pendingSlot.get(m.i) : undefined
      if (own || m.t === 'deny') {pending.delete(m.i); pendingSlot.delete(m.i)}
      if(own||m.t==='deny')chargeWear(m.i,own)
      apply(m.i, m.b, own, from)
      if (m.t === 'deny' && m.full) toast('このルームの保存上限に達しました')
    }
    if (screen === 'invite' && ['hello', 'join', 'leave'].includes(m.t)) roster()
  })
}
function roster() {
  const players = [opts.name + '（自分）', ...[...view.players.values()].map((p) => p.tag.textContent)]
  $('members').textContent = players.join(' ・ ')
  $('count').textContent = players.length + ' / ' + MAX_PLAYERS + ' 人'
}
function invite(back) {
  show(
    'invite',esc(game.name),
    '<p class="meta" id="count"></p><div class="fine" id="members"></div>' +
      '<button class="primary" id="done">ゲームに戻る</button>',
    back
  )
  roster()
  $('done').onclick = resume
}
function startGame(g) {
  hit = null
  controls.next = 0
  controls.single = null
  const w = new World(g.seed, g.flat, !!g.one)
  for (const [i, b] of g.changes || []) w.edit(i, b)
  if (g.one) {
    w.oneCore = g.one.i
    for (const plot of g.onePlots || []) w.addOnePlot(plot)
  }
  const farms = Array.isArray(g.farms) ? new Map(g.farms.map(row=>[row.i,row])) : null
  for (const row of farms?.values() || []) w.edit(cropAirCell(row.i),cropBlock(row,Date.now()+(room?.timeShift||0)))
  const p = createPlayer(w, g.player)
  if (room && !g.one && !g.player && g.peers) {
    const [dx, dz] = [
      [0, 0],
      [1.7, 1.45],
      [-1.62, 1.39],
      [0.21, 2.12],
      [-2.13, -0.4],
      [1.59, -0.23],
      [-0.91, -1.46],
      [1.39, -1.58]
    ][g.peers % 8]
    if (!blocked(w, p.x + dx, p.y, p.z + dz)) {
      p.x += dx
      p.z += dz
    }
  }
  const stock = g.creative ? null : restoreSlots(g)
  const bag = stock ? stockTotals(stock) : g.bag || {}
  const belt = stock ? stockBelt(stock) : g.belt || [...bar]
  game = {
    id: g.id,
    world: w,
    p,
    bag,
    belt,
    stock,
    bed:Number.isInteger(g.bed)&&isBed(w.blocks[g.bed])?g.bed:null,
    creativeArmor:appearance(null,g.creativeArmor,0).slice(0,armorParts.length),
    furnace: restoreFurnace(g.furnace),
    stash: restoreCrate(g.stash),
    chests: restoreChests(g.chests),
    name: g.name,
    room: !!room,
    slot: Number.isInteger(g.slot) && g.slot>=0 && g.slot<QUICK_SLOTS ? g.slot : 0,
    creative: g.creative,
    visitUntil:g.visitUntil||0,
    one: g.one,
    farms,
    farmSlots: new Map(),
    pastures: new Map(),
    seed: g.seed,
    phase: g.phase ?? 0.17
  }
  reconcileChests(game.chests, i=>w.blocks[i]===B.chest)
  if (game.visitUntil)p.flight=true
  else if (!game.creative) p.flight = false
  view.setWorld(w, false)
  view.terrain.update(p.x, p.z, [45, 73, 107][opts.quality], 45)
  $('station').hidden = true
  $('hud').hidden = false
  $('labels').hidden = false
  $('invite').hidden = $('chatBtn').hidden = !room
  $('fly').hidden = !game.creative||!!game.visitUntil
  syncDownButton()
  $('fly').classList.toggle('on', p.flight)
  $('up').textContent = '▲'
  renderBelt()
  tip(
    mobileClass()
      ? '左で移動 ・ 右をスワイプして視点操作'
      : g.creative
        ? '左クリックで掘る ・ 右クリックで置く ・ E 持ち物 ・ F 飛行'
        : '左長押しで採取 ・ E 持ち物 ・ Shift しゃがむ',
    6000
  )
  sound('start')
  changed = true
  save()
}

function renderBelt(announce = false) {
  const { belt, stock, slot, creative } = game
  const overflow = stock && Object.values(stock.overflow).some(Boolean)
  $('bar').innerHTML =
    belt
      .map(
        (b, i) =>
          '<button data-slot="' +
          i +
          '" aria-label="' +
          (i + 1) +
          ' ' +
          infoText(b) +
          '" class="slot ' +
          (i === slot ? 'selected' : '') +
          '"><small>' +
          (i + 1) +
          '</small>' +
          (b ? item(b) + (creative ? '' : tool(b)?durability(stock.slots[i]):'<b>' + stock.slots[i].n + '</b>') : '') +
          '</button>'
      )
      .join('') +
    '<button id="bag" class="slot bag" aria-label="持ち物' + (overflow ? '：受け取り待ちあり' : '') + '">' +
    svg('book') +
    (overflow ? '<b class="stock-alert">＋</b>' : '<small>E</small>') + '</button>'
  for (const el of $('bar').querySelectorAll('[data-slot]')) el.onclick = () => choose(+el.dataset.slot)
  $('bag').onclick = () => inventory()
  updateAppearance()
  const b = chosen()
  $('held').innerHTML = b ? item(b, 196) : '<div class="glove"></div>'
  if (announce) {
    $('itemName').textContent = infoText(b)+' '+gearSummary(game.stock?.slots[game.slot])
    clearTimeout(selectedNameTimer)
    selectedNameTimer = setTimeout(() => ($('itemName').textContent = ''), 1450)
  }
}
function choose(slot) {
  if (!game) return
  if(game.slot!==(slot+9)%9)controls.progress=0
  game.slot = (slot + 9) % 9
  sound('select')
  changed = true
  renderBelt(true)
}
function equip(b) {
  b = inventoryShape(b)
  const i = game.belt.indexOf(b)
  if (i < 0) game.belt[game.slot] = b
  else game.slot = i
  choose(game.slot)
}
function syncStock(){
  game.bag=stockTotals(game.stock)
  game.belt=stockBelt(game.stock)
  changed=true
}
function give(b,n,preferred){
  if(game.stock){
    if(n>0)addStock(game.stock,b,n)
    else if(n<0&&!takeStock(game.stock,b,-n,preferred))return false
    syncStock()
    return true
  }
  const {bag,belt}=game
  bag[b] = (bag[b] || 0) + n
  if(!bag[b]){
    const i=belt.indexOf(b)
    if(i>=0)belt[i]=0
    delete bag[b]
  }
  changed=true
  return true
}
function slotInventory(station,ui){
  const atBench=Number.isInteger(station)&&game.world.blocks[station]===B.workbench
  const size=atBench?3:2, list=atBench?recipes:handRecipes
  ui??={picked:null,half:false,cells:Array(size*size).fill(null),choice:0}
  const creative=game.creative
  if(creative&&!ui.sample){
    const sample=[B.log,B.board,B.stone,B.soil,B.sand,B.copper,B.crystal,B.brick,B.window,B.sandstone,B.basalt,B.terracotta,...game.belt.filter(Boolean)]
    const gearList=names.flatMap((_,b)=>spec(b)?.armor&&!game.creativeArmor.includes(b)?[b]:[])
    const ids=atBench?sample:[...game.belt.filter(Boolean),...gearList]
    ui.sample=restoreSlots({bag:Object.fromEntries(ids.map(b=>[b,stackLimit(b)])),belt:game.belt})
    ui.sample.armor=game.creativeArmor.map(b=>b?{b,n:1}:null)
  }
  const stock=game.stock||ui.sample
  if(!stock)return
  const count=b=>creative?64:(game.bag[b]||0)
  if(ui.cells.length!==size*size)ui.cells=Array(size*size).fill(null)
  function usable(recipe){
    const [id]=recipe
    return creative||(canCraft(game.bag,recipe)&&(!tool(id)||!game.bag[id]))
  }
  function trimStaging(){
    const left=creative?stockTotals(stock):{...game.bag}
    ui.cells=ui.cells.map(c=>{
      if(!c)return null
      const n=Math.min(c.n,left[c.b]||0)
      left[c.b]=(left[c.b]||0)-n
      return n?{b:c.b,n}:null
    })
  }
  function stockMarkup(first,last){
    return Array.from({length:last-first},(_,j)=>{
      const i=j+first, s=stock.slots[i], picked=ui.picked===i
      return '<button type="button" class="stock-cell'+(picked?' grabbed':'')+
        (i===game.slot?' active':'')+'" data-stock-index="'+i+'" aria-pressed="'+picked+
        '" aria-label="'+(i<QUICK_SLOTS?'手持ち':'持ち物')+(j+1)+' '+(s?esc(infoText(s.b))+' '+s.n:'空')+
        '" title="'+(s?esc(infoText(s.b)):'')+'">'+(s?item(s.b,34)+durability(s)+(s.n>1?'<b>'+s.n+'</b>':''):'')+'</button>'
    }).join('')
  }
  const overflow=Object.entries(stock.overflow).filter(([,n])=>n>0)
  const make=gridRecipes(ui.cells,size,list).filter(({recipe})=>usable(recipe))
  ui.choice=make.length?ui.choice%make.length:0
  const match=make[ui.choice], picked=ui.picked!==null?stock.slots[ui.picked]:null
  const worn=appearance(stock,game.creativeArmor,chosen())
  const gear=worn[armorParts.length]
  const part=armorIndex(picked), outfit=part>=0
  const avatar=inventoryPortrait(suits[opts.skin],gear?item(gear,34):'',worn)
  const panel=equipmentPanel(avatar,stock.armor,part,
    s=>item(s.b,34)+durability(s),s=>infoText(s.b)+' '+gearSummary(s))
  const detail=gearSummary(picked||stock.slots[game.slot])

  const label=detail?infoText(picked?.b||chosen())+' '+detail:(picked||chosen())?infoText(picked?.b||chosen())+(picked?' ×'+picked.n:'')+(foodHealing(picked?.b||chosen())?'　♥＋'+foodHealing(picked?.b||chosen()):''):'枠を選ぶ'
  const drawer=ui.drawer
  const preview=drawer==='recipes'&&Number.isInteger(ui.preview)?list[ui.preview]:null
  const diagram=preview?recipeDiagram(preview,size):null
  const guide=diagram||(preview?recipeDiagram(preview,3):null)
  const parts=recipe=>recipe[2].map(([b,num])=>infoText(b)+' ×'+num).join('、')
  const picture=(b,n)=>'<span class="recipe-square" role="img" aria-label="'+esc(b?infoText(b)+' ×'+n:'空')+'">'+
    (b?item(b,31)+(n>1?'<b>'+n+'</b>':''):'')+'</span>'
  const previewMarkup=preview?'<div class="stock-recipe-detail"><div class="recipe-diagram">'+
    (guide?'<div class="recipe-pattern" style="--craft-size:'+(diagram?size:3)+'" role="group" aria-label="素材の並べ方">'+
      guide.cells.map(c=>picture(c?.b,c?.n)).join('')+'</div><span aria-hidden="true">➜</span>':'')+
    picture(preview[0],preview[1])+'</div><div class="recipe-directions"><h4>'+esc(infoText(preview[0]))+
    ' ×'+preview[1]+'</h4><p>'+esc(parts(preview))+'</p><small>'+
    (!diagram?'作業台の3×3枠に、図のとおり置く':diagram.shaped?'図のとおりクラフト枠に置く':'クラフト枠に材料を入れる（順不同）')+'</small></div></div>':''
  const pager='<div class="stock-pages" role="group" aria-label="ページ"><button type="button" data-stock-page="-1" aria-label="前のページ">‹</button>'+
    '<output aria-live="polite"></output><button type="button" data-stock-page="1" aria-label="次のページ">›</button></div>'
  const drawerMarkup=drawer?'<aside class="stock-recipes" aria-label="'+(drawer==='queue'?'受け取り待ち':'レシピ')+'">'+
    '<div class="stock-drawer-head"><h3>'+(drawer==='queue'?'受け取り待ち':preview?'作り方':'レシピ')+'</h3>'+
    (drawer==='recipes'&&!preview?'<input type="search" id="stockRecipeQuery" aria-label="レシピを検索" maxlength="48" autocomplete="off" placeholder="検索">':'')+
    '<button type="button" id="stockDrawerBack">戻る</button></div>'+
    (preview?previewMarkup:'<div class="stock-recipe-list"></div>'+pager)+'</aside>':''
  show('inventory',atBench?'作業台':'持ち物',
    '<section class="stock-board"'+(drawer?' inert':'')+'><div class="inventory-top">'+panel+
    gridMarkup({cells:ui.cells,size,options:make,choice:ui.choice,draw:item,names})+'</div>'+
    '<div class="stock-grid" role="group" aria-label="持ち物">'+stockMarkup(QUICK_SLOTS,SLOT_COUNT)+'</div>'+
    '<div class="stock-grid stock-hotbar" role="group" aria-label="手持ち">'+stockMarkup(0,QUICK_SLOTS)+'</div>'+
    '<div class="stock-actions"><output aria-live="polite">'+esc(label)+'</output>'+
    (overflow.length?'<button type="button" id="openStockQueue" aria-label="受け取り待ち">待ち '+overflow.length+'</button>':'')+
    (outfit?'<button type="button" class="blue" id="wearArmor">装備</button>':'')+
    '<button type="button" id="splitStack" aria-pressed="'+ui.half+'" '+(picked?.n>1?'':'disabled')+'>半分</button>'+
    '<button type="button" class="primary" id="done">閉じる</button></div></section>'+drawerMarkup,resume)
  dlg.classList.add('slotInventory')
  if(atBench)dlg.classList.add('atBench')
  $('done').onclick=resume
  const update=(changedSlots, target)=>{
    if(changedSlots){
      if(creative){
        game.belt=stockBelt(stock)
        game.creativeArmor=stock.armor.map(piece=>piece?.b||0)
      }else syncStock()
      renderBelt();save(true)
    }
    slotInventory(station,ui)
    if(target)dlg.querySelector(target)?.focus({preventScroll:true})
  }
  const openDrawer=(name,target)=>{
    ui.drawer=name;ui.preview=null;ui.page=0;update(false,target)
  }
  if($('openStockQueue'))$('openStockQueue').onclick=()=>openDrawer('queue','#stockDrawerBack')
  if($('stockDrawerBack'))$('stockDrawerBack').onclick=()=>{
    if(preview){
      const target='[data-stock-recipe="'+ui.preview+'"]'
      ui.preview=null;update(false,target)
    }else openDrawer(null,drawer==='queue'?'#openStockQueue':'#recipeBook')
  }
  const select=(i,half=false)=>{
    ui.picked=i;ui.half=half
  }
  const hint=text=>{dlg.querySelector('.stock-actions output').textContent=text}
  const changeArmor=(i)=>{
    if(ui.picked!==null){
      if(!equipArmor(stock,ui.picked,i)){hint('光る枠を選んでください');return}
      select(null)
    }else{
      if(!stock.armor[i]){hint('防具を選んで光る枠へ');return}
      if(!removeArmor(stock,i)){hint('空きなし・交換は可能です');return}
    }
    sound('select')
    trimStaging()
    update(true)
  }
  for(const el of dlg.querySelectorAll('[data-armor]'))el.onclick=()=>changeArmor(+el.dataset.armor)
  if($('wearArmor'))$('wearArmor').onclick=()=>changeArmor(part)
  $('splitStack').onclick=()=>{ui.half=!ui.half;update(false,'#splitStack')}
  for(const el of dlg.querySelectorAll('[data-stock-index]')){
    const i=+el.dataset.stockIndex
    el.oncontextmenu=e=>{
      e.preventDefault()
      if(stock.slots[i]){select(i,stock.slots[i].n>1);update(false)}
    }
    el.onclick=e=>{
      const focus=e.detail===0?'[data-stock-index="'+i+'"]':null
      if(e.shiftKey&&stock.slots[i]){
        const dest=armorIndex(stock.slots[i])
        if(dest>=0){select(i);changeArmor(dest);return}
        const moved=quickStock(stock,i);select(null);update(!!moved,focus);return
      }
      if(ui.picked===i){select(null);update(false,focus);return}
      if(ui.picked===null){
        if(stock.slots[i])select(i)
        else if(i<QUICK_SLOTS){choose(i);save(true)}
        update(false,focus);return
      }
      const a=stock.slots[ui.picked]
      const n=ui.half?Math.ceil((a?.n||0)/2):Infinity
      if(!moveStock(stock,ui.picked,i,n))return
      select(null);update(true,focus)
    }
  }
  for(const el of dlg.querySelectorAll('[data-craft-cell]')){
    const i=+el.dataset.craftCell
    el.onclick=()=>{
      if(ui.picked===null||!stock.slots[ui.picked]){
        ui.cells[i]=null
      }else{
        const source=stock.slots[ui.picked], current=ui.cells[i]
        const elsewhere=ui.cells.reduce((n,c,j)=>j!==i&&c?.b===source.b?n+c.n:n,0)
        const already=current?.b===source.b?current.n:0
        const amount=Math.min(ui.half?Math.ceil(source.n/2):1,count(source.b)-elsewhere-already,stackLimit(source.b)-already)
        if(amount<1){toast('使える素材がありません');return}
        ui.cells[i]={b:source.b,n:already+amount}
      }
      ui.choice=0
      update(false)
    }
    el.oncontextmenu=e=>{
      e.preventDefault()
      ui.cells[i]=null
      ui.choice=0
      update(false)
    }
  }
  function craft(recipe,debit){
    if(atBench&&game.world.blocks[station]!==B.workbench){resume();toast('作業台がなくなりました');return}
    if(!recipe||pending.size||!usable(recipe))return
    const [id,n,need]=recipe
    if(creative){
      if(storableItem(id)){equip(id);stock.slots[game.slot]={b:id,n:stackLimit(id)}}
    }else{
      for(const [b,count] of need)give(b,-count)
      give(id,n)
    }
    if(debit)ui.cells=applyGridDebit(ui.cells,debit)
    trimStaging()
    if(ui.picked!==null&&!stock.slots[ui.picked])select(null)
    ui.choice=0
    sound('craft')
    update(true)
    toast(infoText(id)+' ×'+n,850)
  }
  $('gridCraftResult').onclick=()=>craft(match?.recipe,match?.debit)
  if($('gridCraftVariant'))$('gridCraftVariant').onclick=()=>{ui.choice++;update(false,'#gridCraftVariant')}
  $('recipeBook').onclick=()=>openDrawer('recipes','#stockDrawerBack')
  if(drawer&&!preview){
    const filter=$('stockRecipeQuery'), cards=dlg.querySelector('.stock-recipe-list')
    const prev=dlg.querySelector('[data-stock-page="-1"]'),next=dlg.querySelector('[data-stock-page="1"]')
    const indicator=dlg.querySelector('.stock-pages output')
    if(filter)filter.value=ui.query||''
    const apply=()=>{
      const queue=drawer==='queue', perPage=6
      const matches=queue?overflow:list.map((recipe,i)=>[recipe,i]).filter(([recipe])=>
        catalogMatches(ui.query||'',[infoText(recipe[0]),...recipe[2].map(([b])=>infoText(b))]))
      const pages=Math.max(1,Math.ceil(matches.length/perPage))
      ui.page=Math.min(Math.max(ui.page||0,0),pages-1)
      prev.disabled=ui.page===0;next.disabled=ui.page===pages-1
      indicator.textContent=(ui.page+1)+' / '+pages
      cards.innerHTML=matches.slice(ui.page*perPage,(ui.page+1)*perPage).map(([row,i])=>{
        if(queue)return '<button type="button" data-stock-pull="'+row+'">'+item(+row,25)+
          '<span>'+esc(infoText(+row))+' ×'+i+'</span></button>'
        const [id,n]=row, materials=parts(row)
        return '<button type="button" data-stock-recipe="'+i+'" aria-label="'+
          esc(infoText(id)+'の作り方')+'">'+item(id,25)+'<span>'+
          esc(infoText(id))+(n>1?' ×'+n:'')+'<small>'+esc(materials)+'</small></span></button>'
      }).join('')||'<p class="stock-empty">対象なし</p>'
      decorate(cards)
      for(const el of cards.querySelectorAll('[data-stock-recipe]'))el.onclick=()=>{ui.preview=+el.dataset.stockRecipe;update(false,'#stockDrawerBack')}
      for(const el of cards.querySelectorAll('[data-stock-pull]'))el.onclick=()=>{
        if(pullOverflow(stock,+el.dataset.stockPull))update(true,'#stockDrawerBack')
        else toast('空き枠を作ってから受け取ってください')
      }
    }
    if(filter)filter.oninput=()=>{ui.query=filter.value;ui.page=0;apply()}
    prev.onclick=()=>{ui.page--;apply()}
    next.onclick=()=>{ui.page++;apply()}
    apply()
  }
}
function inventory(tab = 'bag', station = null, filters = {}) {
  if (!game) return
  if(game.visitUntil){toast('見学中は持ち物を変更できません');return}
  if ((pending.size||pendingWear.size) && !game.creative) {
    toast('建築を保存中です')
    return
  }
  if (game.stock || (game.creative && Number.isInteger(station) && game.world.blocks[station]===B.workbench))
    return slotInventory(station,tab==='craft'?{picked:null,half:false,cells:Array(game.world.blocks[station]===B.workbench?9:4).fill(null),choice:0,drawer:'recipes'}:null)
  const { bag, belt, slot, creative } = game
  const atBench = Number.isInteger(station) && game.world.blocks[station] === B.workbench
  const list = atBench ? recipes : handRecipes
  const blocks=names.flatMap((name,b)=>name&&storableItem(b)&&inventoryShape(b)===b&&(creative||bag[b]>0)?[b]:[])
  const category = tab === 'bag' ? '建材・持ち物' : '作るもの・材料'
  const tools = '<div class="catalog-toolbar">'+(creative?'<button type="button" id="creativeGear">装備</button>':'')+'<input id="catalogQuery" type="search" maxlength="48" aria-label="' + category +
    'を検索" placeholder="' + category + 'を検索" autocomplete="off" enterkeyhint="search">' +
    '<select id="catalogCategory" aria-label="分類"><option value="">すべて</option>' +
    blockCategories.map(name=>'<option>'+name+'</option>').join('') + '</select>' +
    (tab === 'craft' && !creative ? '<label class="catalog-check"><input type="checkbox" id="readyRecipes"> 作れるものだけ</label>' : '') +
    '<output id="catalogCount" class="catalog-count"></output></div>'
  const body =
    tab === 'bag'
      ? (blocks.length
          ? '<div class="grid">' +
            blocks
              .map(
                (b) =>
                  '<button class="cell ' +
                  (chosen() === b ? 'selected' : '') +
                  '" title="' +
                  names[b] +
                  '" data-block="' +
                  b +
                  '">' +
                  item(b, 44) +
                  '<small>' +
                  names[b] +
                  '</small>' +
                  (!creative ? '<b>' + bag[b] + '</b>' : '') +
                  '</button>'
              )
              .join('') +
            '</div>'
          : '<p class="empty">持ち物は空です。<br>木や石に照準を合わせて掘ってみよう。</p>') +
        (!creative && bag[B.charcoal] ? '<div class="tools">' + item(B.charcoal, 28) + '木炭 ×' + bag[B.charcoal] + '（燃料）</div>' : '')
      : '<div class="crafts">' +
        list
          .map(([id, num, ingredients], i) => {
            const available = creative || (canCraft(bag, list[i]) && (!tool(id) || !bag[id]))
            return (
              '<button data-recipe="' +
              i +
              '" ' +
              (available ? '' : 'disabled') +
              '>' +
              item(id, 39) +
              '<span>' +
              names[id] +
              (num > 1 ? ' ×' + num : '') +
              '<small>' +
              (creative ? '資材不要' : ingredients.map(([b, n]) => names[b] + ' ' + (bag[b] || 0) + '/' + n).join('　')) +
              '</small></span><strong>' +
              (tool(id) && bag[id] ? '装備中' : '作る') +
              '</strong></button>'
            )
          })
          .join('') +
        '</div>'
  show(
    'inventory',
    atBench ? '作業台' : '持ち物',
    (atBench
      ? '<p class="meta">' + (creative ? 'クリエイティブ ・ 資材不要' : '作業台のレシピ') + '</p>'
      : creative
        ? '<p class="meta">クリエイティブ ・ 資材無制限</p>'
      : '<div class="row"><button id="bagTab" class="' +
        (tab === 'bag' ? 'primary' : '') +
        '">バッグ</button><button id="craftTab" class="' +
        (tab === 'craft' ? 'primary' : '') +
        '">クラフト</button></div>') +
      '<section class="catalog-panel">' + tools + '<div class="catalog-results">' + body + '<p class="empty" id="catalogNone" hidden>見つかりませんでした</p></div></section>' +
      (!atBench && tab === 'craft' ? '<p class="fine">木の板4枚で作業台を作り、置いて開くと他のレシピを使えます。</p>' : '') +
      '<div class="slots">' +
      belt
        .map(
          (b, i) =>
            '<button class="cell ' +
            (i === slot ? 'selected' : '') +
            '" data-idx="' +
            i +
            '">' +
            (b ? item(b, 30) : i + 1) +
            '</button>'
        )
        .join('') +
      '</div>' +
      (game.stock ? '' : '<p class="fine">入れ替える枠を選んでから、アイテムを選択</p>') + (atBench && game.stock ? '<button id="stockBack">持ち物・作業台に戻る</button>' : '') + '<button id="done" class="primary">ゲームに戻る</button>',
    resume
  )
  $('done').onclick = resume
  if ($('creativeGear')) $('creativeGear').onclick=()=>slotInventory(null)
  if ($('stockBack')) $('stockBack').onclick=()=>inventory('bag',station)
  const query = $('catalogQuery'), kind = $('catalogCategory'), ready = $('readyRecipes')
  query.value = filters.query || ''
  kind.value = filters.kind || ''
  if (ready) ready.checked = !!filters.ready
  const entries = [...dlg.querySelectorAll('[data-block], [data-recipe]')].map(el => {
    const recipe = el.dataset.recipe === undefined ? null : list[+el.dataset.recipe]
    const b = recipe ? recipe[0] : +el.dataset.block
    return {el,category:blockCategory(b),labels:[names[b],...(recipe ? recipe[2].map(([i])=>names[i]) : [])]}
  })
  const currentFilters = () => ({query:query.value,kind:kind.value,ready:!!ready?.checked})
  const filter = () => {
    let visible = 0
    for (const {el,category,labels} of entries) {
      const shown = (!kind.value || kind.value === category) && (!ready?.checked || !el.disabled) && catalogMatches(query.value,labels)
      el.hidden = !shown
      if (shown) visible++
    }
    $('catalogCount').textContent = visible + '件'
    $('catalogNone').hidden = visible !== 0 || entries.length === 0
  }
  query.addEventListener('input',filter)
  kind.addEventListener('change',filter)
  if (ready) ready.addEventListener('change',filter)
  filter()
  const reopen = (mode = tab, where = station) => {
    const left = dlg.querySelector('.grid, .crafts'), position = left?.scrollTop ?? 0
    const panelPosition = dlg.querySelector('.catalog-results')?.scrollTop ?? 0
    const state = currentFilters()
    inventory(mode,where,state)
    const next = dlg.querySelector('.grid, .crafts')
    if (next) next.scrollTop = position
    dlg.querySelector('.catalog-results')?.scrollTo(0,panelPosition)
  }
  if (!creative && !atBench) {
    $('craftTab').onclick = () => inventory('craft')
    $('bagTab').onclick = () => inventory('bag')
  }
  for (const b of dlg.querySelectorAll('[data-idx]'))
    b.onclick = () => {
      choose(+b.dataset.idx)
      reopen()
    }
  for (const b of dlg.querySelectorAll('[data-block]'))
    b.onclick = () => {
      const id=+b.dataset.block,g=spec(id)
      if(creative&&g?.armor){
        const index=armorParts.indexOf(g.role)
        game.creativeArmor[index]=game.creativeArmor[index]===id?0:id
        toast(names[id]+(game.creativeArmor[index]?' を装備':' を外しました'))
        changed=true;updateAppearance();save(true)
      }else equip(id)
      reopen('bag',null)
    }
  for (const el of dlg.querySelectorAll('[data-recipe]'))
    el.onclick = () => {
      if (atBench && game.world.blocks[station] !== B.workbench) {
        resume()
        toast('作業台がなくなりました')
        return
      }
      if (pending.size && !creative) return
      const recipe = list[el.dataset.recipe]
      if (!recipe) return
      const [b, n, need] = recipe
      if ((!creative && !canCraft(bag, recipe)) || (tool(b) && bag[b])) return
      if (creative && placeable(b)) equip(b)
      else {
        if (!creative) for (const [id, num] of need) give(id, -num)
        give(b, n)
      }
      renderBelt()
      sound('craft')
      save(true)
      reopen('craft',station)
      toast(names[b] + (tool(b) ? ' を装備しました' : ' ×' + n + ' を作成しました'))
    }
}
const chestReady = i => game && !game.creative && game.world.blocks[i] === B.chest &&
  chestDistance(game.p,i) < 7.2

function openChest(i, selected = 0, bulk = false) {
  if (!chestReady(i)) return
  if (pending.size||pendingWear.size) { toast('操作を同期中です'); return }
  const gameAtOpen = game
  const { bag, chests } = game
  const record = chests[i] || {slots:emptyChest(),recover:false}
  if (record.recover) {
    openChestRecovery(i)
    return
  }
  const slots = record.slots
  const pack = (b,n) => item(b,32) + (n>1 ? '<b>'+n+'</b>' : '')
  show('chest','チェスト',
    '<p class="meta">この場所の自分専用収納 ・ この端末に保存</p>' +
    '<div class="chest-storage-grid" data-chest-cell="' + i + '" aria-label="チェストの27枠">' +
    slots.map((cell,j) => { const {b,n}=cell || {}; return '<button type="button" class="cell" data-chest-slot="' + j +
      '" aria-label="収納枠 ' + (j+1) + (b ? ' ' + esc(names[b]) + ' ' + n : ' 空') +
      '" aria-disabled="' + (!b && !selected) + '">' + (b ? pack(b,n) : '') + '</button>' }).join('') +
    '</div><div class="chest-header"><h3>持ち物</h3><label><input id="chestBulk" type="checkbox"' +
    (bulk ? ' checked' : '') + '> まとめて移す</label></div>' +
    '<p class="fine">持ち物を選んで収納枠をタップ。何も選んでいないときは取り出せます。</p>' +
    '<div class="chest-bag-grid">' + (Object.entries(bag).filter(([b,n])=>canStoreChest(+b)&&n>0)
      .map(([b,n])=>'<button type="button" class="cell' + (selected===+b?' selected':'') +
      '" data-chest-bag="' + b + '" aria-label="' + esc(names[b]) + '">' + pack(+b,n) + '</button>').join('') ||
      '<p>空です</p>') + '</div><button id="done" class="primary">ゲームに戻る</button>',resume)
  $('done').onclick = resume
  for (const el of dlg.querySelectorAll('[data-chest-bag]')) el.onclick = () => {
    const b = +el.dataset.chestBag
    openChest(i,selected===b?0:b,$('chestBulk').checked)
  }
  for (const el of dlg.querySelectorAll('[data-chest-slot]')) el.onclick = () => {
    if (game!==gameAtOpen || !chestReady(i) || pending.size || record.recover) return
    const j=+el.dataset.chestSlot, all=$('chestBulk').checked
    if (selected) {
      if (!chests[i] && Object.keys(chests).length>=maxChestRecords) {
        toast('チェストの保存上限です。ほかのチェストを空にしてください')
        return
      }
      const index=game.stock.slots.findIndex(s=>s?.b===selected)
      const n=chestPut(slots,j,selected,Math.min(all?64:1,game.bag[selected]||0),stackLimit,game.stock.slots[index])
      if (!n) { toast('この枠には入りません'); return }
      give(selected,-n,index)
      chests[i]=record
    } else {
      if(!retrieve(slots,j,all))return
      if (!slots.some(Boolean)) delete chests[i]
    }
    renderBelt()
    save(true)
    sound('select')
    openChest(i,selected&&bag[selected]>0?selected:0,all)
  }
}
function openChestRecovery(from = null, bulk = false) {
  if (!game || pending.size) return
  const gameAtOpen = game
  const records=Object.entries(game.chests).filter(([i,r])=>r.recover && (from===null||+i===from))
  const back=()=> {
    if (from!==null&&chestReady(from)&&!game.chests[from]?.recover) openChest(from)
    else pause()
  }
  const layout=records.map(([i,r])=>
    '<section class="chest-recovery"><h3>座標 ' + coords(+i).join(' / ') + '</h3><div class="chest-storage-grid">' +
    r.slots.map((c,j)=>!c ? '' : '<button type="button" class="cell" data-recover-chest="' + i + ':' + j + '" aria-label="' +
    esc(names[c.b]) + 'を回収">' + item(c.b,30) + (c.n>1?'<b>'+c.n+'</b>':'') + '</button>').join('') +
    '</div></section>').join('')
  show('chestRecovery','中身の回収','<p class="meta">壊れたチェストから回収できます</p><label>' +
    '<input id="chestBulk" type="checkbox"' + (bulk?' checked':'') + '> まとめて移す</label>' +
    (layout||'<p>回収する中身はありません</p>') + '<button id="done" class="primary">戻る</button>',back)
  $('done').onclick=back
  for(const el of dlg.querySelectorAll('[data-recover-chest]')) el.onclick=()=>{
    if (game!==gameAtOpen || pending.size) return
    const [i,j]=el.dataset.recoverChest.split(':').map(Number), all=$('chestBulk').checked
    const row=game.chests[i]
    if (!row?.recover) return
    if(!retrieve(row.slots,j,all))return
    if (!row.slots.some(Boolean)) delete game.chests[i]
    renderBelt()
    save(true)
    openChestRecovery(from,all)
  }
}
function openCrate(station, bulk = false) {
  if (!game || game.creative || game.world.blocks[station] !== B.crate) return
  if (pending.size||pendingWear.size) { toast('操作を同期中です'); return }
  const {bag,stash} = game
  const list = (source, direction) => {
    const entries = Object.entries(source).filter(([id,n])=>crateAccepts(+id) && n > 0)
    return entries.length ? entries.map(([id,n])=>
      '<button data-crate="' + direction + ':' + id + '" aria-label="' + names[id] + 'を' +
      (direction === 'store' ? 'しまう' : '取り出す') + '"' +
      (crateMove(bag,stash,+id,direction,true) ? '' : ' disabled') + '>' +
      item(+id,27) + '<span>' + names[id] + '</span><b>×' + n + '</b></button>').join('')
      : '<p class="fine">空です</p>'
  }
  show('crate','木箱', '<p class="meta">このワールドの自分専用収納 ・ ' +
    Object.keys(stash).length + ' / ' + crateSlots + '種類</p>' +
    '<label class="catalog-check"><input id="crateBulk" type="checkbox"' + (bulk ? ' checked' : '') + '> まとめて移す</label>' +
    '<div class="crate-columns"><section><h3>持ち物 → しまう</h3>' + list(bag,'store') +
    '</section><section><h3>木箱 → 取り出す</h3>' + list(stash,'take') + '</section></div>' +
    '<button id="done" class="primary">ゲームに戻る</button>',resume)
  $('done').onclick = resume
  for(const button of dlg.querySelectorAll('[data-crate]')) button.onclick = () => {
    if (pending.size || game.world.blocks[station] !== B.crate) return
    const [direction,key] = button.dataset.crate.split(':'), b=+key
    const all = $('crateBulk').checked, amount = crateMove(bag,stash,b,direction,all)
    if (!amount) return
    if (direction === 'store') {
      give(b,-amount)
      stash[b] = (stash[b] || 0) + amount
    } else {
      give(b,amount)
      stash[b] -= amount
      if (!stash[b]) delete stash[b]
    }
    const y = dlg.scrollTop
    renderBelt()
    save(true)
    openCrate(station,all)
    dlg.scrollTop = y
  }
}
function furnace(station) {
  if (!game || game.world.blocks[station] !== B.furnace) {
    resume()
    toast('かまどがなくなりました')
    return
  }
  if(game.visitUntil){toast('見学中は持ち物を変更できません');return}
  if ((pending.size||pendingWear.size) && !game.creative) {
    toast('建築を保存中です')
    return
  }
  const {bag,creative}=game, job=game.furnace
  const icon = (b, n=1) => b ? item(b,38) + (n>1 ? '<b>'+n+'</b>' : '') : ''
  const fuelsShown = fuels.filter(([id])=>creative||bag[id]>0)
  const inputs = smelting.map(({input,output,amount=1,seconds},i)=>{
    const have=creative||bag[input]>=amount
    return '<option value="'+i+'"'+(have?'':' disabled')+'>'+esc(names[input])+
      (amount>1?' ×'+amount:'')+' → '+esc(names[output])+'（'+seconds+'秒）</option>'
  }).join('')
  const material = job ? icon(smelting[job.index].input,smelting[job.index].amount||1)
    : '<span id="furnaceInIcon"></span><select id="furnaceInput" aria-label="材料"><option value="">材料を選ぶ</option>'+inputs+'</select>'
  const fuel = job ? icon(job.fuel)
    : '<span id="furnaceFuelIcon"></span><select id="furnaceFuel" aria-label="燃料"><option value="">燃料を選ぶ</option>'+
      fuelsShown.map(([id,n])=>'<option value="'+id+'">'+esc(names[id])+'（'+n+'個）</option>').join('')+'</select>'
  const amount = job ? smelting[job.index].seconds*1000 : 100
  const output = job ? icon(smelting[job.index].output) : '<span id="furnaceOutIcon"></span>'
  show('furnace','かまど','<div class="kiln-board">'+
    '<div class="kiln-feed"><div class="kiln-slot-holder"><span>材料</span><div class="kiln-slot">'+material+'</div></div>'+
    '<div class="kiln-flame'+(job?' lit':'')+'" aria-hidden="true"><i></i></div>'+
    '<div class="kiln-slot-holder"><span>燃料</span><div class="kiln-slot">'+fuel+'</div></div></div>'+
    '<div class="kiln-arrow" aria-hidden="true">➜</div>'+
    '<div class="kiln-result"><span>完成品</span><button id="collectFurnace" class="kiln-slot" type="button" aria-label="できた品を受け取る" disabled>'+output+'</button>'+
    '<progress id="furnaceProgress" aria-label="精錬の進行度" max="'+amount+'" value="0"></progress></div></div>'+
    '<p class="fine kiln-status" id="furnaceTime" role="status"></p>'+
    (job?'':'<button id="startFurnace" class="primary" type="button" disabled>焼く</button>')+
    '<button id="done" type="button">ゲームに戻る</button>',resume)
  $('done').onclick=resume
  if(job){
    updateFurnace()
    $('collectFurnace').onclick=()=>{
      if(game.world.blocks[station]!==B.furnace)return furnace(station)
      if(pending.size&&!creative)return
      const b=furnaceOutput(game.furnace,Date.now())
      if(!b)return
      game.furnace=null
      if(creative&&storableItem(b))equip(b)
      else give(b,1)
      renderBelt()
      save(true)
      sound('craft')
      furnace(station)
      toast(names[b]+' を受け取りました')
    }
    return
  }
  const input=$('furnaceInput'),fuelSelect=$('furnaceFuel'),start=$('startFurnace')
  const index=()=>input.value===''?-1:+input.value
  const refresh=()=>{
    const recipe=smelting[index()], id=+fuelSelect.value
    $('furnaceInIcon').innerHTML=recipe?icon(recipe.input,recipe.amount||1):'<span>＋</span>'
    $('furnaceFuelIcon').innerHTML=id?icon(id):'<span>＋</span>'
    $('furnaceOutIcon').innerHTML=recipe?icon(recipe.output):''
    $('furnaceTime').textContent=recipe?
      names[recipe.input]+' ×'+(recipe.amount||1)+' → '+names[recipe.output]+' ・ '+recipe.seconds+'秒'
      :creative?'材料と燃料を選ぶ（クリエイティブでは消費なし）':'材料と燃料を選ぶ'
    start.disabled=!furnaceBatch(bag,index(),id,null,Date.now(),creative)
  }
  input.onchange=fuelSelect.onchange=refresh
  refresh()
  start.onclick=()=>{
    if(game.world.blocks[station]!==B.furnace)return furnace(station)
    if(pending.size&&!creative)return
    const id=+fuelSelect.value,batch=furnaceBatch(bag,index(),id,game.furnace,Date.now(),creative)
    if(!batch)return
    for(const [i,n] of batch.charges)give(i,-n)
    game.furnace={...batch.job,fuel:id}
    renderBelt()
    save(true)
    sound('craft')
    furnace(station)
  }
}
function updateFurnace() {
  const job=game.furnace,meter=$('furnaceProgress')
  if(!job||!meter)return
  const remaining=Math.max(0,job.readyAt-Date.now()),seconds=Math.ceil(remaining/1000)
  meter.value=Math.max(0,meter.max-remaining)
  const status=seconds?'精錬中 ・ あと'+seconds+'秒':'できあがり。右のマスから受け取れます。'
  if($('furnaceTime').textContent!==status)$('furnaceTime').textContent=status
  $('collectFurnace').disabled=!!remaining
  if(!remaining)dlg.querySelector('.kiln-flame')?.classList.remove('lit')
}
function apply(i, b, own, fromSlot) {
  const world = game.world,
    old = world.blocks[i]
  if (old === b) return
  world.edit(i, b)
  if(game.bed===i&&!isBed(b)){
    game.bed=null
    save(true)
    toast('ベッドがなくなったため、復活地点を解除しました')
  }
  if (old === B.chest && b !== B.chest && game.chests[i]) {
    markRecovered(game.chests,i)
    changed = true
    if (screen === 'chest' && +dlg.querySelector('[data-chest-cell]')?.dataset.chestCell === i) {
      resume()
      toast('壊れたチェストの中身はメニューから回収できます')
    }
  }
  const [x, y, z] = coords(i)
  view.change(x, y, z, b, tint[old])
  const p = game.p
  if (!own && solid(b) && overlaps(p, x, y, z, b, world)) {
    for (let k = 0; k < H && blocked(world, p.x, p.y, p.z); k++) p.y += 0.5
    if (blocked(world, p.x, p.y, p.z)) respawn(false)
  }
  if (own) {
    if (!game.creative) {
      if (!b) {
        const drop = inventoryShape(old)
        give(drop, 1)
        toast('+1　' + names[drop], 850)
      } else give(inventoryShape(b), -1, fromSlot)
      renderBelt()
    }
    changed = true
    sound(b ? 'place' : 'mine')
    if (!game.room) save()
  }
}
function edit(i, b) {
  if (pending.has(i) || game.world.blocks[i] === b) return
  if (room) {
    if (!room.online) return
    const isOwnCore = game.one && i === game.one.i
    if (game.one && oneReserved(i) && (!isOwnCore || b !== B.air)) {
      if (now() - (game.lastOneNotice ?? -10) > 1.4) {
        game.lastOneNotice = now()
        toast(b === B.air ? '自分のワンブロックだけ掘れます。' : '足場の予約マスには置けません。')
      }
      return
    }
    if (room.action(game.p, now(), {t:'edit', i, b, old:game.world.blocks[i], ...(isOwnCore ? {mined:game.one.mined} : {}) })) {
      pending.set(i,b)
      if(b)pendingSlot.set(i,game.slot)
      else if(!game.creative)pendingWear.set(i,miningTool(game.stock,game.slot,game.world.blocks[i]))
    }
  } else apply(i,b,true,game.slot)
}
function swing() {
  $('held').animate(
    [
      { transform: 'rotate(0)' },
      { transform: 'translate(-16%,12%) rotate(-27deg)' },
      { transform: 'rotate(0)' }
    ],
    { duration: 200 }
  )
}
function farmNotice(message) {
  const t=now()
  if (t - (game.farmNotice ?? -5) >= 1.2) {
    game.farmNotice=t
    toast(message)
  }
}
function requestFarm(action, i, seed) {
  if (!game.farms || !room?.online || pending.has(i)) return
  if (action==='plant' && !game.creative &&
      (game.stock?.slots[game.slot]?.n || 0) <= [...game.farmSlots.values()].filter(i=>i===game.slot).length) {
    farmNotice('種がありません。')
    return
  }
  if (room.action(game.p, now(), {t:'farm',action,i,...(seed ? {seed} : {})})) {
    pending.set(i,seed||0)
    if (seed) game.farmSlots.set(i,game.slot)
  }
}
function harvest(i) {
  const soil=cropSoilCell(i), row=game.farms?.get(soil)
  if (!row) return
  const secs=growthRemaining(row,Date.now()+(room?.timeShift||0))
  if (secs) farmNotice('育成中 ・ あと' + secs + '秒')
  else requestFarm('harvest',soil)
}
function updatePasture(i,pen){
  if(pen)game.pastures.set(i,pen)
  else game.pastures.delete(i)
  view.pasture(i,pen)
}
function feedingTarget(block,animalId){
  if(block?.b===B.trough)return {i:block.i,member:-1}
  const a=view.fauna.get(animalId)?.state
  if(a?.home)return {i:a.home,member:a.member}
  return null
}
function feed(target){
  if(!room?.online||pending.size)return
  const {i,member}=target,pen=game.pastures.get(i),food=chosen()
  if(!petFor(food)||pen&&feeds[pen.kind].food!==food){
    farmNotice(pen?feeds[pen.kind].name+'のエサは'+names[feeds[pen.kind].food]+'です':'手に持つエサ　小麦でヒツジ・木の実でブタ・ラディッシュでウサギ')
    return
  }
  if(!game.creative&&!(game.stock.slots[game.slot]?.n>0))return
  if(room.action(game.p, now(), {t:'feed',i,food,member,revision:pen?.revision??0})){
    pending.set('feed',{i,food,slot:game.slot})
    swing()
  }
}
function finishFeed(m){
  const sent=pending.get('feed')
  if(!sent||sent.i!==m.i)return
  pending.delete('feed')
  if(m.error){
    const messages={rest:'休憩中 ・ あと'+m.seconds+'秒',young:'成長まであと'+m.seconds+'秒',
      limit:'ワールドの飼育上限です',near:'ほかのエサ箱から3マス離してください',
      already:'もう1匹の親にエサをあげよう',space:'エサ箱の周りに平らな足場と空間が必要です',
      range:'エサ箱に近づいてください',changed:'ほかの人が先にエサをあげました',wait:'少し待ってください'}
    farmNotice(messages[m.error]||'エサとエサ箱を確認してください')
    return
  }
  if(m.consume!==sent.food)return
  if(!game.creative){
    if(!give(m.consume,-1,sent.slot))return
    if(m.reward)give(...m.reward)
    renderBelt()
    save(true)
  }
  const result={settled:'2匹が来ました。両方にエサをあげよう',fed:'もう1匹にも60秒以内にエサをあげよう',
    born:'子どもが生まれました！',produce:'エサをあげました'}
  sound('craft')
  toast(result[m.event]+(m.reward&&!game.creative?'　＋'+names[m.reward[0]]+' ×'+m.reward[1]:''),2200)
}
function use(forcePlacement = false) {
  if(game.visitUntil)return
  const station = hit?.b
  const placingAgainst = forcePlacement || sneakPressed()
  if(!sneakPressed()&&(!forcePlacement||petFor(chosen()))){
    const target=feedingTarget(hit,view.animalTarget(hit?.dist??4))
    if(target&&!controls.fed){
      controls.fed=true
      return feed(target)
    }
    if(target)return
  }
  if(!placingAgainst&&isBed(station))return setBed(hit.i)
  if (!placingAgainst && station === B.workbench) return inventory('bag', hit.i)
  if (!placingAgainst && !game.creative && station === B.chest) return openChest(hit.i)
  if (!placingAgainst && station === B.furnace) return furnace(hit.i)
  if (!placingAgainst && !game.creative && station === B.crate) return openCrate(hit.i)
  if (isCropBlock(station)) return harvest(hit.i)
  const b = chosen(),
    p = game.p
  if (!b) return
  if (cropForSeed(b)) {
    if (hit && farmSoil(hit.b)) requestFarm('plant',hit.i,b)
    else farmNotice('土・草地・畑を狙って植えます。')
    return
  }
  if (!game.creative && foodHealing(b)) {
    if (pending.size) return
    const health=eatFood(b,p.health,game.bag[b]||0)
    if (health===null) {
      if(p.health>=10 && !placeable(b)) farmNotice('体力は満タンです。')
      if(p.health<10 || !placeable(b)) return
    } else {
      give(b,-1,game.slot)
      p.health=health
      renderBelt()
      sound('craft')
      toast(names[b] + 'で体力を回復')
      save(true)
      return
    }
  }
  if (!placeable(b)) return
  if (!hit?.place) return
  const [x, y, z] = hit.place,
    w = game.world,
    old = w.get(x, y, z),
    placing = placedShape(b,p.yaw)
  if (y < 1 || solid(old) || placing === old || (solid(placing) && overlaps(p, x, y, z, placing, w))) return
  if (flower(b) && !solid(w.get(x, y - 1, z))) return
  if (game.stock && (game.stock.slots[game.slot]?.n || 0) <= [...pendingSlot.values()].filter(i=>i===game.slot).length) return
  swing()
  edit(key(x, y, z), placing)
}
function actions(t, dt) {
  if(game.visitUntil)return
  const c = controls
  hit = trace(game.world, game.p, game.creative && wet(chosen()), game.creative ? 7.4 : 5.8)
  const animalId=view.animalTarget(hit?.dist??4),feeding=feedingTarget(hit,animalId)
  $('reticle').classList.toggle('animalAim', Number.isInteger(animalId))
  const stationButton = $('station')
  const crop = isCropBlock(hit?.b)
  const station = feeding || isBed(hit?.b) || crop || hit?.b === B.workbench || hit?.b === B.furnace || (!game.creative && (hit?.b === B.crate || hit?.b === B.chest))
  stationButton.hidden = !station
  if (station) {
    const pen=feeding?game.pastures.get(feeding.i):null
    const label=feeding?(pen?feeds[pen.kind].name+'にエサ':'動物を呼ぶ'):isBed(hit?.b)?(game.bed===hit.i?'復活地点に設定済み':'復活地点にする'):crop ? '収穫する' : names[hit.b] + 'を開く'
    if (stationButton.textContent !== label) stationButton.textContent = label
  }
  if (c.single != null && c.single !== hit?.i) {
    c.mine = false
    c.single = null
  }
  if (hit?.i !== c.target) {
    c.target = hit?.i
    c.progress = 0
  }
  if (c.place && t >= c.next) {
    use(mobileClass())
    if (!active()) return
    c.next = t + 0.245
  } else if (c.mine && crop && t >= c.next) {
    harvest(hit.i)
    c.next=t+0.35
  } else if (c.mine && hit && t >= c.next && hit.b !== 20 && !pending.has(hit.i)) {
    if (!c.progress) swing()
    const gear=miningTool(game.stock,game.slot,hit.b)
    c.progress += game.creative ? 1 : dt / Math.max(.065,hardness(hit.b)*(gear?.factor||1))
    if (c.progress >= 1) {
      edit(hit.i, 0)
      if (c.single != null) c.mine = false
      c.progress = 0
      c.next = t + (game.creative ? 0.164 : 0.11)
    }
  } else if (!c.mine) c.progress = 0
  $('progress').hidden = !c.progress
  if (c.progress) $('progress').firstElementChild.style.width = c.progress * 100 + '%'
}
function actionStart(kind) {
  if (!active()) return
  if(game.visitUntil){farmNotice('見学中です。建築と採掘は日本時間9時に再開予定です');return}
  if(kind==='place')controls.fed=false
  if (kind === 'mine' && room?.online) {
    const block = trace(game.world, game.p, false, 4)
    const target = view.animalTarget?.(block?.dist ?? 4)
    if (Number.isInteger(target)) {
      controls.mine = false
      controls.single = null
      controls.progress = 0
      if(view.fauna.get(target)?.state.home){
        farmNotice('エサ箱の動物です。エサを持って世話ができます')
        return
      }
      const held=chosen(),seq=++strikeId
      if(room.action(game.p, now(), {t:'attack',id:target,held,seq})){
        if(!game.creative&&spec(held)?.role==='sword')pendingWear.set('s'+seq,{b:held,i:game.slot})
        swing()
      }
      return
    }
  }
  controls.single = null
  controls[kind] = true
  if (now() >= controls.next) actions(now(), 0.017)
}
function fly() {
  if (!active() || !game.creative || game.visitUntil) return
  const p = game.p
  p.flight = !p.flight
  p.vy = 0
  if (p.flight && p.ground) p.y += 0.025
  controls.sneak = false
  syncDownButton()
  $('fly').classList.toggle('on', p.flight)
  toast(p.flight ? '飛行中　' + (mobileClass() ? '▲ 上昇　▼ 下降' : 'Space 上昇　Shift 下降') : '飛行を終了')
  changed = true
}
function chatLine(text) {
  const list = $('chatLog')
  const entry = document.createElement('div')
  entry.textContent = text
  list.append(entry)
  if (list.children.length > 5) list.firstChild.remove()
  setTimeout(() => entry.remove(), 10000)
}
function toggleChat(open) {
  if (!room || !game) return
  $('chat').hidden = !open
  const input = $('chat').querySelector('input')
  if (open) {
    release()
    input.focus()
  } else {
    input.value = ''
    input.blur()
    lock()
  }
}
function hud() {
  const { p, creative } = game
  const stage = game.one&&!game.visitUntil ? oneStage(game.one.mined) : null
  const hour = (Math.floor(game.phase * 1440) + 360) % 1440
  const clock = [Math.floor(hour / 60), hour % 60].map((n) => ('0' + n).slice(-2)).join(':')
  const info =
    (room
      ? room.online
        ? (game.visitUntil?'見学中 ・ ':'')+esc(game.name) + '  ' + (view.players.size + 1) + '/' + MAX_PLAYERS
        : '再接続中'
      : p.flight
        ? '飛行中'
        : labelMode(creative)) +
    '　' +
    clock +
    '<small>' + esc(kgsMember?.name || '') + '</small>' +
    (stage ? '<small id="oneProgress">' + stage.title + '・採掘 ' + game.one.mined + '回' +
      (stage.next === null ? '' : ' / ' + stage.next) + '</small>' : '') +
    '<small>XYZ　' +
    Math.floor(p.x) +
    '　' +
    Math.floor(p.y) +
    '　' +
    Math.floor(p.z) +
    '</small>'
  if ($('stats').innerHTML !== info) $('stats').innerHTML = info
  const hp = clamp(Math.ceil(p.health), 0, 10)
  const vital = creative
    ? ''
    : '<span><i>' +
      '♥'.repeat(hp) +
      '</i>' +
      '♥'.repeat(10 - hp) +
      '</span>' +
      (p.air < 9.9 ? '<span class="air">' + '●'.repeat(Math.ceil(p.air)) + '</span>' : '')
  if ($('vitals').innerHTML !== vital) $('vitals').innerHTML = vital
}
function tick(t, dt) {
  const p = game.p,
    c = controls,
    k = c.keys
  if (room) {
    game.phase = (0.17 + (Date.now() + room.timeShift - room.epoch) / (1000 * DAY)) % 1
  } else if (active()) game.phase = (game.phase + dt / DAY) % 1
  if (active()) {
    const input = {
      f: Number(k.has('KeyW') || k.has('ArrowUp')) - Number(k.has('KeyS') || k.has('ArrowDown')) + c.f,
      s: Number(k.has('KeyD') || k.has('ArrowRight')) - Number(k.has('KeyA') || k.has('ArrowLeft')) + c.s,
      jump: c.jump || k.has('Space'),
      sneak: sneakPressed(),
      run: k.has('KeyX') || Math.hypot(c.f, c.s) > 0.93
    }
    const oldHP = p.health,
      oldStride = p.stride,
      before = p.ground
    sim += dt
    while (sim >= 1 / 100) {
      step(game.world, p, input, 0.01, game.creative||!!game.visitUntil, opts.auto)
      sim -= 0.01
    }
    if (before && !p.ground && p.vy > 0) sound('jump')
    if (Math.floor(p.stride / 1.88) !== Math.floor(oldStride / 1.88)) sound('step')
    $('held').style.marginBottom = Math.round(p.bob * 140) + 'px'
    if(oldHP>p.health && game.stock && p.air>0 && p.y>ONE_VOID && p.hurt>0){
      const {saved,broken}=absorb(game.stock,oldHP-p.health)
      p.health+=saved
      syncStock();renderBelt()
      if(broken.length)toast(broken.map(b=>names[b]).join('・')+' が壊れました')
      if(saved){changed=true;save()}
    }
    if (oldHP > p.health) {
      sound('hurt')
      $('damage').animate([{ opacity: 1 }, { opacity: 0 }], { duration: 520 })
    }
    if (p.health <= 0) {
      const fell = game.one && p.y < ONE_VOID
      const usedBed=respawn(true)
      toast(usedBed?'ベッドで復活しました。持ち物はそのままです。':fell ? '自分の足場に戻りました。持ち物はそのままです。' : 'スタート地点に戻りました。持ち物はそのままです。', 3500)
      return
    }
    if (input.f || input.s || input.jump || input.sneak || p.vy || oldHP !== p.health) changed = true
    actions(t, dt)
  }
  // Actions already include this frame's pose. Only send a separate move if needed.
  room?.tick(game.p, t)
  if (game.farms?.size && t >= (game.nextFarmCheck || 0)) {
    game.nextFarmCheck=t+0.7
    const serverNow=Date.now()+(room?.timeShift||0)
    for (const row of game.farms.values()) {
      const i=cropAirCell(row.i), visual=cropBlock(row,serverNow)
      if (game.world.blocks[i]!==visual) apply(i,visual,false)
    }
  }
  if (screen === 'furnace') updateFurnace()
  if (t - lastSave > 5) save()
  hud()
}
function frame(ms) {
  const t = ms / 1000,
    dt = clamp(t - last, 0, 0.12)
  if (
    document.hidden ||
    (!game && t - lastRender < 0.066) ||
    (screen && t - lastRender < (room ? 0.33 : 1.5))
  ) {
    requestAnimationFrame(frame)
    return
  }
  if (!screen && game && opts.quality < 2) {
    slow = dt > 0.065 ? slow + 1 : Math.max(0, slow - 1)
    if (slow >= 5 && view.scale > 0.56) {
      view.scale = Math.max(0.55, view.scale - 0.23)
      view.resize()
      slow = 0
    }
  }
  last = t
  lastRender = t
  if (game) tick(t, dt)
  view.draw(t, dt, game?.p, game ? hit : null, game?.phase)
  requestAnimationFrame(frame)
}

let drag = null,
  stickId = null
function bind() {
  document.addEventListener(
    'pointerdown',
    (e) => {
      if (e.pointerType === 'touch') document.body.classList.add('mobile')
      unlock()
      if (e.target.closest('button')) sound('tap')
    },
    true
  )
  $('sound').onclick = () => {
    opts.sound = !opts.sound
    updateSound()
    unlock()
    sound('tap')
  }
  $('full').onclick = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen()
      else if (document.documentElement.requestFullscreen) await document.documentElement.requestFullscreen()
      else toast('このブラウザでは全画面に切り替えられません')
    } catch {
      toast('全画面に切り替えられません')
    }
  }
  if (!document.documentElement.requestFullscreen) $('full').hidden = true
  $('pause').onclick = pause
  $('invite').onclick = () => invite(resume)
  $('chatBtn').onclick = () => toggleChat(true)
  $('chat').onsubmit = (e) => {
    e.preventDefault()
    const text = clean($('chat').querySelector('input').value, 100)
    if (room && text) room.send({ t: 'chat', text })
    toggleChat(false)
  }
  document.addEventListener('keydown', (e) => {
    const k = e.code
    if (k === 'Escape') {
      if (!$('chat').hidden) toggleChat(false)
      else if (dialogBack) dialogBack()
      else if (active()) pause()
      return
    }
    if (e.target.closest('input,select,textarea') || e.altKey || e.metaKey || e.isComposing) return
    if (k === 'KeyE' && screen === 'inventory' && !e.repeat) {
      resume()
      return
    }
    if (k === 'KeyP' && screen === 'pauseMenu' && !e.repeat) {
      resume()
      return
    }
    if (!active()) return
    if (e.ctrlKey && k !== 'ControlLeft') return
    if (
      ['Space', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'KeyT', 'KeyE', 'KeyP'].includes(k)
    )
      e.preventDefault()
    controls.keys.add(k)
    if (['ShiftLeft','ShiftRight','KeyC','ControlLeft'].includes(k)) syncDownButton()
    if (e.repeat) return
    if (k.startsWith('Digit') && +k[5]) choose(+k[5] - 1)
    if (k === 'KeyE') inventory()
    if (k === 'KeyP') pause()
    if (k === 'KeyT' && room) toggleChat(true)
    if (k === 'KeyF') fly()
    if (k === 'KeyQ') actionStart('mine')
    if (k === 'KeyR') actionStart('place')
  })
  document.addEventListener('keyup', (e) => {
    controls.keys.delete(e.code)
    if (['ShiftLeft','ShiftRight','KeyC','ControlLeft'].includes(e.code)) syncDownButton()
    if (e.code === 'KeyQ') controls.mine = false
    if (e.code === 'KeyR') controls.place = false
  })
  document.addEventListener('pointerlockchange', () => {
    const locked = document.pointerLockElement === canvas
    if (locked) caughtLock = true
    document.body.classList.toggle('locked', locked)
    if (!locked && active() && !mobileClass()) pause()
  })
  canvas.onwheel = (e) => {
    if (active()) {
      e.preventDefault()
      choose(game.slot + Math.sign(e.deltaY))
    }
  }
  canvas.onpointerdown = (e) => {
    if (!$('chat').hidden) {
      toggleChat(false)
      return
    }
    if (!active()) return
    if (e.pointerType === 'touch') {
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY }
      canvas.setPointerCapture(e.pointerId)
    } else if (!document.pointerLockElement) {
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY, button: e.button, start: now(), dist: 0 }
      canvas.setPointerCapture(e.pointerId)
      lock()
    } else {
      if (e.button === 0) actionStart('mine')
      if (e.button === 2) actionStart('place')
      if (e.button === 1 && hit && !game.visitUntil && game.creative && palette.includes(hit.b)) equip(hit.b)
    }
  }
  const rotate = (x, y, f) => {
    if (!active()) return
    look(game.p, x * opts.sense * f, y * opts.sense * f)
    changed = true
  }
  document.addEventListener('mousemove', (e) => {
    if (document.pointerLockElement !== canvas) return
    if (caughtLock && Math.hypot(e.movementX, e.movementY) > 120) {
      caughtLock = false
      return
    }
    caughtLock = false
    rotate(e.movementX, e.movementY, 0.000043)
  })
  canvas.onpointermove = (e) => {
    if (document.pointerLockElement || drag?.id !== e.pointerId) return
    const dx = e.clientX - drag.x,
      dy = e.clientY - drag.y
    drag.x = e.clientX
    drag.y = e.clientY
    drag.dist = (drag.dist || 0) + Math.hypot(dx, dy)
    rotate(dx, dy, e.pointerType === 'touch' ? 0.000103 : 0.000074)
  }
  const pointerEnd = (e) => {
    if (drag?.id === e.pointerId) {
      if (!document.pointerLockElement && e.pointerType === 'mouse' && drag.dist < 6 && active()) {
        if (drag.button === 2) {controls.fed=false;use()}
        if (drag.button === 0) {
          actionStart('mine')
          if (!game.creative && hit) controls.single = hit.i
          else if (!hit) controls.mine = false
        }
      }
      drag = null
    }
    if (e.pointerType !== 'touch') {
      if (e.button === 0 && (document.pointerLockElement || game?.creative)) controls.mine = false
      if (e.button === 2) controls.place = false
    }
  }
  document.addEventListener('pointerup', pointerEnd)
  document.addEventListener('pointercancel', pointerEnd)
  const stick = $('stick')
  function updateStick(e) {
    const box = stick.getBoundingClientRect(),
      r = box.width * 0.36
    const dx = e.clientX - box.x - box.width / 2,
      dy = e.clientY - box.y - box.height / 2
    const k = Math.max(1, Math.hypot(dx, dy) / r)
    controls.s = dx / r / k
    controls.f = -dy / r / k
    stick.firstElementChild.style.transform = 'translate(' + dx / k + 'px,' + dy / k + 'px)'
  }
  stick.onpointerdown = (e) => {
    stickId = e.pointerId
    stick.setPointerCapture(e.pointerId)
    updateStick(e)
  }
  stick.onpointermove = (e) => {
    if (e.pointerId === stickId) updateStick(e)
  }
  stick.onlostpointercapture = () => {
    stickId = null
    controls.s = controls.f = 0
    stick.firstElementChild.style.transform = ''
  }
  for (const [id, kind] of [
    ['up', 'jump'],
    ['down', 'sneak'],
    ['mine', 'mine'],
    ['place', 'place']
  ]) {
    const el = $(id)
    el.onpointerdown = (e) => {
      e.preventDefault()
      if (kind === 'sneak' && game && !game.p.flight) {
        controls.sneak = !controls.sneak
        syncDownButton()
        return
      }
      el.setPointerCapture(e.pointerId)
      if (kind === 'mine' || kind === 'place') actionStart(kind)
      else controls[kind] = true
      if (kind==='sneak')syncDownButton()
    }
    el.onlostpointercapture = () => {
      if (kind !== 'sneak' || game?.p.flight) controls[kind] = false
      if (kind==='sneak')syncDownButton()
    }
  }
  $('station').onclick = () => {
    if (!active()||game.visitUntil) return
    const station = trace(game.world, game.p, false, game.creative ? 7.4 : 5.8)
    const feeding=feedingTarget(station,view.animalTarget(station?.dist??4))
    if(feeding)return feed(feeding)
    if (isBed(station?.b))return setBed(station.i)
    if (station?.b === B.workbench) inventory('bag', station.i)
    if (station?.b === B.furnace) furnace(station.i)
    if (station?.b === B.crate) openCrate(station.i)
    if (isCropBlock(station?.b)) harvest(station.i)
    if (station?.b === B.chest) openChest(station.i)
  }
  $('fly').onclick = fly
  window.addEventListener('blur', () => {
    if (active()) pause()
  })
  window.addEventListener('resize', () => view?.resize())
  window.addEventListener('pagehide', () => save(true))
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      save(true)
      if (active()) pause()
    }
  })
  canvas.addEventListener('webglcontextrestored', () => {
    view?.resize()
    lastRender = 0
  })
}
function prepareWorld() {
  if (view) return true
  try {
    view = new View(canvas, atlas)
    view.quality = opts.quality
    view.scale = 1
    view.resize()
    homeWorld = new World(217)
    view.setWorld(homeWorld, true)
    view.draw(0, 0)
    requestAnimationFrame(frame)
    return true
  } catch (err) {
    view = null
    console.error(err)
    $('kgsError').textContent = '3Dを表示できません。WebGL 2対応のブラウザで開いてください。'
    return false
  }
}
async function kgsRequest(action, body = {}) {
  const res = await fetch('/api/identity/' + action, {
    method:'POST', credentials:'same-origin', headers:{'Content-Type':'application/json'},
    body:JSON.stringify(body)
  })
  const data = await res.json()
  if (!res.ok) throw Object.assign(new Error(data.error || '認証できませんでした'), {status:res.status})
  return data
}
const presenceRows = [[ONE_WORLD,'presenceOne'],[FLAT_WORLD,'presenceCreative']]
let presenceTimer, presenceBusy = false
const canPollPresence = () => !!kgsMember && !room && !game && !joining && !document.hidden && !$('home').hidden
function paintPresence(worlds, waiting = false) {
  for (const [code,id] of presenceRows) {
    const names = worlds?.find(item => item.code === code)?.names
    const label = waiting ? '確認中…' : !Array.isArray(names) ? '取得できません' : names.length ? names.length + '人：' + names.join(' ・ ') : 'プレイ中の人はいません'
    if ($(id).textContent !== label) $(id).textContent = label
  }
}
function queuePresence(delay = 60000 + Math.random()*10000) {
  clearTimeout(presenceTimer)
  if (canPollPresence() && !presenceBusy) presenceTimer = setTimeout(refreshPresence,delay)
}
async function refreshPresence() {
  if (!canPollPresence() || presenceBusy) return
  presenceBusy = true
  const member = kgsMember, abort = new AbortController()
  const timeout = setTimeout(()=>abort.abort(),8000)
  try {
    const response = await fetch('/api/presence',{method:'POST',credentials:'same-origin',cache:'no-store',signal:abort.signal})
    if (!response.ok) throw new Error('Presence unavailable')
    const {worlds,visitUntil} = await response.json()
    if (member === kgsMember && canPollPresence()){
      paintPresence(Array.isArray(worlds)?worlds:null)
      $('worldNotice').hidden=!visitUntil
      $('worldNotice').textContent=visitUntil?'保存上限のため見学・チャットのみ。日本時間9時に通常プレイ再開予定。':''
    }
  } catch {
    if (member === kgsMember && canPollPresence()) paintPresence(null)
  } finally {
    clearTimeout(timeout)
    presenceBusy = false
    queuePresence(member === kgsMember ? undefined : 0)
  }
}
function setSession(member) {
  kgsMember = member
  $('kgsForm').hidden = !!member
  $('signedIn').hidden = !member
  $('loginIntro').textContent = member ? 'ログイン中' : 'KGSアカウントでログイン'
  $('worldNotice').hidden=true
  $('memberName').textContent = member?.name || ''
  $('worldChoices').hidden = !member
  $('displayNotice').textContent = !member ? '' : member.hasDisplayName
    ? '参加すると、KGSの表示名がワールド内とログイン後の一覧に表示されます。'
    : 'KGSで表示名を設定していないため、ワールドでは仮名が表示されます。'
  if (member?.name) opts.name = member.name
  paintPresence(null,true)
  queuePresence(0)
}
function enterWorld(code) {
  if (!kgsMember?.name || room || joining) return
  const world = worldSpec(code)
  if (!world) return
  $('kgsError').textContent = ''
  if (prepareWorld()) connect(world)
}
async function signOut() {
  ++signInEpoch
  if (game) save(true)
  home()
  setSession(null)
  $('kgsSubmit').disabled = true
  $('kgsError').textContent = ''
  try { await kgsRequest('logout') }
  catch (e) { $('kgsError').textContent = e.message }
  finally { $('kgsSubmit').disabled = false }
}
function attemptKey() {
  const key = 'clacraft-kgs:attempt'
  let id
  try { id = sessionStorage.getItem(key) } catch {}
  if (/^[A-Za-z0-9_-]{43}$/.test(id || '')) return id
  id = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'')
  try { sessionStorage.setItem(key,id) } catch {}
  return id
}
function boot() {
  wordmark()
  decorate()
  updateSound()
  bind()
  $('enterOneBlock').onclick = () => enterWorld(ONE_WORLD)
  document.addEventListener('visibilitychange',()=>queuePresence(0))
  $('enterCreative').onclick = () => enterWorld(FLAT_WORLD)
  $('signOut').onclick = signOut
  $('kgsForm').onsubmit = async e => {
    e.preventDefault()
    const epoch = ++signInEpoch, submit = $('kgsSubmit'), pin = $('kgsPin')
    submit.disabled = true
    $('kgsError').textContent = ''
    const body = {cohortCode:$('kgsCohort').value,attendanceNumber:$('kgsNumber').value,accountPin:pin.value,attemptId:attemptKey()}
    pin.value = ''
    try {
      const {member} = await kgsRequest('login', body)
      if (epoch === signInEpoch) { setSession(member) }
    } catch (error) {
      if (epoch === signInEpoch) $('kgsError').textContent = error.message
    } finally { submit.disabled = false }
  }
  const epoch = signInEpoch
  kgsRequest('verify').then(({member}) => {
    if (epoch === signInEpoch) { setSession(member) }
  }).catch(() => {})
}
bindTouchUi(document)
boot()
for(const type of ['gesturestart','gesturechange','gestureend'])document.addEventListener(type,e=>{if(e.cancelable)e.preventDefault()},{passive:false})
document.addEventListener('dblclick',e=>{if(!e.target.closest('input,textarea,select'))e.preventDefault()},{passive:false})
