import { bindInput, createInputCore, DEFAULT_KEYS, type Action, type ActionRecord, type TouchRegion } from '@pof-std/engine-input'
import type { Director } from './director.ts'
import { el, type createHUD } from './hud.ts'

// The three numeric shortcuts and their corresponding DOM hit areas share the same actions.
const direct: Action[] = ['menuLeft', 'menuRight', 'cancel']
const keys: Record<string, Action> = {
  ...DEFAULT_KEYS, ArrowLeft: 'menuUp', ArrowRight: 'menuDown', KeyA: 'menuUp', KeyD: 'menuDown',
  Digit1: direct[0], Digit2: direct[1], Digit3: direct[2],
  Numpad1: direct[0], Numpad2: direct[1], Numpad3: direct[2],
  KeyX: 'pause', Backspace: 'pause'
}

export function controls(g: Director, hud: ReturnType<typeof createHUD>, frameOf: (t: number) => number, unlock: () => void) {
  const box = el('#game')
  const pauseButton = el('#pause')
  const focusGame = () => box.focus({ preventScroll: true })
  const core = createInputCore({ clock: { frameOf }, bufferFrames: 6 })
  const regions: TouchRegion[] = []
  let buffered: ActionRecord | undefined
  let layout = ''

  function measure(force = false) {
    const next = g.paused ? 'pause' : g.ended ? 'end' : g.clip ? 'clip' : 'battle'
    if (layout === next && !force) return
    const changed = layout && layout !== next
    layout = next
    regions.length = 0
    const base = box.getBoundingClientRect()
    function add(el: HTMLElement, action: Action) {
      const r = el.getBoundingClientRect()
      regions.push({ action, x: (r.x - base.x) / base.width, y: (r.y - base.y) / base.height, w: r.width / base.width, h: r.height / base.height })
    }
    const modal = g.paused || g.ended
    el('#hud').inert = el('#deck').inert = modal
    if (changed && document.hasFocus()) {
      if (modal) hud.options[g.cursor].focus({ preventScroll: true })
      else focusGame()
    }
    if (modal) {
      hud.options.forEach((b,i) => { if (!b.hidden) add(b,direct[i] ?? 'confirm') })
    } else {
      add(pauseButton, 'pause')
      if (!g.clip) hud.buttons.forEach((b,i) => add(b,direct[i]))
    }
  }

  bindInput(box, core, { keys, regions, onFeed: r => {
    if (r.kept && r.record.phase === 'down') unlock()
  } })

  function connect(b: HTMLElement, i: number, modal: boolean) {
    b.addEventListener('focus', () => g.select(i))
    b.addEventListener('pointermove', e => {
      if (e.pointerType !== 'mouse' || modal !== (g.paused || g.ended) || (!modal && g.clip)) return
      if (document.activeElement !== b && document.activeElement?.tagName === 'BUTTON') focusGame()
      g.select(i)
    })
    // Keyboard or screen reader activation without a mouse/touch event.
    b.addEventListener('click', e => {
      if (e.detail === 0) core.feed({ action: direct[i] ?? 'confirm', source: 'mouse', phase: 'down', timeStamp: e.timeStamp })
    })
  }
  hud.buttons.forEach((b,i) => connect(b,i,false))
  hud.options.forEach((b,i) => connect(b,i,true))
  pauseButton.addEventListener('click', e => { if (!e.detail) g.pause() })

  function accept(r: ActionRecord) {
    const { action, source } = r
    const pointer = source === 'mouse' || source === 'touch'
    const index = direct.indexOf(action)
    const activate = !pointer && (action === 'confirm' || action === 'press')
    if (action === 'pause' || (activate && document.activeElement === pauseButton)) {
      buffered = undefined
      g.pause()
    } else if (g.clip && !g.paused) {
      if (g.canTap && (pointer || activate)) g.tap(r.frame)
      else if (g.clip.end - g.age <= 6 && !pointer) buffered = r
    } else if (action === 'menuUp' || action === 'menuDown') {
      if (document.activeElement?.tagName === 'BUTTON') focusGame()
      const length = g.paused || g.ended ? g.options.length : hud.buttons.length
      g.select((g.cursor + (action === 'menuUp' ? -1 : 1) + length) % length)
    } else if (pointer && action === 'press') {
      // A click on empty scenery only focuses the iframe.
    } else if (pointer && action === 'confirm' && g.paused) g.confirm(3)
    else if (index >= 0) g.confirm(index)
    else g.confirm()
  }

  function poll() {
    if (buffered && !g.clip) {
      if (g.frame - buffered.frame <= 6 && !g.ended && !g.paused) accept(buffered)
      buffered = undefined
    }
    for (const r of core.drain()) if (r.phase === 'down') accept(r)
  }
  return { measure, poll, reset: () => { buffered = undefined; core.reset() } }
}
