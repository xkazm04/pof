/**
 * The settled-route part of the phase's exit check (plan decision D16 b, ruling R32), decided in the page by
 * `mode=route` so no reader has to rebuild it from the figures. Pure and side-effect free, so Node tests import it.
 */
import type { Measured } from '../src/phase2.ts';

/** The exit check of one route run. */
export interface RouteExitCheck {
  /** Every pose of the route was walked in every pass (no `limit` that cut it short). */
  complete: boolean;
  /** At least two passes ran in this one executor life. */
  twoPasses: boolean;
  /**
   * Every later pass's executor content high-water mark is at most 2 % above pass 1's; `unmeasured` with fewer than two
   * passes, when the executor reports no GPU entries, or when pass 1's mark is 0 (a first pass that held nothing
   * measures no leak: 0 against 0 would otherwise read as within the rule).
   */
  highWaterWithin2Pct: Measured<boolean>;
  /**
   * Ticks that met a refusal at the memory ledger's ceiling, summed over all passes; must be 0. The request pipeline
   * stops starting requests at the first refusal of a tick, so this counts ticks, not the resources that could not start.
   */
  refusedAtCeiling: number;
  /**
   * At every settled pose of every pass, the memory ledger's kept bytes equalled what the executor reports for them
   * (`RuntimeStats.reconcile.equal`): the ledger figures the residency check reads are the executor's own. False when
   * any pose disagreed or no pose was reconciled.
   */
  reconciled: boolean;
  /** True only when status is 'pass' and all five hold. A limited or single-pass run is never an exit-check pass. */
  pass: boolean;
}

/**
 * True when `later` is at most 2 % above `first`, in integers (`later * 100 <= first * 102`) so 1.02 exactly is in
 * and a byte more is out, with no floating-point rounding at the boundary.
 */
export function within2Pct(first: number, later: number): boolean {
  return later * 100 <= first * 102;
}

export function routeExitCheck(o: {
  status: string;
  /** Poses walked per pass, and poses of the whole route (transitions 0 to `ROUTE_TRANSITIONS`, or fewer on a short route). */
  poses: number;
  fullPoses: number;
  /** Each pass's content high-water mark, in pass order. */
  highWater: readonly Measured<number>[];
  /** Each pass's `counters.refusedAtCeiling`. */
  refused: readonly number[];
  /** `reconcile.equal` of every pose of every pass that settled, in order; a pose that did not settle has no entry. */
  reconciled: readonly boolean[];
}): RouteExitCheck {
  const complete = o.poses === o.fullPoses;
  const twoPasses = o.highWater.length >= 2;
  const [first, ...later] = o.highWater;
  const highWaterWithin2Pct: Measured<boolean> = !twoPasses || typeof first !== 'number' || first === 0 || later.some((x) => typeof x !== 'number')
    ? 'unmeasured'
    : later.every((x) => within2Pct(first, x as number));
  const refusedAtCeiling = o.refused.reduce((a, b) => a + b, 0);
  const reconciled = o.reconciled.length > 0 && o.reconciled.every((x) => x);
  return {
    complete, twoPasses, highWaterWithin2Pct, refusedAtCeiling, reconciled,
    pass: o.status === 'pass' && complete && twoPasses && highWaterWithin2Pct === true && refusedAtCeiling === 0 && reconciled,
  };
}
