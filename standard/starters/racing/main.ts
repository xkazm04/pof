import { advanceStepper, createStepper, msToFrame } from '@pof-std/engine-core'
import { bindInput, createInputCore, DEFAULT_KEYS, type Action } from '@pof-std/engine-input'
import { connectHost } from '@pof-std/engine-host'
import { resolveTheme } from './theme.ts'
import { HZ, newRace, start, step } from './race.ts'
import { makeView } from './renderer.ts'
import { World } from './world.ts'
import { Hud } from './hud.ts'
import { records } from './record.ts'
import { Sound } from './audio.ts'
import { Juice } from './juice.ts'
import { RearView } from './rear.ts'

declare global {
  interface Window { __game: { ready: boolean, state(): object } }
}

window.__game = { ready: false, state: () => ({ stage: 'loading' }) }
const [data, manifest] = await Promise.all(['theme.json', 'game.poof.json'].map(async name => (await fetch('./'+name)).json()))
const theme = resolveTheme(data)
document.title = theme.names.game
const client = connectHost(window.parent, { gameId: manifest.id, engineVersion: '0.1.0' })
const times = records(client,manifest,theme)
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
const canvas = document.querySelector('canvas')!
const view = await makeView(canvas, theme, reduced)
const world = new World(view, theme)
const hud = new Hud(theme)
const sound = new Sound()
const juice = new Juice(theme,reduced)
const rear = theme.twist.rearView ? new RearView(view.art,theme.palette.daylight) : undefined
let race = newRace(theme)
let clock = createStepper()
let last = performance.now()
let time = 0
let finishAt = -1
let improved = false
let resized = true
let wasPaused = false
const held = new Set<Action>()
const taps = new Map<Action,number>()
const input = createInputCore({clock: {frameOf: msToFrame}, bufferMs: 120})

function resize() {
  if (!innerWidth || !innerHeight) return
  view.resize()
  hud.resize(view.width,view.height)
  resized = true
}
resize()
addEventListener('resize',resize)
bindInput(window,input,{
  keys: {...DEFAULT_KEYS, KeyM: 'cancel'}, regions: hud.regions, tapAction: 'menuUp',
  onFeed(result) {
    if (!result.kept || result.record.phase!=='down') return
    const {source,action} = result.record
    if (action==='cancel') return
    if (source==='key' || action==='confirm' || !race.paused && action!=='menuUp') sound.unlock()
  }
})

function clearControls() {
  held.clear()
  taps.clear()
  input.reset()
}
function pause() {
  clearControls()
  sound.quiet()
  if (race.stage === 'racing') race.paused = true
}
addEventListener('blur',pause)
document.addEventListener('visibilitychange',() => { if (document.hidden) pause() })
client.onLifecycle(s => { if (s === 'pause' || s === 'hidden') pause() })

function controls() {
  let boost = false
  for (const e of input.drain()) {
    const a = e.action
    if (e.phase === 'up') { held.delete(a); continue }
    if (a === 'cancel') { sound.toggle(race.paused); continue }
    const neutral = e.source !== 'key' && a==='menuUp'
    if (neutral && (race.stage!=='racing' || race.paused)) continue
    if (race.paused) {
      if (a==='pause' || a==='confirm' || e.source==='key') race.paused = false
      continue
    }
    if (a === 'pause') {
      if (race.stage === 'grid') race.paused = true
      pause()
      continue
    }
    if (race.stage === 'won' || race.stage === 'lost') {
      if (time-finishAt < .45 || !['confirm','menuUp','press'].includes(a)) continue
      if (e.source!=='key' && a!=='confirm') continue
      race = newRace(theme)
      improved = false
      clearControls()
    }
    held.add(a)
    if (a==='menuLeft' || a==='menuRight' || a==='menuDown') {
      // Even a down/up pair arriving within one frame gets a small steering impulse.
      taps.set(a,race.frame+6)
    }
    if (race.stage === 'grid') start(race)
    else if (a === 'press' || neutral || a === 'confirm') boost = true
  }
  const active = (key:Action) => held.has(key) || (taps.get(key)??0)>race.frame
  const steer = +active('menuRight') - +active('menuLeft')
  const brake = active('menuDown')
  hud.buttons(steer,brake,held.has('press'),sound.muted)
  return { boost, steer, brake }
}

function frame(now: number) {
  const ms = Math.max(0, now - last)
  last = now
  const advance = advanceStepper(clock, ms)
  clock = advance.stepper
  if (advance.frames) {
    const keys = controls()
    if (!race.paused) {
      time += advance.frames/HZ
      for (let i=0; i<advance.frames; i++) {
        step(race,keys,theme)
        keys.boost = false
        for (const e of race.events) {
          sound.event(e)
          hud.event(e,race,time)
          if (e === 'won' || e === 'lost') {
            finishAt = time
            improved = times.finish(race.hero.finish)
          }
          juice.event(e,race,world.info,view)
        }
        race.events.length = 0
      }
    }
  }
  // Keep reading input while paused, but leave the last frame on screen.
  // On high-refresh displays also skip duplicate frames between ticks.
  const settled = finishAt >= 0 && race.stage !== 'racing' && time-finishAt > 3
  if (resized || wasPaused!==race.paused || advance.frames && !race.paused && !settled) {
    const elapsed = race.paused ? 0 : advance.frames/HZ
    if (elapsed) sound.drive(race,theme.tuning.topSpeed)
    const camera = world.draw(race,time,elapsed)
    juice.draw(race,camera,view,time,elapsed)
    hud.draw(race,camera,time,times.best,improved)
    rear?.draw(race)
    view.submit(elapsed*1000)
    resized = false
    wasPaused = race.paused
  }
  requestAnimationFrame(frame)
}

window.__game.state = () => ({
  stage: race.stage, paused: race.paused, lap: race.lap, position: race.position,
  time: +(race.hero.finish || race.frame/HZ).toFixed(2), speed: Math.round(race.hero.speed*3.6),
  distance: Math.round(race.hero.distance), offset: +race.hero.lane.toFixed(2),
  charge: +race.charge.toFixed(2), boosts: race.boosts, pads: race.padsHit,
  remaining: race.cutOff && !race.hero.finish ? Math.max(0,Math.ceil(race.cutOff-race.frame/HZ)) : null,
  rivals: race.rivals.map(b => Math.round(b.distance - race.hero.distance)),
  laps: race.lapTimes.map(x => +x.toFixed(3)), game: theme.names.game,
  hero: theme.names.hero, paint: theme.palette.hero, pace: theme.tuning.rivalPace,
  best: +times.best.toFixed(3), record: times.status,
  muted: sound.muted,
  assetsFailed: view.renderer.stats().assetErrors.length
})
frame(performance.now())
window.__game.ready = true
void times.load()
