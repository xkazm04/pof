import { PMS1_FLAGS } from '@pof-std/engine-world';
import { describe, expect, it } from 'vitest';
import { createGateLog, orderForGpu, prepareMesh, type MeshRecipe, type PreparedMesh, type SourceMesh, type SourcePrimitive } from '../src/index.ts';

const RECIPE: MeshRecipe = { lodErrorsMetres: [0], maxEdgeMetres: 500, wantTangents: false, keepColor: true };
const recipe = (r: Partial<MeshRecipe>): MeshRecipe => ({ ...RECIPE, ...r });

/** A 1 m quad in the XZ plane facing +Y, scaled by `size`, offset along X by `x`. */
function quad(slot: string, opts: { size?: number; x?: number; normals?: boolean; uvs?: number[]; colors?: number[] } = {}): SourcePrimitive {
  const s = opts.size ?? 1;
  const x = opts.x ?? 0;
  const p: SourcePrimitive = {
    slot,
    positions: new Float32Array([x, 0, 0, x, 0, s, x + s, 0, s, x + s, 0, 0]),
    indices: new Uint32Array([0, 1, 2, 0, 2, 3]),
  };
  if (opts.normals !== false) p.normals = new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0]);
  if (opts.uvs) p.uvs = new Float32Array(opts.uvs);
  if (opts.colors) p.colors = new Float32Array(opts.colors);
  return p;
}

/** A flat (n x n)-quad grid of 1 m cells in the XZ plane, facing +Y. */
function grid(slot: string, n: number, x0 = 0): SourcePrimitive {
  const side = n + 1;
  const positions = new Float32Array(side * side * 3);
  const normals = new Float32Array(side * side * 3);
  for (let j = 0; j < side; j++)
    for (let i = 0; i < side; i++) {
      const v = j * side + i;
      positions.set([x0 + i, 0, j], v * 3);
      normals.set([0, 1, 0], v * 3);
    }
  const indices: number[] = [];
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const a = j * side + i, b = a + 1, c = a + side, d = c + 1;
      indices.push(a, c, d, a, d, b);
    }
  return { slot, positions, normals, indices: new Uint32Array(indices) };
}

const mesh = (...primitives: SourcePrimitive[]): SourceMesh => ({ name: 'm', primitives });
const vec = (a: ArrayLike<number>, v: number, n: number): number[] => Array.from({ length: n }, (_, k) => a[v * n + k]);
const dot = (a: number[], b: number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: number[], b: number[]) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** Each triangle as its three positions, rotated to start at the smallest so winding is kept. */
function triangleSet(m: PreparedMesh, lod: number, slot: number): string[] {
  const { indices, ranges } = m.lods[lod];
  const r = ranges[slot];
  const out: string[] = [];
  for (let i = r.first; i < r.first + r.count; i += 3) {
    const keys = [0, 1, 2].map((k) => vec(m.positions, indices[i + k], 3).join(','));
    const start = keys.indexOf([...keys].sort()[0]);
    out.push([0, 1, 2].map((k) => keys[(start + k) % 3]).join('|'));
  }
  return out.sort();
}

function expectRangesCover(m: PreparedMesh): void {
  for (const lod of m.lods) {
    expect(lod.ranges.length).toBe(m.slots.length);
    let next = 0;
    for (const r of lod.ranges) {
      expect(r.first).toBe(next);
      expect(r.count % 3).toBe(0);
      next += r.count;
    }
    expect(next).toBe(lod.indices.length);
  }
}

