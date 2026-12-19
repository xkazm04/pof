/** Test helper: the signed screen area of every triangle a scene draws, so a test can assert front-facing winding. */
import { multiply, positionsOf, type FrameRequest, type ResourceBatch, type WorldChangeBatch } from '../src/index.ts';

/**
 * For every created instance whose mesh is in `resources`, every triangle of its part at LOD 0, projected with the
 * frame's camera: twice its signed area in normalised device coordinates (x right, y up). Positive is
 * counter-clockwise as the camera sees it, that is front-facing.
 */
export function screenAreas(resources: ResourceBatch, world: WorldChangeBatch, f: FrameRequest): number[] {
  const pv = multiply(f.projection, f.view);
  const areas: number[] = [];
  for (let k = 0; k < world.create.handles.length; k++) {
    const mesh = resources.commands.find((c) => c.op === 'createMesh' && c.id === world.create.meshes[k]);
    if (mesh?.op !== 'createMesh') continue;
    const m = multiply(pv, world.create.transforms.slice(k * 16, k * 16 + 16));
    const p = positionsOf(mesh);
    const ndc = (i: number): [number, number] => {
      const [x, y, z] = [p[i * 3], p[i * 3 + 1], p[i * 3 + 2]];
      const w = m[3] * x + m[7] * y + m[11] * z + m[15];
      return [(m[0] * x + m[4] * y + m[8] * z + m[12]) / w, (m[1] * x + m[5] * y + m[9] * z + m[13]) / w];
    };
    const lod = mesh.lods[0];
    const part = world.create.parts[k];
    const first = lod.parts[part * 2];
    const count = lod.parts[part * 2 + 1];
    for (let t = first; t < first + count; t += 3) {
      const [a, b, c] = [ndc(lod.indices[t]), ndc(lod.indices[t + 1]), ndc(lod.indices[t + 2])];
      areas.push((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]));
    }
  }
  return areas;
}
