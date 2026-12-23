import { advanceStepper, createStepper, msToFrame } from '@pof-std/engine-core'
import { connectHost } from '@pof-std/engine-host'
import { bindInput, createInputCore, regionAt, type Action, type TouchRegion } from '@pof-std/engine-input'
import manifest from './game.poof.json' with { type: 'json' }
import { loadTheme, variants } from './theme.ts'
import { Duel } from './duel.ts'
import { Arena } from './arena.ts'
import { bests } from './best.ts'
import { Hud, makeRegions, type InterfaceState } from './hud.ts'
import { ScenePainter } from './scene.ts'
import { loadArt, makePages } from './textures.ts'
import { Radio } from './sound.ts'
import { spoken } from './verdict.ts'

declare global {
  interface Window { __game: { ready: boolean, state(): object } }
}

const host = connectHost(window.parent, { gameId: manifest.id, engineVersion: '0.1.0' })
const welcome = host.hello()
const best = bests(host, manifest, welcome)
const stage = document.querySelector<HTMLElement>('#stage')!
const canvas = document.querySelector<HTMLCanvasElement>('#arena')!
const display = document.querySelector<HTMLCanvasElement>('#hud')!
const loader = document.querySelector<HTMLElement>('#load')!
const said = document.querySelector<HTMLElement>('#said')!
const radio = new Radio()
// Two physical controls can hold the same action (D + right, or Space + a click).
// Keep both downs so releasing just one doesn't cancel the other. OS repeats are filtered.
const input = createInputCore({ clock: { frameOf: msToFrame }, debounceMs: 0 })
const held = new Map<Action, number>()
const ui: InterfaceState = { paused: false, sound: true, held, nextKit: loadTheme().id, record: '' }
const regions: TouchRegion[] = []
const keys: Record<string, Action> = {}
const playKeys: Record<string, Action> = {
  KeyA: 'menuLeft', ArrowLeft: 'menuLeft', KeyD: 'menuRight', ArrowRight: 'menuRight',
  KeyW: 'menuUp', ArrowUp: 'menuUp', Space: 'press', KeyR: 'cancel',
  Enter: 'confirm', NumpadEnter: 'confirm', KeyP: 'pause', Escape: 'pause', KeyM: 'menuDown',
}

let d = new Duel(loadTheme())
let arena = new Arena()
let hud: Hud
let draw: ScenePainter
let stepper = createStepper()
let last = performance.now()
let redraw = true
let pointer: { x: number, y: number } | undefined

function updateCursor() {
  if (!pointer) return
  const box = stage.getBoundingClientRect()
  const x = (pointer.x - box.left) / box.width, y = (pointer.y - box.top) / box.height
  const action = regionAt(regions, x, y)
  stage.style.cursor = action === 'press' && y < 0.85 ? 'crosshair' : action ? 'pointer' : 'default'
}

window.__game = {
  ready: false,
  state: () => ({
    mode: ui.paused ? 'paused' : d.mode, reason: d.reason, time: Math.ceil(d.timeLeft),
    hero: d.theme.names.hero, hp: d.hull, x: Math.round(d.px), height: Math.round(d.elevation),
    ammo: d.ammo, heat: Math.floor(d.heat), weapon: d.hot ? 'hot' : d.action,
    rival: d.theme.names.rival, enemyHP: d.rival, phase: d.phase,
    attack: d.threat?.kind, cueIn: d.threat && d.threat.warning - d.threat.age,
    ...d.stats, kit: d.theme.id, nextKit: ui.nextKit, accent: d.theme.palette.accent, sound: ui.sound,
    best: best.of(d.theme.id), frame: d.clock, goal: d.theme.goal.objective, errors: draw?.renderer.stats().assetErrors,
  }),
}

function mapButtons() {
  redraw = true
  regions.splice(0, regions.length, ...makeRegions(d, ui, hud.layout))
  updateCursor()
  for (const code in keys) delete keys[code]
  Object.assign(keys, d.ended ? { Enter: 'confirm', NumpadEnter: 'confirm', KeyV: 'menuRight', KeyM: 'menuDown' } : playKeys)
  held.clear()
  input.reset()
}

function pause(value: boolean) {
  if (d.ended || ui.paused === value) return
  ui.paused = value
  mapButtons()
  if (value) radio.pause()
  else radio.unlock()
  last = performance.now()
}

function away() {
  if (d.mode === 'duel') pause(true)
  else { held.clear(); input.reset(); radio.pause() }
  last = performance.now()
}

