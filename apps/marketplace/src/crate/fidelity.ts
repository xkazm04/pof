/* Fidelity tiers: how much the picture asks of the machine.
   One small ordinal (0 = full, 1 = lighter, 2 = lightest) and one budget table that every costly knob reads: the
   render scale and pixel cap, the size of the drawn floor plan, how much of the background shader runs, whether the
   ambient motion plays, and how many hidden warm-up frames are drawn at load.

   The tier is never guessed from a user agent or a core count. It starts at 0 and is chosen from the frame times the
   reader actually gets while the picture moves: it drops quickly when frames are late, and climbs back slowly, and
   less eagerly each time a climb turns out to have been too early. `?tier=0|1|2` pins it (for screenshots). */

export type Tier = 0 | 1 | 2;
export const TIER_COUNT = 3;
export const TOP_TIER: Tier = 0;
export const LOWEST_TIER: Tier = 2;

export interface TierBudget {
  /** Largest device-pixel ratio the picture is rendered at. */
  dprCap: number;
  /** Largest picture, in device pixels, whatever the window and ratio. */
  maxPixels: number;
  /** Render scale while the picture moves (a sharp print at full scale follows when it stops). */
  scale: number;
  /** Pixels per world unit of the drawn floor plan (the crate's open plan, 6.4 x 4.0 units). */
  planPpu: number;
  /** Background shader: 0 = paper grain, ink corners and print noise; 1 = no grain; 2 = no grain, no corner ink. */
  shader: 0 | 1 | 2;
  /** How much of the ambient motion plays (wings, notes, circling cut-outs): 1 all of it, 0 none. */
  ambient: 0 | 1;
  /** Hidden warm-up frames drawn after load so no scene hitches the first time it appears. */
  warm: number;
}

export const TIER_BUDGETS: readonly TierBudget[] = [
  { dprCap: 2, maxPixels: 6.2e6, scale: 1, planPpu: 500, shader: 0, ambient: 1, warm: 24 },
  { dprCap: 1.5, maxPixels: 3.2e6, scale: 0.75, planPpu: 300, shader: 1, ambient: 1, warm: 8 },
  { dprCap: 1, maxPixels: 1.6e6, scale: 0.5, planPpu: 200, shader: 2, ambient: 0, warm: 0 },
];

export const budgetOf = (t: Tier): TierBudget => TIER_BUDGETS[t];

/** The tier a `?tier=` query value pins, or null for "measure it". */
export function pinnedTier(q: string | null | undefined): Tier | null {
  return q === '0' ? 0 : q === '1' ? 1 : q === '2' ? 2 : null;
}

/** When to move between tiers. All counts are frames of motion (frames drawn while the picture was moving). */
export const GOVERNOR = {
  /** Frames in the window the median is taken over. */
  window: 12,
  /** Sustained median frame time above this drops one tier (ms): a 60 Hz screen asks for 16.7. */
  slowMs: 22,
  /** A median at or below this counts toward climbing (ms): the screen's own refresh is the best a frame can do. */
  fastMs: 17.5,
  /** Frames of motion at or below fastMs before the first climb; doubled after every climb that had to be undone. */
  climbAfter: 600,
  /** A drop within this many frames of a climb marks that climb as too early. */
  undoWithin: 900,
  /** Frames of motion to ignore after any change, while the new tier's first frames settle. */
  settle: 8,
  /** A single frame this long (ms) is a stall (a tab switch, a load), not a rate, and is not counted. */
  stallMs: 250,
} as const;

export interface Governor {
  readonly tier: Tier;
  /** Feed one frame's interval (ms) drawn while the picture was moving. Returns the new tier when it changed. */
  frame(ms: number): Tier | null;
  /** Pin a tier (a query flag): the governor stops measuring. */
  pin(t: Tier): void;
}

const median = (xs: number[]): number => { const a = [...xs].sort((x, y) => x - y); return a[a.length >> 1]; };

export function createGovernor(start: Tier = TOP_TIER): Governor {
  let tier = start, pinned = false, buf: number[] = [], skip = 0, fast = 0, wait: number = GOVERNOR.climbAfter, climbedAt = -1, n = 0;
  const change = (t: Tier): Tier => { tier = t; buf = []; skip = GOVERNOR.settle; fast = 0; return t; };
  return {
    get tier() { return tier; },
    pin(t) { pinned = true; tier = t; },
    frame(ms) {
      if (pinned || ms > GOVERNOR.stallMs || ms <= 0) return null;
      n++;
      if (skip > 0) { skip--; return null; }
      buf.push(ms); if (buf.length > GOVERNOR.window) buf.shift();
      if (buf.length < GOVERNOR.window) return null;
      const m = median(buf);
      if (m > GOVERNOR.slowMs && tier < LOWEST_TIER) {
        /* a climb that was undone this soon was too early: wait twice as long before the next one */
        if (climbedAt >= 0 && n - climbedAt < GOVERNOR.undoWithin) wait *= 2;
        climbedAt = -1;
        return change((tier + 1) as Tier);
      }
      fast = m <= GOVERNOR.fastMs ? fast + 1 : 0;
      if (tier > TOP_TIER && fast >= wait) { climbedAt = n; return change((tier - 1) as Tier); }
      return null;
    },
  };
}
