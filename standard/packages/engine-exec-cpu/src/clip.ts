/**
 * Near-plane clipping in clip space, before the perspective divide. A vertex is in front of the near plane when its
 * clip z is at least 0 (depth runs 0 near .. 1 far, as `perspective` in `@pof-std/engine-render3d` builds it).
 */

/** A vertex is (x, y, z, w); `clip` holds three of them, `out` has room for two triangles (24 numbers). */
type Numbers = ArrayLike<number>;
type Writable = { [i: number]: number };

/**
 * Clips one triangle against the near plane. `clip` is 3 x (x, y, z, w); the result is written to `out` as whole
 * triangles of 12 numbers each and the count (0, 1 or 2) is returned. New vertices lie on z = 0 and are linear
 * interpolations of the two clip positions (w included, so the later divide stays perspective-correct). The winding
 * of the input is kept: one vertex behind gives the quad that is left, split as (a, b, c), (a, c, d). Nothing is
 * allocated, so the caller's per-triangle path stays free of garbage.
 */
export function clipTriangle(clip: Numbers, out: Writable): number {
  const in0 = clip[2] >= 0;
  const in1 = clip[6] >= 0;
  const in2 = clip[10] >= 0;
  const count = (in0 ? 1 : 0) + (in1 ? 1 : 0) + (in2 ? 1 : 0);
  if (count === 0) return 0;
  if (count === 3) {
    for (let i = 0; i < 12; i++) out[i] = clip[i];
    return 1;
  }
  if (count === 1) {
    // Rotate so the vertex in front is first; the order of the other two keeps the winding.
    const a = in0 ? 0 : in1 ? 1 : 2;
    const b = (a + 1) % 3;
    const c = (a + 2) % 3;
    for (let k = 0; k < 4; k++) out[k] = clip[a * 4 + k];
    cut(clip, a, b, out, 4);
    cut(clip, a, c, out, 8);
    return 1;
  }
  // Two in front: rotate so the vertex behind is last (c); the quad a, b, cut(b, c), cut(a, c) is split in two.
  const c = !in0 ? 0 : !in1 ? 1 : 2;
  const a = (c + 1) % 3;
  const b = (c + 2) % 3;
  for (let k = 0; k < 4; k++) {
    out[k] = clip[a * 4 + k];
    out[4 + k] = clip[b * 4 + k];
  }
  cut(clip, b, c, out, 8);
  for (let k = 0; k < 4; k++) out[12 + k] = clip[a * 4 + k];
  cut(clip, b, c, out, 16);
  cut(clip, a, c, out, 20);
  return 2;
}

/** Writes the point where edge `from` -> `to` crosses z = 0 into `out` at `at`; `from` is in front, `to` behind. */
function cut(clip: Numbers, from: number, to: number, out: Writable, at: number): void {
  const zf = clip[from * 4 + 2];
  const zt = clip[to * 4 + 2];
  const t = zf / (zf - zt);
  for (let k = 0; k < 4; k++) out[at + k] = clip[from * 4 + k] + t * (clip[to * 4 + k] - clip[from * 4 + k]);
  out[at + 2] = 0;
}
