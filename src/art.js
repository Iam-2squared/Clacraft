// Hand-drawn bitmaps for the wordmark and menu. All paths snap to the pixel grid.
const letters = {
  C: ['0111110', '1111111', '1100011', '1100000', '1100000', '1100000', '1100011', '1111111', '0111110'],
  L: ['110000', '110000', '110000', '110000', '110000', '110000', '110000', '111111', '111111'],
  A: ['0111110', '1111111', '1100011', '1100011', '1111111', '1111111', '1100011', '1100011', '1100011'],
  R: ['1111110', '1111111', '1100011', '1100011', '1111110', '1111100', '1101110', '1100111', '1100011'],
  F: ['1111111', '1111111', '1100000', '1100000', '1111110', '1111110', '1100000', '1100000', '1100000'],
  T: [
    '11111111',
    '11111111',
    '00011000',
    '00011000',
    '00011000',
    '00011000',
    '00011000',
    '00011000',
    '00011000'
  ]
}
export function wordmark() {
  const c = document.getElementById('logo').getContext('2d')
  const rect = (x, y, w, h, col) => {
    c.fillStyle = col
    c.fillRect(x, y, w, h)
  }
  const dark = '#232235',
    shade = '#60372b'
  const cells = []
  let start = 19
  for (const [index, char] of [...'CLACRAFT'].entries()) {
    const rows = letters[char]
    const dy = [3, 2, 1, 0, 0, 1, 2, 3][index]
    for (let y = 0; y < 9; y++)
      for (let x = 0; x < rows[y].length; x++)
        if (rows[y][x] === '1') {
          cells.push({
            x: start + x * 2,
            y: 10 + dy + y * 2,
            row: y,
            top: rows[y - 1]?.[x] !== '1',
            bottom: rows[y + 1]?.[x] !== '1',
            left: rows[y][x - 1] !== '1'
          })
        }
    start += 2 * rows[0].length + 3
  }
  for (const [w, offset, height, col] of [
    [2, 0, 7, dark],
    [1, 0, 6, shade],
    [0, 3, 3, '#ad5025'],
    [0, 2, 3, '#ef8427'],
    [0, 0, 3, '#633320']
  ]) {
    for (const { x, y } of cells) rect(x - w, y - w + offset, 2 + w * 2, height + w * 2, col)
  }
  for (const { x, y, row, top, bottom, left } of cells) {
    rect(
      x,
      y,
      2,
      2,
      ['#ffffef', '#fffce6', '#fffbdc', '#fff9cf', '#fff3bb', '#ffeb96', '#ffdf72', '#ffd354', '#ffc239'][row]
    )
    if (top) rect(x, y, 2, 1, '#ffffff')
    if (left) rect(x, y, 1, 2, '#fffde0')
    if (bottom) rect(x, y + 1, 2, 1, '#ffb230')
  }
  const sprout = [
    '       ### ',
    '      #aa# ',
    ' ### #abb# ',
    ' #aa#abb#  ',
    ' #abb#b#   ',
    '  ##bb#    ',
    '    #b#    ',
    '     ##    '
  ]
  const colors = { '#': dark, a: '#aff159', b: '#54ba45' }
  for (const [j, line] of sprout.entries())
    for (let i = 0; i < line.length; i++) {
      if (line[i] !== ' ') rect(26 + i, j + 4, 1, 1, colors[line[i]])
    }
  for (const [x, y, k] of [
    [9, 23, 3],
    [14, 16, 1],
    [159, 11, 3],
    [165, 18, 1],
    [129, 6, 1],
    [42, 37, 1],
    [145, 36, 2]
  ]) {
    rect(x - k, y, 2 * k + 1, 1, '#fff9aa')
    rect(x, y - k, 1, 2 * k + 1, '#fff9aa')
    if (k > 1) {
      rect(x - 1, y - 1, 3, 3, '#fff')
      rect(x, y, 1, 1, '#ffe67c')
    }
  }
}
const shapes = {
  sound: 'M2 8h4l5-5v14l-5-5H2z M14 7v6h2V7z M16 4h2v3h-2z M16 13h2v3h-2z M18 7h2v6h-2z',
  mute: 'M2 8h4l5-5v14l-5-5H2z M13 7h2v2h-2z M15 9h2v2h-2z M17 11h2v2h-2z M13 11h2v2h-2z M17 7h2v2h-2z',
  full: 'M2 2h6v2H4v4H2z M12 2h6v6h-2V4h-4z M2 12h2v4h4v2H2z M16 12h2v6h-6v-2h4z',
  pause: 'M5 3h4v14H5z M12 3h4v14h-4z',
  back: 'M8 3h3v2H8z M6 5h2v2H6z M4 7h2v2H4z M2 9h16v2H2z M4 11h2v2H4z M6 13h2v2H6z M8 15h3v2H8z',
  chat: 'M1 3h18v12H9l-5 4v-4H1z M3 5v8h14V5z M5 8h2v2H5z M9 8h2v2H9z M13 8h2v2h-2z',
  gear: 'M8 1h4v3h2V3h3v3h-1v2h3v4h-3v2h1v3h-3v-1h-2v3H8v-3H6v1H3v-3h1v-2H1V8h3V6H3V3h3v1h2z M8 6v1H7v1H6v4h1v1h1v1h4v-1h1v-1h1V8h-1V7h-1V6z',
  book: 'M1 3h7v1h4V3h7v14h-7v1H8v-1H1z M3 5v10h5v1h1V6H8V5z M11 6v10h1v-1h5V5h-5v1z',
  solo: 'M7 2h6v1h1v7h-1v1H7v-1H6V3h1z M5 12h10v1h2v1h1v4H2v-4h1v-1h2z',
  multi:
    'M4 3h5v1h1v6H9v1H4v-1H3V4h1z M3 12h7v1h2v1h1v4H0v-4h1v-1h2z M12 5h4v1h1v5h-1v1h-4z M14 13h4v1h2v4h-5v-5z',
  pick: 'M3 1h9v2h3v2h2v3h2v8h-2v-4h-2v-2h-2V8h-2v3H9v2H7v2H5v2H3v2H1v-4h2v-2h2v-2h2V9h2V7h2V5H8V3H3z'
}
export function svg(name) {
  return (
    '<svg aria-hidden="true" viewBox="0 0 20 20" fill="currentColor" fill-rule="evenodd" shape-rendering="crispEdges"><path d="' +
    shapes[name] +
    '"/></svg>'
  )
}
export function decorate(root = document) {
  for (const e of root.querySelectorAll('[data-icon]'))
    e.insertAdjacentHTML('afterbegin', svg(e.dataset.icon))
}
