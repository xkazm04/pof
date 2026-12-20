/**
 * The mill worker (phase 3, Task 11 rulings 2, 3, 4 and 7): rigid segments built by code, each a closed mesh wound
 * outward, under 2,500 triangles in all, about 1.75 m tall with human proportions; two poses that differ only in
 * segment transforms with both feet on the ground; one sack; and the costume's UV layout, a sewing pattern of
 * named islands that do not overlap, cover every part, keep 16 px apart, have texel density within a factor of two
 * and are never mirrored.
 */
import { islandDistance, islandLabels, rotateByQuat } from '@pof-std/engine-cook';
import { describe, expect, it } from 'vitest';
import {
  COSTUME_SIZE, FIGURE_TRIANGLES_MAX, ISLAND_GAP, mannequin, mannequinSourceMesh, SEGMENTS, type Segment,
} from '../src/mannequin.ts';
import { POSES, posedSegments, type PoseName } from '../src/mannequinPoses.ts';
import { mannequinPaintAsset } from '../src/mannequinTemplate.ts';

const fig = mannequin();
const key = (p: ArrayLike<number>, v: number): string => `${Math.round(p[v * 3] * 1e5)},${Math.round(p[v * 3 + 1] * 1e5)},${Math.round(p[v * 3 + 2] * 1e5)}`;

/** The posed world-frame vertices of one segment. */
function placed(pose: PoseName, name: Segment): number[][] {
  const seg = fig.segments.find((s) => s.name === name)!;
  const tr = posedSegments(pose).find((p) => p.segment === name)!;
  const out: number[][] = [];
  for (let i = 0; i < seg.positions.length; i += 3) {
    const r = rotateByQuat(tr.r, seg.positions[i], seg.positions[i + 1], seg.positions[i + 2]);
    out.push([r[0] + tr.t[0], r[1] + tr.t[1], r[2] + tr.t[2]]);
  }
  return out;
}
const lowest = (ps: number[][]): number => Math.min(...ps.map((p) => p[1]));
const highest = (ps: number[][]): number => Math.max(...ps.map((p) => p[1]));
const mean = (ps: number[][], c: number): number => ps.reduce((s, p) => s + p[c], 0) / ps.length;

describe('the segments', () => {
  it('are the thirteen body segments and the sack, in a fixed order', () => {
    expect(SEGMENTS).toEqual(['pelvis', 'chest', 'head', 'upper-arm-l', 'forearm-l', 'upper-arm-r', 'forearm-r', 'thigh-l', 'shin-l', 'boot-l', 'thigh-r', 'shin-r', 'boot-r', 'sack']);
    expect(fig.segments.map((s) => s.name)).toEqual(SEGMENTS);
  });

  it('keeps the whole figure under the triangle budget', () => {
    const total = fig.segments.reduce((n, s) => n + s.indices.length / 3, 0);
    expect(FIGURE_TRIANGLES_MAX).toBe(2500);
    expect(total).toBeLessThan(FIGURE_TRIANGLES_MAX);
    expect(total).toBeGreaterThan(1200);
  });

  it('makes each segment a closed mesh wound outward with unit normals', () => {
    for (const s of fig.segments) {
      // Every edge (by position: UV seams duplicate vertices) is used once in each direction.
      const edges = new Map<string, number>();
      for (let t = 0; t < s.indices.length; t += 3) {
        for (let e = 0; e < 3; e++) {
          const a = key(s.positions, s.indices[t + e]), b = key(s.positions, s.indices[t + ((e + 1) % 3)]);
          edges.set(`${a}>${b}`, (edges.get(`${a}>${b}`) ?? 0) + 1);
        }
      }
      for (const [k, n] of edges) {
        expect(n, `${s.name} ${k}`).toBe(1);
        const [a, b] = k.split('>');
        expect(edges.get(`${b}>${a}`), `${s.name} ${k} has no opposite`).toBe(1);
      }
      let volume = 0;
      const P = s.positions;
      for (let t = 0; t < s.indices.length; t += 3) {
        const [i, j, k] = [s.indices[t] * 3, s.indices[t + 1] * 3, s.indices[t + 2] * 3];
        volume += (P[i] * (P[j + 1] * P[k + 2] - P[j + 2] * P[k + 1]) - P[i + 1] * (P[j] * P[k + 2] - P[j + 2] * P[k]) + P[i + 2] * (P[j] * P[k + 1] - P[j + 1] * P[k])) / 6;
      }
      expect(volume, s.name).toBeGreaterThan(0);
      for (let v = 0; v < s.normals.length; v += 3) expect(Math.hypot(s.normals[v], s.normals[v + 1], s.normals[v + 2])).toBeCloseTo(1, 5);
    }
  });

  it('hands the cook one mesh per segment in one slot with positions, normals and uvs', () => {
    const m = mannequinSourceMesh('chest');
    expect(m.primitives.length).toBe(1);
    expect(m.primitives[0].slot).toBe('costume');
    const chest = fig.segments.find((s) => s.name === 'chest')!;
    expect(m.primitives[0].positions).toEqual(chest.positions);
    expect(m.primitives[0].uvs!.length).toBe((chest.positions.length / 3) * 2);
  });

  it('is deterministic', () => {
    const again = mannequin();
    for (let k = 0; k < SEGMENTS.length; k++) {
      expect(again.segments[k].positions).toEqual(fig.segments[k].positions);
      expect(again.segments[k].uvs).toEqual(fig.segments[k].uvs);
    }
  });
});

