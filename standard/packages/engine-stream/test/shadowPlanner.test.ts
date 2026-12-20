/**
 * The shadow planner on its own (phase 3 plan P14, Task 9 ruling 6): residents and a camera in, the frame's shadow
 * block out. A flat world of 16 m terrain tiles at height 0, boxes for placements, and the baked sun.
 */
import { describe, expect, it } from 'vitest';
import { ROW_PART, frameViolation, shadowReceive, shadowWidth, type FrameRequest, type FrameShadow } from '@pof-std/engine-render3d';
import { BAKED_SUN_DIRECTION } from '@pof-std/engine-world';
import {
  DEFAULT_SHADOW_OPTIONS, SHADOW_DEPTH_QUANTUM, frameLighting, planShadow, transformedBounds, type CameraPose, type ShadowResident,
} from '../src/index.ts';

const SUN = [...BAKED_SUN_DIRECTION] as [number, number, number];
const TEXEL = DEFAULT_SHADOW_OPTIONS.extent / DEFAULT_SHADOW_OPTIONS.mapSize;
const pose = (o: Partial<CameraPose> = {}): CameraPose => ({ x: 0, y: 2, z: 0, yaw: 0, pitch: -0.2, fovY: 1, near: 0.1, far: 1000, ...o });

/** Flat terrain tiles of 16 m at height 0 over -160..160, terrain casting through part 1 (a skirted mesh's surface). */
function ground(handle0 = 1): ShadowResident[] {
  const out: ShadowResident[] = [];
  let h = handle0;
  for (let z = -10; z < 10; z++) {
    for (let x = -10; x < 10; x++) {
      out.push({ handle: h++, order: [0, z, x], terrain: true, min: [x * 16, 0, z * 16], max: [x * 16 + 16, 0, z * 16 + 16], casts: true, lod: 0, part: 1 });
    }
  }
  return out;
}
const box = (handle: number, at: readonly number[], size: readonly number[], o: Partial<ShadowResident> = {}): ShadowResident => ({
  handle, order: [1, handle], terrain: false, min: [at[0] - size[0] / 2, at[1], at[2] - size[2] / 2], max: [at[0] + size[0] / 2, at[1] + size[1], at[2] + size[2] / 2],
  casts: true, lod: 0, part: ROW_PART, ...o,
});

/** `m * (p, 1)` for the affine shadow projection. */
const clip = (m: Float32Array, p: readonly number[]): number[] => [0, 1, 2].map((r) => m[r] * p[0] + m[4 + r] * p[1] + m[8 + r] * p[2] + m[12 + r]);
const corners = (r: ShadowResident): number[][] => [0, 1, 2, 3, 4, 5, 6, 7].map((k) => [k & 1 ? r.max[0] : r.min[0], k & 2 ? r.max[1] : r.min[1], k & 4 ? r.max[2] : r.min[2]]);
const listed = (s: FrameShadow): number[] => Array.from(s.draw.handles);

/** The sun's horizontal direction, and how far from the map centre along it the map's ground footprint ends. */
function sunward(plan: ReturnType<typeof planShadow>): { u: number[]; edge: number } {
  const l = Math.hypot(SUN[0], SUN[2]);
  const u = [SUN[0] / l, 0, SUN[2] / l];
  // Walk out along u on the ground until the point leaves the map (|clip| > 1).
  let t = 0;
  for (; t < 500; t += 0.25) {
    const c = clip(plan.shadow.viewProjection, [plan.centre[0] + u[0] * t, 0, plan.centre[2] + u[2] * t]);
    if (Math.max(Math.abs(c[0]), Math.abs(c[1])) > 1) break;
  }
  return { u, edge: t };
}