describe('prepareMesh gates', () => {
  it('drops a degenerate triangle and reports the repair', async () => {
    const q = quad('a');
    q.indices = new Uint32Array([0, 1, 2, 0, 2, 3, 0, 0, 1]);
    const log = createGateLog();
    const m = await prepareMesh(mesh(q), RECIPE, log);
    expect(m?.lods[0].indices.length).toBe(6);
    const f = log.all().find((x) => x.state === 'repair' && x.gate === 'degenerate');
    expect(f?.detail).toContain('1');
  });

  it('drops a zero-area triangle and an unreferenced vertex', async () => {
    const q = quad('a');
    q.positions = new Float32Array([...q.positions, 0.5, 0, 0, 9, 9, 9]); // 4 on edge 0-3, 5 unused
    q.normals = new Float32Array([...q.normals!, 0, 1, 0, 0, 1, 0]);
    q.indices = new Uint32Array([0, 1, 2, 0, 2, 3, 0, 4, 3]);
    const log = createGateLog();
    const m = await prepareMesh(mesh(q), RECIPE, log);
    expect(m?.vertexCount).toBe(4);
    expect(m?.lods[0].indices.length).toBe(6);
    expect(log.all().find((x) => x.gate === 'degenerate')?.detail).toMatch(/1 degenerate triangle.*2 unreferenced/);
  });

  it('computes unit normals for a mesh without them', async () => {
    const log = createGateLog();
    const m = await prepareMesh(mesh(quad('a', { normals: false })), RECIPE, log);
    expect(m?.normals).toBeDefined();
    for (let v = 0; v < m!.vertexCount; v++) {
      const n = vec(m!.normals!, v, 3);
      expect(Math.hypot(...n)).toBeCloseTo(1, 6);
      expect(n[1]).toBeCloseTo(1, 6);
    }
    expect(log.all().some((f) => f.state === 'repair' && f.gate === 'normals')).toBe(true);
    expect(m!.flags & PMS1_FLAGS.normal).toBe(PMS1_FLAGS.normal);
  });

  it('refuses a mesh larger than maxEdgeMetres or smaller than 1 mm, and accepts a flat one', async () => {
    const big = createGateLog();
    expect(await prepareMesh(mesh(quad('a', { size: 1000 })), recipe({ maxEdgeMetres: 500 }), big)).toBeUndefined();
    expect(big.all().some((f) => f.gate === 'scale' && f.state === 'refuse')).toBe(true);
    const tiny = createGateLog();
    expect(await prepareMesh(mesh(quad('a', { size: 0.0005 })), RECIPE, tiny)).toBeUndefined();
    expect(tiny.all().some((f) => f.gate === 'scale' && f.state === 'refuse')).toBe(true);
    const flat = createGateLog();
    expect(await prepareMesh(mesh(quad('a')), RECIPE, flat)).toBeDefined();
    expect(flat.refused()).toBe(false);
  });

  it('refuses a mesh with no triangle left', async () => {
    const q = quad('a');
    q.indices = new Uint32Array([0, 0, 1]);
    const log = createGateLog();
    expect(await prepareMesh(mesh(q), RECIPE, log)).toBeUndefined();
    expect(log.all().some((f) => f.gate === 'empty' && f.state === 'refuse')).toBe(true);
  });

  it('refuses a normal or UV array of the wrong length', async () => {
    const n = quad('a');
    n.normals = new Float32Array(9);
    const ln = createGateLog();
    expect(await prepareMesh(mesh(n), RECIPE, ln)).toBeUndefined();
    expect(ln.all().some((f) => f.gate === 'attribute-length' && f.state === 'refuse')).toBe(true);
    const u = quad('a', { uvs: [0, 0, 1] });
    const lu = createGateLog();
    expect(await prepareMesh(mesh(u), RECIPE, lu)).toBeUndefined();
    expect(lu.all().some((f) => f.gate === 'attribute-length' && f.state === 'refuse')).toBe(true);
  });

  it('refuses a number that is not finite in a used vertex, naming the attribute and the vertex', async () => {
    const full = () => quad('a', { uvs: [0, 0, 0, 1, 1, 1, 1, 0], colors: Array(16).fill(1) });
    for (const [attribute, at, value, vertex] of [['positions', 4, NaN, 1], ['normals', 6, NaN, 2], ['uvs', 7, Infinity, 3], ['colors', 0, -Infinity, 0]] as const) {
      const p = full();
      p[attribute]![at] = value;
      const log = createGateLog();
      expect(await prepareMesh(mesh(quad('ok'), p), RECIPE, log), attribute).toBeUndefined();
      expect(log.all()).toEqual([{ gate: 'attribute-finite', state: 'refuse', subject: 'm', detail: `primitive 1 (a): ${attribute} of vertex ${vertex} is ${value}` }]);
    }
    // A vertex no triangle uses is dropped, whatever it holds.
    const p = quad('a');
    p.positions = new Float32Array([...p.positions, NaN, NaN, NaN]);
    p.normals = new Float32Array([...p.normals!, 0, 1, 0]);
    expect((await prepareMesh(mesh(p), RECIPE, createGateLog()))?.vertexCount).toBe(4);
  });

  it('throws RangeError for a recipe whose LOD errors do not start at 0 or do not increase', async () => {
    await expect(prepareMesh(mesh(quad('a')), recipe({ lodErrorsMetres: [0.1] }), createGateLog())).rejects.toBeInstanceOf(RangeError);
    await expect(prepareMesh(mesh(quad('a')), recipe({ lodErrorsMetres: [0, 0.5, 0.5] }), createGateLog())).rejects.toBeInstanceOf(RangeError);
    await expect(prepareMesh(mesh(quad('a')), recipe({ lodErrorsMetres: [] }), createGateLog())).rejects.toBeInstanceOf(RangeError);
  });
});

