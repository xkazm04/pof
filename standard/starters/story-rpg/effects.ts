import type { Page } from './journey.ts'
import { sparkCount } from './story.ts'
import config from './theme.json'
import { $, el, icon, reduced } from './ui.ts'

const canvas = $('weather') as HTMLCanvasElement
const ctx = canvas.getContext('2d')!
const stage = $('stage')
let width = 0, height = 0
let place = ''
let last = 0
let flare = ''
let landing = 0

new ResizeObserver(() => {
  const scale = Math.max(1.45, canvas.clientWidth / 650)
  width = canvas.width = Math.round(canvas.clientWidth / scale)
  height = canvas.height = Math.round(canvas.clientHeight / scale)
}).observe(canvas)

const flecks = Array.from({ length: 142 }, () => ({
  x: Math.random(), y: Math.random(), speed: Math.random(), phase: 10 * Math.random(),
}))

function pixel(x: number, y: number, color: string, light: number, star = false) {
  x = Math.round(x)
  y = Math.round(y)
  ctx.fillStyle = color
  ctx.globalAlpha = Math.min(1, light)
  ctx.fillRect(x, y, 1, 1)
  ctx.globalAlpha *= .23
  ctx.fillRect(x - 1, y - 1, 3, 3)
  if (star) {
    ctx.globalAlpha *= 2.4
    ctx.fillRect(x - 2, y, 5, 1)
    ctx.fillRect(x, y - 2, 1, 5)
  }
}

function ambient(t: number) {
  if (place === 'storm') {
    ctx.fillStyle = '#b7e6ff'
    for (const drop of flecks) {
      const y = ((drop.y + t * (drop.speed + .85)) % 1) * height
      const x = drop.x * (width + height * .38) - y * .38
      ctx.globalAlpha = .15 + drop.speed * .34
      for (let i = 0; i < 3; i++) ctx.fillRect(Math.floor(x) - i, Math.floor(y) + 2 * i, 1, 2)
    }
    return
  }
  const fire = place === 'camp' || !!flare
  const cool = place === 'mine' || place === 'bridge' || place === 'fog'
  const color = flare || (cool ? '#9df2ff' : '#ffda80')
  const count = Math.min(flecks.length, Math.round(width / 11) + (fire ? 15 : 0))
  for (let i = 0; i < count; i++) {
    const f = flecks[i]
    const drift = t * (.055 + f.speed * .09)
    const glint = Math.sin(f.phase + t * (1 + f.speed * 1.4))
    if (fire && i < 24) {
      const k = (3.2 * drift + f.y) % 1
      const x = width / 2 + (f.x - .5) * height * (k * .36 + (flare ? .24 : .06))
      const y = height * ((flare ? .54 : .74) - k * .49)
      pixel(x + Math.sin(f.phase + t * 2) * k * 8, y, i % 2 ? color : '#fff5c3', 1 - k)
    } else if (glint > 0) {
      const x = (f.x * width + (Math.sin(f.phase + drift * 3) + 1) * 10) % width
      const y = (.82 - ((f.y + drift * .52) % 1) * .68) * height
      pixel(x, y, i % 3 ? color : '#fff5cf', glint * .94, glint > .98 && i % 4 === 0)
    }
  }
}

type Shower = { x: number, y: number, color: string, born: number, speed: number }
let bursts: Shower[] = []
function burst(x: number, y: number, color: string, delay = 0, speed = 1) {
  bursts.push({ x, y, color, born: performance.now() + delay, speed })
}

// The last flight of each light starts at a real prop in the scene. The shared
// ending brings three independent trails to the rim of the brazier together.
type Light = { x: number, y: number, hue: string, arc: number }
let lights: Light[] = []
let litAt = 0

function cast(selector: string, at: number, up: number, hue: string, arc: number) {
  const actor = stage.querySelector<HTMLElement>(selector)
  if (!actor) return
  const x = (actor.offsetLeft + at * actor.offsetWidth) / canvas.clientWidth
  const y = (actor.offsetTop + up * actor.offsetHeight) / canvas.clientHeight
  lights.push({ x, y, hue, arc })
}

function flight(ms: number) {
  const progress = (ms - litAt) / 860
  if (progress > 1.4) {
    lights = []
    return
  }
  for (const light of lights) {
    for (let i = 0; i < 38; i++) {
      const t = progress - i / 105
      if (t <= 0 || t >= 1) continue
      const x = width * (light.x * (1 - t) + .5 * t)
      const y = height * (light.y * (1 - t) + .54 * t - Math.sin(Math.PI * t) * light.arc)
      const drift = Math.sin(i * 5 + progress * 10) * i * .26
      pixel(x + drift, y - drift, light.hue, 1 - i / 40, i < 2)
      if (i < 4) pixel(x, y, '#faf9d2', 1, i === 0)
    }
  }
}

