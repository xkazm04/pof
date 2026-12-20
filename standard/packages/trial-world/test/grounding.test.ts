/**
 * `groundRock` and `rockBox` (phase 3, Task 4 ruling 4 and 5) on planes, where the right answer is known: the rock's
 * up axis follows the plane's normal up to the tilt cap, it sinks by its burial share, the bottom check lowers a
 * rock whose corners float and refuses one it would bury past 40 %, and the box holds the rotated mesh above the
 * ground. And `rockGround`'s drawn height is the cell heightfield's triangles.
 */
import { cellAt, groundHeightAt } from '@pof-std/engine-world';
import { describe, expect, it } from 'vitest';
import { GAP_MAX, RockShapeError, groundRock, placePoint, quatRotate, rockBox, rockGround, type RockGround } from '../src/grounding.ts';
import { boxAsset } from '../src/syntheticAssets.ts';
import { cellHeightfield } from '../src/terrain.ts';
import { createWorldFn } from '../src/worldFn.ts';
import { KM } from './testRecipes.ts';

/** A plane h = gx x + gz z, drawn exactly. */
function plane(gx: number, gz: number): RockGround {
  const h = (x: number, z: number): number => gx * x + gz * z;
  return {
    height: h,
    drawnHeight: h,
    drawnMin: (x0, z0, x1, z1) => Math.min(h(x0, z0), h(x1, z0), h(x0, z1), h(x1, z1)),
  };
}
const deg = (r: number): number => (r * 180) / Math.PI;
const BOULDER = boxAsset('boulder', 'rock', 2, 2, 1.9);
const SLAB = boxAsset('slab', 'rock', 6, 0.4, 6);

describe('groundRock', () => {
  it('on flat ground stays upright and sinks by exactly its burial share', () => {
    const g = groundRock(BOULDER, { x: 3, z: 4, yaw: 0.7, scale: 1.5, burial: 0.2 }, plane(0, 0), 25);
    expect(g.tilt).toBeCloseTo(0, 9);
    expect(g.t[1]).toBeCloseTo(-0.2 * 2 * 1.5, 9);
    expect(g.burial).toBeCloseTo(0.2, 9);
    expect(g.refused).toBe(false);
    // The yaw is kept: local +z points along (sin yaw, cos yaw).
    const f = quatRotate(g.r, 0, 0, 1);
    expect(f[0]).toBeCloseTo(Math.sin(0.7), 9);
    expect(f[2]).toBeCloseTo(Math.cos(0.7), 9);
  });

  it('on a 15 degree slope leans its up axis onto the plane normal', () => {
    const k = Math.tan((15 * Math.PI) / 180);
    const g = groundRock(BOULDER, { x: 0, z: 0, yaw: 1.1, scale: 1, burial: 0.15 }, plane(k, 0), 25);
    expect(g.tilt).toBeCloseTo(15, 6);
    const up = quatRotate(g.r, 0, 1, 0);
    const n = [-k, 1, 0].map((v) => v / Math.hypot(k, 1));
    for (let c = 0; c < 3; c++) expect(up[c]).toBeCloseTo(n[c], 9);
    expect(g.refused).toBe(false);
  });

  it('caps the tilt on a 40 degree slope and lowers the rock until no bottom corner floats more than 5 cm', () => {
    const k = Math.tan((40 * Math.PI) / 180);
    const ground = plane(0, k);
    const g = groundRock(BOULDER, { x: 0, z: 0, yaw: 0.3, scale: 1, burial: 0.1 }, ground, 25);
    expect(g.tilt).toBeCloseTo(25, 6);
    const up = quatRotate(g.r, 0, 1, 0);
    expect(deg(Math.acos(up[1]))).toBeCloseTo(25, 6);
    expect(up[2]).toBeLessThan(0); // leaning downhill, toward -z
    expect(g.gap).toBeLessThanOrEqual(GAP_MAX + 1e-9);
    let highest = -Infinity;
    for (const x of [-1, 1]) for (const z of [-0.95, 0.95]) {
      const p = placePoint(g.t, g.r, 1, x, 0, z);
      highest = Math.max(highest, p[1] - ground.drawnHeight(p[0], p[2]));
    }
    expect(highest).toBeCloseTo(g.gap, 6);
    expect(g.burial).toBeGreaterThan(0.1);
  });

  it('refuses a thin slab on a steep slope, which only burying past 40 % could ground', () => {
    const k = Math.tan((50 * Math.PI) / 180);
    const g = groundRock(SLAB, { x: 0, z: 0, yaw: 0, scale: 1, burial: 0.1 }, plane(k, 0), 25);
    expect(g.refused).toBe(true);
    expect(g.burial).toBeGreaterThan(0.4);
  });
});

