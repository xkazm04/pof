// A regular icosahedron in orthographic projection. Aim one triangular
// face at the camera, then tumble the whole solid into that orientation.
// Only the story roll decides what is on the landing face.
type V = [number, number, number]
const dot = (a: V, b: V) => a[0]*b[0] + a[1]*b[1] + a[2]*b[2]
const sub = (a: V, b: V): V => [a[0]-b[0], a[1]-b[1], a[2]-b[2]]
const unit = (v: V): V => {
  const size = Math.hypot(...v)
  return [v[0]/size, v[1]/size, v[2]/size]
}
const cross = (a: V, b: V): V => [
  a[1]*b[2] - a[2]*b[1],
  a[2]*b[0] - a[0]*b[2],
  a[0]*b[1] - a[1]*b[0],
]

const g = (1 + Math.sqrt(5)) / 2
const points: V[] = []
for (const a of [-1, 1]) for (const b of [-g, g]) {
  points.push([a,b,0], [b,0,a], [0,a,b])
}

const sides: { corners: V[], direction: V }[] = []
const neighbors = (a: V, b: V) => Math.abs(Math.hypot(...sub(a,b)) - 2) < .001
points.forEach((a,i) => points.slice(i+1).forEach((b,j) => {
  if (!neighbors(a,b)) return
  for (const c of points.slice(i+j+2)) {
    if (!neighbors(a,c) || !neighbors(b,c)) continue
    const direction = unit([a[0]+b[0]+c[0], a[1]+b[1]+c[1], a[2]+b[2]+c[2]])
    const corners = dot(cross(sub(b,a), sub(c,a)), direction) > 0 ? [a,b,c] : [a,c,b]
    sides.push({ corners, direction })
  }
}))

// Opposite sides sum to 21.
const faces: number[] = []
for (let i=0, n=1; i<sides.length; i++) {
  if (faces[i]) continue
  faces[i] = n
  faces[sides.findIndex(s => dot(s.direction, sides[i].direction) < -.999)] = 21 - n++
}

function frame(ctx: CanvasRenderingContext2D, value: number, time: number) {
  const { corners: [,b,c], direction: z } = sides[faces.indexOf(value)]
  const x = unit(sub(b,c))
  const y = cross(z,x)
  const t = (1 - time) ** 1.65
  const p = t * Math.PI * 4.5, q = t * Math.PI * 3.25, r = t * Math.PI * 2.75
  function rotate(v: V): V {
    const u = dot(x,v), w = dot(y,v), d = dot(z,v)
    const X = u*Math.cos(p) + d*Math.sin(p), D = d*Math.cos(p) - u*Math.sin(p)
    const Y = w*Math.cos(q) + D*Math.sin(q)
    return [X*Math.cos(r)-Y*Math.sin(r), X*Math.sin(r)+Y*Math.cos(r), D*Math.cos(q)-w*Math.sin(q)]
  }
  ctx.resetTransform()
  const size = ctx.canvas.width
  ctx.clearRect(0,0,size,size)
  ctx.translate(size/2,size/2)
  ctx.scale(size / 4.03,size / 4.03)
  const edges = new Path2D()
  sides.forEach((side, i) => {
    const normal = rotate(side.direction)
    if (normal[2] <= 0) return
    const [top,left,right] = side.corners.map(rotate)
    const light = Math.max(.18, dot(normal, [-.38,-.55,.74]))
    const green = Math.round(112*light)
    const gem = ctx.createLinearGradient(top[0],top[1],right[0],right[1])
    gem.addColorStop(0, '#031b19')
    gem.addColorStop(.52, `rgb(0,${green},${green*.86})`)
    gem.addColorStop(.82, `rgb(2,${green*1.72},${green*1.35})`)
    gem.addColorStop(1, '#004444')
    const face = new Path2D()
    face.moveTo(top[0],top[1])
    face.lineTo(left[0],left[1])
    face.lineTo(right[0],right[1])
    face.closePath()
    ctx.fillStyle = gem
    ctx.fill(face)
    edges.addPath(face)

    // Project the label's two in-plane axes along with its face.
    const h = Math.sqrt(3)
    const center = normal.map(v => v * 1.51152)
    ctx.save()
    ctx.transform((left[0]-right[0])/2, (left[1]-right[1])/2,
      (center[0]-top[0])*h/2, (center[1]-top[1])*h/2, center[0], center[1])
    ctx.font = 'bold 64px Georgia, serif'
    ctx.textAlign = 'center'
    ctx.fillStyle = i === faces.indexOf(value) ? '#fff7be' : '#f7d888cf'
    ctx.scale(.011,.011)
    ctx.fillText(String(faces[i]), 0, 20)
    ctx.restore()
  })
  const gold = ctx.createLinearGradient(-1.3,-1.7,1.3,1.7)
  gold.addColorStop(0, '#b75103')
  gold.addColorStop(.23, '#ffffbc')
  gold.addColorStop(.44, '#fbae32')
  gold.addColorStop(.6, '#af5a11')
  gold.addColorStop(.79, '#edb954')
  gold.addColorStop(1, '#763603')
  ctx.lineJoin = 'round'
  ctx.lineWidth = .112
  ctx.strokeStyle = '#562909'
  ctx.stroke(edges)
  ctx.lineWidth = .082
  ctx.strokeStyle = gold
  ctx.stroke(edges)
  ctx.translate(-.017,-.015)
  ctx.lineWidth = .018
  ctx.strokeStyle = '#ffe798bc'
  ctx.stroke(edges)
}

export async function rollDie(from: DOMRect, slot: HTMLElement, value: number) {
  const canvas = document.createElement('canvas')
  canvas.className = 'tumbling'
  canvas.width = canvas.height = 512
  const ctx = canvas.getContext('2d')!
  document.body.appendChild(canvas)
  const dest = slot.getBoundingClientRect()
  const dx = from.left + from.width/2 - dest.left - dest.width/2
  const dy = from.top + from.height/2 - dest.top - dest.height/2
  const size = Math.round(dest.height * 1.05)
  canvas.style.width = size + 'px'
  canvas.style.left = (dest.left + (dest.width - size)/2) + 'px'
  canvas.style.top = (dest.top + (dest.height - size)/2) + 'px'

  const start = performance.now()
  await new Promise<void>(resolve => {
    function draw(now: number) {
      const t = Math.max(0, Math.min(1, (now-start)/880))
      const launch = Math.min(1,t/.67)
      const bounce = t < .67 ? Math.sin(launch*Math.PI)
        : t < .89 ? .2*Math.sin((t-.67)/.22*Math.PI) : .04*Math.sin((t-.89)/.11*Math.PI)
      const scale = 1 + .26*bounce - .48*(1-launch)**2
      const x = dx*(1-launch)**2 + .08*size*bounce
      const y = dy*(1-launch)**2 - .32*size*bounce
      canvas.style.transform = `translate(${x}px,${y}px) scale(${scale})`
      frame(ctx,value,t)
      if (t < 1) requestAnimationFrame(draw)
      else resolve()
    }
    requestAnimationFrame(draw)
  })
  canvas.remove()
}
