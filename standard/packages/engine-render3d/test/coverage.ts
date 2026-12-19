/**
 * Test helper: which entity a scene puts at a pixel centre, worked out from the geometry alone (no executor), so the
 * conformance scenes' expected entity ids can be checked against what the rules say is drawn there. Follows the
 * contract's drawing rules: the locked list and its LODs (a LOD past the last draws the last), a missing part skips
 * the row, back-facing triangles are culled, nearer wins. Materials and textures are not looked at.
 *
 * `mistake` draws the scene the way a broken executor would (always LOD 0, always part 0, the whole index buffer,
 * no culling, the wrong winding culled), so a test can show a step's samples tell that drawing from the right one.
 */
import { multiply, positionsOf, type FrameRequest, type ResourceBatch, type WorldChangeBatch } from '../src/index.ts';

export interface Mistake {
  lod?: 'always-0';
  part?: 'always-0' | 'whole-index-buffer';
  cull?: 'off' | 'front';
}

export function entityAt(
  resources: ResourceBatch, world: WorldChangeBatch, f: FrameRequest, x: number, y: number, mistake: Mistake = {},
): number {
  const c = world.create;
  const rows: { k: number; lod: number }[] = f.draw
    ? Array.from(f.draw.handles, (h, i) => ({ k: c.handles.indexOf(h), lod: f.draw!.lods[i] })).filter((r) => r.k >= 0)
    : Array.from(c.handles, (_, k) => ({ k, lod: 0 }));
  const pv = multiply(f.projection, f.view);
  const [px, py] = [x + 0.5, y + 0.5];
  let best = { depth: Infinity, entity: 0 };
  for (const { k, lod } of rows) {
    const mesh = resources.commands.find((m) => m.op === 'createMesh' && m.id === c.meshes[k]);
    if (mesh?.op !== 'createMesh') continue;
    const l = mesh.lods[mistake.lod === 'always-0' ? 0 : Math.min(lod, mesh.lods.length - 1)];
    const part = mistake.part === 'always-0' ? 0 : c.parts[k];
    let [first, count] = [l.parts[part * 2], l.parts[part * 2 + 1]];
    if (mistake.part === 'whole-index-buffer') [first, count] = [0, l.indices.length];
    else if (part * 2 >= l.parts.length) continue;
    const m = multiply(pv, c.transforms.slice(k * 16, k * 16 + 16));
    const p = positionsOf(mesh);
    const screen = (i: number): [number, number, number] => {
      const [vx, vy, vz] = [p[i * 3], p[i * 3 + 1], p[i * 3 + 2]];
      const w = m[3] * vx + m[7] * vy + m[11] * vz + m[15];
      const nx = (m[0] * vx + m[4] * vy + m[8] * vz + m[12]) / w;
      const ny = (m[1] * vx + m[5] * vy + m[9] * vz + m[13]) / w;
      return [(nx * 0.5 + 0.5) * f.viewport.width, (0.5 - ny * 0.5) * f.viewport.height, (m[2] * vx + m[6] * vy + m[10] * vz + m[14]) / w];
    };
    for (let t = first; t < first + count; t += 3) {
      const [a, b, d] = [screen(l.indices[t]), screen(l.indices[t + 1]), screen(l.indices[t + 2])];
      // Pixel y grows downwards, so counter-clockwise on screen (y up), front-facing, has a negative area here.
      const area = (b[0] - a[0]) * (d[1] - a[1]) - (b[1] - a[1]) * (d[0] - a[0]);
      if (area === 0) continue;
      const front = area < 0;
      if ((mistake.cull === undefined && !front) || (mistake.cull === 'front' && front)) continue;
      const e = (u: number[], v: number[]): number => (v[0] - u[0]) * (py - u[1]) - (v[1] - u[1]) * (px - u[0]);
      const [w0, w1, w2] = [e(b, d), e(d, a), e(a, b)];
      // Inside when every edge value has the area's sign (or is zero).
      if ([w0, w1, w2].some((w) => (front ? w > 0 : w < 0))) continue;
      const depth = (w0 * a[2] + w1 * b[2] + w2 * d[2]) / area;
      if (depth < best.depth) best = { depth, entity: c.entityIds[k] };
    }
  }
  return best.entity;
}
