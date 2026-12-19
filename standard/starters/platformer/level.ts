// The entire route, from left to right. Heights are measured down from the sky.
// A plain gap is a jump. Long gaps marked "dash" need a jump and a dash.
// "wind" creates a string of feathers that catches one dash from the bank.
type Kind = 'start' | 'rock' | 'dash' | 'wind' | 'lamp' | 'thorns' | 'mask' | 'gate'
type Span = [gap: number, width: number, top: number, kind?: Kind]

const route: Span[] = [
  // Learn the jump under the red maple.
  [0, 705, 516, 'start'],
  [144, 285, 449],
  [137, 338, 386],
  [161, 392, 472],
  [148, 584, 506, 'lamp'],

  // The first dash has a long, clear landing.
  [312, 530, 522, 'dash'],
  [155, 330, 454],
  [166, 620, 442, 'lamp'],

  // Jump the red thorns or dash straight through.
  [130, 824, 486, 'thorns'],
  [148, 304, 411],
  [322, 585, 492, 'lamp'],

  // A safe introduction to the wind and a climb back up.
  [850, 516, 507, 'wind'],
  [132, 352, 427],
  [140, 316, 361],
  [305, 590, 434, 'lamp'],

  // Masks can be dashed through for an extra flame.
  [148, 864, 496, 'mask'],
  [134, 345, 414],
  [149, 552, 460, 'lamp'],

  // Sunset ridge.
  [150, 339, 388],
  [318, 550, 455, 'dash'],
  [156, 787, 506, 'thorns'],
  [152, 816, 475, 'mask'],
  [131, 571, 410, 'lamp'],

  // Float through the lantern festival.
  [1530, 530, 514, 'wind'],
  [140, 282, 449],
  [144, 295, 371],
  [317, 603, 485, 'lamp'],

  // The last crossing.
  [151, 797, 448, 'mask'],
  [144, 326, 383],
  [156, 726, 432, 'thorns'],
  [308, 1110, 485, 'gate'],
]

export interface Bank {
  id: number
  left: number
  right: number
  y: number
  kind: Kind
  gap: number
  middle: number
}
export interface Point { x: number, y: number }
export interface Wind { start: number, end: number, fromY: number, toY: number }
export interface Hazard extends Point { kind: 'thorns' | 'mask' }

export const banks: Bank[] = []
export const flames: Point[] = []
export const winds: Wind[] = []
export const hazards: Hazard[] = []
export const lamps: Point[] = []

let edge = -200
for (const [gap, width, y, kind = 'rock'] of route) {
  const left = edge + gap
  const right = left + width
  const middle = left + width / 2
  const prev = banks.at(-1)
  banks.push({ id: banks.length, left, right, y, kind, gap, middle })

  if (kind === 'start') lamps.push({ x: 224, y })
  if (kind === 'lamp') lamps.push({ x: left + 227, y })
  if (kind === 'mask' || kind === 'thorns') {
    hazards.push({ x: middle, y, kind })
    // The safe high line is a reward in its own right.
    flames.push({ x: middle - 73, y: y - 150 }, { x: middle, y: y - 188 }, { x: middle + 73, y: y - 150 })
  }
  if (prev && kind === 'wind') {
    winds.push({ start: edge, end: left, fromY: prev.y, toY: y })
  } else if (prev && gap > 250) {
    for (let i = 0; i < 4; i++) flames.push({ x: edge + 25 + i * 87, y: prev.y - (i === 0 || i === 3 ? 147 : 181) })
  } else if (prev) {
    const x = edge + gap * 0.39
    flames.push({ x: x - 76, y: prev.y - 143 }, { x, y: prev.y - 187 }, { x: x + 76, y: prev.y - 152 })
  }
  edge = right
}

export const gate = { x: banks.at(-1)!.left + 467, y: banks.at(-1)!.y }

export function windY(w: Wind, x: number) {
  const t = Math.max(0, Math.min(1, (x - w.start) / (w.end - w.start)))
  return w.fromY + (w.toY - w.fromY) * t - Math.sin(Math.PI * t) * 157
}
