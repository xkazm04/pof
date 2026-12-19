import type { FlagState } from '@pof-std/story-engine'
import { people, type Person, type Stage } from './story.ts'
import theme from './theme.json'

export function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = '') {
  const node = document.createElement(tag)
  node.className = cls
  node.textContent = text
  return node
}

export const get = <T extends HTMLElement = HTMLElement>(selector: string) => document.querySelector<T>(selector)!

export function picture(file: string, cls = '') {
  const img = el('img', cls)
  img.alt = ''
  img.draggable = false
  img.src = './art/' + file + '.webp'
  return img
}

export function button(text: string, onPress: () => void, cls = 'chip') {
  const b = el('button', cls, text)
  b.onclick = onPress
  return b
}

export function setPalette(id: string) {
  const selected = theme.variants.find(v => v.id === id)
  const palette = { ...theme.palette, ...selected?.palette }
  for (const [k,v] of Object.entries(palette)) document.documentElement.style.setProperty('--' + k, v)
}

function heart(full: boolean) {
  return el('i', full ? 'heart full' : 'heart')
}

const stage = get('#stage')
const meters = get('#meters')
const view = get('#view')
const weather = get('#weather')

function scatter(target: HTMLElement, kind: string, count: number) {
  for (let i = 0; i < count; i++) {
    const bit = el('b', kind)
    bit.style.left = (Math.random() * 100) + '%'
    bit.style.top = (Math.random() * 94) + '%'
    bit.style.animationDelay = (-Math.random() * 4) + 's'
    bit.style.setProperty('--scale', String(0.5 + Math.random()))
    target.append(bit)
  }
}

function backdrop(place: string) {
  if (view.dataset.place === place) return
  view.dataset.place = place
  const scene = picture(place, 'landscape')
  const old = view.lastElementChild
  view.append(scene)
  if (old) {
    scene.classList.add('arrive')
    window.setTimeout(() => old.remove(), 400)
  }
  weather.replaceChildren()
  if (place === 'shelter') scatter(weather, 'rain', 76)
  else scatter(weather, 'glint', place === 'night' ? 45 : 19)
  if (place === 'night') weather.append(el('b', 'meteor'), el('b', 'meteor second'))
}

function celebrate(target: HTMLElement, p: Person, delta: number) {
  const mark = el('div', 'gain', '+' + delta)
  mark.append(heart(true))
  target.append(mark)
  for (let i = 0; i < 10; i++) {
    const bit = el('i', i % 2 ? 'spark' : 'heart full')
    const angle = Math.PI * (i + 0.5) / 10
    const radius = 70 + Math.random() * 88
    bit.style.setProperty('--x', Math.round(Math.cos(angle) * radius) + 'px')
    bit.style.setProperty('--y', -Math.round(Math.sin(angle) * radius) + 'px')
    bit.style.animationDelay = i * 19 + 'ms'
    const particle = el('div', 'particle ' + p)
    particle.append(bit)
    target.append(particle)
  }
}

function meter(person: Person, now: number, prev: number) {
  const box = el('div', 'meter ' + person)
  const row = el('div', 'hearts')
  const name = theme.names[person]
  row.setAttribute('aria-label', now + ' of ' + theme.tuning.hearts + ' hearts')
  row.setAttribute('role', 'img')
  for (let i = 0; i < theme.tuning.hearts; i++) {
    const slot = heart(i < now)
    if (i >= prev && i < now) {
      slot.classList.add('pop')
      slot.style.animationDelay = ((i - prev) * 120) + 'ms'
    }
    row.append(slot)
  }
  box.append(el('strong', '', name), row)
  if (now === theme.tuning.hearts) box.classList.add('complete')
  if (now > prev) celebrate(box, person, now - prev)
  return box
}

export function showScene(place: string, cue: Stage, flags: FlagState, prev: FlagState, ending: boolean) {
  const date = cue.keepsake && cue.keepsake !== 'tape' && cue.keepsake !== 'print'
  const root = get('#game')
  root.classList.toggle('date-art', !!date)
  root.classList.toggle('ending', ending)
  root.classList.toggle('ringing', !!cue.ringing)
  root.classList.toggle('pair', cue.cast === 'both')
  backdrop(place)
  meters.replaceChildren()
  stage.replaceChildren()
  stage.setAttribute('aria-hidden', String(!date))
  if (date && cue.keepsake) {
    const print = el('div', 'keepsake')
    const photo = picture(cue.keepsake)
    photo.alt = cue.cast === 'both' ? 'Sharing ice cream on the roof' : 'A date with ' + theme.names[cue.cast]
    print.append(photo)
    stage.append(print)
  }
  for (const p of people) {
    if (cue.cast !== 'both' && cue.cast !== p) continue
    const pose = cue.pose ? '-' + cue.pose : ''
    const img = picture(p + pose, 'actor ' + p + ' ' + (cue.pose ?? ''))
    if (!date) stage.append(img)
    if (!ending) meters.append(meter(p, Number(flags[p]), Number(prev[p])))
  }
  if (cue.item) {
    const prop = el('div', 'prop ' + cue.item)
    prop.append(picture(cue.item))
    stage.append(prop)
  }
  const effects = get('#effects')
  effects.replaceChildren()
  if (date) scatter(effects, 'confetti', 40)
  if (people.some(p => Number(flags[p]) > Number(prev[p])) || date) {
    effects.append(el('div', 'flash'))
  }
}

export function lightUp(index = -1) {
  stage.classList.toggle('left', index === 0)
  stage.classList.toggle('right', index === 1)
}
