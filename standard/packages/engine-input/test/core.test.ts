import { describe, expect, it } from 'vitest';
import { createInputCore, type InputClock } from '../src/index.ts';

const STEP = 1000 / 60;
/** A fixed 60 Hz mapping whose frame 0 starts at t0. */
const clockAt = (t0: number): InputClock => ({ frameOf: (t) => Math.floor((t - t0) / STEP) });

describe('engine-input core', () => {
  it('a press 40 ms before a frame boundary maps to the frame of its own timestamp, not the poll frame', () => {
    const t0 = 1000;
    const core = createInputCore({ clock: clockAt(t0) });
    const boundary = t0 + 30 * STEP; // frame 30 starts here
    const pressAt = boundary - 40; // 40 ms earlier: inside frame 27
    // The host polls it late (during frame 30), but the record keeps the event's own time.
    const r = core.feed({ action: 'press', source: 'touch', phase: 'down', timeStamp: pressAt });
    expect(r.kept).toBe(true);
    if (!r.kept) return;
    expect(r.record.timeStamp).toBe(pressAt);
    expect(r.record.frame).toBe(27);
    expect(r.record.frame).not.toBe(30);
  });

  it('a touch followed by its synthetic mouse event counts once', () => {
    const core = createInputCore({ clock: clockAt(0) });
    core.feed({ action: 'press', source: 'touch', phase: 'down', timeStamp: 100 });
    core.feed({ action: 'press', source: 'touch', phase: 'up', timeStamp: 160 });
    const mDown = core.feed({ action: 'press', source: 'mouse', phase: 'down', timeStamp: 470 });
    const mUp = core.feed({ action: 'press', source: 'mouse', phase: 'up', timeStamp: 471 });
    expect(mDown).toEqual({ kept: false, reason: 'synthetic' });
    expect(mUp).toEqual({ kept: false, reason: 'synthetic' });
    const downs = core.drain().filter((r) => r.phase === 'down');
    expect(downs).toHaveLength(1);
    expect(downs[0]?.source).toBe('touch');
  });

  it('a real mouse click long after the last touch is kept', () => {
    const core = createInputCore({ clock: clockAt(0) });
    core.feed({ action: 'press', source: 'touch', phase: 'down', timeStamp: 100 });
    expect(core.feed({ action: 'press', source: 'mouse', phase: 'down', timeStamp: 5000 }).kept).toBe(true);
  });

  it('an early press within the buffer is kept for the window, one outside it is not', () => {
    const core = createInputCore({ clock: clockAt(0), bufferMs: 150 });
    core.feed({ action: 'press', source: 'key', phase: 'down', timeStamp: 900 }); // 100 ms early
    const taken = core.take('press', { openMs: 1000, closeMs: 1100 });
    expect(taken?.record.timeStamp).toBe(900);
    expect(taken?.early).toBe(true);
    // Consumed: the same press does not serve a second window.
    expect(core.take('press', { openMs: 1000, closeMs: 1100 })).toBeUndefined();

    core.feed({ action: 'press', source: 'key', phase: 'down', timeStamp: 1600 }); // 200 ms early
    expect(core.take('press', { openMs: 1800, closeMs: 1900 })).toBeUndefined();
  });

  it('takeFrames buffers in frames', () => {
    const core = createInputCore({ clock: clockAt(0), bufferFrames: 6 });
    core.feed({ action: 'press', source: 'pad', phase: 'down', timeStamp: 95 * STEP }); // frame 95
    expect(core.takeFrames('press', { openFrame: 100, closeFrame: 106 })?.early).toBe(true);
    core.feed({ action: 'press', source: 'pad', phase: 'down', timeStamp: 200 * STEP });
    expect(core.takeFrames('press', { openFrame: 210, closeFrame: 216 })).toBeUndefined();
  });

  it('a reset between a tap and its synthetic mouse event does not make a second press', () => {
    const core = createInputCore({ clock: clockAt(0) });
    core.feed({ action: 'press', source: 'touch', phase: 'down', timeStamp: 100 });
    core.reset(); // the tap changed the scene
    expect(core.feed({ action: 'press', source: 'mouse', phase: 'down', timeStamp: 160 })).toEqual({ kept: false, reason: 'synthetic' });
    expect(core.drain()).toEqual([]);
    expect(core.feed({ action: 'press', source: 'mouse', phase: 'down', timeStamp: 1000 }).kept).toBe(true);
  });

  it('drops key auto-repeat and debounces contact bounce', () => {
    const core = createInputCore({ clock: clockAt(0), debounceMs: 30 });
    expect(core.feed({ action: 'confirm', source: 'key', phase: 'down', timeStamp: 10 }).kept).toBe(true);
    expect(core.feed({ action: 'confirm', source: 'key', phase: 'down', timeStamp: 20, repeat: true })).toEqual({ kept: false, reason: 'repeat' });
    expect(core.feed({ action: 'confirm', source: 'pad', phase: 'down', timeStamp: 25 })).toEqual({ kept: false, reason: 'debounce' });
    expect(core.feed({ action: 'confirm', source: 'key', phase: 'down', timeStamp: 80 }).kept).toBe(true);
  });

  it('forget and reset bound the history', () => {
    const core = createInputCore({ clock: clockAt(0) });
    core.feed({ action: 'press', source: 'key', phase: 'down', timeStamp: 10 });
    core.forget(500);
    expect(core.take('press', { openMs: 0, closeMs: 100 })).toBeUndefined();
    core.feed({ action: 'press', source: 'key', phase: 'down', timeStamp: 600 });
    core.reset();
    expect(core.drain()).toEqual([]);
    expect(core.take('press', { openMs: 600, closeMs: 700 })).toBeUndefined();
  });
});
