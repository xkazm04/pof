/**
 * The small set of operations every term is written in. Each one is a built-in of GLSL and WGSL or a one-line
 * function there, so a shader author ports the terms line by line. All of them are plain float arithmetic.
 */

/** A direction or a linear RGB colour. */
export type Vec3 = readonly [number, number, number];

/** World up. A direction with no length falls back to it. */
export const UP: Vec3 = [0, 1, 0];

/** Rec. 709 luma weights for linear RGB with sRGB primaries. */
export const LUMA: Vec3 = [0.2126, 0.7152, 0.0722];

/** `clamp(x, lo, hi)`. */
export function clamp(x: number, lo: number, hi: number): number {
  return Math.min(Math.max(x, lo), hi);
}

/** `clamp(x, 0, 1)`. */
export function saturate(x: number): number {
  return Math.min(Math.max(x, 0), 1);
}

/** `mix(a, b, t) = a(1 - t) + bt`, as GLSL defines it. */
export function mix(a: number, b: number, t: number): number {
  return a * (1 - t) + b * t;
}

/** `smoothstep(e0, e1, x)`: `t = clamp((x - e0) / (e1 - e0), 0, 1)`, then `t^2 (3 - 2t)`. The edges must differ. */
export function smoothstep(e0: number, e1: number, x: number): number {
  const t = saturate((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
}

export function dot(a: Vec3, b: Vec3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

export function add(a: Vec3, b: Vec3): Vec3 {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}

/** `a * s`. */
export function scale(a: Vec3, s: number): Vec3 {
  return [a[0] * s, a[1] * s, a[2] * s];
}

/** Component-wise `a * b`. */
export function mul(a: Vec3, b: Vec3): Vec3 {
  return [a[0] * b[0], a[1] * b[1], a[2] * b[2]];
}

/** `mix` on each component. */
export function mix3(a: Vec3, b: Vec3, t: number): Vec3 {
  return [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
}

/** `dot(c, LUMA)`: the brightness of a linear colour. */
export function luma(c: Vec3): number {
  return dot(c, LUMA);
}

/**
 * `v / length(v)`, or `fallback` when `dot(v, v)` is not above 1e-12. A shader writes the same select, so a normal
 * with no length gives the same pixel everywhere instead of a NaN.
 */
export function normalizeOr(v: Vec3, fallback: Vec3): Vec3 {
  const lengthSquared = dot(v, v);
  return lengthSquared > 1e-12 ? scale(v, 1 / Math.sqrt(lengthSquared)) : fallback;
}

/**
 * The direction a mirror at the surface sends the view: `2 (n . v) n - v`, with `view` pointing from the surface
 * to the camera. In GLSL: `reflect(-view, normal)`.
 */
export function reflectView(view: Vec3, normal: Vec3): Vec3 {
  const twice = 2 * dot(normal, view);
  return [twice * normal[0] - view[0], twice * normal[1] - view[1], twice * normal[2] - view[2]];
}