async function start() {
  const art = await loadArt()
  const themes = variants.map(v => loadTheme(v.id))
  if (!themes.some(t => t.id === d.theme.id)) themes.push(d.theme)
  const { pages, assets, portraits } = makePages(art, themes)
  draw = new ScenePainter(pages)
  await draw.init(canvas, assets)
  void welcome.then(w => { if (w.ok && w.value.tier) draw.renderer.setTier(w.value.tier) })

  function reset() {
    arena = new Arena()
    hud = new Hud(display, portraits.get(d.theme.id)!, canvas)
    document.body.style.backgroundColor = d.theme.palette.background
    document.title = d.theme.names.game
    mapButtons()
  }
  reset()
  new ResizeObserver(() => {
    hud.resize()
    regions.splice(0, regions.length, ...makeRegions(d, ui, hud.layout))
    updateCursor()
    hud.paint(d, ui)
  }).observe(stage)

  bindInput(stage, input, {
    keys, regions, tapAction: 'confirm',
    onFeed: r => {
      if (!r.kept || r.record.phase !== 'down') return
      redraw = true
      if (!ui.paused) radio.unlock()
    },
  })
  stage.addEventListener('pointerdown', e => {
    if (e.pointerType === 'mouse') stage.setPointerCapture(e.pointerId)
  })
  stage.addEventListener('pointermove', e => {
    if (e.pointerType !== 'mouse') return
    pointer = { x: e.clientX, y: e.clientY }
    updateCursor()
  })
  document.addEventListener('visibilitychange', () => { if (document.hidden) away() })
  window.addEventListener('blur', away)
  host.onLifecycle(s => {
    if (s === 'pause' || s === 'hidden') away()
    if (s === 'resume') pause(false)
  })

  // Keep listening for controls on a static screen. The crash and banner
  // finish within two seconds, then the last arena frame can stay in place.
  const animating = () => !ui.paused && d.ending < 120

  function runStep() {
    let move = 0, jump = false, reload = false, shoot = false
    for (const press of input.drain()) {
      const a = press.action
      if (press.phase === 'up') {
        const remaining = (held.get(a) ?? 0) - 1
        if (remaining > 0) held.set(a, remaining)
        else held.delete(a)
        continue
      }
      if (a === 'menuDown') {
        radio.enabled = ui.sound = !ui.sound
        if (!ui.sound) radio.pause()
        else if (!ui.paused) radio.unlock()
        continue
      }
      if (d.ended) {
        if (!d.resultVisible) continue
        if (a === 'menuRight' && variants.length) {
          const index = variants.findIndex(v => v.id === ui.nextKit)
          ui.nextKit = variants[(index + 1) % variants.length].id
        } else if (a === 'confirm') {
          d = new Duel(loadTheme(ui.nextKit))
          reset()
          return
        }
        continue
      }
      if (a === 'pause') { pause(!ui.paused); return }
      if (ui.paused) continue
      held.set(a, (held.get(a) ?? 0) + 1)
      if (a === 'menuLeft') move = -1
      if (a === 'menuRight') move = 1
      if (a === 'menuUp') jump = true
      if (a === 'cancel') reload = true
      if (a === 'press') shoot = true
    }
    if (!animating()) return
    const axis = Number(held.has('menuRight')) - Number(held.has('menuLeft'))
    d.step({ move: axis || move, jump, reload, shoot: shoot || held.has('press') })
    if (d.ended && d.ending === 1) {
      ui.record = best.result(d.theme.id, d.mode === 'win' ? Math.ceil(d.clock / 60) : 0, n => n + ' seconds', line => { ui.record = line })
      mapButtons()
    }
    for (const e of d.events) radio.play(e.cue)
    arena.tick(d, draw)
    hud.update(d)
    input.forget(performance.now() - 1500)
  }

  function loop(now: number) {
    const advanced = advanceStepper(stepper, now - last)
    stepper = advanced.stepper
    last = now
    for (let f = 0; f < advanced.frames; f++) runStep()
    const line = spoken(d, ui.paused, ui.record)
    if (line !== said.textContent) said.textContent = line
    if (advanced.frames && (animating() || redraw)) {
      if (animating()) arena.paint(draw, d, advanced.frames * 1000 / 60)
      hud.paint(d, ui)
      redraw = false
    }
    requestAnimationFrame(loop)
  }

  arena.paint(draw, d, 0)
  hud.paint(d, ui)
  loader.remove()
  last = performance.now()
  host.ready()
  window.__game.ready = true
  requestAnimationFrame(loop)
}

start().catch(e => {
  loader.textContent = 'Could not load the duel. Reload to try again.'
  console.error(e)
})