describe('the kit convention', () => {
  it('refuses, by name, a rock whose lowest vertex is off y = 0 or whose footprint is off centre', () => {
    const lifted = boxAsset('lifted', 'rock', 1, 1, 1);
    const p = lifted.mesh.primitives[0].positions;
    for (let i = 1; i < p.length; i += 3) p[i] += 0.3;
    expect(() => groundRock(lifted, { x: 0, z: 0, yaw: 0, scale: 1, burial: 0.1 }, plane(0, 0), 25)).toThrow(RockShapeError);
    const shifted = { ...boxAsset('shifted', 'rock', 1, 1, 1), footprint: { min: [-0.2, -0.5] as [number, number], max: [0.8, 0.5] as [number, number] } };
    expect(() => groundRock(shifted, { x: 0, z: 0, yaw: 0, scale: 1, burial: 0.1 }, plane(0, 0), 25)).toThrow(/shifted: its footprint/);
    const narrow = { ...boxAsset('narrow', 'rock', 1, 1, 1), footprint: { min: [-0.3, -0.5] as [number, number], max: [0.3, 0.5] as [number, number] } };
    expect(() => groundRock(narrow, { x: 0, z: 0, yaw: 0, scale: 1, burial: 0.1 }, plane(0, 0), 25)).toThrow(/narrow: its footprint is not its mesh/);
  });
});

describe('rockBox', () => {
  it('holds every vertex of the rotated, scaled mesh, with the bottom raised to the ground under it', () => {
    const ground = plane(0.08, -0.05);
    const g = groundRock(BOULDER, { x: 5, z: -2, yaw: 2.2, scale: 2.5, burial: 0.25 }, ground, 25);
    const b = rockBox(BOULDER, g.t, g.r, 2.5, ground);
    const p = BOULDER.mesh.primitives[0].positions;
    let below = 0;
    let lowest = Infinity;
    for (let i = 0; i < p.length; i += 3) {
      const v = placePoint(g.t, g.r, 2.5, p[i], p[i + 1], p[i + 2]);
      lowest = Math.min(lowest, v[1]);
      for (const c of [0, 2]) {
        expect(v[c]).toBeGreaterThanOrEqual(b.min[c] - 1e-9);
        expect(v[c]).toBeLessThanOrEqual(b.max[c] + 1e-9);
      }
      expect(v[1]).toBeLessThanOrEqual(b.max[1] + 1e-9);
      if (v[1] >= ground.drawnHeight(v[0], v[2])) expect(v[1]).toBeGreaterThanOrEqual(b.min[1] - 1e-9);
      else below++;
    }
    expect(below).toBeGreaterThan(0);
    // The bottom is the lowest ground under the box, or the lowest corner when that is higher.
    expect(b.min[1]).toBeCloseTo(Math.max(lowest, ground.drawnMin(b.min[0], b.min[2], b.max[0], b.max[2])), 9);
    expect(b.min[1]).toBeGreaterThan(lowest);
  });
});

describe('rockGround', () => {
  it('draws the height of the cell heightfield triangles the cook writes', () => {
    const fn = createWorldFn(KM);
    const ground = rockGround(fn, KM);
    const g = KM.grid;
    for (const [x, z] of [[10.13, -40.77], [-200.4, 300.26], [0, 0], [31.99, 32.01], [-511.2, 511.7]]) {
      const c = cellAt(g, x, z)!;
      const h = cellHeightfield(fn, KM, c.x, c.z);
      expect(ground.drawnHeight(x, z)).toBeCloseTo(groundHeightAt(h, x - (g.originX + c.x * g.cellSize), z - (g.originZ + c.z * g.cellSize)), 9);
    }
  });
});
