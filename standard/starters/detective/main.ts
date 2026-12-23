import { connectHost, makeSave } from '@pof-std/engine-host'
import manifest from './game.poof.json' with { type: 'json' }
import { bags, openCase, scene, suspects, theme } from './case.ts'
import { confirmation, entries, header, notebook, page } from './view.ts'
import { atmosphere, sparkle, record, reveal } from './effects.ts'

const host = connectHost(window.parent, { gameId: manifest.id, engineVersion: '0.1.0' })
const greeting = host.hello()
// The cases solved on this and earlier visits. Only their ids are saved, never a run.
const solved = new Set<string>()
const stored = greeting.then(async reply => {
  if (!reply.ok || !reply.value.stores.includes('host')) return false
  const save = await host.saves.get('auto-1')
  if (save.ok && save.value.v === 1 && Array.isArray(save.value.payload)) {
    for (const id of save.value.payload) if (theme.variants.some(v => v.id === id)) solved.add(id)
  }
  return true
})

async function remember(id: string) {
  if (solved.has(id)) return
  solved.add(id)
  if (await stored) {
    await host.saves.put('host', makeSave({
      gameId: manifest.id, gameRev: manifest.version, slot: 'auto-1', v: 1,
      payload: [...solved], playMs: Math.round(performance.now()), at: new Date().toISOString(),
    }))
  }
}

const main = document.querySelector('main')!
const hud = document.querySelector('header')!
const book = document.querySelector('dialog')!
const notice = document.querySelector<HTMLElement>('#notice')!
for (const [k, color] of Object.entries(theme.palette)) {
  document.documentElement.style.setProperty('--' + k, color)
}
document.title = theme.names.game

let variant = 0
let game = openCase(theme.variants[variant])
let selected = 1
let paused = false
let timeout = 0

function state() {
  const { id, title, ending } = game.get()
  const picking = id === scene.luggage ? bags : suspects
  return {
    screen: id, title, variant: theme.variants[variant].id, outcome: ending?.kind ?? null, casebook: book.open,
    solved: [...solved],
    selected: main.classList.contains('board') ? picking[selected] : null,
    questionsLeft: game.left, interviewed: game.heard,
    choices: game.choices.map(c => c.id), flags: { ...game.flags },
  }
}
declare global {
  interface Window { __game: { ready: boolean, state(): object } }
}
window.__game = { ready: false, state }

function say(text: string) {
  clearTimeout(timeout)
  notice.textContent = text
  notice.classList.add('visible')
  timeout = window.setTimeout(() => notice.classList.remove('visible'), 2100)
}

function render() {
  const { id, ending } = game.get()
  if (id === scene.solved) void remember(theme.variants[variant].id)
  const selecting = [scene.lounge, scene.accuse, scene.luggage].includes(id)
  main.className = ending ? 'final' : selecting ? 'board' : 'interview'
  document.body.dataset.view = ending ? 'ending' : id === scene.luggage ? 'luggage' :
    id === scene.accuse ? 'accuse' : id === scene.lounge ? 'home' : 'talk'
  hud.hidden = !!ending
  hud.innerHTML = ending ? '' : header(game)
  main.innerHTML = page(game, selected, solved.size)
  main.setAttribute('aria-label', game.get().title)
  // The host's sandbox only allows focus changes after the player enters the frame.
  if (document.hasFocus()) main.focus({ preventScroll: true })
  window.scrollTo(0, 0)
}

function pick(index: number) {
  if (paused || book.open || !main.classList.contains('board')) return
  const changed = selected !== (index + 3) % 3
  selected = (index + 3) % 3
  main.querySelectorAll('[data-pick]').forEach((el, i) => el.setAttribute('aria-pressed', String(i === selected)))
  main.querySelector('[data-action="confirm"]')!.outerHTML = confirmation(game, selected)
  if (changed) sparkle(main.querySelector('[aria-pressed=true] .number')!, 9)
}

function toggleNotes() {
  if (book.open) book.close()
  else if (!game.get().ending) {
    book.innerHTML = notebook(game)
    book.showModal()
    book.scrollTop = 0
  }
}

