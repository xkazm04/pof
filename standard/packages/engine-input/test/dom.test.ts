// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { bindInput, createGamepadPoller, createInputCore, type InputClock, type PadLike } from '../src/index.ts';

const STEP = 1000 / 60;
const clock: InputClock = { frameOf: (t) => Math.floor(t / STEP) };

/** jsdom stamps `timeStamp` at construction; a test pins it to a chosen time. */
function stamped<E extends Event>(e: E, timeStamp: number, extra: Record<string, unknown> = {}): E {
  Object.defineProperty(e, 'timeStamp', { value: timeStamp });
  for (const [k, v] of Object.entries(extra)) Object.defineProperty(e, k, { value: v });
  return e;
}

function touch(type: string, t: number, x = 10, y = 10, id = 1): Event {
  return stamped(new Event(type, { bubbles: true, cancelable: true }), t, { changedTouches: [{ identifier: id, clientX: x, clientY: y }] });
}

let unbind: (() => void) | undefined;
afterEach(() => {
  unbind?.();
  unbind = undefined;
  document.body.innerHTML = '';
});

function setup(options: Parameters<typeof bindInput>[2] = {}) {
  const el = document.createElement('div');
  document.body.appendChild(el);
  el.getBoundingClientRect = () => ({ left: 0, top: 0, width: 100, height: 100, right: 100, bottom: 100, x: 0, y: 0, toJSON: () => ({}) });
  const core = createInputCore({ clock });
  unbind = bindInput(el, core, options);
  return { el, core };
}

describe('engine-input DOM binding', () => {
  it('stamps a key press from event.timeStamp: 40 ms before a frame boundary lands in the earlier frame', () => {
    const { core } = setup();
    const boundary = 50 * STEP;
    window.dispatchEvent(stamped(new KeyboardEvent('keydown', { code: 'Space', cancelable: true }), boundary - 40));
    // Polled "later": drain happens after the boundary, the frame is still the event's own.
    const [rec] = core.drain();
    expect(rec?.action).toBe('press');
    expect(rec?.frame).toBe(Math.floor((boundary - 40) / STEP));
    expect(rec?.frame).toBeLessThan(50);
  });

  it('a tap followed by the browser\'s compatibility mouse events counts once', () => {
    const { el, core } = setup();
    el.dispatchEvent(touch('touchstart', 100));
    el.dispatchEvent(touch('touchend', 150));
    el.dispatchEvent(stamped(new MouseEvent('mousedown', { button: 0, clientX: 10, clientY: 10, bubbles: true }), 160));
    el.dispatchEvent(stamped(new MouseEvent('mouseup', { button: 0, clientX: 10, clientY: 10, bubbles: true }), 161));
    const downs = core.drain().filter((r) => r.phase === 'down');
    expect(downs.map((r) => `${r.source}:${r.action}`)).toEqual(['touch:press']);
  });

  it('maps a tap inside a region to its action, elsewhere to tapAction', () => {
    const { el, core } = setup({ regions: [{ action: 'cancel', x: 0.8, y: 0, w: 0.2, h: 0.2 }] });
    el.dispatchEvent(touch('touchstart', 10, 90, 5, 1));
    el.dispatchEvent(touch('touchstart', 20, 50, 50, 2));
    expect(core.drain().map((r) => r.action)).toEqual(['cancel', 'press']);
  });

  it('ignores unbound keys and key auto-repeat; unbind stops listening', () => {
    const { core } = setup();
    window.dispatchEvent(stamped(new KeyboardEvent('keydown', { code: 'KeyQ' }), 5));
    window.dispatchEvent(stamped(new KeyboardEvent('keydown', { code: 'Enter' }), 6));
    window.dispatchEvent(stamped(new KeyboardEvent('keydown', { code: 'Enter', repeat: true }), 200));
    expect(core.drain().map((r) => r.action)).toEqual(['confirm']);
    unbind?.();
    unbind = undefined;
    window.dispatchEvent(stamped(new KeyboardEvent('keydown', { code: 'Enter' }), 900));
    expect(core.drain()).toEqual([]);
  });

  it('leaves browser shortcuts and typing alone, and still releases a key held before the modifier', () => {
    const { core } = setup();
    const field = document.createElement('input');
    document.body.appendChild(field);
    const key = (type: string, t: number, init: KeyboardEventInit, on: EventTarget = window): KeyboardEvent => {
      const e = stamped(new KeyboardEvent(type, { bubbles: true, cancelable: true, ...init }), t);
      on.dispatchEvent(e);
      return e;
    };
    expect(key('keydown', 10, { code: 'ArrowLeft', altKey: true }).defaultPrevented).toBe(false);
    expect(key('keydown', 100, { code: 'Enter', ctrlKey: true }).defaultPrevented).toBe(false);
    expect(key('keyup', 110, { code: 'Enter' }).defaultPrevented).toBe(false);
    expect(key('keydown', 200, { code: 'Space' }, field).defaultPrevented).toBe(false);
    expect(core.drain()).toEqual([]);

    expect(key('keydown', 300, { code: 'Space' }).defaultPrevented).toBe(true);
    key('keyup', 400, { code: 'Space', ctrlKey: true });
    expect(core.drain().map((r) => `${r.action}:${r.phase}`)).toEqual(['press:down', 'press:up']);
  });

  it('a game that binds Ctrl itself keeps its other keys while Ctrl is held', () => {
    const { core } = setup({ keys: { ControlLeft: 'press', KeyD: 'menuRight' } });
    window.dispatchEvent(stamped(new KeyboardEvent('keydown', { code: 'ControlLeft', ctrlKey: true }), 10));
    window.dispatchEvent(stamped(new KeyboardEvent('keydown', { code: 'KeyD', ctrlKey: true }), 100));
    expect(core.drain().map((r) => r.action)).toEqual(['press', 'menuRight']);
  });

  it('polls gamepad button edges stamped with the pad timestamp', () => {
    const core = createInputCore({ clock });
    let pad: PadLike = { index: 0, connected: true, timestamp: 100, buttons: [{ pressed: false }] };
    const poller = createGamepadPoller(core, () => [pad, null]);
    poller.poll();
    pad = { ...pad, timestamp: 133, buttons: [{ pressed: true }] };
    poller.poll();
    poller.poll(); // held: no new edge
    pad = { ...pad, timestamp: 200, buttons: [{ pressed: false }] };
    poller.poll();
    expect(core.drain().map((r) => `${r.phase}@${r.timeStamp}`)).toEqual(['down@133', 'up@200']);
  });
});
