import { advanceStepper, createStepper, FRAME_MS } from '@pof-std/engine-core'
import { connectHost, makeSave } from '@pof-std/engine-host'
import manifest from './game.poof.json' with { type: 'json' }
import { Adventure, type Place } from './adventure.ts'
import { Courtyard } from './courtyard.ts'
import { bindControls, type Command } from './controls.ts'
import { Display, type Menu } from './display.ts'
import { dialogue } from './dialogue.ts'
import { Stage } from './stage.ts'
import { Sound } from './sound.ts'
import { names, palette, preset, rules } from './theme.ts'
import { prepareUI } from './textures.ts'

declare global {
  interface Window { __game: { ready: boolean, state(): object } }
}

const root = document.querySelector<HTMLElement>('#stage')!
document.title = names.game
root.setAttribute('aria-label', names.outpost)
for (const [key, color] of Object.entries(palette)) document.documentElement.style.setProperty('--' + key, color)
function resize() {
  const x = window.innerWidth / 1280, y = window.innerHeight / 720
  const vertical = window.innerHeight > window.innerWidth * 1.03
  root.classList.toggle('vertical', vertical)
  root.style.setProperty('--mapScale', String(x))
  root.style.transform = vertical ? 'none' :
    'translate(-50%, -50%) scale(' + Math.min(x, y * 1.09) + ',' + Math.min(y, x * 1.09) + ')'
}
resize()
window.addEventListener('resize', resize)

const game = new Adventure()
const world = new Courtyard(game)
const stage = new Stage(world)
const display = new Display(world)
const sound = new Sound()
const host = connectHost(window.parent, { gameId: manifest.id, engineVersion: '0.1.0' })
const welcome = host.hello()
let menu: Menu | undefined
let saved = false
let endLock = 0
let hostPaused = false, windowPaused = false
let played = 0
let last = performance.now()
let buffer: { choice: number, frames: number } | undefined

window.__game = {
  ready: false,
  state: () => ({
    page: game.page, menu, hero: names.hero, ...game.run, maxHp: rules.maxHp,
    pos: [Math.round(world.hero.x), Math.round(world.hero.y)], target: world.destination ?? world.target.id,
    voice: game.voice, steel: game.steel,
    ...(game.page === 'combat' || game.page === 'lost' ? {
      round: game.duel.round, ap: game.duel.ap, shield: game.duel.shield, enemyHp: game.duel.hp,
      intent: game.intent.damage, incoming: game.incoming, beat: game.beat, delay: game.delay } : {}),
    variant: preset?.id, accent: palette.accent, scarf: palette.scarf, saved,
    muted: sound.muted, paused: !!menu || hostPaused || windowPaused,
    elapsed: Math.round(played / 60),
  }),
}

game.signal = event => {
  stage.cue(event)
  display.cue(event)
  sound.cue(event, game.run.secondToll)
  if (event.kind === 'win' || event.kind === 'lose') endLock = 25
}

function restart(data?: unknown) {
  if (!world.restore(data)) return false
  stage.reset()
  display.reset()
  controls.reset()
  menu = buffer = undefined
  played = endLock = 0
  return true
}

async function save() {
  const doc = makeSave({
    gameId: manifest.id, gameRev: manifest.version, slot: 'manual-1', v: 1,
    playMs: Math.round(played * FRAME_MS), payload: world.checkpoint(), at: new Date().toISOString(),
  })
  const result = await host.saves.put('host', doc)
  if (result.ok) saved = true
  display.notice(result.ok ? 'Progress saved' : 'Save unavailable')
}

async function load() {
  const result = await host.saves.get('manual-1')
  if (!result.ok || result.value.v !== 1) return display.notice('Save unavailable')
  if (!restart(result.value.payload)) return display.notice('Incompatible save')
  played = Math.round(result.value.playMs / FRAME_MS)
  display.notice('Progress restored')
}

function toggleSound() {
  sound.toggle()
  if (menu !== 'pause') display.notice(sound.muted ? 'Sound off' : 'Sound on', 'bell')
}