describe('the poses', () => {
  it('are stand and carry, and differ only in segment transforms: same segments, same meshes, unit rotations, no scale', () => {
    expect(Object.keys(POSES)).toEqual(['stand', 'carry']);
    const stand = posedSegments('stand'), carry = posedSegments('carry');
    expect(stand.map((p) => p.segment)).toEqual(SEGMENTS);
    expect(carry.map((p) => p.segment)).toEqual(SEGMENTS);
    for (const p of [...stand, ...carry]) {
      expect(Math.hypot(...p.r)).toBeCloseTo(1, 9);
      expect(Object.keys(p).sort()).toEqual(['r', 'segment', 't']);
    }
    // A pose is a small table of angles.
    for (const pose of Object.values(POSES)) for (const a of Object.values(pose.joints)) expect(a.length).toBe(3);
    const moved = SEGMENTS.filter((s, k) => JSON.stringify(stand[k]) !== JSON.stringify(carry[k]));
    expect(moved.length).toBeGreaterThan(10);
  });

  it('stands about 1.75 m tall with human proportions', () => {
    const all = SEGMENTS.filter((s) => s !== 'sack').flatMap((s) => placed('stand', s));
    const height = highest(all) - lowest(all);
    expect(height).toBeGreaterThan(1.7);
    expect(height).toBeLessThan(1.8);
    const head = placed('stand', 'head');
    // The head (chin to crown, cap included) is about an eighth of the height.
    expect((highest(head) - lowest(head)) / height).toBeGreaterThan(0.11);
    expect((highest(head) - lowest(head)) / height).toBeLessThan(0.2);
    // The legs (to the hip joint) about half; the shoulders about a quarter of the height wide.
    const hip = posedSegments('stand').find((p) => p.segment === 'thigh-l')!.t[1];
    expect(hip / height).toBeGreaterThan(0.48);
    expect(hip / height).toBeLessThan(0.56);
    // Across the shoulders: the chest and the hanging right arm's top, mirrored.
    const shoulder = posedSegments('stand').find((p) => p.segment === 'upper-arm-r')!.t[1];
    const top = placed('stand', 'chest').concat(placed('stand', 'upper-arm-r').filter((p) => p[1] > shoulder - 0.1));
    const width = 2 * Math.max(...top.map((p) => Math.abs(p[0])));
    expect(width / height).toBeGreaterThan(0.22);
    expect(width / height).toBeLessThan(0.3);
    // Fingertips of the hanging right arm reach the upper thigh.
    expect(lowest(placed('stand', 'forearm-r'))).toBeGreaterThan(0.6);
    expect(lowest(placed('stand', 'forearm-r'))).toBeLessThan(0.82);
  });

  it('keeps both feet on the ground in both poses and nothing below it', () => {
    for (const pose of ['stand', 'carry'] as const) {
      for (const foot of ['boot-l', 'boot-r'] as const) expect(Math.abs(lowest(placed(pose, foot))), `${pose} ${foot}`).toBeLessThan(0.012);
      for (const s of SEGMENTS) expect(lowest(placed(pose, s)), `${pose} ${s}`).toBeGreaterThan(-0.012);
    }
  });

  it('stand: weight on both feet, the left hand on the hip, the sack standing at the feet', () => {
    const l = placed('stand', 'boot-l'), r = placed('stand', 'boot-r');
    expect(Math.abs(mean(l, 2) - mean(r, 2))).toBeLessThan(0.03);
    const hand = placed('stand', 'forearm-l');
    const tip = hand.reduce((best, p) => (p[1] < best[1] ? p : best));
    expect(tip[1]).toBeGreaterThan(0.85);
    expect(tip[1]).toBeLessThan(1.12);
    expect(Math.abs(tip[0])).toBeLessThan(0.28);
    const sack = placed('stand', 'sack');
    expect(Math.abs(lowest(sack))).toBeLessThan(0.012);
    expect(highest(sack)).toBeLessThan(0.75);
  });

  it('carry: the sack on the right shoulder, the body leaning away from it, one foot forward', () => {
    const sack = placed('carry', 'sack');
    expect(lowest(sack)).toBeGreaterThan(1.3);
    expect(mean(sack, 0)).toBeLessThan(-0.05);
    const head = placed('carry', 'head'), pelvis = placed('carry', 'pelvis');
    expect(mean(head, 0) - mean(pelvis, 0)).toBeGreaterThan(0.03);
    const l = placed('carry', 'boot-l'), r = placed('carry', 'boot-r');
    expect(Math.abs(mean(l, 2) - mean(r, 2))).toBeGreaterThan(0.15);
    // The right hand holds the sack.
    const hand = placed('carry', 'forearm-r');
    const sx = [Math.min(...sack.map((p) => p[0])), Math.max(...sack.map((p) => p[0]))];
    const sy = [lowest(sack), highest(sack)];
    const near = hand.filter((p) => p[0] > sx[0] - 0.08 && p[0] < sx[1] + 0.08 && p[1] > sy[0] - 0.12 && p[1] < sy[1]);
    expect(near.length).toBeGreaterThan(5);
  });
});