describe('prepareMesh merge', () => {
  it('keeps one range per slot, in slot order, covering every LOD exactly', async () => {
    const m = await prepareMesh(mesh(grid('wall', 8), grid('roof', 8, 10)), recipe({ lodErrorsMetres: [0, 0.05, 0.5] }), createGateLog());
    expect(m?.slots).toEqual(['wall', 'roof']);
    expectRangesCover(m!);
    for (const lod of m!.lods) for (const r of lod.ranges) expect(r.count).toBeGreaterThan(0);
    for (let s = 0; s < 2; s++) {
      for (let l = 0; l < m!.lods.length; l++) {
        const xs = triangleSet(m!, l, s).flatMap((t) => t.split('|').map((p) => Number(p.split(',')[0])));
        expect(xs.every((x) => (s === 0 ? x <= 8 : x >= 10))).toBe(true);
      }
    }
  });

  it('merges primitives of the same slot into one range', async () => {
    const m = await prepareMesh(mesh(quad('a'), quad('b', { x: 2 }), quad('a', { x: 4 })), RECIPE, createGateLog());
    expect(m?.slots).toEqual(['a', 'b']);
    expect(m?.lods[0].ranges).toEqual([{ first: 0, count: 12 }, { first: 12, count: 6 }]);
    expect(m?.vertexCount).toBe(12);
  });

  it('fills missing UVs with 0 and warns, fills missing colours with white, converts colours to u8', async () => {
    const log = createGateLog();
    const colors = [1, 128 / 255, 0, 1, 1, 128 / 255, 0, 1, 1, 128 / 255, 0, 1, 1, 128 / 255, 0, 1];
    const m = await prepareMesh(mesh(quad('a', { uvs: [0, 0, 0, 1, 1, 1, 1, 0], colors }), quad('b', { x: 2 })), RECIPE, log);
    expect(log.all().some((f) => f.gate === 'uv-partial' && f.state === 'warn')).toBe(true);
    expect(m!.flags & (PMS1_FLAGS.uv0 | PMS1_FLAGS.color0)).toBe(PMS1_FLAGS.uv0 | PMS1_FLAGS.color0);
    const byX = (x: number) => [...Array(m!.vertexCount).keys()].filter((v) => (x === 0 ? m!.positions[v * 3] <= 1 : m!.positions[v * 3] >= 2));
    for (const v of byX(0)) expect(vec(m!.colors!, v, 4)).toEqual([255, 128, 0, 255]);
    for (const v of byX(2)) {
      expect(vec(m!.colors!, v, 4)).toEqual([255, 255, 255, 255]);
      expect(vec(m!.uvs!, v, 2)).toEqual([0, 0]);
    }
  });

  it('drops colours when keepColor is false', async () => {
    const m = await prepareMesh(mesh(quad('a', { colors: new Array(16).fill(0.5) })), recipe({ keepColor: false }), createGateLog());
    expect(m?.colors).toBeUndefined();
    expect(m!.flags & PMS1_FLAGS.color0).toBe(0);
  });
});

