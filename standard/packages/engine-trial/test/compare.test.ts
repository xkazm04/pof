/**
 * The comparison of a GPU executor's capture with its CPU reference (Task 11, rulings 7, R24 and R25): the cases of
 * the brief, `holes` and `terrainHoles`, each pass condition failing alone on a capture that meets every other one,
 * the wrong captures the review built by hand (each must fail) and what two correct rasterisers may differ on (each
 * must pass).
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Capture } from '@pof-std/engine-render3d';
import { compareCapture, holes, interiorPixels, linearDepth, terrainHoles, type Thresholds } from '../src/compare.ts';

const T = JSON.parse(readFileSync(new URL('../../../trials/phase2/thresholds.json', import.meta.url), 'utf8')) as Thresholds;
const CAM = { near: 0.5, far: 2048 };
const W = 200;
const H = 120;
/** Rows above this are sky (id 0). */
const HORIZON = 20;
/** Ground left of this column is terrain 5, from it on terrain 6. */
const SPLIT = 100;
/** A rock (placement 7) as a 10 x 10 block on terrain 6. */
const ROCK = { x: 120, y: 60, w: 10, h: 10 };
const TERRAIN: ReadonlySet<number> = new Set([5, 6]);

/** The z / w value whose linear depth is `d` metres. */
const zOf = (d: number): number => (CAM.far - (CAM.near * CAM.far) / d) / (CAM.far - CAM.near);

