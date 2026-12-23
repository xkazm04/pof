import { advanceStepper, createStepper, FRAME_MS, valueAt } from '@pof-std/engine-core'
import { connectHost, makeSave } from '@pof-std/engine-host'
import manifest from './game.poof.json' with { type: 'json' }
import { Arena, clamp } from './arena.ts'
import { readTheme } from './theme.ts'
import { makeAssets } from './assets.ts'
import { Stage } from './scene.ts'
import { View } from './draw.ts'
import { Hud, el } from './hud.ts'
import { Controls } from './controls.ts'
import { Sounds } from './audio.ts'

declare global {
  interface Window { __game: { ready: boolean, state(): object } }
}

window.__game = { ready: false, state: () => ({ phase: 'loading' }) }
const host = connectHost(window.parent, { gameId: manifest.id, engineVersion: '0.1.0' })
const theme = readTheme()
const sound = new Sounds(theme.tuning.volume)
let best = 0
void host.hello().then(async welcome => {
  if (!welcome.ok || !welcome.value.stores.includes('host')) return
  const record = await host.saves.get('quick-1')
  if (record.ok) {
    const payload = record.value.payload as { score?: number }
    if (typeof payload?.score === 'number') best = Math.max(best, payload.score)
  }
})

/** What the result screen says about this score. */
let record = ''
function recordScore() {
  record = best ? 'Best ' + best : ''
  if (game.score <= best) return
  best = game.score
  record = 'New best'
  const doc = makeSave({
    gameId: manifest.id, gameRev: manifest.version, slot: 'quick-1', v: 1,
    playMs: Math.round(game.ticks * FRAME_MS), at: new Date().toISOString(), payload: { score: best }
  })
  void host.saves.put('host', doc).then(answer => { if (!answer.ok) record = 'New best, not saved' })
}

// Keep arena area and movement speed comparable on portrait and landscape screens.
function layout() {
  const ratio = clamp(innerWidth / innerHeight, .46, 2.4)
  const w = Math.round(Math.sqrt(1280 * 720 * ratio)), h = Math.round(w / ratio)
  const stage = el('stage')
  const scale = Math.min(innerWidth / w, innerHeight / h)
  stage.style.width = w + 'px'
  stage.style.height = h + 'px'
  stage.style.transform = 'translate(-50%, -50%) scale(' + scale + ')'
  stage.style.setProperty('--tap', 44 / scale + 'px')
  stage.classList.toggle('flat', h < 668)
  stage.classList.toggle('compact', w < 1088)
  stage.classList.toggle('narrow', w < 1230)
  stage.classList.toggle('tall', w < 835)
  return [w, h] as const
}
function start() {
  let index = 0
  return new Arena(theme, ...layout(), () => valueAt(theme.tuning.seed, index++))
}

let game = start()
const art = await makeAssets(theme)
const stage = new Stage(art)
await stage.start(el('world') as HTMLCanvasElement, game)
const hud = new Hud(theme, art)
let view = new View(stage)
let paused = false
let ending = 0
let stepper = createStepper()
let last = performance.now()

function pause(value: boolean) {
  if (game.ended || paused === value) return
  paused = value
  controls.reset()
  sound.pause(value)
  last = performance.now()
}
function soundIcon() {
  el('audio').classList.toggle('muted', sound.muted)
  el('audio').setAttribute('aria-label', sound.muted ? 'Enable sound' : 'Mute sound')
}

const controls = new Controls(() => game, {
  begin() { game.started = true },
  unlock() { if (!paused) sound.unlock() },
  sound() { sound.mute(); soundIcon() },
  pause() { pause(!paused) },
  resume() { pause(false) },
  choose(n) { if (!paused) game.choose(n) },
  retry() {
    if (!game.ended || ending < .48) return
    controls.reset()
    game = start()
    game.started = true
    view = new View(stage)
    ending = 0
    el('labels').replaceChildren()
  }
})
soundIcon()

function away() { if (game.started) pause(true) }
host.onLifecycle(event => {
  if (event === 'pause' || event === 'hidden') away()
  if (event === 'resume') pause(false)
})
window.addEventListener('blur', away)
document.addEventListener('visibilitychange', () => { if (document.hidden) away() })
window.addEventListener('resize', () => {
  if (!game.started) game = start()
  else game.resize(...layout())
  stage.center(game)
  view.frame(game, 0)
})

function frame(now: number) {
  const dt = advanceStepper(stepper, now - last)
  stepper = dt.stepper
  last = now
  for (let i = 0; i < dt.frames; i++) {
    const move = controls.read(game, paused)
    if (paused) continue
    if (game.ended) ending += 1 / 60
    else game.step(move)
    for (const e of game.signals) {
      sound.play(e.cue)
      hud.signal(game, e)
      view.effects.emit(stage, game, e)
      if (e.cue === 'won' || e.cue === 'lost') recordScore()
    }
    game.signals.length = 0
  }
  if (!paused && ending < 1.4) view.frame(game, dt.frames * FRAME_MS, controls.cursor)
  hud.show(game, paused, record, controls.touch, controls.focusedFire, ending)
  requestAnimationFrame(frame)
}

el('stage').hidden = false
// Font availability varies on mobile. Check once after local fonts settle.
void document.fonts.load('900 40px "Canyon"').catch(() => undefined).then(() => {
  const c = document.createElement('canvas').getContext('2d')!
  c.font = '900 40px ' + getComputedStyle(document.body).getPropertyValue('--display')
  document.body.classList.toggle('wide-type', c.measureText('WAVE 1 / 3').width > 192)
})
frame(performance.now())
window.__game = {
  ready: true,
  state: () => ({
    phase: paused ? 'paused' : game.phase, started: game.started, wave: game.wave + 1,
    seconds: +(game.ticks / 60).toFixed(2), left: game.left, hp: game.hero.hp, max: game.hero.max,
    score: game.score, kills: game.kills, enemies: game.bots.length, projectiles: game.shots.length,
    boss: game.boss && { hp: game.boss.hp, core: game.boss.open, attack: game.boss.attack },
    mods: game.mods, dashes: game.hero.dashCount, parries: game.parries, charge: game.hero.charge,
    hero: theme.names.hero, x: Math.round(game.hero.x), y: Math.round(game.hero.y),
    accent: theme.palette.accent, touch: controls.touch, aiming: controls.focusedFire, muted: sound.muted, best,
    cause: game.cause, renderer: stage.renderer.stats()
  })
}
host.ready()
