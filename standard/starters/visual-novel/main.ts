import {
  type Play, type Choice, startPlay, choosePlay, advance, offered, historyOf, hereOf, takenOn,
} from '@pof-std/story-engine'
import { story, names, tuning, target, goal } from './story.ts'
import { animate, burst, color, element, finishTyping, icon, lights, typeLine } from './effects.ts'
import { album, art, connect, journal, settings, preferences } from './journal.ts'
import theme from './theme.json' with { type: 'json' }

const stage = element('stage')
const actions = element('actions')
const panel = element<HTMLDialogElement>('panel')
const meter = element<HTMLButtonElement>('meter')
const portrait = element<HTMLImageElement>('portrait')
const postcard = element<HTMLImageElement>('postcard')
const poses = { neutral: 'offer', sad: 'sad', glad: 'glad', surprised: 'hope' }
const time: Record<string, string> = {
  's-1': '23:54', 's-2': '23:55', 's-3': '23:56', 's-4': '23:57', 's-11': '23:57', 's-5': '23:57',
  's-6': '23:58', 's-7': '23:59', 's-8': '06:12', 's-9': '11:25', 's-10': '23:54',
}

let play = startPlay(story)!
let busy = false
let text = ''
let buttons: HTMLButtonElement[] = []
const here = () => hereOf(play.walk)!
const current = () => story.screens.find(screen => screen.id === here().screen)!
const instant = () => preferences.instant || preferences.reduced

function updateTrust(previous?: number) {
  const trust = Number(here().flags.trust)
  const count = Math.min(trust, target)
  const change = count - Math.min(previous ?? trust, target)
  const stars = Array.from({ length: target }, (_, i) => {
    const star = icon('star')
    star.classList.toggle('on', i < count)
    star.classList.toggle('ring', change > 0 && i === count - 1)
    return star
  })
  element('stars').replaceChildren(...stars)
  meter.title = `${goal} · ${count}/${target}`
  meter.setAttribute('aria-label', meter.title + '. Open journal')
  const note = element('change')
  note.classList.remove('notice')
  if (change) {
    note.textContent = (change > 0 ? '+' : '−') + Math.abs(change) + ' ' + names.meter
    element('announce').textContent = meter.title
    animate(note, 'notice')
    if (change < 0) animate(meter, 'shake')
  }
}

function ticket(key: string, label: string, act: () => void, lock?: string) {
  const btn = document.createElement('button')
  btn.type = 'button'
  btn.className = 'ticket deal'
  const stub = document.createElement('span')
  stub.className = 'stub'
  if (lock) stub.append(icon('lock'))
  else if (key === 'Enter') stub.append(icon('arrow'))
  else stub.textContent = key
  const body = document.createElement('span')
  body.className = 'reply'
  body.textContent = label
  if (lock) {
    const note = document.createElement('small')
    note.textContent = lock
    body.append(note)
    btn.disabled = true
  }
  btn.append(stub, body)
  btn.setAttribute('aria-keyshortcuts', key)
  btn.addEventListener('click', () => {
    if (busy) return
    busy = true
    btn.classList.add('selected')
    burst(btn)
    setTimeout(() => {
      busy = false
      act()
    }, preferences.reduced ? 0 : 140)
  })
  actions.append(btn)
  buttons.push(btn)
  return btn
}

function hint(keys: string[], label: string) {
  // A phone has no keys to name.
  if (matchMedia('(pointer: coarse)').matches) {
    element('instructions').textContent = label.replace('or click', 'Tap')
    return
  }
  element('instructions').replaceChildren(...keys.map(k => {
    const key = document.createElement('kbd')
    key.textContent = k
    return key
  }), label)
}

function sceneActions(ending?: string, letter?: string[]) {
  const screen = current()
  actions.replaceChildren()
  buttons = []
  if (ending) {
    const caption = document.createElement('div')
    caption.className = 'caption'
    caption.textContent = `Ending ${['good', 'neutral', 'bad'].indexOf(ending) + 1} of 3`
    const title = document.createElement('h2')
    title.textContent = screen.title
    caption.append(title)
    actions.append(caption)
    ticket('Enter', 'Play again', restart)
    hint(['Enter'], 'or click to replay')
    return
  }
  // Page through the whole screen at once, including the handwritten note.
  const next = () => step(advance(story, { ...play, line: screen.lines.length }))
  if (letter) {
    const message = ticket('Enter', letter[0], next)
    message.classList.add('note-card')
    const signature = document.createElement('small')
    signature.textContent = '— ' + letter[1]
    message.querySelector('.reply')!.append(signature)
    hint(['Space'], 'or click to continue')
    return
  }
  if (screen.next) {
    const read = ticket('Enter', 'Hold it to the light', next)
    read.classList.add('inspect')
    const stamp = document.createElement('small')
    stamp.textContent = names.hero + '   →   ' + names.destination
    read.querySelector('.reply')!.prepend(stamp)
    hint(['Space'], 'or click to inspect')
    return
  }
  const options = offered(screen, here().flags, takenOn(play.walk))
  const listed = screen.choices.filter(c => options.includes(c) || c.closed === 'lock')
  listed.forEach((choice: Choice, i) => {
    const lock = options.includes(choice) ? undefined : choice.closedNote
    ticket(String(i + 1), choice.label, () => step(choosePlay(story, play, choice.id)), lock)
  })
  hint(buttons.flatMap((btn, i) => btn.disabled ? [] : [String(i + 1)]), 'or click to choose')
}

