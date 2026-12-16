import { lobbyProtocol } from '../src/lobby.js'
import { kgsDisplayName } from './kgs-name.js'

export function roomNames(peers, code, now = Date.now()) {
  const accounts = new Map()
  for (const peer of peers) {
    if (peer.readyState !== 1) continue
    const player = peer.deserializeAttachment()
    if (!player?.kgsName || player.protocol !== lobbyProtocol || player.expiresAt <= now ||
        !Number.isFinite(player.expiresAt) || player.code !== code || !/^[a-f0-9]{32}$/.test(player.account || '')) continue
    const name = kgsDisplayName(player.name)
    if (name && !accounts.has(player.account)) accounts.set(player.account, name)
  }
  return [...accounts.values()].sort((a,b)=>a.localeCompare(b,'ja'))
}
