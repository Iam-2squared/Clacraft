// Fold width and kana variants so either いた, イタ, or half-width input works.
function normalize(value) {
  return String(value ?? '').normalize('NFKC').toLowerCase()
    .replace(/[ァ-ヶ]/g,char=>String.fromCharCode(char.charCodeAt(0)-0x60))
}
export function catalogMatches(query, labels) {
  const tokens = normalize(query).trim().split(/[\s、,]+/u).filter(Boolean)
  const source = normalize(labels.join(' '))
  return tokens.every(token=>source.includes(token))
}
