import { connectHost, makeSave } from '@pof-std/engine-host'
import manifest from './game.poof.json'
import config from './theme.json'
import { sparkCount } from './story.ts'
import { createJourney, type Page, type Cue } from './journey.ts'
import { $, el, button, icon, useVariant, reduced } from './ui.ts'
import { paintHud, setStage } from './stage.ts'
import { arrive, setReducedMotion } from './effects.ts'
import { book, showJournal, showParty, showSettings } from './book.ts'

const journey = createJourney(config)
const seen = new Set<string>()
let current = journey.page(journey.start())
let pressed = false
let selected = 0
let cards: HTMLButtonElement[] = []

// Only keep the ending collection. A reload always starts with a playable choice. An edited theme or
// story keeps every ending that still exists.
const host = connectHost(window.parent, { gameId: manifest.id, engineVersion: '0.1.0' })
const connected = host.hello().then(async reply => {
  if (!reply.ok || !reply.value.stores.includes('host')) return false
  const listing = await host.saves.list('host')
  if (listing.ok && listing.value.some(s => s.slot === 'auto-1')) {
    const save = await host.saves.get('auto-1')
    if (save.ok && save.value.v === 1 && Array.isArray(save.value.payload)) {
      for (const id of save.value.payload) if (journey.endings.some(end => end.id === id)) seen.add(id)
    }
  }
  return true
})

async function remember(id: string) {
  seen.add(id)
  if (await connected) {
    await host.saves.put('host', makeSave({
      gameId: manifest.id, gameRev: manifest.version, slot: 'auto-1', v: 1,
      payload: [...seen], playMs: Math.round(performance.now()), at: new Date().toISOString(),
    }))
  }
}

function restart() {
  current = journey.page(journey.start())
  display()
}

function journal() {
  showJournal(journey, current, seen)
}

function choose(id: string) {
  if (pressed || book.open) return
  if (id === 'journal') return journal()
  if (id === 'replay') return restart()
  const next = journey.take(current.walk, id)
  if (current.walk === next) return
  const previous = current
  pressed = true
  const card = cards[current.actions.findIndex(a => a.id === id)]
  card.classList.add('pressed')
  window.setTimeout(() => {
    current = journey.page(next)
    if (current.screen.ending) void remember(current.screen.id)
    display(previous)
    pressed = false
  }, reduced() ? 0 : 125)
}

function choiceButton(cue: Cue, index: number) {
  const b = button('', () => choose(cue.id), 'choice')
  b.disabled = cue.locked
  const text = el('span', 'label')
  const description = el('span', 'detail')
  if (cue.change) {
    const amount = Math.abs(cue.change)
    const cost = cue.change < 0
    description.append(el('span', cost ? 'cost' : 'gain', `${cost ? '−' : '+'}${sparkCount(amount)}`))
    if (cue.detail) description.append(el('i', '', '·'))
  }
  description.append(el('span', !cue.locked && ['share', 'thaw', 'summon'].includes(cue.id) ? 'gain' : '', cue.detail))
  text.append(el('strong', '', cue.label), description)
  b.append(icon(cue.icon), text, el('kbd', '', cue.locked ? '×' : String(index + 1)))
  b.addEventListener('focus', () => select(index))
  b.addEventListener('pointerenter', e => {
    if (!cue.locked && !pressed && e.pointerType === 'mouse') select(index)
  })
  return b
}

function select(index: number) {
  selected = index
  cards.forEach((card, i) => card.classList.toggle('selected', i === index))
}

function display(previous?: Page) {
  const { screen, lines, actions } = current
  $('title').textContent = screen.title
  $('lines').replaceChildren(...lines.map(text => el('p', '', text)))
  const endingChoices = [
    { id: 'replay', label: 'Play again', icon: 'boot', detail: 'Start a new journey', change: 0, locked: false },
    { id: 'journal', label: 'View journal', icon: 'journal', detail: `${seen.size} of ${journey.endings.length} endings`, change: 0, locked: false },
  ]
  cards = (screen.ending ? endingChoices : actions).map(choiceButton)
  $('choices').replaceChildren(...cards)
  $('lastKey').textContent = String(cards.length)
  setStage(current, previous)
  paintHud(current, previous)
  arrive(current, previous)
  select(cards.findIndex(b => !b.disabled))
  if (previous && !reduced()) {
    $('passage').animate([{ opacity: 0.3, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], { duration: 260 })
    cards.forEach((card, i) => card.animate([{ translate: '0 10px', opacity: 0.2 }, { translate: '0 0', opacity: 1 }],
      { duration: 220, fill: 'backwards', delay: 35 * i, easing: 'ease-out' }))
  }
}

function onKey(e: KeyboardEvent) {
  if (e.altKey || e.ctrlKey || e.metaKey || e.defaultPrevented) return
  const key = e.key.toLowerCase()
  if (book.open) {
    if (!e.repeat && (key === 'j' || key === 'p')) {
      if ((key === 'j' && book.dataset.page === 'journal') || (key === 'p' && book.dataset.page === 'party')) book.close()
      else if (key === 'j') journal()
      else showParty(current)
      e.preventDefault()
    }
    return
  }
  if (pressed || e.repeat) return
  if (key === 'escape') showSettings(restart)
  else if (key === 'j') journal()
  else if (key === 'p') showParty(current)
  else if (key === 'r' && current.screen.ending) restart()
  else if (key === 'enter' || key === ' ') {
    if (document.activeElement?.closest('header')) return
    cards[selected].click()
  } else if (key.startsWith('arrow')) {
    const by = key === 'arrowright' || key === 'arrowdown' ? 1 : -1
    let index = selected
    do index = (index + by + cards.length) % cards.length
    while (cards[index].disabled)
    cards[index].focus({ preventScroll: true })
  } else if (/^[123]$/.test(key)) cards[Number(key) - 1]?.click()
  else return
  e.preventDefault()
}

function state() {
  const { screen, chapter, flags, members, actions, sparks } = current
  return {
    screen: screen.id, title: screen.title, chapter, ending: screen.ending?.kind ?? null,
    hero: config.names.hero, party: members.map(k => config.names[k]), sparks,
    pack: Object.entries(current.pack).filter(([, held]) => held).map(([item]) => item),
    choices: actions.map(a => a.id), locked: actions.filter(a => a.locked).map(a => a.id),
    selected: selected + 1, flags, endings: [...seen],
    modal: book.open ? $('bookTitle').textContent : null,
    accent: document.documentElement.style.getPropertyValue('--accent'),
    background: document.documentElement.style.getPropertyValue('--background'),
  }
}

declare global {
  interface Window { __game: { ready: boolean, state(): object } }
}

window.__game = { ready: false, state }
document.title = config.names.game
setReducedMotion(matchMedia('(prefers-reduced-motion: reduce)').matches)
useVariant(config.look.variant)
$('journal').append(icon('journal'))
$('journal').onclick = journal
$('settings').onclick = () => showSettings(restart)
$('party').onclick = $('player').onclick = () => showParty(current)
window.addEventListener('keydown', onKey)
display()
await Promise.all([...document.images].map(img => img.decode()))
window.__game.ready = true
host.ready()
