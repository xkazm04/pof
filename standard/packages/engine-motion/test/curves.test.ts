import { describe, expect, it } from 'vitest';
import { checkCurve, curveVelocity, sampleCurve, type Curve } from '../src/index.ts';

const speed = (v: readonly number[]): number => Math.hypot(...v);
const EPS = 1e-6;

/** A lift-like timing: rest, descend through a key at tick 30, arrive and stop at tick 60. */
const THROUGH: Curve = {
  keys: [
    { t: 0, value: [0, 0], kind: 'stop' },
    { t: 30, value: [40, 10], kind: 'through' },
    { t: 60, value: [70, 30], kind: 'stop' },
  ],
};

describe('timing curves', () => {
  it('pass through every key value', () => {
    for (const k of THROUGH.keys) expect(sampleCurve(THROUGH, k.t)).toEqual(k.value);
  });

  it("move through a 'through' key: its speed is above 0 and continuous within 1 % either side", () => {
    const at = speed(curveVelocity(THROUGH, 30));
    expect(at).toBeGreaterThan(0.5);
    const before = speed(curveVelocity(THROUGH, 30 - EPS));
    const after = speed(curveVelocity(THROUGH, 30 + EPS));
    expect(Math.abs(before - at) / at).toBeLessThan(0.01);
    expect(Math.abs(after - at) / at).toBeLessThan(0.01);
    // The direction is continuous too, not only the magnitude.
    const vb = curveVelocity(THROUGH, 30 - EPS);
    const va = curveVelocity(THROUGH, 30 + EPS);
    expect(Math.hypot(vb[0] - va[0], vb[1] - va[1]) / at).toBeLessThan(0.01);
  });

  it("arrive at a 'stop' key: its speed there is 0, from both sides", () => {
    const stop: Curve = { keys: [{ t: 0, value: [0], kind: 'stop' }, { t: 20, value: [5], kind: 'stop' }, { t: 50, value: [-3], kind: 'stop' }] };
    for (const t of [0, 20, 50]) expect(speed(curveVelocity(stop, t))).toBe(0);
    expect(speed(curveVelocity(stop, 20 - EPS))).toBeLessThan(1e-5);
    expect(speed(curveVelocity(stop, 20 + EPS))).toBeLessThan(1e-5);
    expect(speed(curveVelocity(stop, 10))).toBeGreaterThan(0);
  });

  it('report a velocity that matches the sampled values (per tick)', () => {
    for (const t of [3, 17.25, 29.5, 30.5, 44, 59]) {
      const h = 1e-4;
      const a = sampleCurve(THROUGH, t - h);
      const b = sampleCurve(THROUGH, t + h);
      const v = curveVelocity(THROUGH, t);
      for (let k = 0; k < 2; k++) expect(Math.abs((b[k] - a[k]) / (2 * h) - v[k])).toBeLessThan(1e-5);
    }
  });

  it('hold the end values outside their keys, at rest', () => {
    expect(sampleCurve(THROUGH, -10)).toEqual([0, 0]);
    expect(sampleCurve(THROUGH, 100)).toEqual([70, 30]);
    expect(curveVelocity(THROUGH, -10)).toEqual([0, 0]);
    expect(curveVelocity(THROUGH, 100)).toEqual([0, 0]);
  });

  it('give a lagging region its timing by offset: a chest track offset by 6 ticks reaches its value 6 ticks after the pelvis track', () => {
    const pelvis: Curve = { keys: [{ t: 10, value: [0], kind: 'stop' }, { t: 40, value: [25], kind: 'through' }, { t: 70, value: [30], kind: 'stop' }] };
    const chest: Curve = { ...pelvis, offset: 6 };
    const firstTickAt = (c: Curve, value: number): number => {
      for (let tick = 0; tick < 200; tick++) if (Math.abs(sampleCurve(c, tick)[0] - value) < 1e-9) return tick;
      return -1;
    };
    expect(firstTickAt(pelvis, 25)).toBe(40);
    expect(firstTickAt(chest, 25)).toBe(46);
    expect(firstTickAt(chest, 30) - firstTickAt(pelvis, 30)).toBe(6);
    for (let t = 0; t < 90; t += 0.5) expect(sampleCurve(chest, t + 6)).toEqual(sampleCurve(pelvis, t));
  });

  it("scale a key's tangents by its ease: [in, out]; equal values keep the speed continuous, a stop stays a stop", () => {
    const eased: Curve = { keys: THROUGH.keys.map((k) => (k.t === 30 ? { ...k, ease: [0.5, 0.5] as [number, number] } : k)) };
    expect(speed(curveVelocity(eased, 30))).toBeCloseTo(speed(curveVelocity(THROUGH, 30)) / 2, 9);
    expect(Math.abs(speed(curveVelocity(eased, 30 - EPS)) - speed(curveVelocity(eased, 30 + EPS)))).toBeLessThan(1e-4);
    const lopsided: Curve = { keys: THROUGH.keys.map((k) => (k.t === 30 ? { ...k, ease: [1, 2] as [number, number] } : k)) };
    expect(speed(curveVelocity(lopsided, 30 + EPS)) / speed(curveVelocity(lopsided, 30 - EPS))).toBeCloseTo(2, 3);
    const easedStop: Curve = { keys: THROUGH.keys.map((k) => (k.t === 60 ? { ...k, ease: [3, 3] as [number, number] } : k)) };
    expect(speed(curveVelocity(easedStop, 60))).toBe(0);
  });

  it('use a one-sided tangent at a through end key, and give a single key a constant value', () => {
    const open: Curve = { keys: [{ t: 0, value: [0], kind: 'through' }, { t: 10, value: [10], kind: 'through' }] };
    expect(curveVelocity(open, 0)[0]).toBeCloseTo(1, 12);
    expect(curveVelocity(open, 10)[0]).toBeCloseTo(1, 12);
    expect(sampleCurve(open, 5)[0]).toBeCloseTo(5, 12);
    const one: Curve = { keys: [{ t: 5, value: [1, 2, 3], kind: 'through' }] };
    expect(sampleCurve(one, 0)).toEqual([1, 2, 3]);
    expect(curveVelocity(one, 5)).toEqual([0, 0, 0]);
  });

  it('return fresh arrays, never a key value the caller could change', () => {
    const v = sampleCurve(THROUGH, 30);
    v[0] = 999;
    expect(THROUGH.keys[1].value[0]).toBe(40);
  });

  it('refuse a malformed curve by name', () => {
    const k = (t: number, value: number[], kind: 'stop' | 'through' = 'stop') => ({ t, value, kind });
    expect(() => checkCurve({ keys: [] })).toThrow(/no keys/);
    expect(() => checkCurve({ keys: [k(0, [0]), k(0, [1])] })).toThrow(/increasing/);
    expect(() => checkCurve({ keys: [k(5, [0]), k(1, [1])] })).toThrow(/increasing/);
    expect(() => checkCurve({ keys: [k(0, [0]), k(1, [1, 2])] })).toThrow(/values/);
    expect(() => checkCurve({ keys: [k(0, [])] })).toThrow(/values/);
    expect(() => checkCurve({ keys: [k(0, [Number.NaN])] })).toThrow(/finite/);
    expect(() => checkCurve({ keys: [k(Number.POSITIVE_INFINITY, [0])] })).toThrow(/finite/);
    expect(() => checkCurve({ keys: [{ t: 0, value: [0], kind: 'glide' as 'stop' }] })).toThrow(/kind/);
    expect(() => checkCurve({ keys: [{ ...k(0, [0]), ease: [-1, 1] }] })).toThrow(/ease/);
    expect(() => checkCurve({ keys: [k(0, [0])], offset: Number.NaN })).toThrow(/offset/);
    expect(() => checkCurve(THROUGH)).not.toThrow();
    expect(() => sampleCurve({ keys: [] }, 0)).toThrow(RangeError);
  });
});
