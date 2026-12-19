/**
 * The comparison of a GPU executor's capture with its CPU reference (Task 11, rulings 6 and 7): every case of the
 * brief, `holes`, and each pass condition failing alone on a capture that meets every other one.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Capture } from '@pof-std/engine-render3d';
import { compareCapture, holes, linearDepth, terrainHoles, type Thresholds } from '../src/compare.ts';

const T = JSON.parse(readFileSync(new URL('../../../trials/phase2/thresholds.json', import.meta.url), 'utf8')) as Thresholds;
const CAM = { near: 0.5, far: 2048 };
const W = 100;
const H = 60;
/** Rows above this are sky (id 0), the rest ground (id 5). */
const HORIZON = 20;
/** The ground (5) is terrain; entity 7 is a placement. */
const TERRAIN: ReadonlySet<number> = new Set([5]);

/** The z / w value whose linear depth is `d` metres. */
const zOf = (d: number): number => (CAM.far - (CAM.near * CAM.far) / d) / (CAM.far - CAM.near);

/** Sky above the horizon, ground (id 5) below at a depth that grows toward the horizon, entity 7 as a 10 x 10 block. */
function scene(): Capture {
  const entityIds = new Uint32Array(W * H);
  const depth = new Float32Array(W * H).fill(1);
  for (let y = HORIZON; y < H; y++) {
    for (let x = 0; x < W; x++) {
      entityIds[y * W + x] = 5;
      depth[y * W + x] = zOf(10 + (H - y) * 2);
    }
  }
  for (let y = 40; y < 50; y++) {
    for (let x = 60; x < 70; x++) {
      entityIds[y * W + x] = 7;
      depth[y * W + x] = zOf(15);
    }
  }
  return { width: W, height: H, color: new Uint8Array(W * H * 4), entityIds, depth };
}
const copy = (c: Capture): Capture => ({ ...c, entityIds: c.entityIds.slice(), depth: c.depth.slice(), color: c.color.slice() });
function paint(c: Capture, x0: number, y0: number, w: number, h: number, id: number): void {
  for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) c.entityIds[y * W + x] = id;
}
const fails = (r: { why: string[] }, word: string): boolean => r.why.some((s) => s.includes(word));

describe('linearDepth', () => {
  it('maps 0 to near and 1 to far, and inverts the projection', () => {
    expect(linearDepth(0, 0.5, 2048)).toBeCloseTo(0.5, 9);
    expect(linearDepth(1, 0.5, 2048)).toBeCloseTo(2048, 6);
    expect(linearDepth(zOf(100), 0.5, 2048)).toBeCloseTo(100, 6);
  });
});

describe('holes', () => {
  it('sky that reaches the top row is not a hole', () => {
    expect(holes(scene())).toBe(0);
  });
  it('background enclosed by the world is a hole, 4-connected', () => {
    const c = scene();
    paint(c, 10, 30, 3, 2, 0);
    expect(holes(c)).toBe(6);
    // A diagonal touch does not connect: a notch of sky at (50, 20) reaches the top, the pixel diagonally below it does not.
    const d = scene();
    d.entityIds[HORIZON * W + 50] = 0;
    d.entityIds[(HORIZON + 1) * W + 51] = 0;
    expect(holes(d)).toBe(1);
  });
});

describe('terrainHoles', () => {
  it('counts enclosed background bordered only by terrain, 8-neighbourhood border', () => {
    const c = scene();
    paint(c, 10, 30, 3, 2, 0);
    expect(terrainHoles(c, TERRAIN)).toBe(6);
    // A placement pixel diagonal to the hole is in its border: the component is no longer terrain only.
    c.entityIds[29 * W + 9] = 7;
    expect(terrainHoles(c, TERRAIN)).toBe(0);
    expect(holes(c)).toBe(6);
  });
  it('sky that reaches the top and holes inside a placement are not terrain holes', () => {
    const c = scene();
    c.entityIds[45 * W + 65] = 0;
    expect(holes(c)).toBe(1);
    expect(terrainHoles(c, TERRAIN)).toBe(0);
    expect(terrainHoles(c, new Set([5, 7]))).toBe(1);
  });
});

describe('the thresholds file', () => {
  it('holds the starting values, not frozen', () => {
    expect(T).toEqual({
      idDiffMax: 0.005, interiorDiffMax: 0.0005, largestRegionMax: 12, missingEntityMinPixels: 16, depthAbsMetres: 0.02, depthRel: 0.002, depthQuantile: 0.999,
      frozen: false,
    });
  });
});