function draw(previous?: number, rewound = false) {
  const screen = current()
  const kind = screen.ending?.kind
  const hasEnding = !!kind
  stage.dataset.ending = kind ?? ''
  stage.dataset.screen = screen.id
  element('clock').textContent = time[screen.id]
  element('place').textContent = kind === 'good' ? names.destination : names.platform
  element('platform').style.setProperty('--light', String(1 - .04 * (play.walk.length - 1)))
  element('undo').hidden = play.walk.length === 1
  updateTrust(previous)

  // historyOf resolves conditional lines against the flags on arrival.
  const lines = historyOf(story, { ...play, line: screen.lines.length })
    .flatMap(entry => entry.kind === 'line' && entry.screen === screen.id ? [entry] : [])
  const speech = lines.find(entry => entry.roleId === 'conductor')
  const line = screen.lines.find(l => l.id === speech?.lineId)
  const letter = screen.id === 's-11' ? lines.slice(0, 2).map(l => l.text) : undefined
  text = speech?.text ?? lines.map(l => l.text).join(' ')
  element('objective').hidden = play.walk.length !== 1
  element('speaker').textContent = hasEnding ? 'Epilogue' : names.conductor
  element('cast').hidden = hasEnding
  postcard.hidden = !hasEnding
  if (kind) {
    postcard.src = `./art/${art[kind]}.webp`
    album.collect(screen.id)
  } else {
    const name = poses[line?.pose as keyof typeof poses] ?? poses.neutral
    portrait.src = `./art/${name}.webp`
    portrait.style.animation = 'none'
    portrait.getBoundingClientRect()
    portrait.style.removeProperty('animation')
  }
  if (!rewound && (kind || screen.lines.some(l => l.beat === 'flash'))) animate(element('flare'), 'flash')
  typeLine(text, instant() || rewound || screen.id === story.start)
  sceneActions(kind, letter)
}

function step(to: Play) {
  const old = Number(here().flags.trust)
  play = to
  draw(old)
}

function restart() {
  play = startPlay(story)!
  draw()
}

function rewind(index = play.walk.length - 2) {
  if (busy || index < 0) return
  play = { walk: play.walk.slice(0, index + 1), line: 0, future: [] }
  draw(undefined, true)
}

function log() {
  journal(play, rewind)
}

function handleKey(event: KeyboardEvent) {
  if (event.ctrlKey || event.altKey || event.metaKey || panel.open || event.repeat || busy) return
  const key = event.key
  const index = buttons.findIndex(btn => btn === document.activeElement)
  if (key === 'Tab') return
  if (key === 'Escape') settings(restart)
  else if (key.toLowerCase() === 'l') log()
  else if (key === 'Backspace' || key === 'ArrowLeft') rewind()
  else if (/^[123]$/.test(key)) buttons[Number(key) - 1]?.click()
  else if (key === 'ArrowDown' || key === 'ArrowUp') {
    const direction = key === 'ArrowDown' ? 1 : -1
    let at = index < 0 && direction < 0 ? 0 : index
    do { at = (at + direction + buttons.length) % buttons.length } while (buttons[at].disabled)
    buttons[at].focus({ preventScroll: true })
  } else if (key === 'Enter' || key === ' ') {
    if (document.activeElement instanceof HTMLButtonElement && index < 0) return
    if (key === ' ' && buttons.length > 1 && finishTyping()) event.preventDefault()
    else if (index >= 0) buttons[index].click()
    else if (buttons.length === 1) buttons[0].click()
    else buttons.find(btn => !btn.disabled)?.focus({ preventScroll: true })
  } else return
  event.preventDefault()
}

const api = {
  ready: false,
  state: () => ({
    screen: here().screen, ending: current().ending ?? null, flags: here().flags,
    trustNeeded: target, hero: names.hero, conductor: names.conductor,
    clock: time[here().screen], text, options: buttons.map(b => b.disabled ? null : b.querySelector<HTMLElement>('.reply')!.innerText),
    collected: [...album.seen], variant: theme.variants[preferences.look]?.id, menu: panel.open,
  }),
}
declare global { interface Window { __game: { ready: boolean, state(): object } } }
window.__game = api

document.title = element('title').textContent = names.game
element('stat').textContent = names.meter
element('objective').querySelector('span')!.textContent = goal
element('undo').onclick = () => rewind()
element('log').onclick = meter.onclick = log
element('options').onclick = () => settings(restart)
element('line').onclick = finishTyping
element('dismiss').onclick = () => panel.close()
panel.addEventListener('click', e => {
  const box = panel.getBoundingClientRect()
  if (e.clientX < box.left || e.clientX > box.right || e.clientY < box.top || e.clientY > box.bottom) panel.close()
})
document.addEventListener('keydown', handleKey)
document.documentElement.classList.toggle('reduce', preferences.reduced)
lights()
color(preferences.look)
draw()

const host = connect()
// Decode the first frame before raising ready. The other poses can load in the background.
const preload = (file: string) => {
  const img = new Image()
  img.src = './art/' + file + '.webp'
  return img.decode()
}
await Promise.all(['platform', 'offer', 'frame', 'ticket'].map(preload))
api.ready = true
void host.then(client => client?.ready())
void Promise.all(['sad', 'glad', 'hope', ...Object.values(art)].map(preload))
