// The Crate's fidelity tiers (src/crate/fidelity.ts): one budget table that every costly knob reads, tiers that only
// get lighter as the number rises, and a governor that drops quickly, climbs slowly, and learns from a climb it had to undo.
import { describe, expect, it } from 'vitest';
import { GOVERNOR, LOWEST_TIER, TIER_BUDGETS, TIER_COUNT, TOP_TIER, budgetOf, createGovernor, pinnedTier, type Tier } from '@m/crate/fidelity';

/** Feeds `n` frames of `ms` and returns every tier change, in order. */
function feed(g: ReturnType<typeof createGovernor>, n: number, ms: number): Tier[] {
  const out: Tier[] = [];
  for (let i = 0; i < n; i++) { const t = g.frame(ms); if (t !== null) out.push(t); }
  return out;
}

/** Feeds frames of `ms` until the tier changes (or `max` frames); returns the new tier and how many frames it took. */
function until(g: ReturnType<typeof createGovernor>, ms: number, max: number): { tier: Tier; frames: number } {
  for (let i = 1; i <= max; i++) if (g.frame(ms) !== null) return { tier: g.tier, frames: i };
  return { tier: g.tier, frames: max };
}

describe('the tier budget table', () => {
  it('has one row per tier, and every knob only gets lighter as the tier rises', () => {
    expect(TIER_BUDGETS.length).toBe(TIER_COUNT);
    for (let t = 1; t < TIER_COUNT; t++) {
      const a = TIER_BUDGETS[t - 1], b = TIER_BUDGETS[t];
      expect(b.dprCap).toBeLessThanOrEqual(a.dprCap);
      expect(b.maxPixels).toBeLessThan(a.maxPixels);
      expect(b.scale).toBeLessThan(a.scale);
      expect(b.planPpu).toBeLessThan(a.planPpu);
      expect(b.shader).toBeGreaterThan(a.shader);
      expect(b.ambient).toBeLessThanOrEqual(a.ambient);
      expect(b.warm).toBeLessThan(a.warm);
    }
  });

  it('keeps the top tier at what the page always rendered', () => {
    expect(budgetOf(TOP_TIER)).toEqual({ dprCap: 2, maxPixels: 6.2e6, scale: 1, planPpu: 500, shader: 0, ambient: 1, warm: 24 });
  });

  it('reads a pinned tier from the query, and nothing else', () => {
    expect([pinnedTier('0'), pinnedTier('1'), pinnedTier('2')]).toEqual([0, 1, 2]);
    for (const q of [null, undefined, '', '3', '-1', 'high', '1 ']) expect(pinnedTier(q)).toBeNull();
  });
});

describe('the tier governor', () => {
  it('stays on the top tier while frames hold the screen rate', () => {
    const g = createGovernor();
    expect(feed(g, 3000, 16.7)).toEqual([]);
    expect(g.tier).toBe(TOP_TIER);
  });

  it('drops one tier after a window of late frames, and keeps dropping while they stay late', () => {
    const g = createGovernor();
    expect(feed(g, GOVERNOR.window - 1, 40)).toEqual([]);
    expect(feed(g, 1, 40)).toEqual([1]);
    expect(feed(g, GOVERNOR.settle + GOVERNOR.window, 40)).toEqual([2]);
    expect(feed(g, 500, 40)).toEqual([]); // nothing lighter than the lightest
    expect(g.tier).toBe(LOWEST_TIER);
  });

  it('does not drop for a few stalls (a tab switch or a load is not a rate)', () => {
    const g = createGovernor();
    for (let i = 0; i < 20; i++) { feed(g, 25, 16.7); expect(g.frame(900)).toBeNull(); }
    expect(g.tier).toBe(TOP_TIER);
  });

  it('does not drop for a minority of late frames (the median decides)', () => {
    const g = createGovernor();
    for (let i = 0; i < 40; i++) { feed(g, 2, 16.7); feed(g, 1, 60); }
    expect(g.tier).toBe(TOP_TIER);
  });

  it('climbs back only after a long run at the screen rate, one tier at a time', () => {
    const g = createGovernor(2);
    expect(feed(g, GOVERNOR.climbAfter - 1 + GOVERNOR.settle, 16.7)).toEqual([]);
    expect(feed(g, GOVERNOR.window, 16.7)).toEqual([1]);
    expect(feed(g, GOVERNOR.climbAfter + GOVERNOR.settle + GOVERNOR.window, 16.7)).toEqual([0]);
    expect(g.tier).toBe(TOP_TIER);
  });

  it('a run of middling frames neither drops nor climbs', () => {
    const g = createGovernor(1);
    expect(feed(g, 5000, 19)).toEqual([]);
    expect(g.tier).toBe(1);
  });

  it('waits twice as long to climb again after a climb that was undone', () => {
    const g = createGovernor(1);
    const climb = until(g, 16.7, 10000);
    expect(climb.tier).toBe(0);
    expect(climb.frames).toBeGreaterThanOrEqual(GOVERNOR.climbAfter);
    const back = until(g, 40, 100); // too early: back down at once
    expect(back.tier).toBe(1);
    const again = until(g, 16.7, 10000);
    expect(again.tier).toBe(0);
    expect(again.frames).toBeGreaterThanOrEqual(2 * GOVERNOR.climbAfter);
    expect(again.frames).toBeLessThan(2 * GOVERNOR.climbAfter + 2 * GOVERNOR.window + GOVERNOR.settle);
  });

  it('stops measuring once a tier is pinned', () => {
    const g = createGovernor();
    g.pin(2);
    expect(g.tier).toBe(2);
    expect(feed(g, 2000, 16.7)).toEqual([]);
    expect(feed(g, 2000, 80)).toEqual([]);
    expect(g.tier).toBe(2);
  });
});
