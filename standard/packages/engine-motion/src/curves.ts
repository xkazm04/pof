/**
 * Timing curves: cubic Hermite through keys, with the distinction round 12 asks for between a destination and a
 * point along a path (25-astra-round12-owned-motion.md, section 5.1). A `stop` key is a destination: the motion
 * arrives and its speed there is 0. A `through` key is a point the motion passes at speed: its tangent comes from its
 * neighbours (Catmull-Rom with uneven key spacing), so the velocity is continuous across it and the figure does not
 * arrive, slow and depart at every key. A key's `ease` scales its tangents to change how the motion approaches and
 * leaves it.
 *
 * Time is in ticks (60 per second, fractional between ticks); values are vectors of any length the curve keeps the
 * same (a joint's three anatomical angles in degrees, for instance). A curve's `offset` shifts all its keys later,
 * so one region can follow another's timing a few ticks behind (the chest after the pelvis).
 */

export type KeyKind = 'stop' | 'through';

export interface CurveKey {
  /** The key's time in ticks. */
  readonly t: number;
  readonly value: readonly number[];
  /**
   * `stop`: the motion arrives, speed 0. `through`: the motion passes at the speed its neighbours give (0 between two
   * equal neighbours). A `through` key at either end of a curve is a hand-off: the curve holds its value beyond it, so
   * the speed drops to 0 there, and continuing the motion is the caller's (Task 5 chains curves).
   */
  readonly kind: KeyKind;
  /**
   * `[in, out]`: factors on the tangent arriving at the key and on the tangent leaving it (1 when omitted). Below 1
   * the motion is slower near the key, above 1 faster. Equal factors keep the velocity continuous; unequal ones make
   * the speed jump at the key, on purpose. A `stop` key's tangent is 0 whatever its ease.
   */
  readonly ease?: readonly [number, number];
}

export interface Curve {
  /** At least one key, in strictly increasing `t`, all values of one length. */
  readonly keys: readonly CurveKey[];
  /** Ticks to shift every key later (0 when omitted); may be negative or fractional. */
  readonly offset?: number;
}

/** Throws a `RangeError` naming what is wrong with a curve; a curve that passes can be sampled anywhere. */
export function checkCurve(c: Curve): void {
  const keys = c.keys;
  if (keys.length === 0) throw new RangeError('curve: it has no keys');
  if (c.offset !== undefined && !Number.isFinite(c.offset)) throw new RangeError(`curve: the offset ${c.offset} is not finite`);
  const dim = keys[0].value.length;
  keys.forEach((k, i) => {
    if (!Number.isFinite(k.t)) throw new RangeError(`curve: key ${i} has a time ${k.t} that is not finite`);
    if (i > 0 && !(k.t > keys[i - 1].t)) throw new RangeError(`curve: key ${i} at ${k.t} does not follow key ${i - 1} at ${keys[i - 1].t}; times must be strictly increasing`);
    if (k.value.length === 0 || k.value.length !== dim) throw new RangeError(`curve: key ${i} has ${k.value.length} values; every key needs the same number, at least one (key 0 has ${dim})`);
    if (!k.value.every(Number.isFinite)) throw new RangeError(`curve: key ${i} has a value that is not finite`);
    if (k.kind !== 'stop' && k.kind !== 'through') throw new RangeError(`curve: key ${i} has the kind '${String(k.kind)}', not 'stop' or 'through'`);
    if (k.ease !== undefined && !(k.ease.length === 2 && k.ease.every((e) => Number.isFinite(e) && e >= 0))) {
      throw new RangeError(`curve: key ${i} has the ease [${k.ease.join(', ')}]; it must be two finite factors of at least 0`);
    }
  });
}

/** The tangent at key `i` before ease, in value per tick, into `out`. */
function tangent(keys: readonly CurveKey[], i: number, out: number[]): void {
  const k = keys[i];
  out.fill(0);
  if (k.kind === 'stop' || keys.length === 1) return;
  const a = keys[Math.max(0, i - 1)];
  const b = keys[Math.min(keys.length - 1, i + 1)];
  const dt = b.t - a.t;
  for (let d = 0; d < out.length; d++) out[d] = (b.value[d] - a.value[d]) / dt;
}

/**
 * The segment `[keys[i], keys[i + 1]]` holding local time `u`, or -1 before the first key and `n - 1` after the last.
 * The last key's own time belongs to the last segment, so a `through` end key reports its arriving velocity there.
 */
function segmentOf(keys: readonly CurveKey[], u: number): number {
  if (u < keys[0].t) return -1;
  let lo = 0;
  let hi = keys.length - 1;
  if (u > keys[hi].t || hi === 0) return hi;
  if (u === keys[hi].t) return hi - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (keys[mid].t <= u) lo = mid;
    else hi = mid;
  }
  return lo;
}

/** Evaluates the curve's value (`derivative` false) or its velocity per tick (`derivative` true) at time `t`. */
function evaluate(c: Curve, t: number, derivative: boolean): number[] {
  const keys = c.keys;
  if (keys.length === 0) throw new RangeError('curve: it has no keys');
  const dim = keys[0].value.length;
  const u = t - (c.offset ?? 0);
  const i = segmentOf(keys, u);
  // Outside the keys the curve holds its end value, at rest.
  if (i < 0 || i === keys.length - 1) {
    const end = i < 0 ? keys[0] : keys[keys.length - 1];
    return derivative ? new Array<number>(dim).fill(0) : [...end.value];
  }
  const k0 = keys[i];
  const k1 = keys[i + 1];
  const h = k1.t - k0.t;
  const m0 = new Array<number>(dim);
  const m1 = new Array<number>(dim);
  tangent(keys, i, m0);
  tangent(keys, i + 1, m1);
  const out0 = k0.ease ? k0.ease[1] : 1;
  const in1 = k1.ease ? k1.ease[0] : 1;
  const s = (u - k0.t) / h;
  const s2 = s * s;
  const s3 = s2 * s;
  // The cubic Hermite basis, or its derivative in s (divided by h below to give per tick).
  const h00 = derivative ? 6 * s2 - 6 * s : 2 * s3 - 3 * s2 + 1;
  const h10 = derivative ? 3 * s2 - 4 * s + 1 : s3 - 2 * s2 + s;
  const h01 = derivative ? -6 * s2 + 6 * s : -2 * s3 + 3 * s2;
  const h11 = derivative ? 3 * s2 - 2 * s : s3 - s2;
  const scale = derivative ? 1 / h : 1;
  const out = new Array<number>(dim);
  for (let d = 0; d < dim; d++) {
    out[d] = (h00 * k0.value[d] + h10 * h * out0 * m0[d] + h01 * k1.value[d] + h11 * h * in1 * m1[d]) * scale;
  }
  return out;
}

/** The curve's value at time `t` (ticks), a fresh array. */
export function sampleCurve(c: Curve, t: number): number[] {
  return evaluate(c, t, false);
}

/**
 * The curve's velocity at time `t`, in value per tick, a fresh array: 0 at a `stop` key and outside the keys (the
 * curve holds its end values there, so a `through` end key's speed drops to 0 just past it).
 */
export function curveVelocity(c: Curve, t: number): number[] {
  return evaluate(c, t, true);
}
