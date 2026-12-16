// Use the saved KGS spelling; remove only control and invisible direction markers.
export function kgsDisplayName(value) {
  if (typeof value !== 'string') return ''
  const safe = value.toWellFormed().replace(/[\p{Cc}\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/gu, '').trim()
  return [...safe].slice(0, 80).join('')
}
