import { describe, expect, it } from 'vitest';
import { createTierController, feedFrame, feedFrames, rearm, setReducedMotion, type TierState } from '../src/index.ts';

// 60 fps target: budget 16.67 ms; bad > 20 ms, good < 17.5 ms, catastrophic > 50 ms.
const W = 30;
const window = (ms: number, n = W): number[] => Array.from({ length: n }, () => ms);
const GOOD = 16.7;
const BAD = 25;
const NEUTRAL = 18.5;
const opts = { warmupMs: 0, windowFrames: W, climbAfter: 3, settleStableWindows: 8, settleDeadlineMs: 60_000 };

describe('fidelity tier controller', () => {
  it('a forced slow window drops exactly one tier', () => {
    let s = createTierController({ ...opts, initial: 'full' });
    s = feedFrames(s, window(BAD));
    expect(s.tier).toBe('reduced');
    expect(s.lastTransition).toMatchObject({ from: 'full', to: 'reduced', verdict: 'bad' });
    s = feedFrames(s, window(BAD));
    expect(s.tier).toBe('floor');
    s = feedFrames(s, window(BAD));
    expect(s.tier).toBe('floor');
  });

  it('judges by a high percentile: a few slow frames in a window are tolerated', () => {
    let s = createTierController({ ...opts, initial: 'full' });
    s = feedFrames(s, [...window(GOOD, W - 3), BAD, BAD, BAD]);
    expect(s.lastVerdict).toBe('good');
    expect(s.tier).toBe('full');
    s = feedFrames(s, [...window(GOOD, W - 4), BAD, BAD, BAD, BAD]);
    expect(s.lastVerdict).toBe('bad');
    expect(s.tier).toBe('reduced');
  });

  it('a catastrophic window skips straight to floor; climbing is one rung at a time', () => {
    let s = createTierController({ ...opts, initial: 'full' });
    s = feedFrames(s, window(80));
    expect(s.tier).toBe('floor');
    s = feedFrames(s, [...window(GOOD), ...window(GOOD), ...window(GOOD)]);
    expect(s.tier).toBe('reduced');
  });

  it('recovers only after N consecutive good windows; a neutral window resets the run', () => {
    let s = createTierController({ ...opts, initial: 'full' });
    s = feedFrames(s, window(BAD));
    expect(s.tier).toBe('reduced');
    s = feedFrames(s, [...window(GOOD), ...window(GOOD)]);
    expect(s.tier).toBe('reduced');
    expect(s.goodRun).toBe(2);
    s = feedFrames(s, window(NEUTRAL)); // dead band: neither drop nor climb, counter zeroed
    expect(s.lastVerdict).toBe('neutral');
    expect(s.tier).toBe('reduced');
    expect(s.goodRun).toBe(0);
    s = feedFrames(s, [...window(GOOD), ...window(GOOD)]);
    expect(s.tier).toBe('reduced');
    s = feedFrames(s, window(GOOD));
    expect(s.tier).toBe('full');
  });

  it('good/neutral alternation never accumulates into a climb', () => {
    let s = createTierController({ ...opts, initial: 'reduced', settleStableWindows: 100 });
    for (let i = 0; i < 10; i++) s = feedFrames(s, [...window(GOOD), ...window(NEUTRAL)]);
    expect(s.tier).toBe('reduced');
  });

  it('stops measuring after a settled period and then ignores frames', () => {
    let s = createTierController({ ...opts, initial: 'full' });
    for (let i = 0; i < 7; i++) s = feedFrames(s, window(GOOD));
    expect(s.measuring).toBe(true);
    s = feedFrames(s, window(GOOD));
    expect(s.measuring).toBe(false);
    expect(s.stopReason).toBe('settled');
    const after = feedFrames(s, window(BAD));
    expect(after).toBe(s);
    expect(after.tier).toBe('full');
  });

  it('stops unconditionally at the deadline, resolving a flapping device to the lower tier', () => {
    // A boundary device: good runs climb, then one bad window drops, forever.
    let s: TierState = createTierController({ ...opts, initial: 'reduced', settleDeadlineMs: 4000 });
    const cycle = [...window(GOOD), ...window(GOOD), ...window(GOOD), ...window(BAD)];
    for (let guard = 0; s.measuring && guard < 100; guard++) s = feedFrames(s, cycle);
    expect(s.stopReason).toBe('deadline');
    // It was at 'full' (just climbed) when the deadline hit: the flap resolves down.
    expect(s.lastTransition).toMatchObject({ from: 'full', to: 'reduced', verdict: 'deadline' });
    expect(s.tier).toBe('reduced');
    expect(s.elapsedMs).toBeGreaterThanOrEqual(4000);
  });

  it('ignores the warmup frames (load is not the steady state)', () => {
    let s = createTierController({ ...opts, warmupMs: 1000, initial: 'full' });
    s = feedFrames(s, window(200, 5)); // 1 s of terrible load frames
    expect(s.tier).toBe('full');
    expect(s.frames).toBe(0);
    s = feedFrames(s, window(GOOD));
    expect(s.lastVerdict).toBe('good');
  });

  it('reducedMotion: no probing, the tier resolves at once and frames are ignored', () => {
    const s = createTierController({ ...opts, initial: 'full', reducedMotion: true });
    expect(s.measuring).toBe(false);
    expect(s.stopReason).toBe('reduced-motion');
    expect(s.tier).toBe('reduced');
    expect(feedFrames(s, window(BAD))).toBe(s);
    expect(rearm(s)).toBe(s);
    const off = setReducedMotion(s, false);
    expect(off.measuring).toBe(true);
    const on = setReducedMotion(off, true);
    expect(on.measuring).toBe(false);
    expect(feedFrame(on, 999)).toBe(on);
  });

  it('rearm starts a fresh bounded measurement from the current tier', () => {
    let s = createTierController({ ...opts, initial: 'full' });
    for (let i = 0; i < 8; i++) s = feedFrames(s, window(GOOD));
    expect(s.measuring).toBe(false);
    s = rearm(s);
    expect(s.measuring).toBe(true);
    expect(s.stopReason).toBeUndefined();
    s = feedFrames(s, window(BAD));
    expect(s.tier).toBe('reduced');
  });
});
