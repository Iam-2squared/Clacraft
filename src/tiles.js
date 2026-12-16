import { paintItem } from './item-art.js'
import { hash } from './world.js'
import { blocks, blockData } from './block-catalog.js'
import { B, flower, tool } from './rules.js'
export const tint = [
  '',
  '#81c941',
  '#ac7146',
  '#99a2ac',
  '#926039',
  '#6ab73c',
  '#efd797',
  '#41c7dc',
  '#dfa161',
  '#bd5541',
  '#beeaff',
  '#ffd65b',
  '#d47b45',
  '#45fff4',
  '#f2fcff',
  '#22885a',
  '#d45836',
  '#ffedc5',
  '#88909a',
  '#ffc249',
  '#434154',
  '#ff4932',
  '#fdd16a',
  '#fffde2',
  '#fb5363',
  '#77c63b',
  '#d8a45d',
  '#4166a0',
  '#799060',
  '#a9f1ff',
  '#f495b2',
  '#80e3f7',
  '#adbcd1',
  '#55fcee',
  '#af7445', '#75747c', '#e5c689', '#bf7255', '#d18a54', '#515766', '#aa6e44', '#383842',
]
for(const row of blocks)tint[row[0]]=row[4]
tint[B.chest] = '#bc773a'
export const ATLAS_ROWS = 32
const grassSide = 120, logEnd = 121, benchTop = 122, furnaceTop = 123
const chestTop = 116
const decorativeTiles = [grassSide, logEnd, benchTop, furnaceTop, chestTop]
const textureSeed = { [grassSide]:47, [logEnd]:48, [benchTop]:42, [furnaceTop]:43 }
export const tileFor = (b, face) =>
  b === B.grass ? (face === 2 ? B.grass : face === 3 ? B.soil : grassSide) :
  b === B.log && (face === 2 || face === 3) ? logEnd :
  b === B.workbench && face === 2 ? benchTop :
  b === B.furnace && (face === 2 || face === 3) ? furnaceTop :
  b === B.chest && (face === 2 || face === 3) ? chestTop :
  blockData[b]?.[5] === 'shape' ? B.board : b
