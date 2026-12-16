import { World, clamp } from './world.js'
import { View, suits } from './view.js'
import { icon, makeAtlas, tint } from './tiles.js'
import { wordmark, decorate, svg } from './art.js'
import {
  bar,
  canCraft,
  clean,
  coords,
  flower,
  H,
  key,
  names,
  palette,
  recipes,
  seedOf,
  solid,
  validRoom,
  wet,
  MAX_PLAYERS
} from './rules.js'
import { createPlayer, step, trace, look, blocked, overlaps, snapshotPlayer, hardness } from './player.js'
import { Room, invitation, makeCode } from './network.js'
import { read, write, saveGame, discard } from './storage.js'
import { audio, sound, unlock } from './audio.js'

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
const uid = () => crypto.randomUUID()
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
let caughtLock = false,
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
  $('chat').hidden = true
  $('chatLog').replaceChildren()
  $('notice').classList.remove('show')
  if (location.search) history.replaceState(null, '', location.pathname)
  view.clear()
  if (!view.menu) view.setWorld(homeWorld, true)
  lastRender = 0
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
      (room ? '<button id="share" data-icon="multi">ルームと招待</button>' : '') +
      '<div class="row"><button id="settings" data-icon="gear">設定</button><button id="instructions" data-icon="book">遊び方</button></div>' +
      '<button id="spawn">スタート地点へ戻る</button>' +
      '<button id="leave" class="blue">保存してタイトルへ</button>' +
      '<p class="fine">' +
      (ok ? '自動保存済み' : '端末への保存に失敗') +
      (room ? ' ・ ルーム内の時間は進みます' : '') +
      '</p>',
    resume
  )
  $('resume').onclick = resume
  $('leave').onclick = confirmLeave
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
        ['つるはしを長押し', '掘る・採取'],
        ['＋', '置く・木の実を食べる'],
        ['▲ / ▼', 'ジャンプ・上昇 / 下降'],
        ['飛', '飛行の切り替え'],
        ['バッグ', '持ち物・クラフト']
      ]
    : [
        ['W A S D ・ マウス', '移動・視点'],
        ['Space ・ Shift', 'ジャンプ・ダッシュ'],
        ['左長押し / 右クリック', '掘る / 置く・食べる'],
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
      '<p><strong>探検</strong>　木を採り、木の板と石でつるはしを作ろう。洞窟の奥には星の結晶がある。赤い木の実は体力を回復する。</p>' +
      '<p><strong>クリエイティブ</strong>　全ブロックが使い放題。飛行可能。水を消すときは水を選んで掘ろう。</p>' +
      '<p>遊んでいるワールドは自動保存。マルチでは同じルームコードを知っている人が建築を編集できます。</p>' +
      '<button id="done" class="primary">閉じる</button>',
    back
  )
  $('done').onclick = back
}
function modeButtons(local) {
  return (
    '<div class="modes"><button id="creative">' +
    item(1, 48) +
    '<span>クリエイティブ<small>飛行・資材無制限</small></span></button>' +
    '<button id="explore">' +
    item(32, 48) +
    '<span>探検<small>採掘・クラフト・体力</small></span></button></div>' +
    '<button class="primary" id="create">' +
    (local ? '冒険を始める' : 'ルームを作る') +
    '</button>'
  )
}
function modes(start) {
  let creative = true
  const select = (c) => {
    creative = c
    $('creative').classList.toggle('selected', c)
    $('explore').classList.toggle('selected', !c)
    $('creative').setAttribute('aria-pressed', c)
    $('explore').setAttribute('aria-pressed', !c)
  }
  $('creative').onclick = () => select(true)
  $('explore').onclick = () => select(false)
  select(true)
  $('create').onclick = () => start(creative)
}
function makeWorld(back) {
  const worlds = read('worlds', [])
  const name = worlds.length ? '風の谷 ' + (worlds.length + 1) : '風の谷'
  show(
    'newWorld',
    '新しいワールド',
    '<label class="stack">ワールド名<input id="worldName" maxlength="20" value="' +
      name +
      '"></label>' +
      modeButtons(true) +
      '<p class="fine">このブラウザに自動保存されます。</p>',
    back
  )
  modes((creative) => {
    const id = 'solo-' + uid()
    const w = {
      id,
      creative,
      name: clean($('worldName').value, 20) || name,
      seed: worlds.length ? seedOf(id) : 217
    }
    startGame(w)
    resume()
  })
}
function worldMenu() {
  const list = read('worlds', [])
  if (!list.length) {
    makeWorld(home)
    return
  }
  show(
    'worlds',
    'ひとりで遊ぶ',
    '<div class="saves">' +
      list
        .map(
          (g, i) =>
            '<div class="saveRow"><button data-i="' +
            i +
            '">' +
            item(g.creative ? 1 : 32, 40) +
            '<span>' +
            esc(g.name) +
            '<small>' +
            labelMode(g.creative) +
            ' ・ ' +
            new Date(g.updated).toLocaleDateString('ja-JP') +
            '</small></span></button><button class="erase" data-d="' +
            i +
            '" aria-label="削除">×</button></div>'
        )
        .join('') +
      '</div><button class="primary" id="fresh">＋ 新しいワールド</button>',
    home
  )
  $('fresh').onclick = () => makeWorld(worldMenu)
  for (const b of dlg.querySelectorAll('[data-i]'))
    b.onclick = () => {
      const state = read('save:' + list[b.dataset.i].id)
      if (!state) {
        toast('保存データが見つかりません')
        return
      }
      startGame(state)
      resume()
    }
  for (const b of dlg.querySelectorAll('[data-d]'))
    b.onclick = () => {
      const w = list[b.dataset.d]
      show(
        'confirm',
        'ワールドの削除',
        '<p>「' +
          esc(w.name) +
          '」を削除すると元に戻せません。</p><button id="remove" class="danger">削除する</button>',
        worldMenu
      )
      $('remove').onclick = () => {
        discard('save:' + w.id)
        write(
          'worlds',
          list.filter((v) => v !== w)
        )
        worldMenu()
      }
    }
}
function multiMenu(code = '') {
  const list = read('recent', [])
  const shared = validRoom(code)
  const shades = ['みかん', '若草', '青', '紫', '赤', '金', '水色', '藍']
  const colors = suits
    .map(
      (color, i) =>
        '<button aria-label="服の色 ' +
        shades[i] +
        '" data-suit="' +
        i +
        '" style="--swatch:' +
        color +
        '"></button>'
    )
    .join('')
  show(
    'multiMenu',
    'マルチプレイ',
    '<label class="stack">プレイヤー名<input id="nick" maxlength="14" value="' +
      esc(opts.name) +
      '"></label>' +
      '<div class="colors" aria-label="服の色">' +
      colors +
      '</div>' +
      (shared ? '<p class="meta">招待されたルーム ・ ' + labelMode(code[0] === 'C') + '</p>' : '') +
      '<div class="joinRow"><input id="code" placeholder="ルームコード" aria-label="ルームコード" autocomplete="off" autocapitalize="characters" maxlength="8" value="' +
      esc(code) +
      '"><button id="join" class="blue">参加</button></div>' +
      '<button class="primary" id="host" data-icon="multi">新しいルーム</button>' +
      (list.length
        ? '<div class="fine">最近のルーム</div><div class="saves recent">' +
          list
            .map(
              (g) =>
                '<button data-room="' +
                esc(g.id) +
                '">' +
                esc(g.id) +
                '<small>' +
                labelMode(g.creative) +
                '</small></button>'
            )
            .join('') +
          '</div>'
        : '') +
      '<p class="fine">最大8人 ・ 建築はサーバーに自動保存</p>',
    home
  )
  function updateSkin() {
    for (const el of dlg.querySelectorAll('[data-suit]')) {
      el.setAttribute('aria-pressed', String(+el.dataset.suit === opts.skin))
      el.onclick = () => {
        opts.skin = +el.dataset.suit
        write('options', opts)
        updateSkin()
      }
    }
  }
  updateSkin()
  function nick() {
    opts.name = clean($('nick').value, 14) || opts.name
    write('options', opts)
  }
  $('host').onclick = () => {
    nick()
    show(
      'host',
      'ルームを作成',
      modeButtons(false) + '<p class="fine">作成後に招待リンクをコピーできます。</p>',
      () => multiMenu(code)
    )
    modes((c) => connect(makeCode(c), true))
  }
  $('join').onclick = () => {
    nick()
    connect($('code').value.trim().toUpperCase(), false)
  }
  $('code').onkeydown = (e) => {
    if (e.key === 'Enter') $('join').click()
  }
  for (const b of dlg.querySelectorAll('[data-room]'))
    b.onclick = () => {
      nick()
      connect(b.dataset.room, false)
    }
}
function connect(code, host) {
  if (!validRoom(code)) {
    toast('英字と数字からなる8文字のコードを入力してください')
    return
  }
  joining = true
  const cancel = () => {
    room?.close()
    room = null
    joining = false
    multiMenu(code)
  }
  show(
    'connecting',
    '接続中',
    '<p class="code">' + code + '</p><button id="cancel">キャンセル</button>',
    cancel
  )
  $('cancel').onclick = cancel
  room = new Room(code, opts.name, opts.skin, (m) => {
    if (m.t === 'hello') {
      const reconnect = !!game
      const saved = read('save:' + code, {})
      const state = {
        ...saved,
        peers: m.players.length,
        id: code,
        seed: seedOf(code),
        name: code,
        creative: code[0] === 'C',
        changes: m.changes
      }
      if (reconnect)
        Object.assign(state, {
          player: snapshotPlayer(game.p),
          bag: game.bag,
          belt: game.belt,
          slot: game.slot
        })
      joining = false
      pending.clear()
      view.clear()
      startGame(state)
      for (const p of m.players) view.peer(p.id, p)
      room.tick(game.p, now(), true)
      history.replaceState(null, '', '?room=' + code)
      if (!reconnect) {
        hide()
        if (host) invite(resume)
        else
          tip(
            mobileClass() ? 'ルームに参加しました ・ ' + code : '画面をクリックして視点を操作 ・ T チャット'
          )
      } else {
        if (screen === 'inventory') inventory()
        toast('再接続しました')
      }
    } else if (m.t === 'failed') {
      if (game) save(true)
      home()
      multiMenu(code)
      toast(m.reason, 4500)
    } else if (m.t === 'lost') {
      pending.clear()
      toast('接続が切れました。再接続中…', 14000)
    } else if (m.t === 'join') {
      view.peer(m.id, m)
      chatLine(m.name + ' が参加しました')
    } else if (m.t === 'leave') {
      view.drop(m.id)
    } else if (m.t === 'move') view.move(m.id, m.pos)
    else if (m.t === 'chat') chatLine(m.name + '　' + m.text)
    else if (m.t === 'edit' || m.t === 'deny') {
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
  const code = room.code
  show(
    'invite',
    'ルームと招待',
    '<p class="meta">' +
      labelMode(game.creative) +
      ' ・ <span id="count"></span></p><div class="fine" id="members"></div><div class="code">' +
      code +
      '</div>' +
      '<button id="copy" class="blue">招待リンクをコピー</button><input aria-label="招待リンク" id="url" value="' +
      invitation(code) +
      '" readonly hidden>' +
      '<p class="fine">リンクまたはコードを知っている人が参加・編集できます。</p><button class="primary" id="done">ゲームに戻る</button>',
    back
  )
  roster()
  $('copy').onclick = async () => {
    try {
      await navigator.clipboard.writeText(invitation(code))
      toast('リンクをコピーしました')
    } catch {
      if ($('url')) {
        $('url').hidden = false
        $('url').select()
        toast('リンクを選択してコピーしてください')
      }
    }
  }
  $('done').onclick = resume
}
function startGame(g) {
  hit = null
  controls.next = 0
  controls.single = null
  const w = new World(g.seed)
  for (const [i, b] of g.changes || []) w.edit(i, b)
  const p = createPlayer(w, g.player)
  if (room && !g.player && g.peers) {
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
    name: g.name,
    room: !!room,
    slot: g.slot || 0,
    creative: g.creative,
    seed: g.seed,
    phase: g.phase ?? 0.17
  }
  if (!game.creative) p.flight = false
  view.setWorld(w, false)
  view.terrain.update(p.x, p.z, [45, 73, 107][opts.quality], 45)
  $('hud').hidden = false
  $('labels').hidden = false
  $('invite').hidden = $('chatBtn').hidden = !room
  $('fly').hidden = !game.creative
  $('down').hidden = !p.flight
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
  } else if (b < 32 && !belt.includes(b) && belt.includes(0)) {
    belt[belt.indexOf(0)] = b
  }
  changed = true
}
function inventory(tab = 'bag') {
  if (!game) return
  if (pending.size && !game.creative) {
    toast('建築を保存中です')
    return
  }
  const { bag, belt, slot, creative } = game
  const blocks = creative ? palette : palette.filter((b) => bag[b] > 0)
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
          : '')
      : '<div class="crafts">' +
        recipes
          .map(([id, num, ingredients], i) => {
            const available = canCraft(bag, recipes[i]) && (id < 32 || !bag[id])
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
              ingredients.map(([b, n]) => names[b] + ' ' + (bag[b] || 0) + '/' + n).join('　') +
              '</small></span><strong>' +
              (id >= 32 && bag[id] ? '装備中' : '作る') +
              '</strong></button>'
            )
          })
          .join('') +
        '</div>'
  show(
    'inventory',
    '持ち物',
    (creative
      ? '<p class="meta">クリエイティブ ・ 資材無制限</p>'
      : '<div class="row"><button id="bagTab" class="' +
        (tab === 'bag' ? 'primary' : '') +
        '">バッグ</button><button id="craftTab" class="' +
        (tab === 'craft' ? 'primary' : '') +
        '">クラフト</button></div>') +
      body +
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
  if (!creative) {
    $('craftTab').onclick = () => inventory('craft')
    $('bagTab').onclick = () => inventory('bag')
  }
  for (const b of dlg.querySelectorAll('[data-idx]'))
    b.onclick = () => {
      choose(+b.dataset.idx)
      inventory(tab)
    }
  for (const b of dlg.querySelectorAll('[data-block]'))
    b.onclick = () => {
      equip(+b.dataset.block)
      inventory()
    }
  for (const el of dlg.querySelectorAll('[data-recipe]'))
    el.onclick = () => {
      const [b, n, need] = recipes[el.dataset.recipe]
      if (!canCraft(bag, recipes[el.dataset.recipe]) || (b >= 32 && bag[b])) return
      const scroll = dlg.querySelector('.crafts').scrollTop
      for (const [id, num] of need) give(id, -num)
      give(b, n)
      renderBelt()
      sound('craft')
      save(true)
      inventory('craft')
      dlg.querySelector('.crafts').scrollTop = scroll
      toast(names[b] + (b >= 32 ? ' を装備しました' : ' ×' + n + ' を作成しました'))
    }
}
function apply(i, b, own) {
  const world = game.world,
    old = world.blocks[i]
  if (old === b) return
  world.edit(i, b)
  const [x, y, z] = coords(i)
  view.change(x, y, z, b, tint[old])
  const p = game.p
  if (!own && solid(b) && overlaps(p, x, y, z)) {
    for (let k = 0; k < H && blocked(world, p.x, p.y, p.z); k++) p.y += 0.5
    if (blocked(world, p.x, p.y, p.z)) respawn(false)
  }
  if (own) {
    if (!game.creative) {
      if (!b) {
        give(old, 1)
        toast('+1　' + names[old], 850)
      } else give(b, -1)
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
    room.tick(game.p, now(), true)
    if (room.send({ t: 'edit', i, b, old: game.world.blocks[i] })) pending.set(i, b)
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
function use() {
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
    old = w.get(x, y, z)
  if (y < 1 || solid(old) || b === old || (solid(b) && overlaps(p, x, y, z))) return
  if (flower(b) && !solid(w.get(x, y - 1, z))) return
  if (!game.creative && (game.bag[b] || 0) <= [...pending.values()].filter((v) => v === b).length) return
  swing()
  edit(key(x, y, z), b)
}
function actions(t, dt) {
  const c = controls
  hit = trace(game.world, game.p, game.creative && wet(chosen()), game.creative ? 7.4 : 5.8)
  if (c.single != null && c.single !== hit?.i) {
    c.mine = false
    c.single = null
  }
  if (hit?.i !== c.target) {
    c.target = hit?.i
    c.progress = 0
  }
  if (c.place && t >= c.next) {
    use()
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
  const hour = (Math.floor(game.phase * 1440) + 360) % 1440
  const clock = [Math.floor(hour / 60), hour % 60].map((n) => ('0' + n).slice(-2)).join(':')
  const info =
    (room
      ? room.online
        ? room.code + '  ' + (view.players.size + 1) + '/8'
        : '再接続中'
      : p.flight
        ? '飛行中'
        : labelMode(creative)) +
    '　' +
    clock +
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
      respawn(true)
      toast('スタート地点に戻りました。持ち物はそのままです。', 3500)
      return
    }
    if (input.f || input.s || input.jump || input.sneak || p.vy || oldHP !== p.health) changed = true
    actions(t, dt)
  }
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
  $('solo').onclick = worldMenu
  $('multi').onclick = () => multiMenu()
  $('help').onclick = () => help(home)
  $('config').onclick = () => settings(home)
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
  canvas.oncontextmenu = (e) => e.preventDefault()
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
      el.setPointerCapture(e.pointerId)
      if (kind === 'mine' || kind === 'place') actionStart(kind)
      else controls[kind] = true
    }
    el.onlostpointercapture = () => {
      controls[kind] = false
    }
    el.oncontextmenu = (e) => e.preventDefault()
  }
  $('fly').onclick = fly
  window.addEventListener('blur', () => {
    if (active()) pause()
  })
  window.addEventListener('resize', () => view.resize())
  window.addEventListener('pagehide', () => save(true))
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      save(true)
      if (active()) pause()
    }
  })
  canvas.addEventListener('webglcontextrestored', () => {
    view.resize()
    lastRender = 0
  })
}
async function boot() {
  wordmark()
  decorate()
  updateSound()
  bind()
  try {
    view = new View(canvas, atlas)
    view.quality = opts.quality
    view.scale = 1
    view.resize()
    homeWorld = new World(217)
    view.setWorld(homeWorld, true)
    view.draw(0, 0)
    $('loading').hidden = true
    const code = (new URLSearchParams(location.search).get('room') || '').toUpperCase()
    if (validRoom(code)) multiMenu(code)
    requestAnimationFrame(frame)
  } catch (err) {
    console.error(err)
    $('loading').innerHTML =
      '<span>3Dの初期化に失敗しました</span><p>WebGL 2 対応のブラウザで開いてください。</p><button id="reload">再読み込み</button>'
    $('reload').onclick = () => location.reload()
  }
}
boot()

 
// KGS identity is optional until the production integration is configured.
const kgsButton=document.createElement('button')
kgsButton.textContent='KGSアカウントでログイン'
document.querySelector('#home nav').prepend(kgsButton)
let kgsMember=null
async function kgsRequest(action,body={}){
  const res=await fetch('/api/identity/'+action,{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})
  const data=await res.json()
  if(!res.ok)throw Error(data.error||'認証できませんでした')
  return data
}
function kgsUpdate(member){
  kgsMember=member
  kgsButton.textContent=member?'KGS: '+member.name+'（ログアウト）':'KGSアカウントでログイン'
  if(member)opts.name=clean(member.name,14)||'KGSプレイヤー'
}
kgsButton.onclick=()=>{
  if(kgsMember){
    kgsRequest('logout').then(()=>kgsUpdate(null)).catch(e=>toast(e.message))
    return
  }
  show('kgsLogin','KGSログイン','<form id="kgsForm"><label>期生<select id="kgsCohort"><option value="202511">11期</option><option value="202612">12期</option></select></label><label>出席番号<input id="kgsNumber" inputmode="numeric" required pattern="[0-9]{1,2}"></label><label>本人用PIN<input id="kgsPin" type="password" inputmode="numeric" required pattern="[0-9]{4}" maxlength="4"></label><button class="primary" type="submit">ログイン</button><p id="kgsError" role="status"></p></form>',hide)
  $('kgsForm').onsubmit=async e=>{
    e.preventDefault()
    const form=e.currentTarget,button=form.querySelector('button'),error=$('kgsError')
    button.disabled=true
    const attemptId=btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))).replace(/\\+/g,'-').replace(/\\//g,'_').replace(/=+$/,'')
    const body={cohortCode:$('kgsCohort').value,attendanceNumber:$('kgsNumber').value,accountPin:$('kgsPin').value,attemptId}
    $('kgsPin').value=''
    try {const data=await kgsRequest('login',body);kgsUpdate(data.member);if(form.isConnected)hide()} catch(e){error.textContent=e.message} finally{button.disabled=false}
  }
}
kgsRequest('verify').then(data=>kgsUpdate(data.member)).catch(()=>{})
for(const type of ['gesturestart','gesturechange','gestureend'])document.addEventListener(type,e=>{if(e.cancelable)e.preventDefault()},{passive:false})
document.addEventListener('dblclick',e=>{if(!e.target.closest('input,textarea,select'))e.preventDefault()},{passive:false})
