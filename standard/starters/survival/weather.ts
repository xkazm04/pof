import { paintCoat } from './cloth.ts'

export const reduced = matchMedia('(prefers-reduced-motion: reduce)')
const canvas = document.querySelector<HTMLCanvasElement>('#weather')!
const ctx = canvas.getContext('2d')!
const landscape = document.getElementById('landscape')!
const pictures = document.getElementById('pictures')!
const root = document.querySelector('main')!

let w = 0, h = 0, last = 0, frame = 0
let scene = ''
let firedAt = 0
// Focal points as percentages of the crop, horizontal on phones, vertical on wide monitors.
const focus: Record<string, [number, number]> = {
  dawn: [24, 16], hearth: [22, 23], cache: [73, 24], visitor: [50, 2],
  sled: [43, 62], blizzard: [50, 42], river: [70, 53], lights: [82, 43],
  ridge: [79, 32], shore: [95, 4], flight: [40, 4], home: [77, 29], lost: [24, 46],
  empty: [61, 43], ember: [51, 15], return: [71, 23],
}
const flurries = Array.from({ length: 220 }, () => ({
  x: Math.random(), y: Math.random(), depth: .23 + Math.random() ** 2, seed: Math.random() * 6.28,
}))

function resize() {
  w = canvas.clientWidth
  h = canvas.clientHeight
  const ratio = Math.min(1.5, window.devicePixelRatio || 1)
  canvas.width = w * ratio
  canvas.height = h * ratio
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
}

new ResizeObserver(resize).observe(landscape)
resize()

// Locations on the uncropped painting. Resolve them after every resize so a
// lamp left outside a phone crop doesn't throw sparks in front of someone's face.
const fires: Record<string, [number, number, number]> = {
  dawn: [.757, .637, .061],
  hearth: [.567, .653, .26],
  visitor: [.836, .473, .15],
  blizzard: [.497, .561, .12],
  lights: [.759, .714, .064],
  return: [.591, .462, .085],
  ember: [.512, .273, .092],
}

function light(time: number) {
  const fire = fires[scene]
  if (!fire) return
  const [u,v,scale] = fire
  const [fx,fy] = focus[scene]
  const width = Math.max(w, h * 3)
  const height = width / 3
  const x = u * width + (w - width) * fx / 100
  const y = v * height + (h - height) * fy / 100
  const radius = scale * height
  const flicker = Math.sin(time / 163) * .17 + Math.cos(time / 61) * .105 + Math.sin(time / 28) * .052
  const glow = ctx.createRadialGradient(x, y, 0, x, y, radius * (1 + flicker))
  glow.addColorStop(0, '#ffdc6acc')
  glow.addColorStop(.42, '#ff7a2445')
  glow.addColorStop(1, '#ff741500')
  ctx.globalAlpha = .6 + flicker
  ctx.fillStyle = glow
  ctx.fillRect(x - radius * 1.4, y - radius * 1.4, radius * 2.8, radius * 2.8)
  if (!['dawn', 'hearth', 'lights'].includes(scene)) return
  ctx.fillStyle = '#ffdb84'
  for (let i = 0; i < 12; i++) {
    const fraction = (time / (1100 + i * 41) + i * .147) % 1
    ctx.globalAlpha = (1 - fraction) * .96
    const sway = .3 * Math.sin(i + fraction * 7) + .4 * Math.cos(i * 3)
    const wind = scene === 'hearth' ? 0 : fraction * fraction
    ctx.fillRect(x + radius * (sway - wind), y - radius * 2.2 * fraction, 1 + i % 2, 1 + i % 3)
  }
}

function aurora(time: number) {
  ctx.save()
  ctx.globalCompositeOperation = 'lighter'
  const sweep = w * ((time / 7700) % 1.6 - .3)
  const glint = ctx.createLinearGradient(sweep - w * .28, 0, sweep + w * .28, h * .12)
  glint.addColorStop(0, '#22cfc600')
  glint.addColorStop(.44, '#34ffce15')
  glint.addColorStop(.52, '#53f9de21')
  glint.addColorStop(1, '#37afda00')
  ctx.fillStyle = glint
  for (let i = 0; i < 20; i++) {
    ctx.globalAlpha = 1 - i / 20
    ctx.fillRect(0, h * i / 60, w, h / 60 + .5)
  }
  ctx.restore()
}

// A signal saved at the lookout has its own send-off over the lake.
function flare(t: number) {
  const x = (p: number) => w * (.43 + .19 * p)
  const y = (p: number) => h * (.96 - 1.77 * p + 1.01 * p * p)
  const tip = Math.min(1, t * 1.75)
  const fade = Math.min(1, 3 * (1 - t))
  const radius = h * (.12 + t * .24)
  const ember = ctx.createRadialGradient(x(tip), y(tip), 0, x(tip), y(tip), radius)
  ember.addColorStop(0, '#fff')
  ember.addColorStop(.09, '#fffba6')
  ember.addColorStop(.18, '#ff4627')
  ember.addColorStop(.42, '#ff2b0da1')
  ember.addColorStop(1, '#ff431000')
  ctx.fillStyle = ember
  ctx.globalAlpha = fade
  ctx.fillRect(0, 0, w, h)
  for (let i = 0; i < 100; i++) {
    const p = i / 100
    const age = t - p / 1.75
    if (age < 0 || age > .6) continue
    const drift = Math.sin(i * 19) * age * h * .12
    ctx.globalAlpha = fade * (1 - age / .6)
    ctx.fillStyle = i % 3 ? '#ff4a26' : '#fff3b3'
    ctx.beginPath()
    ctx.arc(x(p) + drift, y(p) + age * age * h * .48, 1 + i % 4, 0, 2 * Math.PI)
    ctx.fill()
  }
}