describe('the costume layout', () => {
  const asset = mannequinPaintAsset();
  const S = COSTUME_SIZE;
  const { labels, overlaps } = islandLabels(asset);

  it('is a 1024 px sewing pattern of named islands, every part covered, none overlapping', () => {
    expect(S).toBe(1024);
    expect(overlaps).toBe(0);
    const area = asset.islands.map(() => 0);
    for (const l of labels) if (l >= 0) area[l]++;
    asset.islands.forEach((isl, k) => expect(area[k], isl.name).toBeGreaterThan(2000));
    expect(new Set(asset.islands.map((i) => i.part))).toEqual(new Set(SEGMENTS));
    expect(new Set(asset.islands.map((i) => i.name)).size).toBe(asset.islands.length);
    for (const name of ['face', 'cap', 'shirt-front', 'shirt-back', 'apron', 'sleeve-l', 'hand-r', 'boot-l-out', 'sack-front']) expect(asset.islands.map((i) => i.name)).toContain(name);
    // A large share of the texture is painted.
    expect(area.reduce((a, b) => a + b, 0) / (S * S)).toBeGreaterThan(0.4);
  });

  it(`keeps every two islands at least ${16} px apart and off the texture's edge`, () => {
    expect(ISLAND_GAP).toBeGreaterThanOrEqual(16);
    const { distance, nearest } = islandDistance(labels, S);
    for (let y = 0; y < S; y++) {
      for (let x = 0; x < S; x++) {
        const i = y * S + x;
        if (labels[i] >= 0 && (x < 4 || y < 4 || x >= S - 4 || y >= S - 4)) throw new Error(`island pixel at the edge ${x},${y}`);
        if (x + 1 < S && nearest[i] !== nearest[i + 1]) expect(distance[i] + distance[i + 1] + 1, `${x},${y}`).toBeGreaterThanOrEqual(16);
        if (y + 1 < S && nearest[i] !== nearest[i + S]) expect(distance[i] + distance[i + S] + 1, `${x},${y}`).toBeGreaterThanOrEqual(16);
      }
    }
  });

  it('keeps texel density within a factor of two across the figure, and never mirrors an island', () => {
    const uvArea = asset.islands.map(() => 0), worldArea = asset.islands.map(() => 0);
    for (const m of asset.meshes) {
      for (let t = 0; t < m.indices.length; t += 3) {
        const [a, b, c] = [m.indices[t], m.indices[t + 1], m.indices[t + 2]];
        const ux = (v: number): number => m.uvs[v * 2] * S, uy = (v: number): number => m.uvs[v * 2 + 1] * S;
        const signed = ((ux(b) - ux(a)) * (uy(c) - uy(a)) - (ux(c) - ux(a)) * (uy(b) - uy(a))) / 2;
        // Wound outward in space, every island's triangles turn the way the outside is seen (v down): negative.
        expect(signed, `${m.name} triangle ${t / 3}`).toBeLessThan(0);
        uvArea[m.islands[t / 3]] -= signed;
        const P = m.positions;
        const e1 = [P[b * 3] - P[a * 3], P[b * 3 + 1] - P[a * 3 + 1], P[b * 3 + 2] - P[a * 3 + 2]];
        const e2 = [P[c * 3] - P[a * 3], P[c * 3 + 1] - P[a * 3 + 1], P[c * 3 + 2] - P[a * 3 + 2]];
        worldArea[m.islands[t / 3]] += Math.hypot(e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]) / 2;
      }
    }
    const density = uvArea.map((a, k) => Math.sqrt(a / worldArea[k]));
    expect(Math.max(...density) / Math.min(...density)).toBeLessThanOrEqual(2);
    expect(Math.min(...density)).toBeGreaterThan(300);
  });
});
