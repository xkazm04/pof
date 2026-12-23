import { advanceStepper, createStepper } from '@pof-std/engine-core'
import { connectHost } from '@pof-std/engine-host'
import manifest from './game.poof.json' with { type: 'json' }
import { bests } from './best.ts'
import { controls } from './controls.ts'
import { el, formatTime, Hud } from './hud.ts'
import { fitLandscape } from './landscape.ts'
import { gate } from './level.ts'
import { Run } from './run.ts'
import { Sound } from './sound.ts'
import { Stage } from './stage.ts'
import { names, themeFor, type Theme } from './theme.ts'
import { World } from './world.ts'

declare global {
  interface Window { __game: { ready: boolean, state(): object } }
}

const host = connectHost(window.parent, { gameId: manifest.id, engineVersion: '0.1.0' })
const best = bests(host, manifest, host.hello())
const canvas = el('scene') as HTMLCanvasElement
const sound = new Sound()
const pad = controls(canvas, sound.unlock)
const stage = new Stage()
let run: Run
let hud: Hud
let world: World
let paused = false
let stepper = createStepper()
let last = performance.now()

window.__game = {
  ready: false,
  state: () => !run ? { phase: 'loading' } : {
    phase: paused ? 'paused' : run.phase, reason: run.reason, started: run.started,
    x: Math.round(run.x), y: Math.round(run.y), bank: run.bank, dashReady: run.canDash,
    hearts: run.hearts, flames: run.score, timeLeft: Math.ceil(run.remaining),
    progress: Math.floor(run.progress * 100), checkpoint: run.checkpoint, goalX: gate.x,
    hero: names.hero, goal: names.goal, requiredFlames: run.theme.tuning.requiredFlames,
    variant: run.theme.id, accent: run.theme.palette.accent, scarf: run.theme.palette.scarf,
    wind: !!run.wind, elapsed: +(run.elapsed / 60).toFixed(2), muted: sound.muted,
    best: best.of(run.theme.id),
  },
}

function pause(value: boolean) {
  if (!run || run.finished || paused === value) return
  paused = value
  pad.reset()
  hud.panel(paused)
  sound.pause(paused)
}

function start(theme: Theme) {
  pad.reset()
  run = new Run(theme, (event, x, y) => {
    world.fx.signal(event, x, y)
    hud.signal(event, x, y)
    sound.play(event, x, y)
  })
  world = new World(stage, run)
  hud = new Hud(stage, run)
  paused = false
  sound.step = 0
  if (sound.stopped) sound.pause(false)
  hud.panel(false)
  world.draw(0)
  hud.draw()
  stepper = createStepper()
  last = performance.now()
}

async function boot(theme: Theme) {
  window.__game.ready = false
  el('hud').hidden = true
  el('loading').hidden = false
  try {
    if (!run) await stage.init(canvas)
    await stage.prepare(theme)
    start(theme)
    host.ready()
    window.__game.ready = true
  } catch (error) {
    console.error(error)
    sayError('The valley could not load. Reload the player to try again.')
  }
}

function sayError(text: string) {
  el('loading').hidden = false
  el('loading').textContent = text
}

function toggleSound() {
  sound.muted = !sound.muted
  sound.pause(paused)
  el('audio').classList.toggle('muted', sound.muted)
  el('audio').setAttribute('aria-label', sound.muted ? 'Enable sounds' : 'Mute sounds')
}

function confirmSelection() {
  if (hud.choice !== run.theme.id) void boot(themeFor(hud.choice))
  else if (paused) pause(false)
  else start(run.theme)
}

function tick() {
  const { input, pressed } = pad.read()
  if (pressed.has('menuUp')) toggleSound()
  if (!run.finished && pressed.has('pause')) {
    pause(!paused)
    return
  }
  if (!el('overlay').hidden) {
    if (pressed.has('menuLeft')) hud.cycle(-1)
    if (pressed.has('menuRight')) hud.cycle(1)
    if (pressed.has('confirm') || input.jump) {
      confirmSelection()
      return
    }
  }
  if (pressed.has('menuDown') && (!run.finished || !el('overlay').hidden)) {
    start(run.theme)
    return
  }
  if (paused) return
  const running = !run.finished
  run.step(input)
  if (running && run.finished) {
    hud.record = best.result(run.theme.id, run.phase === 'won' ? Math.floor(run.elapsed / 60) : 0, formatTime, line => { hud.record = line })
  }
  world.follow()
}

function animate(time: number) {
  requestAnimationFrame(animate)
  if (!window.__game.ready) return
  const next = advanceStepper(stepper, time - last)
  stepper = next.stepper
  last = time
  for (let i = 0; i < next.frames && window.__game.ready; i++) tick()
  if (!paused && next.frames) {
    world.draw(next.frames)
    hud.draw()
  }
}

function leave() {
  pad.reset()
  if (run?.started && !run.finished) pause(true)
  sound.pause(true)
}
window.addEventListener('blur', leave)
window.addEventListener('focus', () => { if (!paused && sound.stopped) sound.pause(false) })
document.addEventListener('visibilitychange', () => { if (document.hidden) leave() })
window.addEventListener('resize', () => {
  if (window.__game.ready) {
    stage.resize()
    fitLandscape(stage)
    world.draw(0)
  }
})
el('audio').onclick = toggleSound
el('pause').onclick = () => pause(true)
el('confirm').onclick = confirmSelection
el('restart').onclick = () => hud.choice === run.theme.id ? start(run.theme) : pause(false)
host.onLifecycle(state => {
  if (state === 'pause' || state === 'hidden') leave()
  if (state === 'resume') pause(false)
})
await boot(themeFor())
requestAnimationFrame(animate)
