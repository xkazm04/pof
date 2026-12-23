import { advanceStepper, createStepper, FRAME_MS, valueAt } from '@pof-std/engine-core'
import { connectHost } from '@pof-std/engine-host'
import manifest from './game.poof.json' with { type: 'json' }
import { Sound } from './audio.ts'
import { bests } from './best.ts'
import { Controls } from './controls.ts'
import { fit, project, view } from './layout.ts'
import { Effects } from './effects.ts'
import { clock, el, Hud } from './hud.ts'
import { names, palette, theme } from './rules.ts'
import { Run } from './run.ts'
import { Stage } from './scene.ts'
import { paintWorld } from './world.ts'

declare global {
  interface Window { __game: { ready: boolean, state(): object } }
}

const host = connectHost(window.parent, { gameId: manifest.id, engineVersion: '0.1.0' })
const hello = host.hello()
// The presets only recolour the shrine, so every one shares a best time.
const best = bests(host, manifest, hello)
const stage = new Stage()
const effects = new Effects()
const ui = new Hud()
const sound = new Sound()
let seed = 0
function newRun() {
  seed = Math.floor(Math.random() * 0x100000000)
  let draw = 0
  return new Run(() => valueAt(seed, draw++))
}
let game = newRun()
let paused = false
let pauseOnEntry = false
let stepper = createStepper()
let last = performance.now()
let time = 0

function state() {
  const g = game, boss = g.final ? g.foes[0] : undefined
  return {
    mode: paused ? 'paused' : g.mode, room: g.stage + 1, name: g.location.name,
    hero: names.hero, hp: g.p.hp, maxHp: g.kit.hearts, cleared: g.cleared,
    kills: g.kills, left: g.total - g.defeated, bossHp: boss?.hp, enraged: g.raging,
    upgrades: g.picks.slice(), choices: g.mode === 'choose' ? g.cards.slice() : undefined,
    seconds: +g.time.toFixed(2), best: best.of('shrine'), dash: +g.p.cooldown.toFixed(2), returns: g.reflections,
    x: Math.round(project(g.p).x), y: Math.round(project(g.p).y), fire: palette.fire, variant: theme.variant,
    readyToMove: !g.started, seed, sound: sound.enabled,
    view: [view.width, view.height],
    enemies: g.foes.map(e => [e.kind, e.state, e.hp, Math.round(project(e).x), Math.round(project(e).y)]),
    projectiles: g.shots.length, attack: boss?.attack, renderer: stage.renderer.stats(),
  }
}
window.__game = { ready: false, state }

function mutedIcon() {
  el('sound').classList.toggle('muted', !sound.enabled)
  el('sound').setAttribute('aria-pressed', String(sound.enabled))
}
function toggleSound() {
  sound.toggle()
  mutedIcon()
}
function pause() {
  if (game.mode !== 'fight') return
  paused = !paused
  controls.reset()
  last = performance.now()
  if (paused) void sound.ctx?.suspend()
  else sound.unlock()
  ui.render(game, paused)
}
function resume() {
  if (paused) { pause(); return }
  if (game.resultVisible) {
    controls.reset()
    effects.reset()
    game = newRun()
  }
}
const over = () => game.mode === 'win' || game.mode === 'loss'
function onBlur() {
  controls.reset()
  pauseOnEntry = game.mode === 'travel'
  if (game.started && !paused && game.mode === 'fight') pause()
}
const controls = new Controls(ui, toggleSound, pause, resume, () => { if (!paused) sound.unlock() })

function frame(now: number) {
  controls.read(game, ui, paused, pause, resume, toggleSound)
  const elapsed = Math.max(0, now - last)
  last = now
  if (!(paused || document.hidden)) {
    const result = advanceStepper(stepper, elapsed)
    stepper = result.stepper
    for (let i = 0; i < result.frames; i++) {
      const running = !over()
      game.tick(controls.movement(game, now))
      if (running && over()) ui.record = best.result('shrine', game.mode === 'win' ? Math.floor(game.time) : 0, clock, line => { ui.record = line })
      if (pauseOnEntry && game.mode === 'fight') {
        pauseOnEntry = false
        pause()
        break
      }
    }
    const step = result.frames * FRAME_MS / 1000
    time += step
    for (const e of game.events) {
      effects.react(stage, e)
      if (e.cue !== 'reflect' || e.value === 1) sound.play(e.cue)
    }
    game.events.length = 0
    paintWorld(stage, game, effects, time, step, controls.marker)
    ui.render(game, paused)
  }
  requestAnimationFrame(frame)
}

async function start() {
  await stage.init(el('world') as HTMLCanvasElement)
  void hello.then(reply => { if (reply.ok) host.ready() })
  host.onLifecycle(state => {
    if (state === 'pause' || state === 'hidden') onBlur()
  })
  window.addEventListener('blur', onBlur)
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) onBlur()
    last = performance.now()
  })
  mutedIcon()
  function resize() {
    fit()
    ui.measure()
    controls.release()
    effects.reset()
    stage.resize()
    paintWorld(stage, game, effects, time, 0)
  }
  window.addEventListener('resize', resize)
  resize()
  last = performance.now()
  frame(last)
  el('loading').hidden = true
  window.__game.ready = true
}
start().catch(err => {
  el('loading').textContent = 'Could not load the shrine. ' + err.message
  console.error(err)
})
