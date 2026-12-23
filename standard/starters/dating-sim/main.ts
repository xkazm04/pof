import {
  chooseOnWalk, follow, hereOf, historyOf, offered, startWalk,
} from '@pof-std/story-engine'
import { buildWeek, days, people, words, type Stage } from './story.ts'
import { button, el, get, lightUp, picture, setPalette, showScene } from './stage.ts'
import { collect, discovered, ready } from './album.ts'
import { notebook } from './diary.ts'
import theme from './theme.json'

const { game, stage } = buildWeek(theme)
const { names } = theme
const byId = new Map(game.screens.map(s => [s.id, s]))
const endings = game.screens.filter(s => s.ending)
const actions = get('#actions')
const dialog = get<HTMLDialogElement>('dialog')
const pages = get('#pages')
let walk = startWalk(game)!
let variant = theme.variant
let ring: number | undefined
let lastPress = -Infinity

const story = () => {
  const step = hereOf(walk)!
  const screen = byId.get(step.screen)!
  return { step, screen, cue: stage[screen.id], options: offered(screen, step.flags) }
}

// Each short scene reads as a single page. Let the engine select its lines and diary entries.
const history = () => historyOf(game, { walk, line: Infinity, future: [] })

function status() {
  const { step, screen, cue, options } = story()
  return {
    day: days[cue.day], scene: screen.id, title: screen.title, hero: names.hero,
    hearts: people.map(p => ({ name: names[p], score: step.flags[p] })), goal: theme.tuning.hearts,
    ending: screen.ending ?? null, choices: options.map(o => o.label),
    overlay: dialog.open ? get('#modal-title').textContent : null, variant,
  }
}

declare global {
  interface Window { __game: { ready: boolean, state(): object } }
}
window.__game = { ready: false, state: status }
document.title = names.game
get('h1').append(picture('phone'), el('span', '', names.game))
setPalette(variant)

function next(i: number, automatic = false) {
  if (dialog.open || (!automatic && performance.now() - lastPress < 180)) return
  const { screen, options } = story()
  if (options.length ? !options[i] : i !== 0) return
  lastPress = performance.now()
  if (screen.ending) return restart()
  if (document.activeElement?.closest('header')) get('#game').focus({ preventScroll: true })
  walk = options.length ? chooseOnWalk(game, walk, options[i].id) : follow(game, walk)
  render()
}

function restart() {
  dialog.close()
  walk = startWalk(game)!
  render()
}

function heading(cue: Stage) {
  get('#day').textContent = days[cue.day]
  const week = get('#week')
  week.replaceChildren(...days.map((_, i) => el('i', i <= cue.day ? 'passed' : '')))
  week.setAttribute('aria-label', 'Day ' + (cue.day + 1) + ' of 7')
  const { screen } = story()
  const goal = screen.ending
    ? endings.filter(s => discovered(s.id)).length + ' of ' + endings.length + ' endings found'
    : words(theme, theme.goal.hint)
  get('#goal').textContent = goal
}

function choice(label: string, i: number, cue: Stage) {
  const pair = cue.cast === 'both'
  const color = (pair ? people[i] : cue.cast) ?? 'gold'
  const b = button('', () => next(i), 'choice ' + color)
  b.append(el('kbd', '', String(i + 1)))
  if (pair) {
    const icon = cue.day === 6 ? 'phone' : i === 0 ? 'headphones' : 'camera'
    b.append(picture(i === 2 ? 'star' : icon))
  }
  b.append(el('span', '', label))
  b.onpointerenter = b.onfocus = () => lightUp(i)
  b.onpointerleave = b.onblur = () => lightUp()
  return b
}

