import { expect, it } from 'vitest';
import { quatFromAxisAngle } from '@pof-std/engine-motion';
import { IDENTITY_PALETTE, pms1Mesh, skin1From } from '@pof-std/engine-render3d';
import { Ground } from '../src/liveGround.ts';
import { clearance, lipClearance, orient, surface, worldRows, type Model } from '../src/liveSkin.ts';

const ground = new Ground([
  { type: 'ramp', axis: 'x', min: [0, -2], max: [4, 2], h0: 0, h1: 1 },
  { type: 'ramp', axis: 'z', min: [-1, 4], max: [4, 8], h0: 1, h1: 0 },
  { type: 'box', min: [3, 0], max: [6, 4], height: 0.8 },
  { type: 'ellipsoid', center: [0, 0, 0], radii: [0.4, 0.14, 0.3] },
]);

it('samples closed edges, both axes, ellipsoids and overlapping features by maximum height', () => {
  expect(ground.height(3, 0)).toBe(0.8);
  expect(ground.height(3.9, 0)).toBeCloseTo(0.975);
  expect(ground.height(0, 5)).toBe(0.75);
  expect(ground.height(6, 4)).toBe(0.8);
  expect(ground.height(6.00001, 4)).toBe(0);
  expect(ground.height(0, 0)).toBe(0.14);
  expect(ground.height(0, 0.15)).toBeCloseTo(0.14 * Math.sqrt(0.75), 12);
  const local = ground.near(4, 4, 1);
  expect(local.features.length).toBe(2);
  for (let x = 3; x <= 5; x += 0.1) for (let z = 3; z <= 5; z += 0.1) {
    expect(local.height(x, z)).toBe(ground.height(x, z));
  }
  const [a, b, c] = ground.normal(2, 0, 0.2);
  expect(a / b).toBeCloseTo(-0.25, 10);
  expect(c).toBe(0);
  expect(ground.normal(6, 2, 0.02)[1]).toBeGreaterThan(0.89);
});

function triangle(): Model {
  const mesh = pms1Mesh(1, [0, 0, 0, 0.12345, 0, -0.5, 1, 1, 0, 0.03, -1, 0],
    [{ indices: [0, 1, 2] }, { indices: [1, 3, 2] }]);
  return {
    mesh: skin1From(mesh, [0,0,0,0, 1,0,0,0, 0,1,0,0, 1,0,0,0],
      [255,0,0,0, 255,0,0,0, 51,204,0,0, 255,0,0,0]),
    region: Uint8Array.of(0, 0, 1), materials: [], textures: [],
  };
}

it('reconstructs the exact LOD0 mesh using row-major world transforms after root rotation', () => {
  const data = surface(triangle());
  const m = data.manifest();
  expect(m.triangles).toEqual({ lod0: 1, lod1: 1, lod2: 0 });
  expect(m.vertices.bind).toHaveLength(9);
  expect(m.vertices.bind[3]).not.toBe(0.12345);
  const palette = Float32Array.from([...IDENTITY_PALETTE, ...IDENTITY_PALETTE]);
  palette[12 + 9] = 0.3;
  const matrices = orient(palette, quatFromAxisAngle([0, 1, 0], Math.PI / 2));
  const points = new Float32Array(9);
  data.deform(matrices, points);
  const rows = worldRows({ origin: [2, 0.375, 0], matrices });
  const { bind, joints, weights } = m.vertices;
  for (let v = 0; v < 3; v++) for (let a = 0; a < 3; a++) {
    let coordinate = 0;
    for (let j = v * 4; j < v * 4 + 4; j++) {
      const o = 12 * joints[j] + a * 4;
      const d = rows[o] * bind[3*v] + rows[o+1] * bind[3*v+1] + rows[o+2] * bind[3*v+2] + rows[o+3];
      coordinate += weights[j] * d;
    }
    expect(coordinate).toBeCloseTo(points[3 * v + a] + [2, 0.375, 0][a], 6);
  }
  expect(points[8]).toBeCloseTo(-1.24, 6);
  const result = clearance(ground, [2, 0.375, 0], points, data.region);
  expect(result.gap).toBeCloseTo(-0.125, 4);
  expect(result.vertex).toBe(0);
  expect(result.head).toBeCloseTo(0.875, 4);
});

it('refuses to report missing or unused vertices and bad skin weights', () => {
  expect(() => surface({ ...triangle(), region: Uint8Array.of(1, 0) })).toThrow(/unlabelled/);
  expect(() => surface({ ...triangle(), region: Uint8Array.of(1, 0, 0, 1) })).toThrow(/Unused/);
  const bad = triangle();
  bad.mesh.vertices[28] = 0;
  expect(() => surface(bad)).toThrow(/weights/);
});

it('anticipates the lip from either side without lowering the hard support', () => {
  const box = new Ground([{ type:'box', min:[0,-2], max:[1,2], height:0.15 }]);
  const v = Float32Array.of(0,0,0);
  for (const x of [-0.5,-0.2,0,0.2]) {
    const gap = 0.1-box.height(x,0);
    const a = lipClearance(box,[x,0.1,0],v,gap);
    const b = lipClearance(box,[1-x,0.1,0],v,gap);
    expect(a).toBeCloseTo(b,6);
    expect(a).toBeLessThanOrEqual(gap);
    if (x >= 0 || x === -0.5) expect(a).toBeCloseTo(gap,6);
    else expect(a).toBeLessThan(0.01);
  }
});
