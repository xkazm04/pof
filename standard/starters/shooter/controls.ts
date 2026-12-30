import { bindInput, createInputCore, type Action } from '@pof-std/engine-input'
import { msToFrame } from '@pof-std/engine-core'
import { distance, type Arena, type Point, type Move } from './arena.ts'
import { el } from './hud.ts'

export interface Actions {
  begin(): void
  pause(): void
  resume(): void
  retry(): void
  sound(): void
  unlock(): void
  choose(i: number): void
}

// Buttons and key edges are named actions. A pointer also supplies a continuous aim or drag vector.
export class Controls {
  private core = createInputCore({ clock: { frameOf: msToFrame }, bufferMs: 110 })
  private held = new Set<Action>()
  private pressed = new Set<Action>()
  private steering?: { id: number, anchor: Point }
  private stick = { x: 0, y: 0 }
  private aiming = false
  private taps = 0
  private action: Actions
  cursor?: Point
  touch = matchMedia('(pointer: coarse)').matches
  get focusedFire() { return this.aiming || this.taps > 0 }

  constructor(arena: () => Arena, actions: Actions) {
    this.action = actions
    const canvas = el('world')
    const stage = el('stage')
    const core = this.core
    bindInput(canvas, core, {
      tapAction: 'confirm',
      coalesceKeyReleases: true,
      keys: {
        KeyW: 'menuUp', KeyA: 'menuLeft', KeyS: 'menuDown', KeyD: 'menuRight',
        ArrowUp: 'menuUp', ArrowLeft: 'menuLeft', ArrowDown: 'menuDown', ArrowRight: 'menuRight',
        Space: 'press', ShiftLeft: 'press', ShiftRight: 'press', KeyP: 'pause', Escape: 'pause',
        Enter: 'confirm', NumpadEnter: 'confirm'
      }
    })
    const mode = (touch: boolean) => {
      this.touch = touch
      stage.classList.toggle('touch', touch)
      if (touch) this.cursor = undefined
    }
    mode(this.touch)
    const point = (e: PointerEvent) => {
      const r = canvas.getBoundingClientRect()
      return { x: (e.clientX - r.left) * arena().width / r.width, y: (e.clientY - r.top) * arena().height / r.height }
    }
    const dash = (e: MouseEvent) => {
      const source = e instanceof PointerEvent && e.pointerType === 'touch' ? 'touch' : 'mouse'
      core.feed({ action: 'press', phase: 'down', source, timeStamp: e.timeStamp })
    }
    window.addEventListener('keydown', e => {
      if (e.repeat) return
      actions.unlock()
      if (e.code === 'KeyM') actions.sound()
      if (arena().phase === 'choice' && (e.code === 'Digit1' || e.code === 'Digit2')) {
        core.feed({ action: e.code === 'Digit1' ? 'confirm' : 'cancel', source: 'key', phase: 'down', timeStamp: e.timeStamp })
      }
      if ((e.code === 'Enter' || e.code === 'NumpadEnter') && e.target instanceof HTMLButtonElement) {
        e.stopImmediatePropagation()
      }
    }, true)
    window.addEventListener('pointerdown', e => {
      actions.unlock()
      mode(e.pointerType === 'touch')
    }, true)
    // Pointerdown only fires for the first mouse button. Right-click must also work during held aim.
    canvas.addEventListener('mousedown', e => { if (e.button === 2) dash(e) })
    canvas.addEventListener('mouseup', e => {
      if (e.button === 0) {
        this.aiming = false
        if (this.steering && !this.touch) this.endDrag()
      }
    })
    canvas.addEventListener('pointerdown', e => {
      if (e.button !== 0 || this.steering) return
      canvas.setPointerCapture(e.pointerId)
      const p = point(e)
      if (this.touch || distance(p, arena().hero) < 42) {
        this.steering = { id: e.pointerId, anchor: p }
        el('stick').style.left = p.x + 'px'
        el('stick').style.top = p.y + 'px'
        this.cursor = undefined
      } else {
        this.aiming = true
        this.cursor = p
        this.taps = 7
      }
    })
    canvas.addEventListener('pointermove', e => {
      const p = point(e)
      if (this.steering?.id === e.pointerId) {
        const a = this.steering.anchor
        const d = distance(p, a)
        const f = d < 6 ? 0 : 1 / Math.max(50, d)
        this.stick.x = (p.x - a.x) * f
        this.stick.y = (p.y - a.y) * f
        el('stick').hidden = false
        const knob = el('stick').firstElementChild as HTMLElement
        knob.style.transform = 'translate(' + 48 * this.stick.x + 'px,' + 48 * this.stick.y + 'px)'
      } else if (e.pointerType === 'mouse') this.cursor = p
    })
    const release = (e: PointerEvent) => {
      if (this.steering?.id === e.pointerId) this.endDrag()
      this.aiming = false
    }
    canvas.addEventListener('pointerup', release)
    canvas.addEventListener('pointercancel', release)
    canvas.addEventListener('lostpointercapture', e => {
      // Some browsers drop capture on a context click even with the left button held.
      if (e.pointerType === 'mouse' && (e.buttons & 1) && (this.aiming || this.steering)) {
        canvas.setPointerCapture(e.pointerId)
      } else release(e)
    })
    canvas.addEventListener('pointerleave', () => { if (!this.aiming) this.cursor = undefined })
    window.addEventListener('contextmenu', e => e.preventDefault())
    el('pause').onclick = () => actions.pause()
    el('audio').onclick = () => actions.sound()
    el('first').onclick = () => actions.choose(0)
    el('second').onclick = () => actions.choose(1)
    el('again').onclick = () => arena().ended ? actions.retry() : actions.resume()
    el('dash').onpointerdown = dash
    el('dash').onclick = e => {
      if (e.detail === 0) core.feed({ action: 'press', source: 'key', phase: 'down', timeStamp: e.timeStamp })
    }
  }

  private endDrag() {
    this.stick = { x: 0, y: 0 }
    this.steering = undefined
    el('stick').hidden = true
  }

  reset() {
    this.held.clear()
    this.pressed.clear()
    this.core.reset()
    this.aiming = false
    this.cursor = undefined
    this.taps = 0
    this.endDrag()
  }

  read(g: Arena, paused: boolean): Move {
    for (const r of this.core.drain()) {
      if (r.phase === 'up') { this.held.delete(r.action); continue }
      if (g.ended) {
        if (r.action === 'confirm' && r.source === 'key') this.action.retry()
      } else if (r.action === 'pause') this.action.pause()
      else if (paused) {
        if (r.action === 'confirm' || r.action === 'press') this.action.resume()
      } else if (g.phase === 'choice' && (r.action === 'confirm' || r.action === 'cancel')) {
        if (r.source === 'key') this.action.choose(r.action === 'confirm' ? 0 : 1)
      } else {
        this.action.begin()
        this.pressed.add(r.action)
        if (r.action.startsWith('menu')) this.held.add(r.action)
      }
    }
    const active = (key: Action) => Number(this.held.has(key) || this.pressed.has(key))
    const x = active('menuRight') - active('menuLeft') || this.stick.x
    const y = active('menuDown') - active('menuUp') || this.stick.y
    const aim = this.focusedFire ? this.cursor : undefined
    if (this.taps) this.taps--
    const dash = this.pressed.has('press')
    this.pressed.clear()
    return { x, y, dash, aim }
  }
}
