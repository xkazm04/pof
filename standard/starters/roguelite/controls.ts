import { bindInput, createInputCore, DEFAULT_KEYS, type Action } from '@pof-std/engine-input'
import { msToFrame } from '@pof-std/engine-core'
import { clamp, dt, hero } from './rules.ts'
import { destination, project, view } from './layout.ts'
import { el, type Hud } from './hud.ts'
import type { Run } from './run.ts'

const clock = { frameOf: msToFrame }
const world = el('world')
const stick = el('stick')
const here = (e: MouseEvent) => {
  const box = world.getBoundingClientRect()
  return { x: view.width * (e.clientX - box.left) / box.width, y: view.height * (e.clientY - box.top) / box.height }
}

export class Controls {
  core = createInputCore({ clock, bufferMs: 120, debounceMs: 10 })
  // Separate menu bindings let an arrow and a digit mean different things.
  shortcuts = createInputCore({ clock })
  held = new Set<Action>()
  pointer = -1
  touch = false
  origin = { x: 0, y: 0 }
  target = { x: 0, y: 0 }
  active = false
  freshPress?: number

  get marker() { return this.active && !this.touch ? this.target : undefined }

  constructor(ui: Hud, sound: () => void, pause: () => void, resume: () => void, unlock: () => void) {
    // Bind keys on the game window. Steer on the canvas with continuous
    // coordinates, which the input core's discrete tap regions don't carry.
    bindInput(el('floats'), this.core, { keys: { ...DEFAULT_KEYS, ShiftLeft: 'press', ShiftRight: 'press' } })
    bindInput(el('floats'), this.shortcuts, { keys: {
      Digit1: 'menuLeft', Digit2: 'menuUp', Digit3: 'menuRight', KeyM: 'cancel', KeyR: 'confirm',
      Numpad1: 'menuLeft', Numpad2: 'menuUp', Numpad3: 'menuRight',
    } })
    window.addEventListener('keydown', unlock)
    window.addEventListener('pointerdown', e => {
      unlock()
      if (ui.touch !== (e.pointerType === 'touch')) {
        ui.touch = e.pointerType === 'touch'
        ui.controls()
      }
    }, { capture: true })

    const dash = (e: MouseEvent) => {
      this.core.feed({ action: 'press', source: 'pointerType' in e && e.pointerType === 'touch' ? 'touch' : 'mouse',
        phase: 'down', timeStamp: e.timeStamp })
    }
    const dashTo = (e: MouseEvent) => {
      this.active = true
      this.touch = false
      this.target = destination(here(e))
      dash(e)
    }
    world.oncontextmenu = e => e.preventDefault()
    // A second mouse button emits mousedown even while the first holds pointer capture.
    world.onmousedown = e => { if (e.button === 2) dashTo(e) }
    world.onpointerdown = e => {
      if (e.button === 2 && e.pointerType !== 'mouse') {
        // Handle the pen's secondary button here, before compatibility mouse events.
        e.preventDefault()
        dashTo(e)
        return
      }
      if (e.button !== 0 || this.pointer !== -1) return
      world.setPointerCapture(e.pointerId)
      this.pointer = e.pointerId
      this.active = true
      this.touch = e.pointerType !== 'mouse'
      this.origin = here(e)
      this.target = this.touch ? this.origin : destination(this.origin)
      if (this.touch) {
        stick.hidden = false
        stick.style.left = this.origin.x - 70 - el('hud').offsetLeft + 'px'
        stick.style.top = this.origin.y - 70 - el('hud').offsetTop + 'px'
        this.drag(e)
      }
    }
    world.onpointermove = e => this.drag(e)
    world.onpointerup = e => {
      if (this.pointer !== e.pointerId) return
      this.pointer = -1
      if (this.touch) this.active = false
      stick.hidden = true
    }
    world.onpointercancel = world.onlostpointercapture = e => {
      if (this.pointer === e.pointerId) this.release()
    }
    el('pause').onclick = pause
    el('continue').onclick = resume
    el('sound').onclick = sound
    el('dash').onpointerdown = dash
  }

  drag(e: PointerEvent) {
    if (this.pointer !== e.pointerId) return
    if (!this.touch) {
      this.target = destination(here(e))
      return
    }
    this.target = here(e)
    const x = this.target.x - this.origin.x, y = this.target.y - this.origin.y
    const k = 55 / Math.max(55, Math.hypot(x, y))
    ;(stick.firstElementChild as HTMLElement).style.transform = 'translate(' + x * k + 'px,' + y * k + 'px)'
  }

  release() {
    this.active = false
    this.pointer = -1
    stick.hidden = true
  }

  reset() {
    this.release()
    this.held.clear()
    this.freshPress = undefined
    this.core.reset()
    this.shortcuts.reset()
  }

  read(g: Run, ui: Hud, paused: boolean, pause: () => void, resume: () => void, sound: () => void) {
    const choosing = g.mode === 'choose' && !paused
    for (const r of this.shortcuts.drain()) {
      if (r.phase !== 'down') continue
      if (r.action === 'cancel') sound()
      else if (r.action === 'confirm') resume()
      else if (choosing) g.choose(r.action === 'menuLeft' ? 0 : r.action === 'menuUp' ? 1 : 2)
    }
    for (const r of this.core.drain()) {
      const action = r.action
      if (r.phase === 'up') { this.held.delete(action); continue }
      if (action === 'pause') { pause(); break }
      if (choosing) {
        const d = action === 'menuLeft' ? -1 : action === 'menuRight' ? 1 : 0
        if (d) ui.select((ui.selected + d + g.cards.length) % g.cards.length)
        if (action === 'confirm' || action === 'press') g.choose(ui.selected)
      } else if (paused || g.mode === 'win' || g.mode === 'loss') {
        if (action === 'confirm' || action === 'press') resume()
      } else if (g.mode === 'fight' && action === 'press') {
        this.freshPress = r.timeStamp
      } else if (g.mode === 'fight' && action.startsWith('menu')) {
        this.held.add(action)
        this.release()
      }
    }
    if (g.mode !== 'fight') this.reset()
  }

  movement(g: Run, now: number) {
    let x = +this.held.has('menuRight') - +this.held.has('menuLeft')
    let y = +this.held.has('menuDown') - +this.held.has('menuUp')
    // Include a fresh press on its first simulation step even after a slow
    // initial GPU frame. Later steps use the normal early-input buffer.
    const press = this.freshPress ?? now
    this.freshPress = undefined
    const dash = g.freeze <= 0 && g.p.cooldown <= dt && !!this.core.take('press', {
      openMs: Math.min(now, press), closeMs: Math.max(now, press),
    })
    if (this.active) {
      const center = this.touch ? this.origin : project(g.p)
      const dx = this.target.x - center.x, dy = this.target.y - center.y
      const d = Math.hypot(dx, dy)
      if (d > (this.touch ? 7 : !g.started && !dash ? hero.size / 2 : 3)) {
        const amount = this.touch ? clamp(d / 48) : clamp(d / (hero.speed * dt))
        x = amount * dx / d
        y = amount * dy / d
        // A short click gives the dash its heading without a walk back.
        if (dash && !this.touch && this.pointer < 0 && d <= hero.dashLength) this.active = false
      } else if (!this.touch && this.pointer < 0) this.active = false
    }
    return view.tall ? { x: y, y: -x, dash } : { x, y, dash }
  }
}
