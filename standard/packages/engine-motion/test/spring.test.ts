import { describe, expect, it } from 'vitest';
import { springStep, TICK_SECONDS, type SpringParams, type SpringState } from '../src/index.ts';

/** Positions of a 1-D spring released from rest at 0 toward 1, one per tick, `n` ticks. */
function run(p: SpringParams, n: number): Float64Array {
  let s: SpringState = { position: [0], velocity: [0] };
  const out = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    s = springStep(s, [1], TICK_SECONDS, p);
    out[i] = s.position[0];
  }
  return out;
}

describe('the damped spring', () => {
  it('steps at the tick rate: 60 ticks per second', () => {
    expect(TICK_SECONDS).toBe(1 / 60);
  });

  it('at 2 Hz and damping 1 settles within 1 % in under 0.6 s, with no overshoot', () => {
    const xs = run({ frequency: 2, damping: 1 }, 180);
    // The last tick it is outside the 1 % band, then never again over 3 s.
    let last = -1;
    xs.forEach((x, i) => {
      if (Math.abs(x - 1) > 0.01) last = i;
    });
    const settledAt = (last + 1) * TICK_SECONDS;
    expect(settledAt).toBeLessThan(0.6);
    // Critically damped: the analytic 1 % time is 0.528 s; the discrete step should be near it, not trivially fast.
    expect(settledAt).toBeGreaterThan(0.45);
    expect(Math.max(...xs)).toBeLessThanOrEqual(1);
  });

  it('at damping 0.5 overshoots', () => {
    const xs = run({ frequency: 2, damping: 0.5 }, 180);
    expect(Math.max(...xs)).toBeGreaterThan(1.1);
  });

  it('gives bit-identical results for 600 steps across two runs', () => {
    const a = run({ frequency: 3.5, damping: 0.7 }, 600);
    const b = run({ frequency: 3.5, damping: 0.7 }, 600);
    expect(Buffer.from(a.buffer).equals(Buffer.from(b.buffer))).toBe(true);
  });

  it('is pure: the input state is not changed, and vectors step per component', () => {
    const s: SpringState = { position: [0, 1, -2], velocity: [0, 0, 0] };
    const before = JSON.stringify(s);
    const next = springStep(s, [1, 1, 0], TICK_SECONDS, { frequency: 2, damping: 1 });
    expect(JSON.stringify(s)).toBe(before);
    expect(next.position[0]).toBeGreaterThan(0);
    expect(next.position[1]).toBe(1);
    expect(next.velocity[1]).toBe(0);
    expect(next.position[2]).toBeGreaterThan(-2);
  });

  it('refuses parameters the step cannot integrate stably, and mismatched lengths, by name', () => {
    const s: SpringState = { position: [0], velocity: [0] };
    expect(() => springStep(s, [1], TICK_SECONDS, { frequency: 0, damping: 1 })).toThrow(/frequency/);
    expect(() => springStep(s, [1], TICK_SECONDS, { frequency: 2, damping: -0.1 })).toThrow(/damping/);
    expect(() => springStep(s, [1], 0, { frequency: 2, damping: 1 })).toThrow(/dt/);
    // 10 Hz at 60 ticks a second with damping 1 lies beyond the semi-implicit Euler stability bound.
    expect(() => springStep(s, [1], TICK_SECONDS, { frequency: 10, damping: 1 })).toThrow(/stab/);
    expect(() => springStep(s, [1, 2], TICK_SECONDS, { frequency: 2, damping: 1 })).toThrow(/length/);
    expect(() => springStep({ position: [0], velocity: [0, 0] }, [1], TICK_SECONDS, { frequency: 2, damping: 1 })).toThrow(/length/);
  });
});
