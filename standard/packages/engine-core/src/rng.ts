/**
 * Seeded randomness as plain state. `RngState` is `{ seed, n }`: the n-th value of the mulberry32
 * sequence for `seed` is computed directly from both numbers, so the state round-trips through
 * JSON and a save resumes the exact sequence. Every draw names its purpose; a caller that passes a
 * log gets `{ n, purpose }` appended, which is how a replay explains where each value went.
 */

export interface RngState {
  /** Unsigned 32-bit seed. */
  seed: number;
  /** How many values have been drawn. */
  n: number;
}

export interface DrawRecord {
  /** The index of the draw in the sequence (the state's `n` before the draw). */
  n: number;
  purpose: string;
}

/** Normalise any integer seed to an unsigned 32-bit value. */
export function createRng(seed: number): RngState {
  return { seed: seed >>> 0, n: 0 };
}

/** The value at index `n` of mulberry32(seed), in [0, 1). */
export function valueAt(seed: number, n: number): number {
  let t = ((seed >>> 0) + Math.imul(n + 1, 0x6d2b79f5)) | 0;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/** Draw one value in [0, 1). Returns the value and the next state; never mutates `state`. */
export function draw(state: RngState, purpose: string, log?: DrawRecord[]): [number, RngState] {
  const value = valueAt(state.seed, state.n);
  if (log !== undefined) log.push({ n: state.n, purpose });
  return [value, { seed: state.seed, n: state.n + 1 }];
}

/** Draw an integer in [min, max] (both inclusive). */
export function drawInt(
  state: RngState,
  purpose: string,
  min: number,
  max: number,
  log?: DrawRecord[],
): [number, RngState] {
  const [v, next] = draw(state, purpose, log);
  const lo = Math.ceil(min);
  const hi = Math.floor(max);
  if (hi <= lo) return [lo, next];
  return [lo + Math.floor(v * (hi - lo + 1)), next];
}

/** Derive an independent seed from a seed and a salt (for bots, cosmetic streams). */
export function deriveSeed(seed: number, salt: number): number {
  let h = (seed ^ Math.imul(salt + 0x9e3779b9, 0x85ebca6b)) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b) >>> 0;
  return (h ^ (h >>> 16)) >>> 0;
}
