import { connectHost, makeSave } from '@pof-std/engine-host'
import { startWalk, type Choice } from '@pof-std/story-engine'
import manifest from './game.poof.json'
import theme from './theme.json'
import { buildStory, places, signals } from './story.ts'
import { lightDelta, read, take } from './play.ts'
import { setPalette, setPlate, feedback, setMotion, fitTitle } from './stage.ts'
import { enableSound, pauseSound, soundScene } from './sound.ts'

const game = buildStory(theme)
const host = connectHost(window.parent, { gameId: manifest.id, engineVersion: '0.1.0' })
const max = theme.tuning.light
const { names, twist } = theme
const endings = game.screens.filter(s => s.ending)
const discovered = new Set<string>()
let walk = startWalk(game)!
let page = read(game, walk)
let selected = 0
let lastPick = -Infinity
let sound = false

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
const panel = $<HTMLDialogElement>('panel')
const style = $<HTMLSelectElement>('style')
const motion = $<HTMLInputElement>('still')
const music = $<HTMLInputElement>('music')
const two = (n: number) => String(n).padStart(2, '0')
const item = (tag: string, text = '') => Object.assign(document.createElement(tag), { textContent: text })
const objective = theme.goal.rescueRequired ? `Escape with ${names.missing} before dark.` : theme.goal.text

function power(previous: number) {
  $('amount').textContent = [page.light, max].join(max > 9 ? '/' : ' / ')
  $('bars').replaceChildren(...Array.from({ length: max }, (_, i) => {
    const bar = item('i')
    if (i < page.light) bar.classList.add('on')
    if (previous <= i && i < page.light) bar.classList.add('relit')
    if (page.light <= i && i < previous) bar.classList.add('spent')
    return bar
  }))
  $('power').classList.toggle('low', page.light < 3)
}

function writeCopy() {
  $('copy').replaceChildren()
  page.lines.forEach((line, i) => {
    if (i) $('copy').append(' ')
    for (const piece of line.split(/(“[^”]*”)/g)) {
      $('copy').append(piece.startsWith('“') ? item('em', piece) : piece)
    }
  })
}

function select(index: number, focus = false) {
  const buttons = Array.from($('choices').querySelectorAll('button'))
  selected = (index + buttons.length) % buttons.length
  buttons.forEach((button, n) => button.classList.toggle('selected', n === selected))
  if (focus) buttons[selected].focus({ preventScroll: true })
}

function button(label: string, i: number, choice?: Choice) {
  const el = document.createElement('button')
  el.className = 'choice'
  el.append(item('b', String(i + 1)), item('span', label))
  const cost = choice ? lightDelta(choice, page.light, max) : 0
  const danger = cost < 0 && page.light + cost <= 0
  if (cost) {
    const price = item('span')
    price.className = 'price'
    price.innerHTML = '<svg aria-hidden="true"><use href="#lamp"/></svg>'
    price.prepend((cost > 0 ? '+' : '−') + Math.abs(cost))
    if (danger) {
      price.classList.add('danger')
      el.title = 'This will put out the last light.'
    }
    el.append(price)
  }
  el.setAttribute('aria-label', [i + 1, label, cost ? cost + ' light' : '', el.title].join(' ').trim())
  el.addEventListener('pointermove', e => { if (e.pointerType === 'mouse') select(i) })
  el.addEventListener('focus', () => select(i))
  el.addEventListener('click', () => act(i))
  return el
}

function render(previousLight = page.light) {
  // A number key can change scenes while a toolbar control has focus.
  if (document.activeElement?.closest('nav')) (document.activeElement as HTMLElement).blur()
  const { screen, choices, actions } = page
  const { ending, locationId, title } = screen
  const place = places[locationId as keyof typeof places]
  const endNumber = endings.findIndex(s => s.id === screen.id) + 1
  $('game').dataset.art = locationId
  $('game').dataset.ending = ending?.kind ?? ''
  $('place').textContent = ending
    ? `Ending ${two(endNumber)} / ${two(endings.length)}`
    : `Scene ${two(actions.length + 1)}  ·  ${place}`
  $('title').replaceChildren(item('span', title))
  fitTitle(title)
  $('objective').textContent = ending ? 'Outcome' : 'Objective'
  $('goal').textContent = ending ? verdict() : objective
  power(previousLight)
  writeCopy()
  $('choices').replaceChildren(...(ending
    ? [button('Play again', 0), button(`Endings found  ·  ${discovered.size} / ${endings.length}`, 1)]
    : choices.map((c, i) => button(c.label, i, c))))
  select(0)
  setPlate(locationId, page.light, max, twist, { select, act })
  soundScene(locationId, twist)
}