function scene(): Capture {
  const entityIds = new Uint32Array(W * H);
  const depth = new Float32Array(W * H).fill(1);
  for (let y = HORIZON; y < H; y++) {
    for (let x = 0; x < W; x++) {
      entityIds[y * W + x] = x < SPLIT ? 5 : 6;
      depth[y * W + x] = zOf(10 + (H - y) * 2);
    }
  }
  for (let y = ROCK.y; y < ROCK.y + ROCK.h; y++) {
    for (let x = ROCK.x; x < ROCK.x + ROCK.w; x++) {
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
const cmp = (ref: Capture, got: Capture) => compareCapture(ref, got, CAM, T, TERRAIN);
/** The failed conditions: `why` holds failures only (R26); notes are in `notes`. */
const failed = (r: { why: string[] }): string[] => r.why;

describe('linearDepth', () => {
  it('maps 0 to near and 1 to far, and inverts the projection', () => {
    expect(linearDepth(0, 0.5, 2048)).toBeCloseTo(0.5, 9);
    expect(linearDepth(1, 0.5, 2048)).toBeCloseTo(2048, 6);
    expect(linearDepth(zOf(100), 0.5, 2048)).toBeCloseTo(100, 6);
  });
});

describe('holes and terrainHoles', () => {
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
  it('terrainHoles counts enclosed background bordered only by terrain, over the 8-neighbourhood border', () => {
    const c = scene();
    paint(c, 10, 30, 3, 2, 0);
    expect(terrainHoles(c, TERRAIN)).toBe(6);
    // A placement pixel diagonal to the hole is in its border: the component is no longer terrain only.
    c.entityIds[29 * W + 9] = 7;
    expect(terrainHoles(c, TERRAIN)).toBe(0);
    expect(holes(c)).toBe(6);
  });
  it('sky enclosed inside a placement is a hole but not a terrain hole', () => {
    const c = scene();
    c.entityIds[65 * W + 125] = 0;
    expect(holes(c)).toBe(1);
    expect(terrainHoles(c, TERRAIN)).toBe(0);
    expect(terrainHoles(c, new Set([5, 6, 7]))).toBe(1);
  });
  it('interiorPixels counts pixels whose 5 x 5 neighbourhood has one id', () => {
    const c: Capture = { width: 5, height: 5, color: new Uint8Array(100), entityIds: new Uint32Array(25).fill(3), depth: new Float32Array(25) };
    expect(interiorPixels(c)).toBe(25);
    c.entityIds[0] = 4;
    // Every pixel within Chebyshev 2 of (0, 0): the 3 x 3 block at the corner.
    expect(interiorPixels(c)).toBe(25 - 9);
  });
});

describe('the thresholds file', () => {
  it('holds the values of R25 and the shrunk-entity rule of R26, frozen after the calibration of Task 16, with idDiffMax tightened to 0.001 by ruling R40', () => {
    // R40: 0.001 is 57 pixels of a 320 x 180 capture, 4.75 times the worst disagreement seen on any real GPU cell (12 pixels), and it would
    // have rejected nothing seen; under 0.005 (288 pixels) most entities, which have fewer than 6 pixels and no interior pixel, were unjudged.
    // The one change to the frozen file, made before any executor comparison was recorded.
    expect(T).toEqual({
      idDiffMax: 0.001, interiorDiffMax: 0, largestRegionReport: 12, missingEntityMinPixels: 6, depthAbsMetres: 0.02, depthRel: 0.002, depthQuantile: 0.999,
      shrunkEntityMinPixels: 24, shrunkEntityKeep: 0.5, frozen: true,
    });
  });
});

describe('compareCapture', () => {
  it('a capture compared with itself passes with all zeros', () => {
    expect(cmp(scene(), scene())).toEqual({
      pixels: W * H, idDiff: 0, interiorDiff: 0, largestRegion: 0, missingEntities: [], extraEntities: [], shrunkEntities: [], depthOver: 0, holes: 0, referenceHoles: 0, terrainHoles: 0,
      terrainLost: 0, pass: true, why: [], notes: [],
    });
  });

  it('a 4 by 5 block of wrong ids in the interior fails on interiorDiff, with idDiff under 0.1 %; its size is a note', () => {
    const got = scene();
    paint(got, 20, 40, 4, 5, 7);
    const r = cmp(scene(), got);
    expect(r.idDiff).toBeLessThan(T.idDiffMax);
    expect(r.largestRegion).toBe(20);
    expect(r.interiorDiff).toBeCloseTo(20 / (W * H), 9);
    expect(r.pass).toBe(false);
    expect(failed(r)).toEqual([expect.stringContaining('interiorDiff')]);
    expect(r.notes).toEqual(['largestRegion 20 pixels is above 12 (reported, not a condition)']);
  });

  it('an entity with 20 reference pixels and none in the capture is listed missing', () => {
    const ref = scene();
    paint(ref, 30, 100, 4, 5, 9);
    const r = cmp(ref, scene());
    expect(r.missingEntities).toEqual([9]);
    expect(r.pass).toBe(false);
  });

  it('a depth 1 % off on 1 % of matching pixels fails', () => {
    const ref = scene();
    const got = copy(ref);
    const matching = [...ref.entityIds.keys()].filter((i) => ref.entityIds[i] !== 0);
    const off = matching.filter((_, k) => k % 100 === 0);
    for (const i of off) got.depth[i] = zOf(linearDepth(ref.depth[i], CAM.near, CAM.far) * 1.01);
    const r = cmp(ref, got);
    expect(r.depthOver).toBeCloseTo(off.length / matching.length, 9);
    expect(failed(r)).toEqual([expect.stringContaining('depth')]);
  });

  it('background pixels are not compared for depth', () => {
    const ref = scene();
    const got = copy(ref);
    for (let i = 0; i < W * HORIZON; i++) got.depth[i] = 0.25;
    const r = cmp(ref, got);
    expect(r.depthOver).toBe(0);
    expect(r.pass).toBe(true);
  });

  describe('guards', () => {
    it('a size mismatch throws', () => {
      const small: Capture = { width: 2, height: 2, color: new Uint8Array(16), entityIds: new Uint32Array(4), depth: new Float32Array(4).fill(1) };
      expect(() => cmp(scene(), small)).toThrow(/size/);
    });
    it('captures of no pixels throw', () => {
      const none: Capture = { width: 0, height: 0, color: new Uint8Array(0), entityIds: new Uint32Array(0), depth: new Float32Array(0) };
      expect(() => cmp(none, none)).toThrow(/no pixels/);
    });
    it('an empty terrain list throws when the reference draws something, so the terrain rules cannot be switched off', () => {
      expect(() => compareCapture(scene(), scene(), CAM, T, new Set())).toThrow(/terrainIds is empty/);
      const sky: Capture = { width: 4, height: 4, color: new Uint8Array(64), entityIds: new Uint32Array(16), depth: new Float32Array(16).fill(1) };
      expect(compareCapture(sky, sky, CAM, T, new Set()).pass).toBe(true);
    });
  });

  describe('each rule fails alone', () => {
    const only = (got: Capture, word: string, ref = scene()): void => {
      const r = cmp(ref, got);
      expect(r.pass, JSON.stringify({ ...r, why: r.why })).toBe(false);
      expect(failed(r), r.why.join(' | ')).toEqual([expect.stringContaining(word)]);
    };

    it('idDiff: the horizon two rows lower in every other column', () => {
      const got = scene();
      for (let x = 0; x < W; x += 2) paint(got, x, HORIZON, 1, 2, 0);
      only(got, 'idDiff');
    });
    it('interiorDiff: one pixel of another entity inside the ground', () => {
      const got = scene();
      got.entityIds[60 * W + 30] = 7;
      only(got, 'interiorDiff');
    });
    it('missing: an entity of 6 pixels, drawn as ground', () => {
      const ref = scene();
      paint(ref, 10, 100, 2, 3, 9);
      only(scene(), 'missing', ref);
    });
    it('extra: an entity of 6 pixels along the horizon that the reference does not have', () => {
      const got = scene();
      paint(got, 10, HORIZON, 3, 2, 11);
      only(got, 'extra');
    });
    it('depth: 0.5 % of matching pixels a metre too far', () => {
      const ref = scene();
      const got = copy(ref);
      const matching = [...ref.entityIds.keys()].filter((i) => ref.entityIds[i] !== 0);
      matching.filter((_, k) => k % 200 === 0).forEach((i) => { got.depth[i] = zOf(linearDepth(ref.depth[i], CAM.near, CAM.far) + 1); });
      only(got, 'depth');
    });
    it('terrainLost: a crack from the sky down the edge between two terrains', () => {
      const got = scene();
      paint(got, SPLIT, HORIZON, 1, 6, 0);
      only(got, 'terrainLost');
    });
    it('shrunk: a post 2 pixels wide keeps 12 of its 30 reference pixels (its top 9 rows drawn as ground)', () => {
      // Two pixels wide, so it has no interior pixel, and it loses 18 pixels, inside the idDiff threshold of R40 (24 here).
      const ref = scene();
      paint(ref, 40, 50, 2, 15, 12);
      const got = copy(ref);
      paint(got, 40, 50, 2, 9, 5);
      only(got, 'shrunk', ref);
    });
    it('shrunk and idDiff together: the rock keeps 36 of its 100 reference pixels (its two-pixel rim drawn as ground), 64 pixels over the threshold too', () => {
      const got = scene();
      // Only the rim within two pixels of the rock's edge is not interior, so no interior pixel changes.
      paint(got, ROCK.x, ROCK.y, ROCK.w, 2, 6);
      paint(got, ROCK.x, ROCK.y + 8, ROCK.w, 2, 6);
      paint(got, ROCK.x, ROCK.y + 2, 2, 6, 6);
      paint(got, ROCK.x + 8, ROCK.y + 2, 2, 6, 6);
      const r = cmp(scene(), got);
      expect(failed(r)).toEqual([expect.stringContaining('idDiff 0.2667 % (64 pixels)'), expect.stringContaining('shrunk entities 7')]);
    });
    it('terrainHoles: an enclosed crack the reference shares (writeReferences refuses such a reference; the rule still holds)', () => {
      const ref = scene();
      ref.entityIds[45 * W + 20] = 0;
      only(copy(ref), 'terrainHoles', ref);
    });
    it('terrainHoles with partialCook: a hole the reference shares is the cook\'s (counted, a note), one it does not share still fails', () => {
      const ref = scene();
      ref.entityIds[45 * W + 20] = 0;
      const shared = compareCapture(ref, copy(ref), CAM, T, TERRAIN, { partialCook: true });
      expect([shared.pass, shared.terrainHoles, shared.sharedTerrainHoles]).toEqual([true, 0, 1]);
      expect(shared.notes).toEqual([expect.stringContaining('sharedTerrainHoles 1 pixels')]);
      const got = copy(ref);
      got.entityIds[45 * W + 60] = 0;
      got.depth[45 * W + 60] = 1;
      const own = compareCapture(ref, got, CAM, T, TERRAIN, { partialCook: true });
      expect([own.terrainHoles, own.sharedTerrainHoles]).toEqual([1, 1]);
      expect(own.why).toContainEqual(expect.stringContaining('terrainHoles 1 pixels'));
      // Without the option the rule is phase 2's: the shared hole fails too, and the field is absent.
      const strict = compareCapture(ref, copy(ref), CAM, T, TERRAIN);
      expect([strict.pass, strict.terrainHoles, 'sharedTerrainHoles' in strict]).toEqual([false, 1, false]);
    });
  });

  describe('the wrong captures of the review fail', () => {
    it('a missing 12-pixel entity', () => {
      const ref = scene();
      paint(ref, 10, 100, 3, 4, 9);
      const r = cmp(ref, scene());
      expect(r.pass).toBe(false);
      expect(r.missingEntities).toEqual([9]);
    });
    it('a missing 6-pixel entity fails, a missing 5-pixel entity passes', () => {
      const six = scene();
      paint(six, 10, 100, 2, 3, 9);
      expect(cmp(six, scene()).missingEntities).toEqual([9]);
      const five = copy(six);
      five.entityIds[100 * W + 10] = 5;
      const r = cmp(five, scene());
      expect(r.missingEntities).toEqual([]);
      expect(r.pass, r.why.join(' | ')).toBe(true);
    });
    it('a 3 by 4 block of wrong ids inside a surface', () => {
      const got = scene();
      paint(got, 30, 50, 3, 4, 7);
      const r = cmp(scene(), got);
      expect(r.pass).toBe(false);
      expect(failed(r).some((s) => s.includes('interiorDiff'))).toBe(true);
    });
    it('one wrong interior pixel', () => {
      const got = scene();
      got.entityIds[80 * W + 40] = 6;
      expect(cmp(scene(), got).pass).toBe(false);
    });
    it('an extra 12-pixel entity', () => {
      const got = scene();
      paint(got, 30, 100, 3, 4, 11);
      const r = cmp(scene(), got);
      expect(r.pass).toBe(false);
      expect(r.extraEntities).toEqual([11]);
    });
    it('a 6-pixel crack reaching the sky between two terrain ids', () => {
      const got = scene();
      paint(got, SPLIT, HORIZON, 1, 6, 0);
      const r = cmp(scene(), got);
      expect(r.terrainHoles).toBe(0);
      expect(r.terrainLost).toBe(4);
      expect(r.pass).toBe(false);
    });
    it('the same crack beside a rock, enclosed but not by terrain alone', () => {
      const got = scene();
      paint(got, ROCK.x - 1, ROCK.y + 2, 1, 6, 0);
      const r = cmp(scene(), got);
      expect(r.holes).toBe(6);
      expect(r.terrainHoles).toBe(0);
      expect(r.terrainLost).toBe(6);
      expect(r.pass).toBe(false);
    });
    it('an enclosed crack in the ground', () => {
      const got = scene();
      paint(got, 20, 40, 2, 3, 0);
      const r = cmp(scene(), got);
      expect([r.terrainHoles, r.terrainLost]).toEqual([6, 6]);
      expect(r.pass).toBe(false);
    });
  });

  describe('the shrunk-entity rule (R26)', () => {
    /** A thin pole: an entity one pixel wide and `h` tall on terrain 5, at column 40 from row 50. */
    const pole = (h: number): Capture => {
      const c = scene();
      paint(c, 40, 50, 1, h, 12);
      return c;
    };
    it('a thin entity of 30 pixels mostly missing fails, listed under shrunkEntities, while its idDiff and interiorDiff pass', () => {
      const ref = pole(30);
      const got = copy(ref);
      paint(got, 40, 50, 1, 20, 5);
      const r = cmp(ref, got);
      expect(r.idDiff).toBeLessThan(T.idDiffMax);
      expect(r.interiorDiff).toBe(0);
      expect(r.missingEntities).toEqual([]);
      expect(r.shrunkEntities).toEqual([12]);
      expect(r.pass).toBe(false);
      expect(r.why).toEqual([expect.stringContaining('shrunk entities 12')]);
    });
    it('half kept passes; one pixel fewer than half fails', () => {
      const ref = pole(30);
      const half = copy(ref);
      paint(half, 40, 50, 1, 15, 5);
      expect(cmp(ref, half).pass, cmp(ref, half).why.join(' | ')).toBe(true);
      const less = copy(ref);
      paint(less, 40, 50, 1, 16, 5);
      expect(cmp(ref, less).shrunkEntities).toEqual([12]);
    });
    it('the boundary: an entity of exactly 24 reference pixels is judged by the rule, one of 23 is not', () => {
      const ref24 = pole(24);
      const got24 = copy(ref24);
      paint(got24, 40, 50, 1, 13, 5);
      expect(cmp(ref24, got24).shrunkEntities).toEqual([12]);
      const ref23 = pole(23);
      const got23 = copy(ref23);
      paint(got23, 40, 50, 1, 13, 5);
      expect(cmp(ref23, got23).shrunkEntities).toEqual([]);
    });
    it('the pixels kept are counted by id anywhere in the capture, not in place', () => {
      const ref = pole(30);
      const got = scene();
      paint(got, 60, 50, 1, 30, 12);
      const r = cmp(ref, got);
      expect(r.shrunkEntities).toEqual([]);
    });
    it('an entity below 24 reference pixels is not judged by the rule; an entity with none left is missing, not shrunk', () => {
      const ref = pole(23);
      const got = copy(ref);
      paint(got, 40, 50, 1, 22, 5);
      expect(cmp(ref, got).shrunkEntities).toEqual([]);
      const gone = cmp(pole(30), scene());
      expect([gone.missingEntities, gone.shrunkEntities]).toEqual([[12], []]);
    });
  });

  describe('the idDiff threshold of ruling R40 (0.1 % of the picture)', () => {
    /** A 320 x 180 capture, the reference size: terrain 5 above row 90 and terrain 6 from it on, with that edge one row lower over the first `shifted` columns. */
    const edge = (shifted: number): Capture => {
      const w = 320;
      const h = 180;
      const entityIds = new Uint32Array(w * h);
      const depth = new Float32Array(w * h).fill(zOf(20));
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) entityIds[y * w + x] = y < 90 || (y === 90 && x < shifted) ? 5 : 6;
      return { width: w, height: h, color: new Uint8Array(w * h * 4), entityIds, depth };
    };
    it('at the reference size 57 differing silhouette pixels pass and 58 fail, on idDiff alone', () => {
      // 0.001 x 57,600 = 57.6: the worst seen on a real GPU cell is 12.
      const pass = cmp(edge(0), edge(57));
      expect([pass.pixels, pass.idDiff, pass.interiorDiff]).toEqual([57_600, 57 / 57_600, 0]);
      expect(pass.pass, pass.why.join(' | ')).toBe(true);
      const fail = cmp(edge(0), edge(58));
      expect(fail.pass).toBe(false);
      expect(fail.why).toEqual([expect.stringContaining('idDiff 0.1007 % (58 pixels) is above 0.1000 %')]);
      // The worst disagreement seen (12 pixels) is far inside it; the old 0.5 % let 288 through.
      expect(cmp(edge(0), edge(12)).pass).toBe(true);
      expect(cmp(edge(0), edge(288)).why).toEqual([expect.stringContaining('idDiff')]);
    });
    it('a one-pixel shift of both sides of a 10 by 30 silhouette (60 pixels, 0.25 %) passed under 0.5 % and now fails, on idDiff alone', () => {
      const ref = scene();
      paint(ref, 20, 40, 10, 30, 8);
      const got = copy(ref);
      paint(got, 20, 40, 1, 30, 5);
      paint(got, 30, 40, 1, 30, 8);
      const r = cmp(ref, got);
      expect(r.idDiff).toBeCloseTo(60 / (W * H), 9);
      expect([r.interiorDiff, r.missingEntities, r.extraEntities, r.shrunkEntities]).toEqual([0, [], [], []]);
      expect(r.pass).toBe(false);
      expect(r.why).toEqual([expect.stringContaining('idDiff 0.2500 % (60 pixels) is above 0.1000 %')]);
      // The same captures under the threshold the file held before R40.
      expect(compareCapture(ref, got, CAM, { ...T, idDiffMax: 0.005 }, TERRAIN).pass).toBe(true);
    });
  });

  describe('what correct rasterisers may differ on passes', () => {
    it('a one-pixel shift of one side of a 10 by 20 silhouette', () => {
      const ref = scene();
      paint(ref, 20, 40, 10, 20, 8);
      const got = copy(ref);
      paint(got, 20, 40, 1, 20, 5);
      const r = cmp(ref, got);
      expect(r.idDiff).toBeCloseTo(20 / (W * H), 9);
      expect(r.interiorDiff).toBe(0);
      expect(r.largestRegion).toBe(20);
      expect(r.pass, r.why.join(' | ')).toBe(true);
      // A note never makes why non-empty (R26): why.length === 0 means passed.
      expect(r.why).toEqual([]);
      expect(r.notes).toEqual(['largestRegion 20 pixels is above 12 (reported, not a condition)']);
    });
    it('a one-pixel difference along the terrain sky silhouette', () => {
      const got = scene();
      got.entityIds[HORIZON * W + 40] = 0;
      const r = cmp(scene(), got);
      expect(r.terrainLost).toBe(0);
      expect(r.pass).toBe(true);
    });
    it('sky enclosed inside a placement, as in the reference', () => {
      const ref = scene();
      ref.entityIds[65 * W + 125] = 0;
      const r = cmp(ref, copy(ref));
      expect([r.holes, r.referenceHoles, r.terrainHoles]).toEqual([1, 1, 0]);
      expect(r.pass).toBe(true);
    });
  });
});