describe('compareCapture', () => {
  it('a capture compared with itself passes with all zeros', () => {
    const r = compareCapture(scene(), scene(), CAM, T, TERRAIN);
    expect(r).toEqual({
      pixels: W * H, idDiff: 0, interiorDiff: 0, largestRegion: 0, missingEntities: [], extraEntities: [], depthOver: 0, holes: 0, referenceHoles: 0, terrainHoles: 0, pass: true, why: [],
    });
  });

  it('a 5 by 5 block of wrong ids in the interior fails on largestRegion and interiorDiff, with idDiff under 0.5 %', () => {
    const got = copy(scene());
    paint(got, 20, 30, 5, 5, 7);
    const r = compareCapture(scene(), got, CAM, T, TERRAIN);
    expect(r.idDiff).toBeCloseTo(25 / (W * H), 9);
    expect(r.idDiff).toBeLessThan(T.idDiffMax);
    expect(r.largestRegion).toBe(25);
    expect(r.interiorDiff).toBeCloseTo(25 / (W * H), 9);
    expect(r.pass).toBe(false);
    expect(fails(r, 'largestRegion')).toBe(true);
    expect(fails(r, 'interiorDiff')).toBe(true);
    expect(fails(r, 'idDiff')).toBe(false);
  });

  it('a one-pixel shift along a silhouette passes', () => {
    const ref = scene();
    const got = scene();
    // Entity 7 one pixel to the right: its left column becomes ground, a new column to its right becomes 7.
    paint(got, 60, 40, 1, 10, 5);
    paint(got, 70, 40, 1, 10, 7);
    const r = compareCapture(ref, got, CAM, T, TERRAIN);
    expect(r.idDiff).toBeCloseTo(20 / (W * H), 9);
    expect(r.interiorDiff).toBe(0);
    expect(r.largestRegion).toBe(10);
    expect(r.pass).toBe(true);
  });

  it('an entity with 20 reference pixels and none in the capture is listed missing', () => {
    const ref = scene();
    paint(ref, 30, 50, 4, 5, 9);
    const r = compareCapture(ref, scene(), CAM, T, TERRAIN);
    expect(r.missingEntities).toEqual([9]);
    expect(r.pass).toBe(false);
    expect(fails(r, 'missing')).toBe(true);
  });

  it('a depth 1 % off on 1 % of matching pixels fails', () => {
    const ref = scene();
    const got = copy(ref);
    const matching = [...ref.entityIds.keys()].filter((i) => ref.entityIds[i] !== 0);
    const off = matching.filter((_, k) => k % 100 === 0);
    for (const i of off) got.depth[i] = zOf(linearDepth(ref.depth[i], CAM.near, CAM.far) * 1.01);
    const r = compareCapture(ref, got, CAM, T, TERRAIN);
    expect(r.depthOver).toBeCloseTo(off.length / matching.length, 9);
    expect(r.pass).toBe(false);
    expect(r.why.length).toBe(1);
    expect(fails(r, 'depth')).toBe(true);
  });

  it('background pixels are not compared for depth', () => {
    const ref = scene();
    const got = copy(ref);
    for (let i = 0; i < W * HORIZON; i++) got.depth[i] = 0.25;
    const r = compareCapture(ref, got, CAM, T, TERRAIN);
    expect(r.depthOver).toBe(0);
    expect(r.pass).toBe(true);
  });

  it('enclosed background inside a placement is reported but passes: sky through an opening is not a hole in the world', () => {
    const got = scene();
    got.entityIds[45 * W + 65] = 0;
    const r = compareCapture(scene(), got, CAM, T, TERRAIN);
    expect([r.holes, r.referenceHoles, r.terrainHoles]).toEqual([1, 0, 0]);
    expect(r.pass).toBe(true);
  });

  it('a size mismatch throws', () => {
    const small: Capture = { width: 2, height: 2, color: new Uint8Array(16), entityIds: new Uint32Array(4), depth: new Float32Array(4).fill(1) };
    expect(() => compareCapture(scene(), small, CAM, T, TERRAIN)).toThrow(/size/);
  });

  describe('each rule fails alone', () => {
    const only = (got: Capture, word: string, ref = scene()): void => {
      const r = compareCapture(ref, got, CAM, T, TERRAIN);
      expect(r.pass, JSON.stringify(r)).toBe(false);
      expect(r.why.length, r.why.join(' | ')).toBe(1);
      expect(r.why[0]).toContain(word);
    };

    it('idDiff: the horizon one row lower in every other column', () => {
      const got = scene();
      for (let x = 0; x < W; x += 2) got.entityIds[HORIZON * W + x] = 0;
      only(got, 'idDiff');
    });

    it('interiorDiff: four single pixels of another entity inside the ground', () => {
      const got = scene();
      for (const [x, y] of [[10, 30], [20, 35], [30, 30], [40, 55]]) got.entityIds[y * W + x] = 7;
      only(got, 'interiorDiff');
    });

    it('largestRegion: a 13-pixel run of sky along the horizon', () => {
      const got = scene();
      paint(got, 5, HORIZON, 13, 1, 0);
      only(got, 'largestRegion');
    });

    it('missing: an entity of 16 pixels in two small blocks, drawn as ground', () => {
      const ref = scene();
      paint(ref, 10, 52, 2, 4, 9);
      paint(ref, 40, 52, 2, 4, 9);
      only(scene(), 'missing', ref);
    });

    it('extra: an entity of 16 pixels the reference does not have, along the horizon', () => {
      const got = scene();
      paint(got, 10, HORIZON, 4, 2, 11);
      paint(got, 40, HORIZON, 4, 2, 11);
      only(got, 'extra');
    });

    it('depth: 0.5 % of matching pixels a metre too far', () => {
      const ref = scene();
      const got = copy(ref);
      const matching = [...ref.entityIds.keys()].filter((i) => ref.entityIds[i] !== 0);
      matching.filter((_, k) => k % 200 === 0).forEach((i) => { got.depth[i] = zOf(linearDepth(ref.depth[i], CAM.near, CAM.far) + 1); });
      only(got, 'depth');
    });

    it('terrainHoles: one background pixel inside the ground', () => {
      const got = scene();
      got.entityIds[45 * W + 20] = 0;
      only(got, 'terrainHoles');
    });
  });
});