function verdict(id = page.screen.id) {
  switch (id) {
    case 's-90': return 'You both escaped.'
    case 's-91': return theme.goal.rescueRequired ? 'Rescue failed.' : 'You escaped alone.'
    case 's-92': return 'The imitation got out.'
    case 's-93': return 'You never left.'
    default: return names.missing + ' escaped without you.'
  }
}

function restart() {
  lastPick = performance.now()
  panel.close()
  walk = startWalk(game)!
  page = read(game, walk)
  render()
  feedback('restart', 0, '')
}

function act(index: number) {
  if (panel.open || performance.now() - lastPick < 280) return
  if (page.screen.ending) {
    if (index === 0) restart()
    else if (index === 1) showPanel('endings')
    return
  }
  const action = page.choices[index]
  if (!action) return
  lastPick = performance.now()
  const previous = page.light
  walk = take(game, walk, action)
  page = read(game, walk)
  if (page.screen.ending && !discovered.has(page.screen.id)) {
    discovered.add(page.screen.id)
    saveEndings()
  }
  render(previous)
  feedback(page.screen.locationId, page.light - previous, pickup(action.id))
}

function pickup(action: string) {
  if (!page.light) return ''
  switch (action) {
    case 'pocket': return 'Spare fuse'
    case 'study': case 'listen': case 'tap': return `${names.missing} · ${twist.knocks} knocks`
    case 'replace': case 'divert': return 'Power restored'
    case 'untie': case 'slip': return 'Key + thread'
    case 'snap': return 'Front door key'
    default: return ''
  }
}

const hints: Record<string, string> = {
  's-90': 'Keep two lights for the lock.',
  's-91': 'Go through the door alone.',
  's-92': twist.echoAddsOne ? 'Trust the extra knock.' : 'Trust the missing knock.',
  's-93': 'Spend the very last light.',
  's-94': 'One light. Two people.',
}

function journal() {
  const { flags, actions } = page
  const inventory = [
    flags.clue === 'signal' && `${names.missing}’s signal is ${twist.knocks} knocks.`,
    flags.clue === 'fuse' && 'Spare fuse',
    flags.clue === 'warning' && signals(twist).warning,
    flags.clue === 'thread' && !walk.some(s => s.screen === 's-8') && 'Thread from the lock',
    flags.line_cut && 'Phone line disconnected',
    flags.thread_kept && 'Unbroken thread',
    walk.some(s => s.screen === 's-8') && 'Front door key',
  ].filter(Boolean)
  $('inventory').textContent = inventory.join(' · ') || objective
  $('trail').replaceChildren(...actions.map((action, i) => {
    const row = item('li', action.label)
    row.prepend(item('b', two(i + 1)))
    return row
  }))
  $('found').textContent = `Endings · ${discovered.size} / ${endings.length}`
  $('endings').replaceChildren(...endings.map((s, i) => {
    const seen = discovered.has(s.id)
    const row = item('li')
    const image = item('span', seen ? '' : '?')
    image.className = 'thumbnail'
    if (seen) image.style.backgroundImage = 'url("./art/' + s.locationId + '.webp")'
    const text = item('div')
    const label = item('strong', seen ? s.title : 'Undiscovered')
    label.prepend(item('b', two(i + 1)))
    text.append(label, item('span', seen ? verdict(s.id) : hints[s.id]))
    row.append(image, text)
    if (s.id === page.screen.id) row.setAttribute('aria-current', 'true')
    return row
  }))
}

function journalPage(showEndings: boolean) {
  $('record').hidden = showEndings
  $('endings').hidden = !showEndings
  $('recent').setAttribute('aria-pressed', String(!showEndings))
  $('found').setAttribute('aria-pressed', String(showEndings))
  panel.scrollTop = 0
}

function showPanel(view: 'journal' | 'endings' | 'menu') {
  const log = view !== 'menu'
  $('eyebrow').textContent = names.house
  $('heading').textContent = log ? `${names.hero}’s Journal` : names.game
  $('settings').hidden = log
  $('log').hidden = !log
  if (log) {
    journal()
    journalPage(view === 'endings')
  }
  panel.showModal()
  panel.scrollTop = 0
}

