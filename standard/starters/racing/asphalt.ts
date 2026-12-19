import type { Palette } from './theme.ts'
import { sheet } from './art.ts'
import { PAD_LENGTH } from './race.ts'

// A repeating stretch of asphalt, in cross sections. Each projected scan
// line is a frame from one of these pages. Only the start grid is unique.
export const SIDE = 576
export const ROWS = 32
export const PERIOD = 16
const TILE = ROWS * PERIOD
const WIDTH = 4608
export const ATLAS_WIDTH = WIDTH * .75

export function roadAtlas(p: Palette) {
  return sheet(ATLAS_WIDTH, TILE * 2, g => {
    g.scale(.75,1)
    const rect = (x: number, y: number, w: number, h: number, c: string) => {
      g.fillStyle = c
      g.fillRect(WIDTH/2 + x, y, w, h)
    }
    const edge = (outer: number, inner: number, colour: string) => {
      rect(inner, 0, outer-inner, TILE*2, colour)
      rect(-outer, 0, outer-inner, TILE*2, colour)
    }
    const poly = (x: number, y: number, w: number, h: number, lean: number, c: string) => {
      g.fillStyle = c
      g.beginPath()
      g.moveTo(WIDTH/2 + x,y)
      g.lineTo(WIDTH/2 + x+w,y+lean)
      g.lineTo(WIDTH/2 + x+w,y+h+lean)
      g.lineTo(WIDTH/2 + x,y+h)
      g.fill()
    }
    rect(-WIDTH/2, 0, WIDTH, TILE*2, p.grass)
    edge(2304,2120,'#e3ce94')
    edge(2120,1980,'#a4cf65')
    edge(860,763,'#234b593e')
    edge(794,773,'#234b5952')
    rect(-SIDE, 0, SIDE*2, TILE*2, p.road)
    edge(720, 692, '#e8cd90')
    edge(692, 623, '#eab283')
    edge(692, 684, '#ffe4ad')
    edge(630, 572, '#952d49')
    edge(622, 572, '#fffcf4')
    edge(579, 572, '#d4cdd1')
    edge(572, 563, '#263953')
    edge(561, 545, '#fffcf4')
    edge(545, 499, '#101f371e')
    edge(545, 533, '#07143922')
    // Colour breaks in the kerbs and verge convey speed at the edge of vision.
    for (let i = 0; i < 8; i++) {
      const y = i*4*ROWS
      for (const sign of [-1,1]) {
        poly(572*sign, y, 50*sign, ROWS*2, -6, p.curb)
        poly(602*sign, y, 20*sign, ROWS*2, -6, '#23344a24')
        poly(630*sign, y, 54*sign, 3, 0, '#94545356')
        poly(720*sign, y, 1360*sign, ROWS*2, 0, '#aaff6c20')
        poly(720*sign, y+ROWS*2, 1360*sign, ROWS*2, 0, '#00242c12')
      }
    }
    for (let y = ROWS; y < TILE*2; y += 8*ROWS) {
      for (const x of [-192,192]) rect(x-6, y, 12, 3.2*ROWS, '#fffdf1')
    }
    // A checkered timing line, with starting slots painted behind it.
    const cells = 24
    const front = TILE + 2*ROWS
    rect(-563, front-3, 1126, ROWS*1.5+6, '#fffcf4')
    for (let i = 0; i < cells; i++) {
      for (let j = 0; j < 3; j++) {
        if ((i+j)%2) rect(-552+i*46, front + j*16, 46, 16, '#17213c')
      }
    }
    for (const [x, d] of [[0, 9], [-334,3.7], [334,4.5]]) {
      const y = front + d*ROWS
      rect(x-143,y,286,5,'#fffdf1')
      rect(x-143,y-34,9,38,'#fffdf1')
      rect(x+134,y-34,9,38,'#fffdf1')
    }
    // The gantry casts a short diagonal shadow between its two feet.
    poly(-786,front-30,1530,70,23,'#0b214e43')
    let seed = 838
    const roll = () => (seed = seed * 16807 % 2147483647) / 2147483647
    // Light tyre wear and aggregate break up the tarmac without flicker.
    for (const x of [-464,-303,-90,90,303,464]) {
      for (let k=0; k<18; k++) {
        const ox = x + (roll()+roll()-1)*62
        rect(ox,0,roll()*15,2*TILE,'rgba(9,12,42,0.038)')
      }
    }
    for (let i = 0; i < 93000; i++) {
      const x = (roll()-.5)*WIDTH, y = roll()*TILE*2
      rect(x,y,roll()*3+1,roll()*1.5+.45,roll()<.5?'#161c3b25':'#ffedd91e')
    }
    // Continue the diagonal striping across the atlas seam.
    for (const sign of [-1,1]) poly(572*sign, TILE*2, 50*sign, ROWS*2, -6, p.curb)
  })
}

export function boostAtlas(colour: string) {
  const height = ROWS * PAD_LENGTH
  return sheet(320, height, g => {
    g.fillStyle = '#0c2348'
    g.fillRect(0,0,320,height)
    g.fillStyle = colour
    g.fillRect(7,3,306,height-6)
    g.fillStyle = '#05296397'
    g.fillRect(19,5,282,height-10)
    for (let i=0; i<3; i++) {
      const y = 12 + i*110
      for (let j=0; j<2; j++) {
        g.fillStyle = j ? '#fff' : colour
        g.beginPath()
        g.moveTo(20, y+47)
        g.lineTo(160, y)
        g.lineTo(300, y+47)
        g.lineTo(300, y+(j?75:99))
        g.lineTo(160, y+(j?28:52))
        g.lineTo(20, y+(j?75:99))
        g.fill()
      }
    }
  })
}

export function roadRow(m: number) {
  if (m > -14 && m <= 2) return TILE + Math.floor((2-m)*ROWS)
  return Math.floor((((2-m) % PERIOD) + PERIOD) % PERIOD * ROWS)
}
