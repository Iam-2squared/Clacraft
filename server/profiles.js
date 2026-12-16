export function initProfiles(sql) {
  sql('CREATE TABLE IF NOT EXISTS player_profiles (account TEXT PRIMARY KEY, name TEXT NOT NULL, name_key TEXT NOT NULL UNIQUE)')
}
export function profile(sql, account) {
  return Array.from(sql('SELECT name FROM player_profiles WHERE account=?', account))[0]?.name ?? null
}
export function normalizeName(value) {
  if (typeof value !== 'string' || value.length > 56) return null
  const name = value.normalize('NFKC').trim().replace(/ +/g, ' ')
  if (!/^[\p{L}\p{N}][\p{L}\p{N}\p{M} _.'’・ー-]*$/u.test(name) || [...name].length > 14) return null
  if (/^(?:KGSプレイヤー(?: |$)|管理者$|運営$|admin$|moderator$)/iu.test(name)) return null
  return name
}
export function saveProfile(sql, account, name) {
  const key = name.toLowerCase()
  const existing = Array.from(sql('SELECT account FROM player_profiles WHERE name_key=?', key))[0]
  if (existing && existing.account !== account) return false
  sql('INSERT INTO player_profiles (account,name,name_key) VALUES (?,?,?) ON CONFLICT(account) DO UPDATE SET name=excluded.name,name_key=excluded.name_key', account,name,key)
  return true
}
