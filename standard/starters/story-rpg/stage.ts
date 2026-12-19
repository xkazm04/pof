import config from './theme.json'
import { sparkCount } from './story.ts'
import type { Page } from './journey.ts'
import { $, art, el, icon, portrait, reduced } from './ui.ts'

const romans = ['I', 'II', 'III', 'IV', 'V', 'VI']
const { names, goal } = config
const capacity = config.tuning.capacity

export function heroForm(page: Page) {
  if (page.screen.id === 's-13') return 'keeper'
  return page.screen.id === 's-9' && config.twist.curse ? 'hare' : config.look.hero
}

export function paintHud(now: Page, before?: Page) {
  const { sparks, flags, chapter, screen } = now
  const head = portrait(heroForm(now))
  head.id = 'portrait'
  if (now.pack.prism) {
    const gem = icon('prism')
    if (!before?.pack.prism) gem.classList.add('arrived')
    head.append(gem)
  }
  $('portrait').replaceWith(head)
  $('player').setAttribute('aria-label',
    `${names.hero}, ${sparks} of ${sparkCount(capacity)}${now.pack.prism ? ', prism' : ''}. Open inventory.`)
  $('name').textContent = names.hero

  const lights = $('sparks')
  lights.replaceChildren()
  lights.setAttribute('aria-label', `${sparks} of ${sparkCount(capacity)}`)
  for (let i = 0; i < capacity; i++) {
    const spark = icon('flame')
    if (i >= sparks) spark.classList.add('spent')
    if (before && (i < sparks) !== (i < before.sparks)) spark.classList.add('changed')
    lights.append(spark)
  }
  lights.append(el('span', 'count', sparks + '/' + capacity))

  const outcome = screen.ending?.kind
  const title = outcome ? (outcome === 'bad' ? goal.defeat : goal.victory) : goal.title
  $('objective').replaceChildren(icon(outcome ? 'boat' : 'tower'), el('span', '', title))
  const steps = $('progress')
  steps.replaceChildren()
  steps.setAttribute('aria-label', `Chapter ${chapter} of ${romans.length}`)
  romans.forEach((_, i) => steps.append(el('i', i + 1 < chapter || outcome ? 'done' : i + 1 === chapter ? 'active' : '')))

  const company = now.members.map(role => names[role])
  if (now.pack.bell) company.push('Fox bell')
  if (now.pack.map) company.push('Folded map')
  $('party').setAttribute('aria-label', 'Traveling party. ' + (company.join(', ') || 'No companions yet.'))
  $('party').replaceChildren()
  for (const role of ['fox', 'owl'] as const) {
    const joined = flags[role] === 'party'
    const slot = portrait(role, !joined)
    const item = role === 'fox' ? 'bell' : 'map'
    if (now.pack[item]) {
      slot.classList.add('borrowed')
      slot.append(icon(item))
    }
    if ((joined || now.pack[item]) && before?.flags[role] !== flags[role]) slot.classList.add('arrived')
    $('party').append(slot)
  }
  $('chapter').textContent = outcome ? (outcome === 'bad' ? 'Defeat' : outcome === 'good' ? 'Victory' : 'Safe passage') : 'Chapter ' + romans[chapter - 1]
  $('game').dataset.outcome = outcome ?? ''
}

function character(key: string, form: string, x: number, mirror: boolean, size: number) {
  const actor = el('div', 'actor ' + key + ' ' + form + (mirror ? ' mirror' : ''))
  actor.style.setProperty('--x', x + '%')
  actor.style.setProperty('--size', size + '%')
  actor.dataset.role = key
  const sprite = el('div', 'sprite')
  sprite.append(art(form))
  if (form === 'hero' || form === 'hare') sprite.append(el('i', 'glow'))
  actor.append(sprite)
  return actor
}

export function setStage(now: Page, before?: Page) {
  const { screen, flags } = now
  const stage = $('stage')
  const location = screen.locationId
  stage.dataset.place = location
  stage.dataset.light = now.sparks ? 'on' : 'out'
  if (location !== before?.screen.locationId) {
    const landscape = art(location)
    const old = $('landscape').lastElementChild
    $('landscape').append(landscape)
    if (old && !reduced()) {
      landscape.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 420 }).onfinish = () => old.remove()
    } else old?.remove()
  }

  const actors = $('company')
  const lastHero = actors.querySelector<HTMLElement>('.lead')
  const previous = new Map([...actors.querySelectorAll<HTMLElement>('.actor')].map(a => [a.dataset.role, a.getBoundingClientRect()]))
  actors.replaceChildren()
  const fox = flags.fox === 'party' || (screen.id === 's-11' && flags.fox === 'bell')
  const owl = flags.owl === 'party'
  const group = fox && (location === 'bridge' || owl)
  const caster = screen.id === 's-8' || screen.id === 's-9'
  const form = heroForm(now)
  const watching = form === 'keeper'
  if (watching) {
    const lamp = art('keeper')
    lamp.classList.add('spirit')
    actors.append(lamp)
  } else {
    actors.append(character('lead', form, location === 'fog' ? 23 : group ? 33 : 31, false, form === 'hare' ? 41 : 49))
  }
  if (fox || location === 'pass') {
    const trail = location === 'bridge'
    const x = trail ? 16 : watching && owl ? 30 : group ? 65 : 70
    actors.append(character('fox', 'fox', x, trail || (watching && owl), trail ? 31 : 39))
  }
  if (owl || location === 'bridge') actors.append(character('owl', 'owl', group && !watching && location !== 'bridge' ? 81 : 69, false, 40))
  if (caster) {
    const fire = el('div', 'beacon-fire')
    fire.append(art(screen.id === 's-8' ? 'skyfire' : 'goldfire'))
    actors.append(fire)
  }

  if (reduced() || !before) return
  const transform = lastHero && form !== heroForm(before) && location === 'beacon'
  const newHero = actors.querySelector('.lead')
  if (transform) {
    actors.prepend(lastHero)
    lastHero.animate([
      { opacity: 1, filter: 'brightness(1)' },
      { opacity: 1, filter: 'brightness(3)' },
      { opacity: 0, filter: 'brightness(4)' },
    ], { delay: 570, duration: 400, fill: 'forwards' }).onfinish = () => lastHero.remove()
    newHero?.animate([
      { opacity: 0, translate: '0 -14px' }, { opacity: 1, translate: '0 0' },
    ], { delay: 850, duration: 330, fill: 'backwards', easing: 'ease-out' })
  }
  for (const actor of actors.querySelectorAll<HTMLElement>('.actor')) {
    if (transform && actor.classList.contains('lead')) continue
    const prev = previous.get(actor.dataset.role)
    const box = actor.getBoundingClientRect()
    const offset = prev ? prev.left + prev.width / 2 - box.left - box.width / 2 : 54
    actor.animate([
      { translate: offset + 'px 0', opacity: prev ? 1 : 0 },
      { translate: offset / 4 + 'px -8px', opacity: 1, offset: 0.48 },
      { translate: '0 0' },
    ], { duration: 410, easing: 'ease-out' })
  }
}
