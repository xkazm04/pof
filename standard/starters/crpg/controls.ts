import { createInputCore, DEFAULT_KEYS, type Action, type ActionRecord } from '@pof-std/engine-input'
import { msToFrame } from '@pof-std/engine-core'
import type { Point } from './courtyard.ts'

export interface Command {
  action: Action
  extra?: string
  point?: Point
}

const extra: Record<string, string> = {
  Digit1: 'choice0', Digit2: 'choice1', Digit3: 'choice2', Digit4: 'choice3',
  KeyI: 'pack', KeyJ: 'journal', KeyR: 'restart', Tab: 'cycle', KeyM: 'sound',
}

/** Extend the engine's eight actions with numbered choices and world coordinates. */
export function bindControls(root: HTMLElement, react: (command: Command) => void, unlock: () => void) {
  const input = createInputCore({ clock: { frameOf: msToFrame }, bufferMs: 110 })
  const detail = new WeakMap<ActionRecord, Omit<Command, 'action'>>()
  const held = new Set<Action>()
  const movementKeys = new Map<string, Action>()
  const keys = { ...DEFAULT_KEYS, KeyE: 'confirm', Escape: 'cancel' } as Record<string, Action>
  function key(event: KeyboardEvent) {
    if (event.type === 'keydown' && (event.altKey || event.ctrlKey || event.metaKey)) return
    const name = event.code === 'Tab' && event.shiftKey ? 'previous' : extra[event.code]
    const action = name ? 'confirm' : keys[event.code]
    if (!action) return
    event.preventDefault()
    const phase = event.type === 'keydown' ? 'down' : 'up'
    if (action.startsWith('menu')) {
      if (phase === 'up') movementKeys.delete(event.code)
      else if (!event.repeat) movementKeys.set(event.code, action)
    }
    if (phase === 'down') unlock()
    const result = input.feed({ action, source: 'key', phase, timeStamp: event.timeStamp, repeat: event.repeat })
    if (result.kept && name) detail.set(result.record, { extra: name })
  }

  window.addEventListener('keydown', key)
  window.addEventListener('keyup', key)
  root.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0) return
    unlock()
    const button = (event.target as Element).closest('button')
    if (button?.disabled) return
    const box = root.querySelector('canvas')!.getBoundingClientRect()
    const point = { x: (event.clientX - box.left) * 1280/box.width, y: (event.clientY - box.top) * 720/box.height }
    const source = event.pointerType === 'touch' ? 'touch' : 'mouse'
    const result = input.feed({ action: 'press', source, phase: 'down', timeStamp: event.timeStamp })
    if (result.kept) detail.set(result.record, { extra: button?.dataset.do, point })
  })
  // Assistive technology can activate a button without a pointer event.
  root.addEventListener('click', event => {
    if (event.detail !== 0) return
    const name = (event.target as Element).closest('button')?.dataset.do
    if (name) react({ action: 'confirm', extra: name })
  })

  return {
    read() {
      for (const record of input.drain()) {
        if (record.phase === 'up') {
          if (![...movementKeys.values()].includes(record.action)) held.delete(record.action)
        }
        else {
          // A new destination or menu command takes priority over held movement.
          if (record.action.startsWith('menu')) held.add(record.action)
          else if (detail.get(record)?.extra !== 'sound') held.clear()
          react({ action: record.action, ...detail.get(record) })
        }
      }
    },
    reset() { input.reset(); held.clear(); movementKeys.clear() },
    get dx() { return Number(held.has('menuRight')) - Number(held.has('menuLeft')) },
    get dy() { return Number(held.has('menuDown')) - Number(held.has('menuUp')) },
  }
}