const colors = {}
function shade(hex, f) {
  const k = hex + Math.round(f * 32)
  if (!colors[k]) {
    const n = parseInt(hex.slice(1), 16)
    colors[k] = 'rgb(' + [n >> 16, (n >> 8) & 255, n & 255].map((c) => Math.round(c * f)).join(',') + ')'
  }
  return colors[k]
}
export function makeAtlas() {
  const canvas = document.createElement('canvas')
  canvas.width = 128
  canvas.height = ATLAS_ROWS * 16
  const c = canvas.getContext('2d')
  c.imageSmoothingEnabled = false
  for (const b of Object.keys(tint).map(Number).filter(Boolean).concat(decorativeTiles)) {
    const u = (b % 8) * 16,
      v = Math.floor(b / 8) * 16
    const px = (x, y, col, w = 1, h = 1) => {
      c.fillStyle = col
      c.fillRect(u + x, v + y, w, h)
    }
    const r = (x, y, k = 0) => hash(x, y, 17 * (textureSeed[b] ?? b) + k)
    const motif = blockData[b]?.[5]
    const line = (x, y, x2, y2, col) => {
      const steps = Math.max(Math.abs(x2 - x), Math.abs(y2 - y), 1)
      for (let i = 0; i <= steps; i++)
        px(Math.round(x + ((x2 - x) * i) / steps), Math.round(y + ((y2 - y) * i) / steps), col)
    }
    if(paintItem(motif,tint[b],px,shade))continue
    if (motif === 'seed') {
      for(const [x,y] of [[5,5],[9,4],[11,8],[5,10],[8,10],[10,12],[4,8]]) {
        px(x,y,shade(tint[b],0.72),3,2)
        px(x,y,tint[b],2,1)
      }
      continue
    }
    if (motif === 'produce') {
      if(b===B.wheat) {
        for(const [x,y] of [[4,4],[8,2],[11,5]]){
          line(7,14,x,y+2,'#8f723d')
          for(let j=0;j<4;j++) px(x+(j%2?0:-1),y+j,tint[b],2,1)
        }
        px(5,11,'#be8350',6,2)
      } else if(b===B.bread) {
        for(let y=3;y<14;y++)for(let x=2;x<14;x++){
          const n=((x-7.5)/6)**2+((y-8.5)/5.2)**2
          if(n<=1)px(x,y,shade(tint[b],n>0.72?0.70:y<8?1.13:0.97))
        }
        for(const x of [4,7,10])line(x,6,x+1,9,'#fff2be')
      } else {
        for(let y=6;y<14;y++)for(let x=2;x<14;x++){
          const n=((x-7.5)/5)**2+((y-9)/4)**2
          if(n<=1)px(x,y,shade(tint[b],n>0.70?0.74:x<7?1.15:0.97))
        }
        line(8,6,5,3,'#488a50');line(8,6,10,2,'#74ac58');px(6,13,'#dd785b',2,1)
        if(b===B.roastRadish){line(7,8,5,10,'#9a412b');line(10,8,8,10,'#9a412b')}
      }
      continue
    }
    if (motif === 'crop') {
      const ripe=b===B.wheatCrop || b===B.radishCrop
      const wheat=b===B.wheatCrop || b===B.wheatShoot
      for(const [x,y] of [[4,ripe?4:9],[8,ripe?2:8],[11,ripe?6:10]]) {
        line(8,15,x,y,'#557844');line(7,15,x+1,y+1,'#83b749')
        if(ripe && wheat)for(let j=0;j<5;j++) px(x-(j%2),y+j,j%2===0?'#ebc65b':'#ad8744',2,1)
        if(!wheat){
          px(x-1,y,'#6cb24b',3,2);px(x,y-1,'#9fca62',2,2)
          if(ripe)px(x-1,13,'#d94d70',3,2)
        }
      }
      if(ripe && !wheat){px(6,13,'#f3749a',4,2);px(7,15,'#fed8cb',2,1)}
      continue
    }
    if (flower(b)) {
      for (let a = 0; a < (b === 25 ? 9 : b === 22 ? 6 : 3); a++) {
        const x = 3 + Math.floor(r(a, 3) * 10),
          y = 3 + Math.floor(r(a, 5) * 7)
        const g = ['#407d2e', '#519e30', '#96cb35', '#aedc42'][a % 4]
        line(8, 15, x, y, g)
        line(7, 15, x - 1, y + 2, g)
        if (b === 22) px(x - 1, y - 1, '#ffd65a', 2, 4)
        if (b === 24) {
          px(x - 2, y, '#34793d', 5, 4)
          px(x, y - 1, '#f13549', 2, 3)
          px(x, y - 1, '#ffae75')
        }
        if (b === 21 || b === 23) {
          px(x - 2, y - 1, tint[b], 5, 3)
          px(x - 1, y - 2, tint[b], 3, 5)
          px(x - 1, y, '#ffba16', 2, 1)
        }
      }
      continue
    }
    if (tool(b)) {
      line(2, 14, 11, 5, '#4e301b')
      line(2, 13, 10, 5, '#e79949')
      for (let i = 0; i < 10; i++) {
        const d = Math.max(0, i - 4)
        px(4 + i, 1 + Math.floor((d * d) / 6), '#333b52', 2, 4)
        px(4 + i, 1 + Math.floor((d * d) / 6), tint[b], 2, 2)
      }
      continue
    }
    if (b === B.charcoal) {
      for (let y = 2; y < 14; y++) for (let x = 2; x < 14; x++) {
        const d = Math.abs(x - 7.5) + 0.9 * Math.abs(y - 7.5)
        if (d < 8 && r(x, y, 17) > (d > 6 ? 0.35 : 0.02))
          px(x, y, shade(tint[b], 0.64 + 0.64 * r(x >> 1, y >> 1)))
      }
      continue
    }
    for (let y = 0; y < 16; y++)
      for (let x = 0; x < 16; x++) {
        const q = r(x, y),
          m = r(x >> 1, y >> 1, 4)
        let col = tint[b] || tint[2],
          f = 0.92 + q * 0.1 + (m - 0.4) * 0.14
        if (b === 1 || b === grassSide) {
          const edge = 3 + Math.floor(r(x >> 1, 5) * 3)
          if (b === 1 || y <= edge) {
            col = tint[1]
            f = 0.93 + q * 0.09 + (m - 0.38) * 0.13 + (q < 0.09 ? -0.13 : 0)
          } else if (y === edge + 1) f = 0.69
        }
        if (b === 2 || b === 6 || b === 26) {
          if (q < 0.065) f -= 0.17
          if (q > 0.946) f += 0.12
        }
        if (b === 4) f = 0.84 + 0.24 * r(x, 5, 62) + (q - 0.5) * 0.09 + (x % 4 === 1 ? -0.17 : 0)
        if (b === logEnd) {
          const d = Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5))
          col = d >= 7 ? tint[4] : tint[8]
          f *= Math.floor(d) % 3 === 0 ? 0.79 : 1
        }
        if ([5, 15, 19, 30].includes(b))
          f = 0.8 + m * 0.27 + q * 0.12 + (q < 0.09 ? -0.27 : q > 0.9 ? 0.17 : 0)
        if (b === 8) f *= y % 4 === 3 || (x + 8 * (y >> 2)) % 16 === 0 ? 0.68 : y % 4 === 0 ? 1.13 : 1
        if (b === 3 || b === 12 || b === 13 || b === 20) {
          if (b !== 20) col = tint[3]
          f = 0.94 + 0.08 * q + 0.12 * (m - 0.5) + (r(x >> 2, y >> 2) - 0.5) * 0.13
          if ((b === 12 || b === 13) && r(x >> 1, y >> 1, 48) > 0.74) {
            col = tint[b]
            f *= y % 2 ? 0.74 : 1.14
          }
        }
        if (b === 9 || b === 18 || b === 28) {
          const h = b === 9 ? 4 : 8,
            dx = (x + 4 * Math.floor(y / h)) % 8
          f *=
            y % h === h - 1 || dx === 0
              ? 0.65
              : y % h === 0
                ? 1.15
                : 0.91 + 0.14 * r(Math.floor((x + 4 * Math.floor(y / h)) / 8), y >> 2, 16)
          if (b === 28 && m > 0.6) col = tint[5]
        }
        if (b === 16 || b === 27)
          f *= y % 4 === 3 ? 0.63 : y % 4 === 0 ? 1.11 : (x + 2 * (y >> 2)) % 4 === 0 ? 0.82 : 1
        if (b === 10) {
          if (x * y !== 0 && x < 15 && y < 15 && ![7, 8, 14].includes(x + y)) continue
          col = x * y === 0 ? '#8cbbcb' : '#e6ffff'
        }
        if (b === 11)
          col =
            Math.min(x, 15 - x, y, 15 - y) <= 1
              ? '#9f5420'
              : x === 3 || x === 12 || y === 3 || y === 12
                ? '#ff9b2e'
                : '#fff983'
        if (b === chestTop) {
          const rim = Math.min(x,y,15-x,15-y)
          col = rim < 1 ? '#683817' : rim === 1 ? '#dc9953' : '#b8773e'
          if (rim > 1 && (x % 5 === 0 || y % 6 === 1)) f *= .84
        }
        if (b === B.chest) {
          col = y <= 3 ? '#ba7636' : '#a65e2d'
          f *= x === 0 || x === 15 || y === 0 || y === 15 ? 0.6 : y === 1 || x === 1 ? 1.25 : 1
          if (y === 5) col = '#59321b'
          if (y > 5 && y % 4 === 1) f *= 0.83
          if (x >= 6 && x <= 9 && y >= 4 && y <= 9) {
            col = x === 6 || y === 4 ? '#f5cf74' : y === 9 || x === 9 ? '#764714' : '#d8a13d'
            if (x === 7 && y >= 7) col = '#59321b'
          }
        }
        if (b === B.workbench || b === B.crate) {
          const frame = x < 2 || x > 13 || y < 2 || y > 13
          col = frame ? '#a0663c' : '#c88e52'
          if (!frame && y % 4 === 0) col = '#68452c'
          if (b === B.workbench && y > 3 && y < 12) {
            if (x === 4 || (x >= 3 && x <= 6 && y === 5)) col = '#ddd5bd'
            if (x === 11 && y > 5) col = '#593c2d'
            if (y === 5 && x >= 9 && x <= 13) col = '#afb6ba'
          }
          if (b === B.crate && (x === y || x === 15 - y)) col = '#965731'
        }
        if (b === benchTop) {
          col = (x < 2 || x > 13 || y < 2 || y > 13) ? '#623d27' : '#c28c55'
          if ([5, 10].includes(x) || [5, 10].includes(y)) col = '#886043'
        }
        if (b === B.furnace || b === furnaceTop) {
          const border = x < 2 || x > 13 || y < 2 || y > 13
          col = border ? '#8f8e97' : '#6c6b75'
          if (b === B.furnace && x > 3 && x < 12 && y > 5 && y < 13) {
            col = y === 12 ? '#985d3a' : '#302831'
            if (y >= 10 && x >= 5 && x <= 10) col = y === 11 ? '#c56b3c' : '#a34c32'
          }
          if (b === furnaceTop && x >= 4 && x < 12 && y >= 4 && y < 12) col = '#605e69'
        }
        if (b === B.sandstone) f *= y === 3 || y === 10 ? 0.84 : y === 4 || y === 11 ? 1.08 : 1
        if (b === B.terracotta) f *= y === 0 || x === 0 ? 1.11 : y === 15 || x === 15 ? 0.74 : 1
        if (b === B.copperTile || b === B.basalt) {
          const e = Math.min(x, y, 15 - x, 15 - y)
          f *= e === 0 ? 0.67 : e === 1 ? 1.13 : 1
          if (b === B.copperTile && [2, 13].includes(x) && [2, 13].includes(y)) col = '#a05d43'
          if (b === B.basalt && (15 - x + y) % 7 === 0) f *= 0.9
        }
        if (b === 7 || b === 31) f = 0.93 + 0.1 * r(x >> 2, y)
        const edge = Math.min(x,y,15-x,15-y)
        const d = Math.abs(x-7.5) + Math.abs(y-7.5)
        if(motif==='bed'){
          if(y<5)col=x<2||x>13||y===0?'#745037':y===4?'#bbbace':'#fff7e6'
          else if(edge===0||y===14)col='#643a2a'
          else if(y===6||y===12||x===2||x===13)f*=1.26
          else if((x+y)%4===0)f*=.85
        }
        if(motif==='trough'){
          if(edge<2)col=edge?'#8d4e22':'#61311c'
          else if(y<7)col=q>.5?'#f1ce5f':'#a5b94a'
          else if(y%4===3||x===3||x===12)col='#92512a'
          else if(x===7||x===8)col='#ffe9b2'
        }
        if(motif==='bale'){
          if(y===3||y===12)col='#984130'
          else f*=.75+.42*r(x,y>>2)
        }
        if(motif==='ore'){
          if(r(x>>1,y>>1,98)<.76)col='#6c7884'
          else f*=y%2===0?1.15:.84
        }
        if(motif==='felt')f*=(x+y)%4===0?.85:q<.45?1.11:.96
        if(motif==='stained'){
          if(edge===0)f*=.67
          else if([6,7,20,21].includes(x+y))f*=1.35
          else if((x+y)%3!==0)continue
          else f*=1.04
        }
        if(motif==='glaze'){
          if(edge===0)f*=.71
          else if(edge===1)f*=1.22
          if(Math.round(d)===6||d<=2)col='#fff1bd'
        }
        if(motif==='vault'){
          if(edge===0)f*=.53
          else if(edge===1)f*=1.23
          else if(d<=3||Math.floor(d)===5)f*=.76
          else if((x+y)%8<2)f*=1.15
        }
        if(motif==='beacon'){
          if(edge===0 || edge===2&&d>9)col='#4c3542'
          else if(edge===1)col='#d78a44'
          else if(d<=2)col='#fff7d4'
          else f*=d<6?1.27:.9
        }
        if (motif === 'brick' || motif === 'moss') {
          const row = y % 5, off = (x + 5 * Math.floor(y/5)) % 8
          f *= row === 4 || !off ? 0.62 : row === 0 ? 1.13 : 1 + 0.15 * (m - 0.5)
          if (motif === 'moss' && row < 4 && r(x>>1,y>>1,9) > 0.61)
            col = y < 6 ? '#86a65c' : '#688951'
        }
        if (motif === 'slate') f *= (y + (x>>2))%4===0 ? 0.72 : y%5===0 ? 1.12 : 0.97
        if (motif === 'carved') f *= (edge === 1 || d === 5 || d === 6) ? 0.72 : edge===2 || d===7 ? 1.16 : 1
        if (motif === 'tile') {
          const e = Math.min(x%8,y%8,7-x%8,7-y%8)
          f *= e===0 ? 0.68 : x%8===1 || y%8===1 ? 1.17 : 1
          if (e>1 && (x+y)%7===0) f *= 1.08
        }
        if (motif === 'metal' || motif === 'patina') {
          if (edge===0) f *= 0.65
          if (x===1 || y===1) f *= 1.19
          if (motif === 'patina' && r(x>>2,y>>2,31)<0.27) col='#92805c'
          if (b === B.riveted && (x%10===2 || x%10===3) && (y%10===2 || y%10===3))
            col = x%10===2 && y%10===2 ? '#f3c89b' : '#624136'
          else if (edge>1 && (x+2*y)%11===1) f *= 1.06
        }
        if (motif === 'gold' || motif === 'inlay') {
          if (edge===2 || d===4 || ((x+y)%7===0 && d>=4 && d<=7))
            col = motif === 'gold' ? '#e9ba51' : (x%2 ? '#8de3d6' : '#bba9da')
          if (edge===0 || d===5) f *= 0.72
        }
        if (motif === 'rings') {
          const r2 = Math.hypot(x-7.5,y-7.5)+0.8*(m-0.5)
          f *= edge===0 || Math.floor(r2)%3===2 ? 0.68 : 1.1
        }
        if (motif === 'wood' || motif === 'frame' || motif === 'parquet') {
          const step = motif === 'parquet' && ((x>>3)+(y>>3))%2 ? x : y
          f *= step%4===3 ? 0.71 : step%4===0 ? 1.12 : 0.91+0.14*q
          if (motif === 'frame' && (edge===0 || edge===2)) col='#65472f'
          if (motif === 'parquet') col=(x>>3)===(y>>3) ? '#c68e58' : '#916948'
        }
        if (motif === 'woven') {
          const vert = ((x>>2)+(y>>2))%2===1
          f *= (vert ? x : y)%4===3 ? 0.67 : (vert ? x : y)%4===0 ? 1.16 : 1
        }
        if (motif === 'hedge') {
          f *= m*0.44+0.73
          if (q>0.89 && b===B.roseHedge) col='#f5b4bc'
          else if (q>0.93) f *= 1.15
        }
        if (motif === 'glass' || motif === 'lattice') {
          const bars = motif === 'lattice' && (x%7===0 || y%7===0)
          const flecks = x+y===8 || x+y===23 || (b===B.smokeGlass && x===3 && y<12)
          if (edge===0 || bars) f *= b===B.latticeGlass ? 0.70 : 0.85
          else if (flecks || (q>0.97 && edge<5)) f *= 1.22
          else if (b === B.smokeGlass && q > 0.40)
            col='rgba(116,118,146,0.47)'
          else if ((b===B.aquaGlass || b===B.amberGlass) && q>0.7)
            col = b===B.aquaGlass ? 'rgba(101,211,221,0.53)' : 'rgba(229,167,71,0.53)'
          else continue
        }
        if (motif === 'lamp' || motif === 'lantern') {
          if (edge===0 || (motif==='lantern' && (x===3 || x===12))) col='#764930'
          else if (edge===1 || (motif==='lamp' && (x%4===0 || y%4===0))) col=motif==='lamp' ? '#55b5a6' : '#bb6f37'
          else col=motif==='lamp' ? '#b3ffe8' : '#fff1b9'
        }
        if (motif === 'glassRock') f *= (x-y+16)%7===0 ? 1.26 : m<0.32 ? 0.68 : 0.91
        if (motif === 'mosaic') {
          const a = x%8, b = y%8, diag = Math.abs(a-3.5)+Math.abs(b-3.5)
          if (a===0 || b===0 || diag<2) col='#e5cfaa'
          else f *= diag===3 ? 0.63 : 0.98+0.2*m
        }
        if (motif === 'fleck') f *= q>0.84 ? 1.19 : q<0.13 ? 0.70 : 1
        if (motif === 'farm') f *= x%4===0 ? 0.58 : x%4===1 ? 1.16 : 0.86+0.15*m
        if (motif === 'rib') f *= x%4===0 || y===0 || y===15 ? 0.67 : x%4===1 ? 1.14 : 0.99
        px(x, y, col.startsWith('rgba(') ? col : shade(col, f))
      }
  }
  return canvas
}
export function icon(atlas, b, size = 48) {
  const cv = document.createElement('canvas')
  cv.width = cv.height = size
  const c = cv.getContext('2d')
  c.imageSmoothingEnabled = false
  const side = (t, mat, dark) => {
    c.save()
    c.scale(size / 40, size / 40)
    c.transform(...mat)
    c.drawImage(atlas, (t % 8) * 16, (t >> 3) * 16, 16, 16, 0, 0, 16, 16)
    if (dark) {
      c.globalCompositeOperation = 'source-atop'
      c.fillStyle = 'rgba(19,16,38,' + dark + ')'
      c.fillRect(0, 0, 16, 16)
    }
    c.restore()
  }
  const box = (x0,y0,z0,x1,y1,z1) => {
    const p = (x,z) => [20 + 18*(x-z),1.5+8.64*(x+z)+19.52*(1-y1)]
    const w=x1-x0, d=z1-z0, h=y1-y0
    side(tileFor(b,2),[1.125*w,0.54*w,-1.125*d,0.54*d,...p(x0,z0)],0)
    side(tileFor(b,0),[1.125*w,0.54*w,0,1.22*h,...p(x0,z1)],0.11)
    side(tileFor(b,1),[1.125*d,-0.54*d,0,1.22*h,...p(x1,z1)],0.32)
  }
  if (flower(b) || tool(b) || b === B.charcoal || blockData[b]?.[6] === 'item') side(b,[2.3,0,0,2.3,2,2],0)
  else if (b === B.slab || blockData[b]?.[5]==='bed') box(0,0,0,1,0.5,1)
  else if (b >= B.stair && b <= B.stairSouth) {
    box(0,0,0,1,0.5,1)
    box(0.5,0.5,0,1,1,1)
  } else if (b === B.fence) {
    box(0.43,0.2,0,0.57,0.35,0.45)
    box(0.43,0.6,0,0.57,0.75,0.45)
    box(0.36,0,0.36,0.64,1,0.64)
    box(0.44,0.2,0.63,0.56,0.35,1)
    box(0.44,0.6,0.63,0.56,0.75,1)
  } else box(0,0,0,1,1,1)
  return cv.toDataURL()
}