function choose(i: number) {
  if (menu === 'pause') {
    if (i === 0) menu = undefined
    if (i === 1) toggleSound()
    if (i === 2 && game.page === 'map') void save()
    if (i === 3 && saved) void load()
    return
  }
  if (menu) return
  if (game.page === 'combat') {
    if (game.delay > 0) {
      if (game.delay <= 7 && (game.beat === 'player' || game.beat === 'nextRound')) buffer = { choice: i, frames: 8 }
    } else if (game.moves[i]) game.perform(game.moves[i].id)
  } else {
    const item = dialogue(game)?.replies[i]
    if (item && !item.locked) item.run()
  }
}

function react({ action, extra, point }: Command) {
  if (hostPaused || windowPaused) return
  if (extra === 'sound') { toggleSound(); return }
  if (game.ended) {
    if (extra === 'restart' || (!endLock && !extra && !point && (action === 'confirm' || action === 'press'))) restart()
    return
  }
  if (game.page === 'ringing') return
  if (action === 'pause' || extra === 'pause') {
    menu = menu === 'pause' ? undefined : 'pause'
    return
  }
  if (action === 'cancel' || extra === 'close') {
    if (menu) menu = undefined
    else if (game.page === 'map' || game.page === 'combat') menu = 'pause'
    else game.leave()
    return
  }
  if (game.page === 'map' && (extra === 'journal' || extra === 'pack')) {
    menu = menu === extra ? undefined : extra
    return
  }
  if (extra?.startsWith('choice')) { choose(Number(extra.slice(-1))); return }
  const cycle = extra === 'cycle' || extra === 'previous'
  if (extra && !cycle && !extra.startsWith('go-')) return
  if (game.page === 'map' && !menu) {
    if (cycle) world.cycle(extra === 'previous' ? -1 : 1)
    else if (extra?.startsWith('go-')) world.go(extra.slice(3) as Place)
    else if (point) world.click(point)
    else if (action === 'press' || action === 'confirm') world.go(world.target.id)
    return
  }
  if (point) return
  if (action.startsWith('menu') || cycle) {
    display.mark(action === 'menuUp' || action === 'menuLeft' || extra === 'previous' ? -1 : 1)
  } else if (action === 'confirm' || action === 'press') {
    if (menu && menu !== 'pause') menu = undefined
    else choose(display.cursor)
  }
}

const controls = bindControls(root, react, () => sound.unlock())
function pauseChanged() {
  last = performance.now()
  // The press that focuses an iframe can arrive before its focus event.
  if (windowPaused || hostPaused) {
    controls.reset()
    buffer = undefined
    sound.pause()
  } else sound.resume()
}
window.addEventListener('blur', () => { windowPaused = true; pauseChanged() })
window.addEventListener('focus', () => { windowPaused = false; pauseChanged() })
document.addEventListener('visibilitychange', () => { windowPaused = document.hidden; pauseChanged() })
host.onLifecycle(value => {
  hostPaused = value === 'hidden' || value === 'pause'
  pauseChanged()
})

let clock = createStepper()
function render(now: number) {
  const elapsed = now - last
  last = now
  if (!windowPaused && !hostPaused) {
    const step = advanceStepper(clock, elapsed)
    clock = step.stepper
    if (step.frames) controls.read()
    if (!menu && step.frames) {
      for (let frame = 0; frame < step.frames; frame++) {
        if (endLock > 0) endLock--
        if (!game.ended) played++
        world.tick(controls.dx, controls.dy)
        game.tick()
        if (buffer) {
          if (--buffer.frames <= 0) buffer = undefined
          else if (!game.delay) { const i = buffer.choice; buffer = undefined; choose(i) }
        }
      }
      stage.draw(step.frames / 60)
    }
    display.update(menu, sound.muted, saved)
  }
  requestAnimationFrame(render)
}

await Promise.all([stage.init(document.querySelector('canvas')!), prepareUI()])
display.update(menu, sound.muted, saved)
root.classList.add('ready')
last = performance.now()
requestAnimationFrame(render)
window.__game.ready = true
host.ready()
void welcome.then(async result => {
  if (!result.ok) return
  if (result.value.tier) stage.setTier(result.value.tier)
  const list = await host.saves.list('host')
  if (list.ok) saved = list.value.some(s => s.slot === 'manual-1')
})
