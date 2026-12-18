/** Opaque triangle rasterisation over typed arrays. Pure functions; no state beyond the buffers passed in. */

export interface Target {
  width: number;
  height: number;
  /** RGBA8, row 0 is the top row. */
  color: Uint8Array;
  entityIds: Uint32Array;
  /** 0 near .. 1 far. */
  depth: Float32Array;
}

export function createTarget(width: number, height: number): Target {
  const t: Target = {
    width, height,
    color: new Uint8Array(width * height * 4),
    entityIds: new Uint32Array(width * height),
    depth: new Float32Array(width * height),
  };
  clearTarget(t);
  return t;
}

/** Background is opaque black, entity id 0, depth 1. */
export function clearTarget(t: Target): void {
  t.color.fill(0);
  for (let p = 3; p < t.color.length; p += 4) t.color[p] = 255;
  t.entityIds.fill(0);
  t.depth.fill(1);
}

/**
 * Draws one triangle given in pixel coordinates (x right, y down) with depth z per vertex. Coverage is tested
 * at pixel centres with edge functions; either winding is drawn. A pixel is written only where the triangle is
 * strictly nearer than what is there, so ties keep the first drawn. No clipping beyond the viewport.
 */
export function drawTriangle(
  t: Target,
  x0: number, y0: number, z0: number,
  x1: number, y1: number, z1: number,
  x2: number, y2: number, z2: number,
  rgba: readonly [number, number, number, number],
  entityId: number,
): void {
  const area = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0);
  if (!(Math.abs(area) > 1e-12)) return;
  const minX = Math.max(0, Math.floor(Math.min(x0, x1, x2) - 0.5));
  const maxX = Math.min(t.width - 1, Math.ceil(Math.max(x0, x1, x2) - 0.5));
  const minY = Math.max(0, Math.floor(Math.min(y0, y1, y2) - 0.5));
  const maxY = Math.min(t.height - 1, Math.ceil(Math.max(y0, y1, y2) - 0.5));
  const inv = 1 / area;
  for (let y = minY; y <= maxY; y++) {
    const py = y + 0.5;
    for (let x = minX; x <= maxX; x++) {
      const px = x + 0.5;
      const w0 = ((x1 - px) * (y2 - py) - (x2 - px) * (y1 - py)) * inv;
      const w1 = ((x2 - px) * (y0 - py) - (x0 - px) * (y2 - py)) * inv;
      const w2 = 1 - w0 - w1;
      if (w0 < 0 || w1 < 0 || w2 < 0) continue;
      const z = w0 * z0 + w1 * z1 + w2 * z2;
      const p = y * t.width + x;
      if (!(z < t.depth[p])) continue;
      t.depth[p] = z;
      t.entityIds[p] = entityId;
      t.color[p * 4] = rgba[0];
      t.color[p * 4 + 1] = rgba[1];
      t.color[p * 4 + 2] = rgba[2];
      t.color[p * 4 + 3] = rgba[3];
    }
  }
}