describe('prepareMesh LODs', () => {
  it('simplifies a 64 x 64 grid and keeps every border vertex', async () => {
    const m = await prepareMesh(mesh(grid('a', 64)), recipe({ lodErrorsMetres: [0, 0.5] }), createGateLog());
    expect(m?.lods.length).toBe(2);
    expect(m!.lods[1].indices.length).toBeLessThan(m!.lods[0].indices.length);
    expect(m!.lods.map((l) => l.errorMetres)).toEqual([0, 0.5]);
    const inLod1 = new Set(m!.lods[1].indices);
    const border = (v: number) => { const x = m!.positions[v * 3], z = m!.positions[v * 3 + 2]; return x === 0 || x === 64 || z === 0 || z === 64; };
    const borderVerts = [...new Set(m!.lods[0].indices)].filter(border);
    expect(borderVerts.length).toBe(256);
    for (const v of borderVerts) expect(inLod1.has(v)).toBe(true);
  });

  it('ends the chain with a warn when a LOD does not reduce by 10 %', async () => {
    const log = createGateLog();
    const m = await prepareMesh(mesh(quad('a')), recipe({ lodErrorsMetres: [0, 0.01, 0.5] }), log);
    expect(m?.lods.length).toBe(1);
    expect(log.all().some((f) => f.gate === 'lod-chain' && f.state === 'warn')).toBe(true);
  });
});

describe('prepareMesh tangents', () => {
  const UV = [0, 0, 0, 1, 1, 1, 1, 0]; // u along +X, v along +Z
  const MIRRORED = [0, 1, 0, 0, 1, 0, 1, 1]; // v mirrored: v along -Z

  async function tangentsOf(uvs: number[]) {
    const m = await prepareMesh(mesh(quad('a', { uvs })), recipe({ wantTangents: true }), createGateLog());
    expect(m!.flags & PMS1_FLAGS.tangent).toBe(PMS1_FLAGS.tangent);
    return m!;
  }

  it('gives a unit tangent perpendicular to the normal with the UV handedness', async () => {
    for (const [uvs, dPdv] of [[UV, [0, 0, 1]], [MIRRORED, [0, 0, -1]]] as const) {
      const m = await tangentsOf([...uvs]);
      for (let v = 0; v < m.vertexCount; v++) {
        const t = vec(m.tangents!, v, 4);
        const n = vec(m.normals!, v, 3);
        const txyz = t.slice(0, 3);
        expect(Math.abs(Math.hypot(...txyz) - 1)).toBeLessThan(1e-3);
        expect(Math.abs(dot(txyz, n))).toBeLessThan(1e-3);
        expect(dot(txyz, [1, 0, 0])).toBeGreaterThan(0);
        expect(t[3] * dot(cross(n, txyz), [...dPdv])).toBeGreaterThan(0);
      }
    }
  });

  it('flips only tangent.w when V is mirrored', async () => {
    const a = await tangentsOf(UV);
    const b = await tangentsOf(MIRRORED);
    expect(b.positions).toEqual(a.positions);
    expect(b.normals).toEqual(a.normals);
    expect(b.lods).toEqual(a.lods);
    for (let v = 0; v < a.vertexCount; v++) {
      expect(vec(b.tangents!, v, 4).slice(0, 3)).toEqual(vec(a.tangents!, v, 4).slice(0, 3));
      expect(b.tangents![v * 4 + 3]).toBe(-a.tangents![v * 4 + 3]);
    }
  });

  it('gives a perpendicular unit tangent and handedness 1 where the UV triangle is degenerate', async () => {
    const m = await tangentsOf([0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5]);
    for (let v = 0; v < m.vertexCount; v++) {
      const t = vec(m.tangents!, v, 4);
      expect(Math.abs(Math.hypot(t[0], t[1], t[2]) - 1)).toBeLessThan(1e-3);
      expect(Math.abs(dot(t.slice(0, 3), vec(m.normals!, v, 3)))).toBeLessThan(1e-3);
      expect(t[3]).toBe(1);
    }
  });

  it('warns tangent-skipped without UVs and sets no tangent flag', async () => {
    const log = createGateLog();
    const m = await prepareMesh(mesh(quad('a')), recipe({ wantTangents: true }), log);
    expect(m?.tangents).toBeUndefined();
    expect(m!.flags & PMS1_FLAGS.tangent).toBe(0);
    expect(log.all().some((f) => f.gate === 'tangent-skipped' && f.state === 'warn')).toBe(true);
  });
});

