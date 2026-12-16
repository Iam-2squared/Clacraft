import { World, clamp } from './world.js'
import { View } from './view.js'
import { icon, makeAtlas, tint } from './tiles.js'
import { wordmark, decorate, svg } from './art.js'
import {
  B,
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
  placeable,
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
import { crateAccepts, crateMove, crateSlots, restoreCrate } from './crate.js'
import { inventoryShape, placedShape } from './block-shapes.js'
import { read, write, saveGame } from './storage.js'
import { audio, sound, unlock } from './audio.js'
import { fuels, furnaceBatch, furnaceOutput, restoreFurnace, smelting } from './furnace.js'
import { oneReserved, oneStage, ONE_VOID } from './one-block.js'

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
const pending = new Map()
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
  $('down').classList.remove('on')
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
  if (!game || (!changed && !force)) return true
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
  pending.clear()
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
      '<button id="leave" class="blue">保存してタイトルへ</button><button id="signOutInGame">ログアウト</button>' +
      '<p class="fine">' +
      (ok ? '自動保存済み' : '端末への保存に失敗') +
      (room ? ' ・ ルーム内の時間は進みます' : '') +
      '</p>',
    resume
  )
  $('resume').onclick = resume
  $('leave').onclick = confirmLeave
  $('signOutInGame').onclick = signOut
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
  game.p = createPlayer(game.world)
  if (!heal) game.p.health = hp
  changed = true
  save()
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
        ['▲ / ▼', game?.one ? 'ジャンプ / しゃがむ（タップ切り替え）' : 'ジャンプ・上昇 / 下降'],
        ['飛', '飛行の切り替え'],
        ['バッグ', '持ち物・クラフト']
      ]
    : [
        ['W A S D ・ マウス', '移動・視点'],
        ['Space ・ Shift', 'ジャンプ・ダッシュ'],
        ['C / Ctrl', 'しゃがむ（縁から落ちにくい）'],
        ['左クリック / 右クリック', '掘る・攻撃 / 置く・使う・作業台を開く'],
        ['1～9 ・ ホイール', 'アイテム切り替え'],
        ['E ・ T', '持ち物・チャット'],
        ['F ・ Space / C', '飛行・上昇 / 下降'],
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
      const reconnect = !!game
      const saved = read('save:' + saveId, {})
      const state = {
        ...saved,
        peers: m.players.length,
        id: saveId,
        seed: world.seed,
        flat: world.flat,
        one: world.one ? m.one : null,
        onePlots: world.one ? m.onePlots : null,
        name: world.title,
        creative: world.creative,
        changes: m.changes
      }
      if (reconnect)
        Object.assign(state, {
          player: snapshotPlayer(game.p),
          bag: game.bag,
          belt: game.belt,
          slot: game.slot,
          furnace: game.furnace,
          stash: game.stash
        })
      joining = false
      pending.clear()
      view.clear()
      startGame(state)
      if (m.animals) view.animals(m.animals, m.time)
      if (!reconnect) save(true)
      for (const p of m.players) view.peer(p.id, p)
      room.tick(game.p, now(), true)
      if (location.search) history.replaceState(null, '', location.pathname)
      if (!reconnect) {
        hide()
        tip(game.one ? '目の前のブロックを掘ろう。出てきた資材で足場を広げよう。' : mobileClass() ? world.title + 'に参加しました' : '画面をクリックして視点を操作 ・ T チャット', game.one ? 6800 : 4400)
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
      pending.clear()
      toast('接続が切れました。再接続中…', 14000)
    } else if (m.t === 'join') {
      view.peer(m.id, m)
      chatLine(m.name + ' が参加しました')
    } else if (m.t === 'leave') {
      view.drop(m.id)
    } else if (m.t === 'move') view.move(m.id, m.pos)
    else if (m.t === 'animal') view.animal(m.animal, m.hurt === true)
    else if (m.t === 'chat') chatLine(m.name + '　' + m.text)
    else if (m.t === 'one-plot' && game?.one) {
      apply(m.pad, B.base, false)
      apply(m.i, m.b, false)
    } else if (m.t === 'one-core' && game?.one) {
      if (m.i === game.one.i) {
        pending.delete(m.i)
        if (Number.isInteger(m.mined)) game.one.mined = m.mined
        if (placeable(m.reward)) {
          give(m.reward, 1)
          renderBelt()
          sound('mine')
          toast('+1　' + names[m.reward], 850)
          save(true)
        }
      }
      apply(m.i, m.b, false)
    } else if (m.t === 'one-deny' && game?.one) {
      pending.delete(m.i)
      toast('この場所はみんなの足場を守るため編集できません。')
    } else if (m.t === 'edit' || m.t === 'deny') {
      const own = m.id === room.id && m.t === 'edit'
      if (own || m.t === 'deny') pending.delete(m.i)
      apply(m.i, m.b, own)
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
  const bag = g.bag || {}
  const belt = g.belt || (g.creative ? [...bar] : Array(9).fill(0))
  game = {
    id: g.id,
    world: w,
    p,
    bag,
    belt,
    furnace: restoreFurnace(g.furnace),
    stash: restoreCrate(g.stash),
    name: g.name,
    room: !!room,
    slot: g.slot || 0,
    creative: g.creative,
    one: g.one,
    seed: g.seed,
    phase: g.phase ?? 0.17
  }
  if (!game.creative) p.flight = false
  view.setWorld(w, false)
  view.terrain.update(p.x, p.z, [45, 73, 107][opts.quality], 45)
  $('station').hidden = true
  $('hud').hidden = false
  $('labels').hidden = false
  $('invite').hidden = $('chatBtn').hidden = !room
  $('fly').hidden = !game.creative
  $('down').hidden = !p.flight && !game.one
  $('down').setAttribute('aria-label', game.one ? 'しゃがむ' : '下降')
  $('down').setAttribute('aria-pressed', 'false')
  $('fly').classList.toggle('on', p.flight)
  $('up').textContent = '▲'
  renderBelt()
  tip(
    mobileClass()
      ? '左で移動 ・ 右をスワイプして視点操作'
      : g.creative
        ? '左クリックで掘る ・ 右クリックで置く ・ E 持ち物 ・ F 飛行'
        : '左長押しで採取 ・ E クラフト ・ 右クリックで使用',
    6000
  )
  sound('start')
  changed = true
  save()
}

function renderBelt(announce = false) {
  const { belt, bag, slot, creative } = game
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
          (b ? item(b) + (creative ? '' : '<b>' + bag[b] + '</b>') : '') +
          '</button>'
      )
      .join('') +
    '<button id="bag" class="slot bag" aria-label="持ち物">' +
    svg('book') +
    '<small>E</small></button>'
  for (const el of $('bar').querySelectorAll('[data-slot]')) el.onclick = () => choose(+el.dataset.slot)
  $('bag').onclick = () => inventory()
  const b = chosen()
  $('held').innerHTML = b ? item(b, 196) : '<div class="glove"></div>'
  if (announce) {
    $('itemName').textContent = infoText(b)
    clearTimeout(selectedNameTimer)
    selectedNameTimer = setTimeout(() => ($('itemName').textContent = ''), 1450)
  }
}
function choose(slot) {
  if (!game) return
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
function give(b, n) {
  const { bag, belt } = game
  bag[b] = (bag[b] || 0) + n
  if (!bag[b]) {
    const i = belt.indexOf(b)
    if (i >= 0) belt[i] = 0
    delete bag[b]
  } else if (placeable(b) && !belt.includes(b) && belt.includes(0)) {
    belt[belt.indexOf(0)] = b
  }
  changed = true
}
function inventory(tab = 'bag', station = null, filters = {}) {
  if (!game) return
  if (pending.size && !game.creative) {
    toast('建築を保存中です')
    return
  }
  const { bag, belt, slot, creative } = game
  const atBench = Number.isInteger(station) && game.world.blocks[station] === B.workbench
  const list = atBench ? recipes : handRecipes
  const blocks = palette.filter(b => inventoryShape(b) === b && (creative || bag[b] > 0))
  const category = tab === 'bag' ? '建材・持ち物' : '作るもの・材料'
  const tools = '<div class="catalog-toolbar"><input id="catalogQuery" type="search" maxlength="48" aria-label="' + category +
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
        (!creative && (bag[32] || bag[33])
          ? '<div class="tools">' +
            item(bag[33] ? 33 : 32, 28) +
            names[bag[33] ? 33 : 32] +
            ' を自動装備中</div>'
          : '') +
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
      '<p class="fine">入れ替える枠を選んでから、アイテムを選択</p><button id="done" class="primary">ゲームに戻る</button>',
    resume
  )
  $('done').onclick = resume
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
      equip(+b.dataset.block)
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
function openCrate(station, bulk = false) {
  if (!game || game.creative || game.world.blocks[station] !== B.crate) return
  if (pending.size) { toast('建築を保存中です'); return }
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
  if (pending.size && !game.creative) {
    toast('建築を保存中です')
    return
  }
  const { bag, creative } = game
  const job = game.furnace
  let body
  if (job) {
    const { input, output, seconds } = smelting[job.index]
    const ready = !!furnaceOutput(job, Date.now())
    body = '<div class="furnace-job">' + item(input, 42) + '<span aria-hidden="true">→</span>' + item(output, 42) +
      '<strong>' + names[output] + '</strong></div><progress id="furnaceProgress" aria-label="精錬の進行度" max="' +
      (seconds * 1000) + '" value="0"></progress><p class="fine" id="furnaceTime"></p>' +
      '<button class="primary" id="collectFurnace"' + (ready ? '' : ' disabled') + '>できた品を受け取る</button>'
  } else {
    const options = fuels.filter(([id]) => creative || bag[id] > 0)
    body = '<label for="furnaceFuel" class="furnace-fuel">燃料（1個） <select id="furnaceFuel"' + (!options.length ? ' disabled' : '') + '>' +
      (!options.length ? '<option>木の板・丸太・木炭が必要</option>' :
        options.map(([id]) => '<option value="' + id + '">' + names[id] + (creative ? '' : ' ×' + bag[id]) + '</option>').join('')) +
      '</select></label><div class="crafts">' +
      smelting.map(({ input, output, seconds }, i) =>
        '<button data-smelt="' + i + '">' + item(output, 38) + '<span>' + names[output] +
        '<small>' + names[input] + ' ×1 ・ ' + seconds + '秒</small></span><strong>焼く</strong></button>').join('') + '</div>'
  }
  show('furnace', 'かまど', '<p class="meta">' + (creative ? 'クリエイティブ ・ 資材不要' : '材料と燃料を使って精錬') +
    '</p>' + body + '<p class="fine">精錬は画面を閉じても進みます。できた品は、このワールドのかまどから受け取れます。</p>' +
    '<button id="done">ゲームに戻る</button>', resume)
  $('done').onclick = resume
  if (job) {
    updateFurnace()
    $('collectFurnace').onclick = () => {
      if (game.world.blocks[station] !== B.furnace) return furnace(station)
      if (pending.size && !creative) return
      const output = furnaceOutput(game.furnace, Date.now())
      if (!output) return
      game.furnace = null
      if (creative && placeable(output)) equip(output)
      else give(output, 1)
      renderBelt()
      save(true)
      sound('craft')
      furnace(station)
      toast(names[output] + ' を受け取りました')
    }
    return
  }
  const fuel = $('furnaceFuel')
  const buttons = [...dlg.querySelectorAll('[data-smelt]')]
  const refresh = () => {
    for (const btn of buttons)
      btn.disabled = !furnaceBatch(bag, +btn.dataset.smelt, +fuel.value, game.furnace, Date.now(), creative)
  }
  fuel.onchange = refresh
  refresh()
  for (const btn of buttons)
    btn.onclick = () => {
      if (game.world.blocks[station] !== B.furnace) return furnace(station)
      if (pending.size && !creative) return
      const batch = furnaceBatch(bag, +btn.dataset.smelt, +fuel.value, game.furnace, Date.now(), creative)
      if (!batch) return
      for (const [i, quantity] of batch.charges) give(i, -quantity)
      game.furnace = batch.job
      renderBelt()
      save(true)
      sound('craft')
      furnace(station)
    }
}
function updateFurnace() {
  const job = game.furnace, meter = $('furnaceProgress')
  if (!job || !meter) return
  const remaining = Math.max(0, job.readyAt - Date.now())
  const seconds = Math.ceil(remaining / 1000)
  meter.value = Math.max(0, meter.max - remaining)
  const status = seconds ? '精錬中 ・ あと' + seconds + '秒' : 'できあがり'
  if ($('furnaceTime').textContent !== status) $('furnaceTime').textContent = status
  $('collectFurnace').disabled = !!remaining
}
function apply(i, b, own) {
  const world = game.world,
    old = world.blocks[i]
  if (old === b) return
  world.edit(i, b)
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
      } else give(inventoryShape(b), -1)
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
    room.tick(game.p, now(), true)
    if (room.send({ t:'edit', i, b, old:game.world.blocks[i], ...(isOwnCore ? {mined:game.one.mined} : {}) })) pending.set(i, b)
  } else apply(i, b, true)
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
function use(forcePlacement = false) {
  const station = hit?.b
  const placingAgainst = forcePlacement || controls.sneak || controls.keys.has('ControlLeft') || controls.keys.has('KeyC')
  if (!placingAgainst && station === B.workbench) return inventory('craft', hit.i)
  if (!placingAgainst && station === B.furnace) return furnace(hit.i)
  if (!placingAgainst && !game.creative && station === B.crate) return openCrate(hit.i)
  const b = chosen(),
    p = game.p
  if (!b) return
  if (!game.creative && b === 24 && p.health < 10) {
    if (pending.size) return
    give(24, -1)
    p.health = Math.min(10, p.health + 3)
    renderBelt()
    sound('craft')
    toast('体力を回復しました')
    save()
    return
  }
  if (!hit?.place) return
  const [x, y, z] = hit.place,
    w = game.world,
    old = w.get(x, y, z),
    placing = placedShape(b,p.yaw)
  if (y < 1 || solid(old) || placing === old || (solid(placing) && overlaps(p, x, y, z, placing, w))) return
  if (flower(b) && !solid(w.get(x, y - 1, z))) return
  if (!game.creative && (game.bag[b] || 0) <= [...pending.values()].filter((v) => inventoryShape(v) === b).length) return
  swing()
  edit(key(x, y, z), placing)
}
function actions(t, dt) {
  const c = controls
  hit = trace(game.world, game.p, game.creative && wet(chosen()), game.creative ? 7.4 : 5.8)
  $('reticle').classList.toggle('animalAim', Number.isInteger(view.animalTarget?.(hit?.dist ?? 4)))
  const stationButton = $('station')
  const station = hit?.b === B.workbench || hit?.b === B.furnace || (!game.creative && hit?.b === B.crate)
  stationButton.hidden = !station
  if (station) {
    const label = names[hit.b] + 'を開く'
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
  } else if (c.mine && hit && t >= c.next && hit.b !== 20 && !pending.has(hit.i)) {
    if (!c.progress) swing()
    c.progress += game.creative ? 1 : dt / hardness(hit.b, game.bag)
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
  if (kind === 'mine' && room?.online) {
    const block = trace(game.world, game.p, false, 4)
    const target = view.animalTarget?.(block?.dist ?? 4)
    if (Number.isInteger(target)) {
      controls.mine = false
      controls.single = null
      controls.progress = 0
      room.tick(game.p, now(), true)
      if (room.send({t:'attack',id:target})) swing()
      return
    }
  }
  controls.single = null
  controls[kind] = true
  if (now() >= controls.next) actions(now(), 0.017)
}
function fly() {
  if (!active() || !game.creative) return
  const p = game.p
  p.flight = !p.flight
  p.vy = 0
  if (p.flight && p.ground) p.y += 0.025
  $('down').hidden = !p.flight
  $('fly').classList.toggle('on', p.flight)
  toast(p.flight ? '飛行中　' + (mobileClass() ? '▲ 上昇　▼ 下降' : 'Space 上昇　Ctrl 下降') : '飛行を終了')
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
  const stage = game.one ? oneStage(game.one.mined) : null
  const hour = (Math.floor(game.phase * 1440) + 360) % 1440
  const clock = [Math.floor(hour / 60), hour % 60].map((n) => ('0' + n).slice(-2)).join(':')
  const info =
    (room
      ? room.online
        ? esc(game.name) + '  ' + (view.players.size + 1) + '/' + MAX_PLAYERS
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
    room.tick(p, t)
  } else if (active()) game.phase = (game.phase + dt / DAY) % 1
  if (active()) {
    const input = {
      f: Number(k.has('KeyW') || k.has('ArrowUp')) - Number(k.has('KeyS') || k.has('ArrowDown')) + c.f,
      s: Number(k.has('KeyD') || k.has('ArrowRight')) - Number(k.has('KeyA') || k.has('ArrowLeft')) + c.s,
      jump: c.jump || k.has('Space'),
      sneak: c.sneak || k.has('ControlLeft') || k.has('KeyC'),
      run: k.has('ShiftLeft') || k.has('ShiftRight') || Math.hypot(c.f, c.s) > 0.93
    }
    const oldHP = p.health,
      oldStride = p.stride,
      before = p.ground
    sim += dt
    while (sim >= 1 / 100) {
      step(game.world, p, input, 0.01, game.creative, opts.auto)
      sim -= 0.01
    }
    if (before && !p.ground && p.vy > 0) sound('jump')
    if (Math.floor(p.stride / 1.88) !== Math.floor(oldStride / 1.88)) sound('step')
    $('held').style.marginBottom = Math.round(p.bob * 140) + 'px'
    if (oldHP > p.health) {
      sound('hurt')
      $('damage').animate([{ opacity: 1 }, { opacity: 0 }], { duration: 520 })
    }
    if (p.health <= 0) {
      const fell = game.one && p.y < ONE_VOID
      respawn(true)
      toast(fell ? '自分の足場に戻りました。持ち物はそのままです。' : 'スタート地点に戻りました。持ち物はそのままです。', 3500)
      return
    }
    if (input.f || input.s || input.jump || input.sneak || p.vy || oldHP !== p.health) changed = true
    actions(t, dt)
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
      if (e.button === 1 && hit && game.creative && palette.includes(hit.b)) equip(hit.b)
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
        if (drag.button === 2) use()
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
      if (kind === 'sneak' && game?.one) {
        controls.sneak = !controls.sneak
        el.classList.toggle('on', controls.sneak)
        el.setAttribute('aria-pressed', String(controls.sneak))
        return
      }
      el.setPointerCapture(e.pointerId)
      if (kind === 'mine' || kind === 'place') actionStart(kind)
      else controls[kind] = true
    }
    el.onlostpointercapture = () => {
      if (kind !== 'sneak' || !game?.one) controls[kind] = false
    }
  }
  $('station').onclick = () => {
    if (!active()) return
    const station = trace(game.world, game.p, false, game.creative ? 7.4 : 5.8)
    if (station?.b === B.workbench) inventory('craft', station.i)
    if (station?.b === B.furnace) furnace(station.i)
    if (station?.b === B.crate) openCrate(station.i)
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
function queuePresence(delay = 24000 + Math.random()*6000) {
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
    const {worlds} = await response.json()
    if (member === kgsMember && canPollPresence()) paintPresence(Array.isArray(worlds) ? worlds : null)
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
