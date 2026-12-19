// Clockwise map in survey coordinates. The line lies at point zero.
// Positive x on the road is the driver's right. One unit of lane offset
// spans the distance from the centre to a kerb.
export const LENGTH = 1560
export const HALF = 5.7
export const GRID = -9
export const WRAP = (m: number) => ((m % LENGTH) + LENGTH) % LENGTH
export const clamp = (x: number, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, x))

const points = [
  [191, 332], [96, 332], [24, 280], [39, 187], [111, 160],
  [170, 170], [220, 136], [252, 53], [341, 24], [443, 74],
  [545, 45], [615, 100], [591, 184], [506, 225], [454, 321],
  [365, 351], [273, 335]
]

// [metres past the line, lane]. Leave room to choose a line on approach.
export const pads = [
  [92, 0], [300, 0.52], [515, -0.5], [740, 0.42],
  [934, -0.54], [1130, 0.5], [1375, -0.45]
]

function spline(i: number, t: number, axis: number) {
  const v = (n: number) => points[(i + n + points.length) % points.length][axis]
  const a = v(-1), b = v(0), c = v(1), d = v(2)
  return b + t * 0.5 * (c - a + t * (2*a - 5*b + 4*c - d + t * (3*(b-c) - a + d)))
}

// Walk the spline once and re-sample by arc length. Index by metres, so
// steering, pace notes, scenery, the chase camera and the map share one line.
function survey() {
  const marks = [{ x: points[0][0], y: points[0][1], d: 0 }]
  let length = 0
  for (let i = 0; i < points.length; i++) {
    for (let j = 1; j <= 100; j++) {
      const x = spline(i, j / 100, 0), y = spline(i, j / 100, 1)
      const prev = marks[marks.length - 1]
      length += Math.hypot(x - prev.x, y - prev.y)
      marks.push({ x, y, d: length })
    }
  }
  let cursor = 1
  const path = Array.from({ length: LENGTH }, (_, m) => {
    const d = length * m / LENGTH
    while (marks[cursor].d < d) cursor++
    const a = marks[cursor - 1], b = marks[cursor]
    const f = (d - a.d) / (b.d - a.d)
    return {
      x: (a.x + (b.x - a.x) * f) * LENGTH / length,
      y: (a.y + (b.y - a.y) * f) * LENGTH / length,
      angle: 0, bend: 0
    }
  })
  for (let m = 0; m < LENGTH; m++) {
    const a = path[WRAP(m - 5)], b = path[WRAP(m + 5)]
    path[m].angle = Math.atan2(b.y - a.y, b.x - a.x)
  }
  for (let m = 0; m < LENGTH; m++) {
    const delta = path[WRAP(m + 15)].angle - path[WRAP(m - 15)].angle
    path[m].bend = clamp(Math.atan2(Math.sin(delta), Math.cos(delta)) * 1.75, -1, 1)
  }
  return path
}

export const path = survey()
export function corner(m: number) {
  const i = WRAP(m)
  const a = path[Math.floor(i)].bend, b = path[(Math.floor(i) + 1) % LENGTH].bend
  return a + (b - a) * (i % 1)
}

export function padLane(i: number, mirror: number) {
  return pads[i][1] * mirror
}