function act(action: string) {
  if (paused) return
  notice.classList.remove('visible')
  if (action === 'book' || (book.open && action === 'back')) return toggleNotes()
  if (book.open) {
    if (action === 'compare' && game.heard.length === 3) {
      const toggle = book.querySelector('.compare')!
      const paired = toggle.getAttribute('aria-pressed') !== 'true'
      toggle.setAttribute('aria-pressed', String(paired))
      book.querySelector('#entries')!.innerHTML = entries(game, paired)
    }
    return
  }
  const { id, ending } = game.get()
  if (ending) {
    if (main.classList.contains('revealing')) return
    if (action === 'next' || action === 'retry') {
      if (action === 'next') variant = (variant + 1) % theme.variants.length
      game = openCase(theme.variants[variant])
      selected = 1
      render()
      if (action === 'next' && theme.variants.length > 1) say('New twist · ' + theme.variants[variant].label)
    }
    return
  }
  if (action === 'confirm') action = (id === scene.luggage ? bags : suspects)[selected]
  const before = game.left
  if (!game.choose(action)) {
    if (action === 'accuse' && id === scene.lounge) say('Hear all three alibis first.')
    return
  }
  if (id === scene.accuse && action !== 'back') selected = 1
  const opened = id === scene.luggage && action !== 'back'
    ? main.querySelector<HTMLImageElement>('[aria-pressed=true] .object') : null
  if (id === scene.luggage) selected = suspects.indexOf(game.flags.accused as typeof suspects[number])
  if (action === 'back' && game.get().id === scene.lounge && game.heard.length < 3) {
    selected = suspects.findIndex(who => !game.heard.includes(who))
  }
  render()
  if (opened) reveal(opened.src, !!main.querySelector('.recovered'))
  if (game.left < before) {
    record()
    say(action === 'press' ? 'Statement added to casebook' : 'Evidence added to casebook')
  }
}

document.addEventListener('click', event => {
  const target = event.target as HTMLElement
  const button = target.closest('button')
  if (button?.dataset.pick !== undefined) pick(Number(button.dataset.pick))
  else if (button?.dataset.action) act(button.dataset.action)
  else if (target === book) book.close()
})
document.addEventListener('keydown', event => {
  if (event.altKey || event.metaKey || event.ctrlKey || paused) return
  const k = event.key.toLowerCase()
  if (k === 'n' || k === 'escape') {
    event.preventDefault()
    if (!event.repeat) act(k === 'n' ? 'book' : 'back')
    return
  }
  if (event.repeat) return
  if (book.open) {
    if (k === 'c') act('compare')
    return
  }
  const focused = document.activeElement
  const press = k === 'enter' || k === ' '
  if (press && focused instanceof HTMLButtonElement && focused.matches(':focus-visible')
    && !focused.hasAttribute('data-pick')) return
  if (k === 'arrowright' || k === 'arrowleft' || ['1', '2', '3'].includes(k)) {
    if (!main.classList.contains('board')) return
    if (focused instanceof HTMLButtonElement) focused.blur()
    event.preventDefault()
    pick(k === 'arrowright' ? selected + 1 : k === 'arrowleft' ? selected - 1 : Number(k) - 1)
  } else if (press) {
    event.preventDefault()
    if (focused instanceof HTMLButtonElement && focused.hasAttribute('data-pick')) {
      const i = Number(focused.dataset.pick)
      if (selected !== i) return pick(i)
    }
    act(game.get().ending ? 'next' : main.classList.contains('board') ? 'confirm' : 'back')
  } else if (k === 'a') act('accuse')
  else if (k === 'l') act('press')
  else if (k === 'r') act('retry')
})

host.onLifecycle(event => {
  paused = event === 'pause' || event === 'hidden'
  document.body.classList.toggle('paused', paused)
})
function updateFocus() {
  document.body.classList.toggle('unfocused', !document.hasFocus())
}
window.addEventListener('focus', updateFocus)
window.addEventListener('blur', updateFocus)
updateFocus()
render()
atmosphere()
await Promise.all([...document.images].map(img => img.decode()))
window.__game.ready = true
void greeting.then(() => host.ready())
