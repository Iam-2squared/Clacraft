import { lobbyProtocol } from './lobby.js'
import { validRoom } from './rules.js'
const position = p => [p.x, p.y, p.z, p.yaw, p.pitch].map(v => Math.round(v * 1000) * 0.001)
export function makeCode(creative) {
  const alpha = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  return (
    (creative ? 'C' : 'S') +
    Array.from(crypto.getRandomValues(new Uint8Array(7)), (n) => alpha[n & 31]).join('')
  )
}
export function invitation(code) {
  return location.origin + '/?room=' + code
}
export class Room {
  constructor(code, skin, dispatch) {
    if (!validRoom(code)) throw Error('Invalid room')
    this.code = code
    this.dispatch = dispatch
    const url = new URL('/api/room', location.href)
    url.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:'
    url.search = new URLSearchParams({ room: code, skin, display: 'kgs', rev: String(lobbyProtocol), actionPos: '1' })
    this.url = url
    this.attempts = 0
    this.timeShift = 0
    this.id = null
    this.connect()
  }
  connect() {
    this.online = false
    this.actionPos = false
    this.peers = new Set()
    this.player = null
    this.lastPos = ''
    this.lastTick = -Infinity
    const socket = (this.socket = new WebSocket(this.url))
    const timer = setTimeout(() => {
      if (!this.online) socket.close()
    }, 20000)
    socket.onmessage = (e) => {
      if (this.stopped || socket !== this.socket) return
      const m = JSON.parse(e.data)
      if (m.t === 'hello') {
        clearTimeout(timer)
        this.id = m.id
        this.online = true
        this.attempts = 0
        this.timeShift = m.time - Date.now()
        this.epoch = m.epoch || m.time
        this.lastPing = Date.now()
        this.visitUntil=m.visitUntil||0
        this.actionPos = m.actionPos === true
        this.peers = new Set(m.players.map(peer => peer.id))
      } else if (m.t === 'join') {
        const wasAlone = !this.peers.size
        this.peers.add(m.id)
        if (this.actionPos && wasAlone) {
          // Publish immediately, even when a background tab has no animation frames.
          this.lastPos = ''
          this.lastTick = -Infinity
          if (this.player) this.tick(this.player, performance.now() / 1000, true)
        }
      } else if (m.t === 'leave') {
        this.peers.delete(m.id)
      }
      this.dispatch(m)
    }
    socket.onclose = (e) => {
      clearTimeout(timer)
      if (this.stopped || socket !== this.socket) return
      this.online = false
      if (e.code === 4001 || e.code === 4002 || e.code === 4004 || e.code === 4005 || e.code===4013 || this.attempts >= 4 || !this.id) {
        this.dispatch({
          t: 'failed',
          code: e.code,
          reason:
            e.code === 4001
              ? 'ルームは満員です。'
              : e.code === 4002
                ? '接続情報を確認してください。'
                : e.code === 4013 ? '本日の保存上限です。日本時間の午前9時以降にもう一度お試しください。'
              : e.code === 4005 ? 'このページを再読み込みして参加してください。' : e.code === 4004 ? 'ログインの期限が切れました。' : 'ワールドに接続できませんでした。ページを再読み込みしてから、もう一度お試しください。'
        })
        return
      }
      this.dispatch({ t: 'lost' })
      this.retry = setTimeout(() => this.connect(), 1000 * 2 ** this.attempts++)
    }
  }
  send(m) {
    if (!this.online || this.socket.readyState !== WebSocket.OPEN || this.socket.bufferedAmount > 65536)
      return false
    this.socket.send(JSON.stringify(m))
    this.lastPing=Date.now()
    return true
  }
  action(p, now, message) {
    // Retain the separate move for servers deployed before actionPos.
    if (!this.actionPos) {
      this.tick(p, now, true)
      return this.send(message)
    }
    this.player = p
    const pos = position(p)
    const key = pos.join('/')
    if (key === this.lastPos) return this.send(message)
    if (!this.send({ ...message, pos })) return false
    this.lastPos = key
    this.lastTick = now
    return true
  }
  tick(p, now, force = false) {
    if (!this.online) return
    this.player = p
    if(this.visitUntil&&Date.now()+this.timeShift>=this.visitUntil+1000){
      this.visitUntil=0
      this.socket.close(4012,'resume live')
      return
    }
    if (Date.now() - this.lastPing > 60000) {
      this.send({ t: 'ping' })
      this.lastPing = Date.now()
    }
    if (this.actionPos && !this.peers.size) return
    if (!force && now - this.lastTick < 0.14) return
    const pos = position(p)
    const key = pos.join('/')
    if (key !== this.lastPos && this.send({ t: 'move', pos })) {
      this.lastPos = key
      this.lastTick = now
    }
  }
  close() {
    this.stopped = true
    this.online = false
    clearTimeout(this.retry)
    this.socket.close()
  }
}
