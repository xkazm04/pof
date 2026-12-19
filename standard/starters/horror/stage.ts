import { valueAt } from '@pof-std/engine-core'
import { places, type Theme } from './story.ts'
import { knocksFor } from './sound.ts'

const root = document.documentElement
const get = (id: string) => document.getElementById(id)!
const images = Object.fromEntries(Object.keys(places).map(key => {
  const img = new Image()
  img.src = './art/' + key + '.webp'
  return [key, img]
}))

let seed = 0
const rand = () => valueAt(1904, ++seed)
let still = false

// Grain in the letterpress heading is a repeatable mask over ordinary text.
const grain = document.createElement('canvas')
grain.width = 224
grain.height = 112
const g = grain.getContext('2d')!
g.fillRect(0, 0, 224, 112)
g.globalCompositeOperation = 'destination-out'
for (let i = 0; i < 2450; i++) {
  g.globalAlpha = rand() * .95
  g.fillRect(rand() * 224, rand() * 112, rand() ** 3 * 2 + .4, rand() * 1.65)
}
root.style.setProperty('--wear', `url(${grain.toDataURL()})`)

// Size longer custom titles for a clean break between words. The cap is a
// fraction of the story column, so resizing the frame needs no JS listener.
export function fitTitle(text: string) {
  g.font = "bold 100px 'Times New Roman', serif"
  const words = text.toUpperCase().split(/\s+/)
  const width = (part: string[]) => g.measureText(part.join(' ')).width / 100 + .045 * (part.length - 1)
  let em = width(words)
  if (em > 7.7) {
    for (let i = 1; i < words.length; i++) {
      em = Math.min(em, Math.max(7.7, width(words.slice(0, i)), width(words.slice(i))))
    }
  }
  get('title').style.setProperty('--fit', 112 / em + 'cqw')
}

for (let n = 0; n < 34; n++) {
  const mote = document.createElement('i')
  mote.style.left = 38 + rand() * 62 + '%'
  mote.style.top = rand() * 110 + '%'
  mote.style.animationDelay = -rand() * 14 + 's'
  mote.style.animationDuration = 8 + rand() * 10 + 's'
  mote.style.width = .6 + rand() * 2 + 'px'
  get('dust').append(mote)
}

function hue(r: number, green: number, b: number) {
  const max = Math.max(r, green, b)
  const span = max - Math.min(r, green, b) || 1
  if (max === r) return 60 * (green - b) / span
  return max === green ? 120 + 60 * (b - r) / span : 240 + 60 * (r - green) / span
}

export function setPalette(theme: Theme, id: string) {
  const variant = theme.variants.find(v => v.id === id)
  const palette = { ...theme.palette, ...variant?.palette }
  for (const [k, color] of Object.entries(palette)) root.style.setProperty('--' + k, color)
  const [r, g, b] = [1, 3, 5].map(i => parseInt(palette.accent.slice(i, i + 2), 16))
  root.style.setProperty('--hue', hue(r, g, b) - 4 + 'deg')
  // Keep the white lettering legible even with bright custom ink.
  const brightness = .299 * r + .587 * g + .114 * b
  root.style.setProperty('--ink', Math.min(78, 9600 / brightness) + '%')
}

export function setMotion(reduce: boolean) {
  still = reduce
  root.classList.toggle('still', still)
  if (still) document.getAnimations().filter(a => !(a instanceof CSSAnimation)).forEach(a => a.cancel())
}

type Controls = { select(index: number): void, act(index: number): void }

// Coordinates are percentages of each print, so the marks and hit areas
// follow the artwork through cropping and portrait/landscape changes.
function mark(parent: HTMLElement, name: string, x: number, y: number) {
  const el = document.createElement('i')
  el.className = name
  el.style.left = x + '%'
  el.style.top = y + '%'
  parent.append(el)
  return el
}

function hotspot(art: HTMLElement, name: string, index: number, controls: Controls) {
  const hit = document.createElement('div')
  hit.className = 'hotspot ' + name
  hit.onpointermove = e => { if (e.pointerType === 'mouse') controls.select(index) }
  hit.onclick = () => controls.act(index)
  art.append(hit)
}

function sparks(parent: HTMLElement, x: number, y: number, n: number, loop = false) {
  if (still) return
  for (let i = 0; i < n; i++) {
    const spark = mark(parent, 'spark', x, y)
    const angle = rand() * Math.PI * 2
    const speed = 16 + rand() * 65
    const dx = Math.cos(angle) * speed
    const dy = Math.sin(angle) * speed
    const burst = spark.animate([
      { opacity: 1, transform: 'translate(0,0)' },
      { opacity: .8, transform: `translate(${dx}px,${dy}px)`, offset: loop ? .09 : .5 },
      { opacity: 0, transform: `translate(${dx * 1.15}px,${dy + 28}px)`, offset: loop ? .21 : 1 },
      { opacity: 0 },
    ], { delay: rand() * 96, duration: loop ? 2940 : 490, iterations: loop ? Infinity : 1 })
    burst.onfinish = burst.oncancel = () => spark.remove()
  }
}

