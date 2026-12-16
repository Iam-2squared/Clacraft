import { ONE_PLOTS, oneMaterial, onePlot } from '../src/one-block.js'

export function initializeOneBlock(sql) {
  sql('CREATE TABLE IF NOT EXISTS one_block_plots (slot INTEGER PRIMARY KEY, account TEXT UNIQUE NOT NULL, mined INTEGER NOT NULL DEFAULT 0 CHECK(mined>=0))')
}
const pack = ({slot,mined}) => ({ ...onePlot(slot), mined, b:oneMaterial(mined) })
export function getOrCreatePlot(sql, account) {
  if (!/^[0-9a-f]{32}$/.test(account || '')) return null
  initializeOneBlock(sql)
  const [existing] = sql('SELECT slot,mined FROM one_block_plots WHERE account=?', account)
  if (existing) return { ...pack(existing), fresh:false }
  const [{slot}] = sql('SELECT coalesce(max(slot)+1,0) AS slot FROM one_block_plots')
  if (slot >= ONE_PLOTS) return null
  const [row] = sql('INSERT INTO one_block_plots(slot,account) VALUES (?,?) RETURNING slot,mined', slot, account)
  return { ...pack(row), fresh:true }
}
export function publicOnePlots(sql) {
  return Array.from(sql('SELECT slot,mined FROM one_block_plots ORDER BY slot'), row => {
    const {i,pad,b} = pack(row)
    return {i,pad,b}
  })
}
export function ownedPlot(sql, account) {
  const [row] = sql('SELECT slot,mined FROM one_block_plots WHERE account=?', account)
  return row ? pack(row) : null
}
export function mineOneBlock(sql, account, expected) {
  if (!Number.isSafeInteger(expected) || expected < 0 || !Number.isSafeInteger(expected + 1)) return null
  const [row] = sql('UPDATE one_block_plots SET mined=mined+1 WHERE account=? AND mined=? RETURNING slot,mined', account, expected)
  return row ? {...pack(row),reward:oneMaterial(expected)} : null
}