function render() {
  window.clearTimeout(ring)
  // The buttons are about to be replaced. A keyboard on one of them moves to the first new one.
  const keyboard = !!actions.querySelector(':focus-visible')
  lightUp()
  const { step, screen, cue, options } = story()
  if (screen.ending) void collect(screen.id)
  heading(cue)
  showScene(screen.locationId, cue, step.flags, walk.at(-2)?.flags ?? step.flags, !!screen.ending)
  const copy = get('#words')
  copy.replaceChildren()
  if (screen.ending) {
    copy.append(el('h2', '', screen.ending.name))
  } else if (cue.ringing) {
    copy.append(el('h2', '', screen.title + '…'))
  }
  const lines = history().flatMap(h => h.kind === 'line' && h.step === walk.length - 1 ? [h.text] : [])
  copy.append(el('p', '', lines.join(' ')))
  actions.replaceChildren(...options.map((opt, i) => choice(opt.label, i, cue)))
  if (!options.length) {
    const label = screen.ending ? 'Play again' : cue.ringing ? 'Listen' : days[cue.day + 1]
    const b = button(label, () => next(0), 'choice forward')
    b.append(el('i', 'arrow'))
    actions.append(b)
    if (screen.ending) actions.append(button('Endings', diary, 'choice gold forward'))
  }
  if (keyboard) actions.querySelector('button')!.focus({ preventScroll: true })
  if (cue.ringing) waitForAnswer()
  // A phone has no keys to name.
  const touch = matchMedia('(pointer: coarse)').matches
  const hint = options.length ? (touch ? 'Tap a choice' : 'Press ' + options.map((_,i) => i+1).join(' / ') + ' or tap a choice')
    : screen.ending ? get('#goal').textContent + (touch ? '' : '   ·   R to replay') : touch ? 'Tap to continue' : 'Space or tap to continue'
  get('footer').textContent = hint
  get('#game').scrollTop = 0
}

// The call rings on while nobody is looking, and answers itself once the page is back.
function waitForAnswer() {
  const ms = theme.tuning.answerMs
  if (ms > 0 && !document.hidden) ring = window.setTimeout(() => next(0, true), ms)
}

function modal(title: string, ...content: HTMLElement[]) {
  window.clearTimeout(ring)
  get('#modal-title').textContent = title
  pages.replaceChildren(...content)
  if (!dialog.open) dialog.showModal()
  pages.scrollTop = 0
  get('.close').focus()
}

function diary() {
  modal('Diary', notebook(game, stage, walk, !!story().screen.ending))
}

function menu() {
  const tips = el('p', 'tips', words(theme, 'Spend time with {music} and {photo}. Get {hearts} hearts with someone and call them on Sunday for a date.'))
  const buttons = el('div', 'settings')
  const skin = theme.variants.find(v => v.id === variant)
  if (theme.variants.length > 1) {
    buttons.append(button('Look · ' + skin?.label, () => {
      const current = theme.variants.findIndex(v => v.id === variant)
      variant = theme.variants[(current + 1) % theme.variants.length].id
      setPalette(variant)
      menu()
    }))
  }
  buttons.append(button('Restart week', () => {
    modal('Start over?', el('p', 'tips', 'This week’s choices will be lost. Your endings stay in the diary.'),
      button('Restart week', restart), button('Keep playing', () => dialog.close()))
  }))
  modal('Menu', tips, buttons, el('p', 'keys', '1–3 to choose · Arrows and Enter · Space to continue · D for diary · Esc to close'))
}

get('#journal').onclick = diary
get('#menu').onclick = menu
get('.close').onclick = () => dialog.close()
dialog.onclick = e => { if (e.target === dialog) dialog.close() }
dialog.onclose = () => {
  if (story().cue.ringing) waitForAnswer()
}

document.addEventListener('visibilitychange', () => {
  window.clearTimeout(ring)
  if (story().cue.ringing && !dialog.open) waitForAnswer()
})

window.addEventListener('keydown', e => {
  if (e.altKey || e.ctrlKey || e.metaKey || e.repeat) return
  if (dialog.open) {
    if (e.code === 'KeyD') dialog.close()
    return
  }
  const buttons = Array.from(actions.querySelectorAll('button'))
  const selected = buttons.findIndex(b => b === document.activeElement)
  // Physical number keys also work on layouts with accented letters on the top row.
  const digit = e.code.startsWith('Digit') ? e.code.slice(-1) : e.key
  if (e.code === 'KeyD') diary()
  else if (e.code === 'Escape') menu()
  else if (/^[123]$/.test(digit) && !story().screen.ending) next(Number(digit) - 1)
  else if (e.code === 'KeyR' && story().screen.ending) restart()
  else if (e.key.startsWith('Arrow')) {
    const dir = e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 1
    buttons[selected < 0 ? (dir > 0 ? 0 : buttons.length - 1) : (selected + dir + buttons.length) % buttons.length]?.focus()
  } else if (e.key === 'Enter' || e.code === 'Space') {
    if (document.activeElement?.tagName === 'BUTTON') return
    if (buttons.length === 1) next(0)
    else if (!story().screen.ending) buttons[0]?.focus()
  } else return
  e.preventDefault()
})

render()
window.__game.ready = true
ready()