describe('reordering', () => {
  /** Two slots of a grid, triangles shuffled, with a coarser second LOD, before any reordering. */
  function unordered(): PreparedMesh {
    const g = grid('x', 12);
    const n = g.positions.length / 3;
    const tris: number[][] = [];
    for (let i = 0; i < g.indices.length; i += 3) tris.push([g.indices[i], g.indices[i + 1], g.indices[i + 2]]);
    let seed = 7;
    const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
    for (let i = tris.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [tris[i], tris[j]] = [tris[j], tris[i]]; }
    const half = Math.floor(tris.length / 2);
    const lod0 = tris.flat();
    const lod1 = [...tris.slice(0, half).filter((_, i) => i % 3 === 0), ...tris.slice(half).filter((_, i) => i % 2 === 0)];
    const lod1Split = tris.slice(0, half).filter((_, i) => i % 3 === 0).length * 3;
    return {
      name: 'u', slots: ['a', 'b'], flags: PMS1_FLAGS.normal, vertexCount: n, positions: g.positions, normals: g.normals,
      lods: [
        { errorMetres: 0, indices: new Uint32Array(lod0), ranges: [{ first: 0, count: half * 3 }, { first: half * 3, count: lod0.length - half * 3 }] },
        { errorMetres: 1, indices: new Uint32Array(lod1.flat()), ranges: [{ first: 0, count: lod1Split }, { first: lod1Split, count: lod1.length * 3 - lod1Split }] },
      ],
      min: [0, 0, 0], max: [12, 0, 12],
    };
  }

  it('never moves a triangle out of its slot range, and keeps indices below vertexCount', async () => {
    const before = unordered();
    const after = await orderForGpu(before);
    expect(after.lods.map((l) => l.ranges)).toEqual(before.lods.map((l) => l.ranges));
    for (let l = 0; l < 2; l++) {
      for (let s = 0; s < 2; s++) expect(triangleSet(after, l, s)).toEqual(triangleSet(before, l, s));
      for (const i of after.lods[l].indices) expect(i).toBeLessThan(after.vertexCount);
    }
    // fetch order: LOD 0 first uses vertices 0, 1, 2, ... in order
    let next = 0;
    for (const i of after.lods[0].indices) { if (i === next) next++; else expect(i).toBeLessThan(next); }
    expect(next).toBe(after.vertexCount);
    // attributes follow their vertex
    for (let v = 0; v < after.vertexCount; v++) expect(vec(after.normals!, v, 3)).toEqual([0, 1, 0]);
  });

  it('keeps the triangles of every slot of every LOD through prepareMesh', async () => {
    const src = mesh(grid('wall', 10), grid('roof', 10, 12));
    const m = await prepareMesh(src, recipe({ lodErrorsMetres: [0, 0.5] }), createGateLog());
    expect(m!.lods.length).toBe(2);
    for (let s = 0; s < 2; s++) {
      const p = src.primitives[s];
      const expected: PreparedMesh = { name: '', slots: ['x'], flags: 0, vertexCount: p.positions.length / 3, positions: p.positions,
        lods: [{ errorMetres: 0, indices: p.indices, ranges: [{ first: 0, count: p.indices.length }] }], min: [0, 0, 0], max: [0, 0, 0] };
      expect(triangleSet(m!, 0, s)).toEqual(triangleSet(expected, 0, 0));
    }
    for (const lod of m!.lods) for (const i of lod.indices) expect(i).toBeLessThan(m!.vertexCount);
  });

  it('is deterministic', async () => {
    const run = () => prepareMesh(mesh(grid('wall', 16), grid('roof', 16, 20)), recipe({ lodErrorsMetres: [0, 0.5], wantTangents: false }), createGateLog());
    expect(await run()).toEqual(await run());
  });
});
