/**
 * The generator's random sources. Both are pure 32-bit integer arithmetic, so they give the same
 * numbers on every call, in every worker, whatever ran before.
 *
 * - `rng(seed, ...stream)`: a sequence generator (sfc32) whose state is a hash of the seed and the
 *   stream numbers, so every stream is independent and drawing from one never moves another.
 * - `hash2(seed, ix, iz)`: a stateless hash of a lattice point, for value noise.
 *
 * Seeds and stream numbers are taken as 32-bit unsigned integers (`>>> 0`).
 */

/** The lowbias32 finaliser: a bijective avalanche of 32 bits. */
function mix32(h: number): number {
  h ^= h >>> 16;
  h = Math.imul(h, 0x7feb352d);
  h ^= h >>> 15;
  h = Math.imul(h, 0x846ca68b);
  h ^= h >>> 16;
  return h >>> 0;
}

/** A deterministic generator of values in [0, 1), independent per (seed, stream...) tuple. */
export function rng(seed: number, ...stream: number[]): () => number {
  let h = mix32((seed >>> 0) ^ 0x9e3779b9);
  h = mix32(h + stream.length);
  for (const s of stream) h = mix32(h ^ mix32((s >>> 0) + 0x85ebca6b));
  // Expand the 32-bit key into sfc32's 128-bit state.
  let a = mix32(h + 0x6a09e667);
  let b = mix32(h + 0xbb67ae85);
  let c = mix32(h + 0x3c6ef372);
  let d = 1;
  const next = (): number => {
    const t = (((a + b) | 0) + d) | 0;
    d = (d + 1) | 0;
    a = b ^ (b >>> 9);
    b = (c + (c << 3)) | 0;
    c = (c << 21) | (c >>> 11);
    c = (c + t) | 0;
    return (t >>> 0) / 4294967296;
  };
  // Discard the first draws so a weak key has fully mixed into the state.
  for (let i = 0; i < 12; i++) next();
  return next;
}

/** A 32-bit unsigned seed drawn from a stream, for the lattice hash. */
export function seedFrom(seed: number, ...stream: number[]): number {
  return Math.floor(rng(seed, ...stream)() * 4294967296) >>> 0;
}

/**
 * A stateless hash of the integer lattice point (ix, iz) under `seed`, as a signed 32-bit integer.
 * One avalanche round over a linear combination: cheap enough for value noise evaluated billions of times.
 */
export function hash2(seed: number, ix: number, iz: number): number {
  let h = seed ^ Math.imul(ix, 0x27d4eb2d) ^ Math.imul(iz, 0x165667b1);
  h ^= h >>> 16;
  h = Math.imul(h, 0x7feb352d);
  h ^= h >>> 15;
  h = Math.imul(h, 0x846ca68b);
  return h ^ (h >>> 16);
}
