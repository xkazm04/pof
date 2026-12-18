/**
 * The fidelity-tier controller: a pure state machine fed the game's own frame times (ms), never a
 * device claim. Rules (registry subject `adaptive-fidelity-tiers`):
 *  - fixed windows of `windowFrames`, judged by a high percentile, computed as a COUNT of frames
 *    over a threshold (no per-frame allocation): a window is bad when more than `(1 - percentile)`
 *    of its frames exceed `budget * downFactor`, good when no more than that share reach
 *    `budget * upFactor`, and neutral in the dead band between;
 *  - one bad window drops one tier; a catastrophic one (`budget * catastropheFactor`) drops to floor;
 *  - climbing needs `climbAfter` CONSECUTIVE good windows and moves one rung; a neutral or bad
 *    window zeroes the run;
 *  - the first `warmupMs` of frames are ignored (load is not representative);
 *  - measuring stops once `settleStableWindows` windows pass with no transition, or unconditionally
 *    at `settleDeadlineMs` of measured time; a device still flapping at the deadline resolves to the
 *    lower of the two tiers it flapped between; `rearm` (an event: back from background, heavier
 *    scene) starts a fresh, bounded measurement;
 *  - `reducedMotion` short-circuits everything: no warmup, no windows, the tier resolves at once.
 */
import type { FidelityTier } from '@pof-std/contracts';

export const TIER_RANK: Readonly<Record<FidelityTier, number>> = { floor: 0, reduced: 1, full: 2 };
const BY_RANK: readonly FidelityTier[] = ['floor', 'reduced', 'full'];

export const lowerTier = (a: FidelityTier, b: FidelityTier): FidelityTier => (TIER_RANK[a] <= TIER_RANK[b] ? a : b);

export interface TierOptions {
  /** The declared start (host suggestion); the first move from it should be an arrival. Default 'reduced'. */
  initial: FidelityTier;
  targetFps: number;
  windowFrames: number;
  /** 0.9 = judge the window by its 90th-percentile frame. */
  percentile: number;
  downFactor: number;
  upFactor: number;
  catastropheFactor: number;
  climbAfter: number;
  warmupMs: number;
  settleStableWindows: number;
  settleDeadlineMs: number;
  reducedMotion: boolean;
  /** The tier a reduced-motion user gets, without probing. Default 'reduced'. */
  reducedMotionTier: FidelityTier;
}

export const DEFAULT_TIER_OPTIONS: Readonly<TierOptions> = {
  initial: 'reduced',
  targetFps: 60,
  windowFrames: 30,
  percentile: 0.9,
  downFactor: 1.2,
  upFactor: 1.05,
  catastropheFactor: 3,
  climbAfter: 3,
  warmupMs: 1000,
  settleStableWindows: 8,
  settleDeadlineMs: 20000,
  reducedMotion: false,
  reducedMotionTier: 'reduced',
};

export type WindowVerdict = 'good' | 'neutral' | 'bad' | 'catastrophic';
export type StopReason = 'settled' | 'deadline' | 'reduced-motion';

export interface TierTransition {
  from: FidelityTier;
  to: FidelityTier;
  verdict: WindowVerdict | 'deadline';
  atMs: number;
}

export interface TierState {
  readonly options: Readonly<TierOptions>;
  readonly tier: FidelityTier;
  readonly measuring: boolean;
  readonly stopReason?: StopReason;
  /** Measured (post-warmup) time, ms. */
  readonly elapsedMs: number;
  readonly warmupLeftMs: number;
  /** Frames in the open window and its over-threshold counts. */
  readonly frames: number;
  readonly overDown: number;
  readonly overUp: number;
  readonly overCatastrophe: number;
  readonly goodRun: number;
  readonly windowsSinceChange: number;
  readonly windows: number;
  readonly lastVerdict?: WindowVerdict;
  readonly lastTransition?: TierTransition;
}

export function createTierController(opts: Partial<TierOptions> = {}): TierState {
  const options: TierOptions = { ...DEFAULT_TIER_OPTIONS, ...opts };
  const base = {
    options,
    elapsedMs: 0,
    warmupLeftMs: options.warmupMs,
    frames: 0,
    overDown: 0,
    overUp: 0,
    overCatastrophe: 0,
    goodRun: 0,
    windowsSinceChange: 0,
    windows: 0,
  };
  if (options.reducedMotion) return { ...base, tier: options.reducedMotionTier, measuring: false, stopReason: 'reduced-motion' };
  return { ...base, tier: options.initial, measuring: true };
}

