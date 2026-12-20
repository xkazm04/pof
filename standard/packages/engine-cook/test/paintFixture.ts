/**
 * A tiny paintable asset for the template and validator tests: a 128 px texture, two islands (A on the left, B on the
 * right, 20 px apart) on two quads that share one edge in space, so the edge is a seam between the islands.
 */
import type { PaintAsset } from '../src/paintTemplate.ts';

export const FIXTURE_SIZE = 128;
/** The islands' pixel rectangles: x0, y0, x1, y1. */
export const RECT_A = [16, 16, 56, 112] as const;
export const RECT_B = [76, 16, 112, 112] as const;

const uv = (x: number, y: number): [number, number] => [x / FIXTURE_SIZE, y / FIXTURE_SIZE];

export function fixtureAsset(o: { overlap?: boolean } = {}): PaintAsset {
  const a = RECT_A;
  // With `overlap`, island B starts inside island A.
  const b = o.overlap ? [40, 16, 112, 112] : RECT_B;
  // Quad A: x 0..1 at z 0; quad B continues it from x 1 to 2 (the shared edge at x 1 is the seam).
  const positions = new Float32Array([
    0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0,
    1, 0, 0, 2, 0, 0, 2, 1, 0, 1, 1, 0,
  ]);
  const uvs = new Float32Array([
    ...uv(a[0], a[3]), ...uv(a[2], a[3]), ...uv(a[2], a[1]), ...uv(a[0], a[1]),
    ...uv(b[0], b[3]), ...uv(b[2], b[3]), ...uv(b[2], b[1]), ...uv(b[0], b[1]),
  ]);
  const indices = new Uint32Array([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]);
  return {
    id: 'fixture',
    size: FIXTURE_SIZE,
    islands: [
      { name: 'panel-a', part: 'left' },
      { name: 'panel-b', part: 'right' },
    ],
    meshes: [{ name: 'quads', positions, uvs, indices, islands: new Uint16Array([0, 0, 1, 1]) }],
    poses: [
      { name: 'rest', placements: [{ mesh: 0, t: [0, 0, 0], r: [0, 0, 0, 1] }] },
      { name: 'turned', placements: [{ mesh: 0, t: [0, 0.5, 0], r: [0, Math.sin(Math.PI / 8), 0, Math.cos(Math.PI / 8)] }] },
    ],
  };
}
