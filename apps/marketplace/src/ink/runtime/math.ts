// Small numeric helpers of the Ink runtime, as in the prototype's ink.js.

export const clamp = (n: number): number => Math.max(0, Math.min(1, n));
export const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
/** Smoothstep of n between a and b. */
export const smooth = (a: number, b: number, n: number): number => {
  const t = clamp((n - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export const round = (x: number): number => Math.round(x * 1000) / 1000;
export const pi = Math.PI;
export const { sin, cos } = Math;

/** The prototype's seeded generator (Park-Miller), so the drawn rays are the same on every visit. */
export function seeded(start: number) {
  let seed = start;
  const random = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  return { random, between: (lo: number, hi: number) => mix(lo, hi, random()) };
}