function judge(s: TierState): WindowVerdict {
  // Frames allowed over a threshold for the percentile frame to stay under it (epsilon: 30 * 0.1 is 2.999...).
  const allowed = Math.floor(s.frames * (1 - s.options.percentile) + 1e-9);
  if (s.overCatastrophe > allowed) return 'catastrophic';
  if (s.overDown > allowed) return 'bad';
  if (s.overUp <= allowed) return 'good';
  return 'neutral';
}

function closeWindow(s: TierState): TierState {
  const verdict = judge(s);
  const o = s.options;
  let tier = s.tier;
  let goodRun = 0;
  if (verdict === 'catastrophic') tier = 'floor';
  else if (verdict === 'bad') tier = BY_RANK[Math.max(0, TIER_RANK[tier] - 1)];
  else if (verdict === 'good') {
    goodRun = s.goodRun + 1;
    if (goodRun >= o.climbAfter && tier !== 'full') {
      tier = BY_RANK[TIER_RANK[tier] + 1];
      goodRun = 0;
    }
  }
  const moved = tier !== s.tier;
  const windowsSinceChange = moved ? 0 : s.windowsSinceChange + 1;
  let next: TierState = {
    ...s,
    tier,
    frames: 0,
    overDown: 0,
    overUp: 0,
    overCatastrophe: 0,
    goodRun,
    windows: s.windows + 1,
    windowsSinceChange,
    lastVerdict: verdict,
    ...(moved ? { lastTransition: { from: s.tier, to: tier, verdict, atMs: s.elapsedMs } } : {}),
  };
  if (windowsSinceChange >= o.settleStableWindows) next = { ...next, measuring: false, stopReason: 'settled' };
  return next;
}

function deadlineStop(s: TierState): TierState {
  // Still flapping (a transition inside the stability span): take the lower of the two tiers.
  const t = s.lastTransition;
  const flapping = t !== undefined && s.windowsSinceChange < s.options.settleStableWindows;
  const tier = flapping ? lowerTier(t.from, t.to) : s.tier;
  return {
    ...s,
    tier,
    measuring: false,
    stopReason: 'deadline',
    ...(tier !== s.tier ? { lastTransition: { from: s.tier, to: tier, verdict: 'deadline' as const, atMs: s.elapsedMs } } : {}),
  };
}

/** Feeds one frame time. Returns the same object when nothing is measured (stopped). */
export function feedFrame(s: TierState, frameMs: number): TierState {
  if (!s.measuring || !(frameMs >= 0)) return s;
  if (s.warmupLeftMs > 0) return { ...s, warmupLeftMs: Math.max(0, s.warmupLeftMs - frameMs) };
  const o = s.options;
  const budget = 1000 / o.targetFps;
  let next: TierState = {
    ...s,
    elapsedMs: s.elapsedMs + frameMs,
    frames: s.frames + 1,
    overDown: s.overDown + (frameMs > budget * o.downFactor ? 1 : 0),
    overUp: s.overUp + (frameMs >= budget * o.upFactor ? 1 : 0),
    overCatastrophe: s.overCatastrophe + (frameMs > budget * o.catastropheFactor ? 1 : 0),
  };
  if (next.frames >= o.windowFrames) next = closeWindow(next);
  if (next.measuring && next.elapsedMs >= o.settleDeadlineMs) next = deadlineStop(next);
  return next;
}

export function feedFrames(s: TierState, frames: Iterable<number>): TierState {
  let cur = s;
  for (const f of frames) cur = feedFrame(cur, f);
  return cur;
}

/** Starts a fresh bounded measurement from the current tier (event-shaped; never polled). */
export function rearm(s: TierState): TierState {
  if (s.options.reducedMotion) return s;
  const { stopReason: _drop, ...rest } = s;
  return {
    ...rest,
    measuring: true,
    elapsedMs: 0,
    warmupLeftMs: s.options.warmupMs,
    frames: 0,
    overDown: 0,
    overUp: 0,
    overCatastrophe: 0,
    goodRun: 0,
    windowsSinceChange: 0,
  };
}

/** The user's reduced-motion preference changed: on = stop at once at `reducedMotionTier`; off = re-arm. */
export function setReducedMotion(s: TierState, reducedMotion: boolean): TierState {
  if (reducedMotion === s.options.reducedMotion) return s;
  const options = { ...s.options, reducedMotion };
  if (reducedMotion) return { ...s, options, tier: options.reducedMotionTier, measuring: false, stopReason: 'reduced-motion' };
  return rearm({ ...s, options });
}