function animatePrint(key: string, art: HTMLElement, controls: Controls) {
  switch (key) {
    case 'hall':
      mark(art, 'glow', 64.51, 14.65)
      mark(art, 'eye', 60.47, 28.85)
      mark(art, 'eye', 60.82, 28.19)
      mark(art, 'ring', 78, 60)
      hotspot(art, 'handset', 0, controls)
      break
    case 'doors':
      mark(art, 'glow', 59.25, 18.65)
      hotspot(art, 'west', 0, controls)
      hotspot(art, 'east', 1, controls)
      break
    case 'cellar':
      sparks(art, 61.2, 41.3, 12, true)
      break
    case 'drawer': mark(art, 'gleam', 74.4, 58); break
    case 'key': mark(art, 'gleam', 55.4, 37.2); break
    case 'lock': mark(art, 'glow', 64.2, 59.6); break
    case 'stairs': mark(art, 'glow', 89.62, 56.9); break
    case 'echo':
      mark(art, 'eye', 39.9, 44.64)
      mark(art, 'eye', 55.15, 39.04)
      break
    case 'alone': mark(art, 'glow', 56, 32); break
    case 'dawn': mark(art, 'glow', 48, 47); break
    case 'trade': mark(art, 'glow', 58.6, 66.5); break
  }
}

export function setPlate(key: string, light: number, max: number, twist: Theme['twist'], controls: Controls) {
  const plate = document.createElement('div')
  plate.className = 'plate ' + key
  const artwork = document.createElement('div')
  artwork.className = 'artwork'
  artwork.style.setProperty('--plate', `url("${images[key].src}")`)
  plate.append(artwork)
  animatePrint(key, artwork, controls)
  get('picture').style.opacity = String(.76 + .24 * (light / max))
  get('picture').replaceChildren(plate)
  if (!still) plate.animate([{ opacity: .4, scale: key === 'echo' ? '1.23' : '1.035' }, { opacity: 1, scale: '1' }],
    { duration: key === 'echo' ? 180 : 450, easing: 'ease-out' })
  if (key === 'doors') {
    // Each sound leaves a countable mark even if the player looks away.
    for (const { side, beat, count, delay } of knocksFor(twist)) {
      const center = side === 'left' ? 41 : 77
      const x = center + (beat - (count - 1) / 2) * 2.9
      const y = 41 + (beat % 2) * .8
      const scratch = mark(artwork, 'scratch', x, y)
      if (still) continue
      scratch.animate([{ clipPath: 'inset(0 100% 0 0)' }, { clipPath: 'inset(0)' }],
        { delay, duration: 180, easing: 'ease-out', fill: 'backwards' })
      const knock = mark(artwork, 'knock', x, y)
      knock.animate([{ opacity: 1, transform: 'scale(.5)' }, { opacity: 0, transform: 'scale(2)' }],
        { delay, duration: 360 })
    }
  }
}

export function feedback(place: string, delta: number, prize: string) {
  const scare = place === 'echo'
  const flash = get('flash')
  if (!still) {
    flash.style.background = scare ? 'var(--accent)' : delta > 0 ? 'var(--light)' : '#000'
    if (place === 'blackout') {
      flash.animate([{ opacity: 1 }, { opacity: 1, offset: .24 }, { opacity: 0 }], 1120)
    } else {
      flash.animate([{ opacity: scare ? .72 : .42 }, { opacity: 0 }], 350)
    }
    if (scare || delta !== 0) get('picture').animate(
      [0, -1, 1, -.4, .4, 0].map(x => ({ transform: `translateX(${x * (scare ? 13 : 3)}px)` })), 255)
    get('story').animate([{ opacity: .4, translate: '-5px' }, { opacity: 1, translate: '0' }], 235)
    if (delta) get('power').animate([{ scale: 1 }, { scale: 1.09 }, { scale: 1 }], 380)
  }
  const note = get('receipt')
  note.getAnimations().forEach(a => a.cancel())
  note.textContent = prize
  if (prize) {
    const icon = document.createElement('span')
    icon.className = 'print ' + (place === 'doors' ? 'key' : prize === 'Spare fuse' ? 'fuse' : 'book')
    note.prepend(icon)
    if (!still) {
      sparks(note, 13, 51, 10)
      get('journal').animate([{ scale: 1 }, { scale: 1.36, color: 'var(--light)' }, { scale: 1 }], 490)
    }
    note.animate([{ opacity: 0 }, { opacity: 1, offset: .1 }, { opacity: 1, offset: .8 }, { opacity: 0 }], 2150)
  }
}