function draw(time: number) {
  const dt = Math.min(.055, (time - last) * .001)
  last = time
  ctx.clearRect(0, 0, w, h)
  if (reduced.matches || document.hidden || !w || !h) { frame = 0; return }
  const storm = scene === 'blizzard' || scene === 'lost'
  light(time)
  ctx.globalAlpha = 1
  if (scene === 'lights') aurora(time)
  const wind = storm ? -350 : -19
  const quiet = ['flight', 'home', 'empty'].includes(scene)
  const count = quiet || scene === 'hearth' ? 0 : storm ? 220 : Math.min(Math.round(w * h / 4200), 140)
  ctx.fillStyle = '#fff'
  for (let i = 0; i < count; i++) {
    const p = flurries[i]
    p.x = (p.x + dt * (wind + Math.sin(time / 1600 + p.seed) * 25) * p.depth / w + 1) % 1
    p.y = (p.y + dt * (storm ? 147 : 40) * p.depth / h) % 1
    const x = p.x * w
    const y = p.y * h
    ctx.globalAlpha = (.3 + .44 * p.depth) * (.8 + .2 * Math.sin(time / 866 + p.seed))
    ctx.beginPath()
    if (storm) ctx.ellipse(x, y, p.depth * 6, p.depth * 1.6, -.42, 0, Math.PI * 2)
    else ctx.arc(x, y, .7 + p.depth ** 2 * 1.55, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.globalAlpha = 1
  const elapsed = (time - firedAt) / 1350
  if (firedAt && elapsed < 1) flare(Math.max(0, elapsed))
  else if (quiet) { frame = 0; return }
  frame = requestAnimationFrame(draw)
}

function start() {
  if (!frame) frame = requestAnimationFrame(draw)
}
reduced.addEventListener('change', start)
document.addEventListener('visibilitychange', start)

export function showLandscape(name: string, lost: boolean, coat: string, fireFlare: boolean) {
  scene = name
  firedAt = fireFlare && !reduced.matches ? performance.now() : 0
  const image = new Image()
  image.alt = ''
  const [x,y] = focus[name] ?? [50,50]
  image.crossOrigin = 'anonymous'
  image.onload = () => {
    if (scene !== name) return
    const picture = paintCoat(image, name, coat)
    picture.style.objectPosition = x + '% ' + y + '%'
    const old = pictures.lastElementChild
    pictures.append(picture)
    if (old && !reduced.matches) {
      picture.animate([{ opacity: 0 }, { opacity: 1 }], {
        duration: 470, delay: firedAt ? 910 : 0, easing: 'ease-out', fill: 'backwards',
      }).onfinish = () => old.remove()
    } else old?.remove()
  }
  image.src = './art/' + name + '.webp'
  if (lost && !reduced.matches) {
    root.animate([{ translate: '0' }, { translate: '-5px 1px' }, { translate: '4px -2px' },
      { translate: '-3px' }, { translate: '2px' }, { translate: '0' }], { duration: 300 })
  }
  start()
}

export function landChoice(button: Element, ending?: string) {
  if (reduced.matches) return
  const bounds = button.getBoundingClientRect()
  const color = ending === 'bad' ? 'var(--loss)' : 'var(--accent)'
  const flash = document.createElement('div')
  flash.style.cssText = `pointer-events:none;position:fixed;inset:0;background:${color};z-index:5`
  root.append(flash)
  flash.animate([{ opacity: ending ? .35 : .14 }, { opacity: 0 }], { duration: 370 }).onfinish = () => flash.remove()
  for (let i = 0; i < 22; i++) {
    const fleck = document.createElement('i')
    const x = bounds.left + Math.random() * bounds.width
    const y = bounds.top + Math.random() * bounds.height * .6
    const size = Math.random() * 4 + 2
    fleck.style.cssText = `position:fixed;z-index:4;pointer-events:none;left:${x}px;top:${y}px;width:${size}px;height:${size}px;background:${color}`
    root.append(fleck)
    fleck.animate([
      { opacity: .94, transform: 'rotate(45deg)' },
      { opacity: 0, transform: `translate(${Math.random() * 84 - 42}px, -${40 + Math.random() * 110}px) rotate(180deg) scale(.1)` },
    ], { duration: 420 + Math.random() * 420, easing: 'ease-out' }).onfinish = () => fleck.remove()
  }
}
