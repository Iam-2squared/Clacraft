import { FLAT_WORLD, ONE_WORLD } from './rules.js'

export const lobbyWorlds = Object.freeze([ONE_WORLD, FLAT_WORLD])
// Only clients told that their name appears in the title lobby are listed.
export const lobbyProtocol = 8