function frame(ms: number) {
  tick = requestAnimationFrame(frame)
  if (ms - last < 24) return
  last = ms
  ctx.clearRect(0, 0, width, height)
  if (!width || !height) return
  ambient(ms / 1000)
  if (lights.length) flight(ms)
  bursts = bursts.filter(b => ms - b.born < 950)
  for (const b of bursts) {
    const t = (ms - b.born) / 950
    if (t <= 0) continue
    for (let i = 0; i < 42; i++) {
      const f = flecks[i]
      const a = i * 2.4
      const r = height * .41 * b.speed * (.25 + f.speed) * (1 - (1 - t) ** 3)
      const x = width * b.x + Math.cos(a) * r
      const y = height * (b.y + .26 * t * t) + Math.sin(a) * r
      pixel(x, y, i % 4 ? b.color : '#fffbdd', (1 - t) * 1.6, i % 5 === 1)
    }
  }
}
let tick = 0
export function setReducedMotion(on: boolean) {
  document.documentElement.classList.toggle('still', on)
  cancelAnimationFrame(tick)
  if (on) {
    ctx.clearRect(0, 0, width, height)
    bursts = []
    lights = []
  } else tick = requestAnimationFrame(frame)
}

function flash(color: string, delay = 0) {
  const layer = el('div', 'flash')
  layer.style.background = color
  stage.append(layer)
  layer.style.opacity = '0'
  layer.animate([{ opacity: .46 }, { opacity: 0 }], { delay, duration: 405, easing: 'ease-out' }).onfinish = () => layer.remove()
}

function toast(iconName: string, text: string) {
  const banner = $('notice')
  banner.replaceChildren(icon(iconName), el('strong', '', text))
  banner.classList.add('visible')
  if (!reduced()) banner.animate([
    { translate: '0 10px', opacity: 0 }, { translate: '0 -4px' }, { translate: '0 0', opacity: 1 },
  ], { duration: 260, easing: 'ease-out' })
  landing = window.setTimeout(() => banner.classList.remove('visible'), 1630)
}

// All visual feedback reads the resulting walk, including clamp-at-capacity changes.
export function arrive(page: Page, before?: Page) {
  const { screen, flags, members } = page
  const ending = screen.ending
  place = screen.locationId
  flare = screen.id === 's-8' ? '#88ffe8' : ['s-9', 's-13'].includes(screen.id) ? '#ffb439' : ''
  window.clearTimeout(landing)
  $('notice').classList.remove('visible')
  bursts = []
  lights = []
  for (const old of stage.querySelectorAll('.flash')) old.remove()
  if (!before) return

  const delta = page.sparks - before.sparks
  const joined = members.find(key => !before.members.includes(key))
  const via = page.walk[before.walk.length]?.via
  const picked = via && 'choice' in via ? via.choice : ''
  const cue = before.actions.find(c => c.id === picked)
  const { names } = config
  if (!ending && cue) {
    if (joined) toast(joined === 'fox' ? 'wisp' : 'shield', names[joined] + ' joined you')
    else if (picked === 'guard') toast('shield', names.owl + ' holds the gate')
    else if (picked === 'prism') toast('prism', 'Prism acquired')
    else if (picked === 'bell') toast('bell', 'Fox bell acquired')
    else if (picked === 'map') toast('map', 'Hidden stairs marked')
    else if (picked === 'shatter') toast('prism', 'The wind falls still')
    else if (picked === 'signal') toast('lantern', 'Signal lit')
    else if (delta) toast('flame', (delta > 0 ? '+' : '−') + sparkCount(Math.abs(delta)))
  }
  if (reduced()) return
  if (ending) {
    if (ending.kind !== 'bad') {
      if (flare) {
        litAt = performance.now()
        cast('.lead', .35, .57, '#ffd850', .26)
        if (screen.id === 's-8') {
          cast('.fox', .26, .23, '#54ffdf', .14)
          cast('.owl', .17, .66, '#79c5ff', .33)
        }
        stage.querySelector('.beacon-fire, .spirit')?.animate([
          { opacity: 0 }, { opacity: 1 },
        ], { delay: 780, duration: 260, fill: 'backwards' })
      }
      const delay = flare ? 815 : 0
      flash(flare || '#ffd98d', delay)
      burst(.5, .47, flare || '#ffca76', delay, 1.6)
      burst(.28, .52, '#fff0b0', delay + 240)
      burst(.72, .46, flare || '#ffa6b9', delay + 420)
    } else flash('#6f8ee8')
  } else {
    if (joined || picked === 'shatter') flash(joined === 'fox' ? '#abfbe1' : '#ffdfae')
    if (place === 'storm' || (place === 'beacon' && flags.crossing === 'run')) {
      flash('#cdcfff')
      $('company').animate([0, -6, 4, -3, 1, 0].map(x => ({ transform: `translateX(${x}px)` })), { duration: 270 })
    }
    const actor = document.querySelector<HTMLElement>('.actor.' + (joined || 'lead'))!
    const x = (actor.offsetLeft + (joined ? 0 : actor.offsetWidth * .35)) / canvas.clientWidth
    burst(x, .59, joined === 'fox' ? '#80ffda' : '#ffd76b', 110, joined ? 1 : .65)
  }
}
