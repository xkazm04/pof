/** Not every deferred step waits for Unreal: an L2 one is settled by another check, and Run deferred gates never touches it. */
import { describe, it, expect } from 'vitest';
import { plainEntitySummary } from '@/components/layout-lab/labGlossary';

describe('plainEntitySummary names who settles a deferred step', () => {
  it('the plain summary names Unreal only for the steps the live drain can settle', () => {
    const base = { done: 2, total: 5, deferred: 3, pending: 0, unproduced: 0, failed: 0, highestTier: null, configComplete: false };
    expect(plainEntitySummary(base, 1)).toBe('2 of 5 done · 1 waiting on Unreal · 2 waiting on another check.');
    expect(plainEntitySummary(base, 0)).toBe('2 of 5 done · 3 waiting on another check.');
    const ready = { ...base, done: 3, deferred: 2, configComplete: true };
    expect(plainEntitySummary(ready, 0)).toBe('Everything is set up — 2 steps still waiting on another check.');
    expect(plainEntitySummary(ready, 1)).toBe('Everything is set up — 1 step still waiting on a live Unreal test, 1 on another check.');
    expect(plainEntitySummary(ready, 2)).toBe('Everything is set up — 2 steps still waiting on a live Unreal test.');
    expect(plainEntitySummary(base)).toMatch(/3 waiting on Unreal/); // no verdicts known: the old sentence
  });
});
