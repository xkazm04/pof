/** Opaque triangle rasterisation over typed arrays. Pure functions; no state beyond the buffers passed in. */

export interface Target {
  width: number;
  height: number;
  /** RGBA8, row 0 is the top row. */
  color: Uint8Array;
  /** Present in a capture target only; `render`'s target has no id buffer. */
  entityIds?: Uint32Array;
  /** 0 near .. 1 far, float32 as a GPU depth buffer stores it. */
  depth: Float32Array;
}

/**
 * A per-pixel rule of a row that needs one. `covered` answers false to cut the pixel (masked coverage): then nothing is
 * written, not colour, not id, not depth. `shade` writes the pixel's three colour bytes at `at` (the fixtures' lit
 * colour); without it the triangle's constant colour is written. Both are given the pixel's centre.
 */
export interface PixelRule {
  covered?(px: number, py: number): boolean;
  shade?(px: number, py: number, color: Uint8Array, at: number): void;
}

export function createTarget(width: number, height: number, withIds: boolean): Target {
  const t: Target = {
    width, height,
    color: new Uint8Array(width * height * 4),
    depth: new Float32Array(width * height),
    ...(withIds ? { entityIds: new Uint32Array(width * height) } : {}),
  };
  clearTarget(t);
  return t;
}

/** Background is opaque black, entity id 0, depth 1. */
export function clearTarget(t: Target): void {
  t.color.fill(0);
  for (let p = 3; p < t.color.length; p += 4) t.color[p] = 255;
  t.entityIds?.fill(0);
  t.depth.fill(1);
}

/**
 * Edge a->b of a triangle whose vertices run clockwise on screen (x right, y down) is a top edge when it is
 * horizontal and runs right, and a left edge when it runs up. A pixel centre exactly on such an edge is inside.
 */
const topLeft = (ax: number, ay: number, bx: number, by: number): boolean => (by === ay && bx > ax) || by < ay;

/**
 * Draws one triangle given in pixel coordinates (x right, y down) with depth z per vertex. Coverage is tested at
 * pixel centres with edge functions and the top-left fill rule GPUs use, so a centre exactly on an edge shared by
 * two triangles belongs to exactly one of them; either winding is drawn. Depth is interpolated, rounded to float32
 * and stored as float32, and a pixel is written only where the triangle is strictly nearer than what is there, so
 * at equal depth the first drawn wins. No clipping beyond the viewport; a pixel whose depth is not below the cleared 1
 * (the far plane) is never written. With `cullBack`, a triangle that is clockwise on screen as seen (area > 0 in
 * these y-down coordinates, counter-clockwise with y up) is not drawn: the contract's Facing rule. With `rule`, a pixel
 * that passed the depth test is first asked for its coverage, and its colour comes from the rule when it shades.
 * Allocation-free without a rule.
 */
export function drawTriangle(
  t: Target,
  x0: number, y0: number, z0: number,
  x1: number, y1: number, z1: number,
  x2: number, y2: number, z2: number,
  rgba: readonly [number, number, number, number],
  entityId: number,
  cullBack = false,
  rule?: PixelRule,
): void {
  let area = (x1 - x0) * (y2 - y0) - (y1 - y0) * (x2 - x0);
  if (!(Math.abs(area) > 1e-12)) return;
  if (area > 0 && cullBack) return;
  if (area < 0) {
    // Make the vertices run clockwise on screen, so "inside" is every edge function positive.
    const sx = x1, sy = y1, sz = z1;
    x1 = x2; y1 = y2; z1 = z2;
    x2 = sx; y2 = sy; z2 = sz;
    area = -area;
  }
  const tl0 = topLeft(x1, y1, x2, y2); // edge v1 -> v2, weight of v0
  const tl1 = topLeft(x2, y2, x0, y0); // edge v2 -> v0, weight of v1
  const tl2 = topLeft(x0, y0, x1, y1); // edge v0 -> v1, weight of v2
  const minX = Math.max(0, Math.floor(Math.min(x0, x1, x2) - 0.5));
  const maxX = Math.min(t.width - 1, Math.ceil(Math.max(x0, x1, x2) - 0.5));
  const minY = Math.max(0, Math.floor(Math.min(y0, y1, y2) - 0.5));
  const maxY = Math.min(t.height - 1, Math.ceil(Math.max(y0, y1, y2) - 0.5));
  const dy0 = y2 - y1, dy1 = y0 - y2, dy2 = y1 - y0;
  // A vertex just in front of the camera can land so far off the screen that a crossing is no longer known to a pixel.
  const sane = Math.min(x0, x1, x2) > -1e9 && Math.max(x0, x1, x2) < 1e9;
  for (let y = minY; y <= maxY; y++) {
    const py = y + 0.5;
    // Each edge function is a constant of the row minus a term in x, so along a row it only rises or only falls: the
    // pixels inside are one run, and the row is over at the first pixel past it.
    const r0 = (x2 - x1) * (py - y1), r1 = (x0 - x2) * (py - y2), r2 = (x1 - x0) * (py - y0);
    let inside = false;
    let from = minX;
    if (sane) {
      // An edge that falls to the left lets pixels in from x + r / dy on: begin a pixel before the last such crossing.
      if (dy0 < 0) from = Math.max(from, Math.floor(x1 + r0 / dy0) - 1);
      if (dy1 < 0) from = Math.max(from, Math.floor(x2 + r1 / dy1) - 1);
      if (dy2 < 0) from = Math.max(from, Math.floor(x0 + r2 / dy2) - 1);
    }
    for (let x = from; x <= maxX; x++) {
      const px = x + 0.5;
      const e0 = r0 - dy0 * (px - x1);
      const e1 = r1 - dy1 * (px - x2);
      const e2 = r2 - dy2 * (px - x0);
      if (e0 < 0 || e1 < 0 || e2 < 0 || (e0 === 0 && !tl0) || (e1 === 0 && !tl1) || (e2 === 0 && !tl2)) {
        if (inside) break;
        continue;
      }
      inside = true;
      const z = Math.fround((e0 * z0 + e1 * z1 + e2 * z2) / area);
      const p = y * t.width + x;
      if (!(z < t.depth[p])) continue;
      if (rule?.covered && !rule.covered(px, py)) continue;
      t.depth[p] = z;
      if (t.entityIds) t.entityIds[p] = entityId;
      t.color[p * 4] = rgba[0];
      t.color[p * 4 + 1] = rgba[1];
      t.color[p * 4 + 2] = rgba[2];
      t.color[p * 4 + 3] = rgba[3];
      if (rule?.shade) rule.shade(px, py, t.color, p * 4);
    }
  }
}
