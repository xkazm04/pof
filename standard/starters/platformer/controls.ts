import { bindInput, createInputCore, type Action } from '@pof-std/engine-input'
import { msToFrame } from '@pof-std/engine-core'
import type { Controls } from './run.ts'

const keys: Record<string, Action> = {
  ArrowLeft: 'menuLeft', KeyA: 'menuLeft', ArrowRight: 'menuRight', KeyD: 'menuRight',
  ArrowUp: 'press', Space: 'press', KeyW: 'press', KeyZ: 'press',
  KeyX: 'cancel', ShiftLeft: 'cancel', ShiftRight: 'cancel',
  Enter: 'confirm', KeyR: 'menuDown', Escape: 'pause', KeyP: 'pause', KeyM: 'menuUp',
}
const buttons = { left: 'menuLeft', right: 'menuRight', jump: 'press', dash: 'cancel' } as const

export function controls(canvas: HTMLCanvasElement, unlockSound: () => void) {
  const core = createInputCore({ clock: { frameOf: msToFrame }, bufferMs: 120 })
  const held = new Set<string>()
  const keyCodes = new Set<string>()
  const pads = Object.entries(buttons).map(([id, action]) => ({ button: document.getElementById(id)!, action }))
  let auto: Action | undefined
  let fullJump = 0

  bindInput(canvas, core, { keys })
  window.addEventListener('keydown', unlockSound)
  window.addEventListener('pointerdown', unlockSound)

  // Let the browser handle shortcuts and Tab-focused buttons before the
  // engine's window binding. A mouse click should leave Space free to jump.
  document.addEventListener('keydown', e => {
    if (!keys[e.code]) return
    const native = e.target instanceof HTMLButtonElement && (e.code === 'Enter' || e.code === 'Space' || e.key === 'Shift')
    if (native || e.ctrlKey || e.metaKey || e.altKey) {
      e.stopPropagation()
      return
    }
    if (!e.repeat) keyCodes.add(e.code)
  })
  document.addEventListener('keyup', e => {
    if (!keys[e.code]) return
    if (!keyCodes.delete(e.code)) return e.stopPropagation()
    // Both D and Right can hold the same action.
    for (const code of keyCodes) if (keys[code] === keys[e.code]) e.stopPropagation()
  })
  document.addEventListener('click', e => {
    if (e.detail && document.activeElement instanceof HTMLButtonElement) document.activeElement.blur()
  })

  // Pointer capture covers releases outside a button. Reuse the engine's filtering
  // and action queue so keyboard and two simultaneous thumbs can cooperate.
  for (const { button, action } of pads) {
    if (action.startsWith('menu')) button.title = 'Click to run, click again to stop'
    const send = (phase: 'down' | 'up', e: PointerEvent) => core.feed({
      action, phase, source: e.pointerType === 'mouse' ? 'mouse' : 'touch', timeStamp: e.timeStamp,
    })
    button.addEventListener('pointerdown', e => {
      if (e.button !== 0) return
      e.preventDefault()
      button.setPointerCapture(e.pointerId)
      send('down', e)
    })
    button.addEventListener('lostpointercapture', e => send('up', e))
    button.addEventListener('click', e => {
      if (e.detail !== 0) return
      for (const phase of ['down', 'up'] as const) {
        core.feed({ action, phase, source: 'mouse', timeStamp: e.timeStamp })
      }
    })
    button.addEventListener('contextmenu', e => e.preventDefault())
  }

  function reset() {
    core.reset()
    keyCodes.clear()
    held.clear()
    auto = undefined
    fullJump = 0
    for (const pad of pads) pad.button.classList.remove('down')
  }

  function read() {
    const pressed = new Set<Action>()
    for (const event of core.drain()) {
      const { action, phase, source } = event
      if (phase === 'up') {
        held.delete(source + action)
        continue
      }
      pressed.add(action)
      if (action === 'menuLeft' || action === 'menuRight') {
        auto = source === 'mouse' && auto !== action ? action : undefined
      }
      if (action === 'press' && source !== 'key') fullJump = 24
      held.add(source + action)
    }
    const down = (a: Action) => auto === a || held.has('key' + a) || held.has('touch' + a) || held.has('mouse' + a)
    const input: Controls = {
      jump: pressed.has('press'), dash: pressed.has('cancel'),
      held: down('press') || fullJump > 0,
      direction: Number(down('menuRight')) - Number(down('menuLeft')),
    }
    if (fullJump > 0) fullJump--
    for (const pad of pads) pad.button.classList.toggle('down', down(pad.action))
    return { input, pressed }
  }

  return { read, reset }
}