function toggleSound() {
  sound = enableSound(!sound)
  if (sound) soundScene(page.screen.locationId, twist)
  music.checked = sound
  $('sound').setAttribute('aria-pressed', String(sound))
  $('sound').title = `Turn sound ${sound ? 'off' : 'on'} (M)`
  $('sound').querySelector('use')!.setAttribute('href', sound ? '#speaker' : '#muted')
}

$('journal').onclick = () => showPanel('journal')
$('recent').onclick = () => journalPage(false)
$('found').onclick = () => journalPage(true)
$('menu').onclick = () => showPanel('menu')
$('close').onclick = $('resume').onclick = () => panel.close()
$('restart').onclick = restart
$('sound').onclick = music.onchange = toggleSound
document.addEventListener('visibilitychange', () => pauseSound(document.hidden))
host.onLifecycle(event => pauseSound(event === 'pause' || event === 'hidden'))
$('help').textContent = 'Pick an action by number, click or tap. Bulbs mark light spent or gained. At zero, the house keeps you. Take your time reading.'
for (const variant of theme.variants) style.add(new Option(variant.label, variant.id))
style.value = theme.variant
style.onchange = () => setPalette(theme, style.value)
motion.checked = matchMedia('(prefers-reduced-motion: reduce)').matches
motion.onchange = () => setMotion(motion.checked)
panel.onclick = e => {
  const box = panel.getBoundingClientRect()
  if (e.target === panel && (e.clientX < box.left || e.clientX > box.right || e.clientY < box.top || e.clientY > box.bottom)) panel.close()
}

window.addEventListener('keydown', e => {
  if (e.altKey || e.ctrlKey || e.metaKey) return
  const key = e.key.toLowerCase()
  if (e.repeat) {
    if (key === 'enter' || key === ' ') e.preventDefault()
    return
  }
  if (panel.open) {
    if (key === 'j' && !$('log').hidden) panel.close()
    return
  }
  if (/^[123]$/.test(key)) act(Number(key) - 1)
  else if (key === 'arrowup' || key === 'arrowleft') select(selected - 1, true)
  else if (key === 'arrowdown' || key === 'arrowright') select(selected + 1, true)
  else if (key === 'j') showPanel('journal')
  else if (key === 'm') toggleSound()
  else if (key === 'r' && page.screen.ending) restart()
  else if (key === 'escape') showPanel('menu')
  else if (key === 'enter' || key === ' ') {
    if (document.activeElement?.closest('nav')) return
    act(selected)
  } else return
  e.preventDefault()
})

// Only the ending collection survives a reload. Each run begins in the foyer.
const started = performance.now()
function saveEndings() {
  const doc = makeSave({
    gameId: manifest.id, gameRev: manifest.version, slot: 'manual-1', v: 1,
    playMs: Math.round(performance.now() - started), at: new Date().toISOString(),
    payload: { endings: Array.from(discovered) },
  })
  void host.saves.put('host', doc)
}

async function connect() {
  const welcome = await host.hello()
  if (!welcome.ok) return
  host.ready()
  if (!welcome.value.stores.includes('host')) return
  const saved = await host.saves.get('manual-1')
  if (saved.ok && saved.value.v === 1) {
    const ids = (saved.value.payload as { endings?: unknown })?.endings
    if (Array.isArray(ids)) {
      for (const screen of endings) if (ids.includes(screen.id)) discovered.add(screen.id)
      if (panel.open) journal()
    }
  }
}

function state() {
  return {
    screen: page.screen.id, title: page.screen.title, ending: page.screen.ending ?? null,
    light: page.light, max, hero: names.hero, variant: style.value, selected: selected + 1,
    choices: page.choices.map(c => c.label), steps: page.actions.length,
    found: [...discovered], panel: panel.open ? $('heading').textContent : null,
    flags: { ...page.flags }, sound, reducedMotion: motion.checked,
  }
}

declare global {
  interface Window { __game: { ready: boolean; state: typeof state } }
}
window.__game = { ready: false, state }
document.title = names.game
setPalette(theme, theme.variant)
setMotion(motion.checked)
render()
window.__game.ready = true
// A sandboxed game cannot always take keyboard focus on its own.
const showFocus = () => $('game').classList.toggle('focused', document.hasFocus())
window.addEventListener('focus', showFocus)
window.addEventListener('blur', showFocus)
showFocus()
void connect()