describe('planShadow', () => {
  it('builds a block the frame rules accept: 1024 texels over a constant 40 m, the default biases and fade', () => {
    const plan = planShadow(pose(), SUN, ground());
    const s = plan.shadow;
    expect(s.mapSize).toBe(1024);
    expect(s.texelWorld).toBe(40 / 1024);
    expect(shadowWidth(s.viewProjection)).toBeCloseTo(40, 3);
    // The correction round's defaults (R48): biases in texels, 0.25 of one along the light and 1.45 along the normal.
    expect(DEFAULT_SHADOW_OPTIONS).toEqual({ mapSize: 1024, extent: 40, depthBias: 0.25 * (40 / 1024), normalBias: 1.45 * (40 / 1024), fadeStart: 0.75 });
    expect([s.depthBias, s.normalBias, s.fadeStart]).toEqual([DEFAULT_SHADOW_OPTIONS.depthBias, DEFAULT_SHADOW_OPTIONS.normalBias, 0.75]);
    const f: FrameRequest = {
      frame: 0, tick: 0, alpha: 0, view: new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]), projection: new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]),
      viewport: { width: 8, height: 8 }, resetHistory: false, lighting: frameLighting({ look: 'realistic-v1' }), shadow: s,
    };
    expect(frameViolation(f, { maxTextureSize: 8192 })).toBeUndefined();
  });

  it('moves in whole texels as the camera moves, so a world point keeps its place inside its texel; the extent never changes', () => {
    const world = [3.21, 0, 17.89];
    const first = planShadow(pose(), SUN, ground());
    const texelOf = (s: FrameShadow, p: readonly number[]): number[] => clip(s.viewProjection, p).slice(0, 2).map((c) => (c * 0.5 + 0.5) * s.mapSize);
    const frac = (v: number): number => v - Math.floor(v);
    const want = texelOf(first.shadow, world).map(frac);
    let moved = 0;
    for (let i = 1; i <= 40; i++) {
      const plan = planShadow(pose({ x: i * 0.137, z: i * 0.291, yaw: i * 0.05 }), SUN, ground());
      const m = plan.shadow.viewProjection;
      // The light's axes and depth scale are the same matrix entries; only the translation moves, by whole texels.
      for (const k of [0, 1, 4, 5, 8, 9]) expect(m[k]).toBe(first.shadow.viewProjection[k]);
      for (const k of [12, 13]) {
        const texels = ((m[k] - first.shadow.viewProjection[k]) * plan.shadow.mapSize) / 2;
        expect(Math.abs(texels - Math.round(texels))).toBeLessThan(2e-3);
        if (Math.round(texels) !== 0) moved++;
      }
      texelOf(plan.shadow, world).map(frac).forEach((v, a) => expect(Math.abs(v - want[a])).toBeLessThan(2e-3));
      expect(shadowWidth(m)).toBeCloseTo(DEFAULT_SHADOW_OPTIONS.extent, 3);
      expect(plan.shadow.texelWorld).toBe(TEXEL);
    }
    expect(moved).toBeGreaterThan(10);
  });

  it('lists a tall caster outside the map toward the sun and not one the same distance away from it, wherever the camera looks', () => {
    for (const yaw of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
      const plan0 = planShadow(pose({ yaw }), SUN, ground());
      const { u, edge } = sunward(plan0);
      const c = plan0.centre;
      const toward = box(9001, [c[0] + u[0] * (edge + 6), 0, c[2] + u[2] * (edge + 6)], [2, 40, 2]);
      const away = box(9002, [c[0] - u[0] * (edge + 6), 0, c[2] - u[2] * (edge + 6)], [2, 40, 2]);
      const plan = planShadow(pose({ yaw }), SUN, [...ground(), toward, away]);
      expect(listed(plan.shadow), `yaw ${yaw}`).toContain(9001);
      expect(listed(plan.shadow), `yaw ${yaw}`).not.toContain(9002);
      // Its top casts into the map: the casting part of it lies inside the map's x and y.
      const top = clip(plan.shadow.viewProjection, [toward.min[0], 40, toward.min[2]]);
      expect(Math.max(Math.abs(top[0]), Math.abs(top[1]))).toBeLessThan(1);
    }
  });

  it('the near and far planes hold a tall caster toward the sun outside the footprint and a receiver in a hollow below the camera, quantised', () => {
    const plan0 = planShadow(pose(), SUN, ground());
    const { u, edge } = sunward(plan0);
    const c = plan0.centre;
    const tower = box(9001, [c[0] + u[0] * (edge + 6), 0, c[2] + u[2] * (edge + 6)], [2, 70, 2]);
    // The camera's own tile sinks into a hollow 12 m deep.
    const tiles = ground().map((t) => (t.min[0] === 0 && t.min[2] === 0 ? { ...t, min: [0, -12, 0], max: [16, -10, 16] } : t));
    const plan = planShadow(pose(), SUN, [...tiles, tower]);
    const m = plan.shadow.viewProjection;
    expect(listed(plan.shadow)).toContain(9001);
    for (const p of corners(tower)) {
      const k = clip(m, p);
      // Every corner of the tower that lies inside the map's x and y is inside the light's depth range.
      if (Math.max(Math.abs(k[0]), Math.abs(k[1])) <= 1) expect(k[2]).toBeGreaterThanOrEqual(0);
    }
    const hollow = tiles.find((t) => t.min[1] === -12)!;
    for (const p of corners(hollow)) {
      const k = clip(m, p);
      expect(k[2]).toBeGreaterThanOrEqual(0);
      expect(k[2]).toBeLessThanOrEqual(1);
    }
    expect(Math.abs(plan.near % SHADOW_DEPTH_QUANTUM)).toBe(0);
    expect(Math.abs(plan.far % SHADOW_DEPTH_QUANTUM)).toBe(0);
    expect(plan.near).toBeGreaterThan(plan.far);
    // A small move of the camera keeps the quantised planes.
    const nudged = planShadow(pose({ x: 0.3, z: 0.2 }), SUN, [...tiles, tower]);
    expect([nudged.near, nudged.far]).toEqual([plan.near, plan.far]);
  });

  it('Review Focus 4: walking toward a tall caster outside the map, it is listed before its shadow reaches the map and stays inside the planes', () => {
    const plan0 = planShadow(pose(), SUN, ground());
    const { u, edge } = sunward(plan0);
    const tower = box(9001, [u[0] * (edge + 60), 0, u[2] * (edge + 60)], [3, 30, 3]);
    // The tower's shadow on the ground: its footprint swept away from the sun by its height.
    const run = (SUN[1] > 0 ? 30 / SUN[1] : 0) * Math.hypot(SUN[0], SUN[2]);
    const shadowPoints: number[][] = [];
    for (let t = 0; t <= run; t += 0.5) for (const p of corners(tower)) shadowPoints.push([p[0] - u[0] * t, 0, p[2] - u[2] * t]);
    let listedSteps = 0;
    for (let s = 0; s <= 90; s++) {
      const cam = pose({ x: u[0] * s, z: u[2] * s, yaw: Math.atan2(u[0], u[2]) });
      const plan = planShadow(cam, SUN, [...ground(), tower]);
      const m = plan.shadow.viewProjection;
      const inMap = shadowPoints.some((p) => {
        const k = clip(m, p);
        return Math.max(Math.abs(k[0]), Math.abs(k[1])) <= 1;
      });
      const isListed = listed(plan.shadow).includes(9001);
      // No missing shadow: a caster whose shadow falls in the map is in the list.
      if (inMap) expect(isListed, `step ${s}`).toBe(true);
      if (isListed) {
        listedSteps++;
        for (const p of corners(tower)) {
          const k = clip(m, p);
          if (Math.max(Math.abs(k[0]), Math.abs(k[1])) <= 1) expect(k[2], `step ${s}`).toBeGreaterThanOrEqual(0);
        }
      }
    }
    expect(listedSteps).toBeGreaterThan(10);
  });

  it('never lists a resident that does not cast (water), and passes each caster its own lod and part', () => {
    const water = box(9100, [0, -0.5, 16], [30, 0.5, 30], { casts: false });
    const prop = box(9101, [2, 0, 14], [1, 1, 1], { lod: 3 });
    const plan = planShadow(pose(), SUN, [...ground(), water, prop]);
    expect(listed(plan.shadow)).not.toContain(9100);
    const i = listed(plan.shadow).indexOf(9101);
    expect(plan.shadow.draw.lods[i]).toBe(3);
    expect(plan.shadow.draw.parts[i]).toBe(ROW_PART);
    const tile = listed(plan.shadow).indexOf(ground().find((t) => t.min[0] === 0 && t.min[2] === 16)!.handle);
    expect(plan.shadow.draw.parts[tile]).toBe(1);
  });

  it('is identical for identical inputs, whatever order the residents come in, sorted by their canonical order', () => {
    const residents = [...ground(), box(9001, [5, 0, 20], [2, 8, 2]), box(9002, [-4, 0, 10], [1, 3, 1])];
    const a = planShadow(pose(), SUN, residents);
    const b = planShadow(pose(), SUN, [...residents].reverse());
    expect(b).toEqual(a);
    const orders = listed(a.shadow).map((h) => residents.find((r) => r.handle === h)!.order);
    const sorted = [...orders].sort((x, y) => x.reduce((d, v, k) => d || v - (y[k] ?? -1), 0));
    expect(orders).toEqual(sorted);
  });

  it('a sun at or below the horizon still gives finite numbers the frame rules accept (Review Focus 1)', () => {
    for (const sun of [[1, 0, 0], [0.6, -0.1, 0.79], [0, 1, 0]] as [number, number, number][]) {
      const l = Math.hypot(...sun);
      const plan = planShadow(pose(), [sun[0] / l, sun[1] / l, sun[2] / l], ground());
      expect(Array.from(plan.shadow.viewProjection).every(Number.isFinite)).toBe(true);
      expect(plan.near).toBeGreaterThan(plan.far);
    }
  });

  it('the default biases keep flat lit ground free of acne under the 3 by 3 filter at three sun heights, 10,000 receivers each', () => {
    for (const elevation of [44.6, 30, 20]) {
      const e = (elevation * Math.PI) / 180;
      const l = Math.hypot(0.45, 0.55);
      const sun: [number, number, number] = [(0.45 / l) * Math.cos(e), Math.sin(e), (0.55 / l) * Math.cos(e)];
      const plan = planShadow(pose(), sun, ground());
      const s = plan.shadow;
      const m = s.viewProjection;
      // The map holds the flat ground y = 0 as a rasteriser stores it: the plane's depth at each texel's centre.
      const stored = (tx: number, ty: number): number => {
        const X = ((tx + 0.5) / s.mapSize) * 2 - 1;
        const Y = 1 - ((ty + 0.5) / s.mapSize) * 2;
        // Solve m * (x, 0, z) = (X, Y, .) for x and z, then read the depth there.
        const a = m[0], b = m[8], c = m[1], d = m[9];
        const rx = X - m[12], ry = Y - m[13];
        const det = a * d - b * c;
        const x = (rx * d - b * ry) / det;
        const z = (a * ry - c * rx) / det;
        return m[2] * x + m[10] * z + m[14];
      };
      let lit = 0;
      let n = 0;
      for (let i = 0; i < 10000; i++) {
        const p: [number, number, number] = [plan.centre[0] + ((i * 7.31) % 38) - 19, 0, plan.centre[2] + ((i * 3.77) % 38) - 19];
        const r = shadowReceive(s, p, [0, 1, 0], stored);
        lit += r.visibility;
        n++;
      }
      expect(lit / n, `sun ${elevation} degrees`).toBeCloseTo(1, 12);
    }
  });
});

describe('transformedBounds', () => {
  it('is the world box of a turned, scaled and moved local box', () => {
    // A quarter turn about +y with scale 2 and a move: local x 0..1 becomes world -z, local z 0..3 becomes world x.
    const m = new Float32Array([0, 0, -2, 0, 0, 2, 0, 0, 2, 0, 0, 0, 10, 20, 30, 1]);
    const b = transformedBounds([0, 0, 0], [1, 1, 3], m);
    expect(b.min.map((v) => Math.round(v * 1e5) / 1e5)).toEqual([10, 20, 28]);
    expect(b.max.map((v) => Math.round(v * 1e5) / 1e5)).toEqual([16, 22, 30]);
  });
});
