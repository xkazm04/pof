/**
 * The river surface (phase 3, Task 5 rulings 2 to 4; plan P8, ledger R19): per-cell meshes at the waterline cut at the
 * cell borders and watertight across them (in the source and after PMS1 quantisation), the depth in the vertex
 * colour's alpha from the drawn terrain, the root fallback 3 cm below covering the whole river, the stable entity ids,
 * and the material's code-made textures (a flat colour, a seamless wave normal map).
 */
import { WATER_DEPTH_RANGE_METRES } from '@pof-std/contracts';
import { encodePms1 } from '@pof-std/engine-cook';
import { cellBounds, cellEntityId, decodePms1, ENTITIES_PER_CELL, groundHeightAt, reservedEntityBase } from '@pof-std/engine-world';
import { describe, expect, it } from 'vitest';
import { ROOT_TERRAIN_OFFSET, SHARD_TERRAIN_OFFSET } from '../src/cookShard.ts';
import { rockGround } from '../src/grounding.ts';
import { ABUTMENT_OFFSET, BRIDGE_SPAN_COUNT, BRIDGE_SPAN_OFFSET } from '../src/layout.ts';
import { CELL_COARSE_STRIDE, type Recipe } from '../src/recipe.ts';
import { MAX_PROPS, PROP_OFFSET } from '../src/townPlan.ts';
import {
  OPEN_BLOCK, SHORE_MARGIN, WATER_FALLBACK_DROP, WATER_FALLBACK_OFFSET, WATER_LOCAL, preparedWater, waterCellMesh, waterEntity, waterFallbackMesh,
  waterImages, waveNormalImage, type WaterMesh,
} from '../src/water.ts';
import { createWorldFn } from '../src/worldFn.ts';
import { KM } from './testRecipes.ts';

const R: Recipe = { ...KM, water: { cellStep: 0.5, fallbackStep: 8, bankReach: 1, tileMetres: 8 } };
const fn = createWorldFn(R);
const ground = rockGround(fn, R);
const g = R.grid;
const L = g.cellsX * g.cellSize;
const W = fn.river.waterHalfWidth;

const cells = new Map<string, WaterMesh>();
for (let z = 0; z < g.cellsZ; z++) {
  for (let x = 0; x < g.cellsX; x++) {
    const m = waterCellMesh(R, fn, ground, x, z);
    if (m !== undefined) cells.set(`${x},${z}`, m);
  }
}
const fallback = waterFallbackMesh(R, fn)!;

/** World x, z of vertex v. */
const world = (m: WaterMesh, v: number): [number, number] => [m.t[0] + m.positions[v * 3], m.t[2] + m.positions[v * 3 + 2]];

/** Whether (x, z) lies in one of the mesh's triangles (xz projection). */
function covers(m: WaterMesh, x: number, z: number): boolean {
  for (let i = 0; i < m.indices.length; i += 3) {
    const [a, b, c] = [world(m, m.indices[i]), world(m, m.indices[i + 1]), world(m, m.indices[i + 2])];
    const d1 = (x - b[0]) * (a[1] - b[1]) - (a[0] - b[0]) * (z - b[1]);
    const d2 = (x - c[0]) * (b[1] - c[1]) - (b[0] - c[0]) * (z - c[1]);
    const d3 = (x - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (z - a[1]);
    const neg = d1 < -1e-9 || d2 < -1e-9 || d3 < -1e-9;
    const pos = d1 > 1e-9 || d2 > 1e-9 || d3 > 1e-9;
    if (!(neg && pos)) return true;
  }
  return false;
}

/** The mesh's edges that lie on the line x = v (axis 0) or z = v (axis 2), as world-coordinate keys. */
function borderEdges(m: WaterMesh, axis: 0 | 2, v: number): Set<string> {
  const out = new Set<string>();
  const on = (k: number): boolean => m.t[axis] + m.positions[k * 3 + axis] === v;
  for (let i = 0; i < m.indices.length; i += 3) {
    for (let e = 0; e < 3; e++) {
      const p = m.indices[i + e], q = m.indices[i + ((e + 1) % 3)];
      if (!on(p) || !on(q)) continue;
      const [a, b] = [world(m, p), world(m, q)].sort((u, w) => u[0] - w[0] || u[1] - w[1]);
      out.add(`${a[0]},${a[1]};${b[0]},${b[1]}`);
    }
  }
  return out;
}

describe('the river surface of a cell', () => {
  it('exists in the cells the river crosses, at the waterline, with one entity id per cell outside the rocks\' range', () => {
    expect(cells.size).toBeGreaterThan(30);
    for (const [key, m] of cells) {
      const [x, z] = key.split(',').map(Number);
      const b = cellBounds(g, x, z);
      expect(m.t).toEqual([b.minX, fn.waterline, b.minZ]);
      for (let v = 0; v < m.positions.length / 3; v++) {
        expect(m.positions[v * 3 + 1]).toBe(0);
        expect(m.positions[v * 3]).toBeGreaterThanOrEqual(0);
        expect(m.positions[v * 3]).toBeLessThanOrEqual(g.cellSize);
      }
      expect(waterEntity(g, x, z)).toBe(cellEntityId(g, x, z, WATER_LOCAL));
    }
    // Rocks take locals 1..64; the terrain 0; the water the last local of the cell.
    expect(WATER_LOCAL).toBe(ENTITIES_PER_CELL - 1);
    expect(WATER_LOCAL).toBeGreaterThan(64);
  });

  it('is watertight across every border between two water cells: equal vertices, equal edges except in the bank', () => {
    let shared = 0;
    for (const [key, a] of cells) {
      const [x, z] = key.split(',').map(Number);
      for (const [nx, nz, axis] of [[x + 1, z, 0], [x, z + 1, 2]] as const) {
        const b = cells.get(`${nx},${nz}`);
        if (b === undefined) continue;
        const v = axis === 0 ? cellBounds(g, nx, nz).minX : cellBounds(g, nx, nz).minZ;
        const ea = borderEdges(a, axis, v);
        const eb = borderEdges(b, axis, v);
        shared += [...ea].filter((e) => eb.has(e)).length;
        for (const e of [...ea, ...eb]) {
          if (ea.has(e) && eb.has(e)) continue;
          // An edge only one side has must be the shore, in the bank: its middle is outside the water.
          const [p, q] = e.split(';').map((s) => s.split(',').map(Number));
          expect(Math.abs(fn.river.across((p[0] + q[0]) / 2, (p[1] + q[1]) / 2)), `${key} -> ${nx},${nz}: ${e}`).toBeGreaterThan(W);
        }
        // Every vertex on the border: same world position, depth and uv phase in both meshes.
        const at = (m: WaterMesh): Map<string, [number, number]> => {
          const out = new Map<string, [number, number]>();
          for (let k = 0; k < m.positions.length / 3; k++) {
            if (m.t[axis] + m.positions[k * 3 + axis] !== v) continue;
            const w = world(m, k);
            out.set(`${w[0]},${w[1]}`, [m.depth[k], m.uvs[k * 2 + (axis === 0 ? 1 : 0)]]);
          }
          return out;
        };
        const va = at(a), vb = at(b);
        for (const [k, d] of va) if (vb.has(k)) expect(vb.get(k), k).toEqual(d);
      }
    }
    expect(shared).toBeGreaterThan(100);
  });

  it('stays watertight after PMS1 quantisation: every cell mesh spans its cell, so border vertices decode bit for bit', async () => {
    const keys = [...cells.keys()].filter((k) => { const [x, z] = k.split(',').map(Number); return cells.has(`${x + 1},${z}`); }).slice(0, 4);
    expect(keys.length).toBeGreaterThan(0);
    for (const key of keys) {
      const [x, z] = key.split(',').map(Number);
      const decoded = await Promise.all([cells.get(key)!, cells.get(`${x + 1},${z}`)!].map(async (m) => {
        const p = preparedWater(`water-${key}`, m, R.water!.tileMetres);
        expect([p.min, p.max]).toEqual([[0, 0, 0], [g.cellSize, 0, g.cellSize]]);
        const r = await decodePms1((await encodePms1(p)).bytes);
        if (!r.ok) throw new Error(r.detail);
        const h = r.value.header;
        const dv = new DataView(r.value.vertices.buffer, r.value.vertices.byteOffset, r.value.vertices.byteLength);
        const out = new Map<string, number[]>();
        for (let v = 0; v < h.vertexCount; v++) {
          const q = [0, 1, 2].map((a) => dv.getUint16(v * h.vertexStride + a * 2, true));
          const pos = q.map((n, a) => Math.fround(m.t[a] + Math.fround(h.positionOffset[a] + Math.fround((n / 65535) * h.positionScale[a]))));
          out.set(`${m.t[0] + p.positions[v * 3]},${m.t[2] + p.positions[v * 3 + 2]}`, pos);
        }
        return { out, minX: cellBounds(g, x + 1, z).minX };
      }));
      let n = 0;
      for (const [k, pos] of decoded[0].out) {
        if (Number(k.split(',')[0]) !== decoded[0].minX) continue;
        const other = decoded[1].out.get(k);
        if (other === undefined) continue;
        expect(other, k).toEqual(pos);
        n++;
      }
      expect(n).toBeGreaterThan(0);
    }
  });

  it("carries each vertex's depth in colour alpha: waterline minus the drawn terrain there, over the shared range", () => {
    for (const m of cells.values()) {
      for (let v = 0; v < m.positions.length / 3; v++) {
        const [x, z] = world(m, v);
        const want = Math.round(Math.min(1, Math.max(0, (fn.waterline - ground.drawnHeight(x, z)) / WATER_DEPTH_RANGE_METRES)) * 255);
        expect(m.depth[v], `${x}, ${z}`).toBe(want);
      }
    }
    // Over the deep middle it saturates, in the bank it is 0.
    const all = [...cells.values()].flatMap((m) => [...m.depth]);
    expect(all).toContain(255);
    expect(all).toContain(0);
  });

  it('covers the water from bank to bank, reaching at least bankReach into each bank, tessellated at about cellStep', () => {
    let wet = 0;
    for (const [key, m] of [...cells].slice(0, 12)) {
      const [x, z] = key.split(',').map(Number);
      const b = cellBounds(g, x, z);
      for (let pz = b.minZ + 0.13; pz < b.maxZ; pz += 0.5) {
        for (let px = b.minX + 0.29; px < b.maxX; px += 0.5) {
          if (Math.abs(fn.river.across(px, pz)) >= W + R.water!.bankReach) continue;
          if (fn.height(px, pz) < fn.waterline) wet++;
          expect(covers(m, px, pz), `${px}, ${pz}`).toBe(true);
        }
      }
      const step = g.cellSize / Math.round(g.cellSize / R.water!.cellStep);
      expect(Math.abs(step - R.water!.cellStep)).toBeLessThan(0.1);
    }
    expect(wet).toBeGreaterThan(500);
  });

  it('ends under the bank: every outline edge lies on drawn terrain at least SHORE_MARGIN above the waterline (R48)', () => {
    // The outline of the whole river: edges only one triangle of all the cell meshes has (an edge on a border between
    // two water cells is in both meshes, so it is not counted once), minus the grid's own edge.
    const count = new Map<string, [number, number, number, number, number]>();
    for (const m of cells.values()) {
      for (let k = 0; k < m.indices.length; k += 3) {
        for (let e = 0; e < 3; e++) {
          const [p, q] = [world(m, m.indices[k + e]), world(m, m.indices[k + ((e + 1) % 3)])].sort((u, w) => u[0] - w[0] || u[1] - w[1]);
          const key = `${p[0]},${p[1]};${q[0]},${q[1]}`;
          const c = count.get(key);
          count.set(key, c === undefined ? [p[0], p[1], q[0], q[1], 1] : [p[0], p[1], q[0], q[1], c[4] + 1]);
        }
      }
    }
    // The coarse layer's terrain: the cell heightfield at stride 4, engine-world's canonical triangles on a 2 m patch of
    // the quantised nodes (read back from the detail terrain at the nodes, where it is the node's own value).
    const s = CELL_COARSE_STRIDE * R.heightSpacing;
    const q = (h: number): number => Math.round(((h - g.heightMin) * 65535) / (g.heightMax - g.heightMin));
    const coarse = (x: number, z: number): number => {
      const i = Math.floor((x - g.originX) / s), j = Math.floor((z - g.originZ) / s);
      const at = (a: number, b: number): number => q(ground.drawnHeight(g.originX + (i + a) * s, g.originZ + (j + b) * s));
      const patch = { samples: 2, spacing: s, heightMin: g.heightMin, heightMax: g.heightMax, heights: new Uint16Array([at(0, 0), at(1, 0), at(0, 1), at(1, 1)]) };
      return groundHeightAt(patch, x - (g.originX + i * s), z - (g.originZ + j * s));
    };
    const edgeOfGrid = (v: number): boolean => v === g.originX || v === g.originX + L;
    let edges = 0, detail = Infinity, far = Infinity;
    for (const [ax, az, bx, bz, n] of count.values()) {
      if (n !== 1 || (ax === bx && edgeOfGrid(ax)) || (az === bz && edgeOfGrid(az))) continue;
      edges++;
      for (let k = 0; k <= 16; k++) {
        const x = ax + ((bx - ax) * k) / 16, z = az + ((bz - az) * k) / 16;
        detail = Math.min(detail, ground.drawnHeight(x, z) - fn.waterline);
        far = Math.min(far, coarse(x, z) - fn.waterline);
      }
    }
    expect(edges).toBeGreaterThan(1000);
    expect(SHORE_MARGIN).toBe(0.05);
    expect(detail).toBeGreaterThanOrEqual(SHORE_MARGIN - 1e-9);
    expect(far).toBeGreaterThanOrEqual(SHORE_MARGIN - 1e-9);
  });

  it('is 0.5 m near the banks and OPEN_BLOCK squares in the deep open water, without a T-junction', () => {
    const step = g.cellSize / Math.round(g.cellSize / R.water!.cellStep);
    expect(step).toBe(0.5);
    expect(OPEN_BLOCK).toBe(4);
    let open = 0, fine = 0;
    for (const [key, m] of cells) {
      const [x, z] = key.split(',').map(Number);
      // The vertices of this mesh and of its four neighbours' (border vertices must match across cells too).
      const used = new Set<string>();
      for (const [nx, nz] of [[x, z], [x - 1, z], [x + 1, z], [x, z - 1], [x, z + 1]]) {
        const o = cells.get(`${nx},${nz}`);
        if (o === undefined) continue;
        for (let k = 0; k < o.indices.length; k++) {
          const w = world(o, o.indices[k]);
          used.add(`${w[0]},${w[1]}`);
        }
      }
      for (let k = 0; k < m.indices.length; k += 3) {
        const v = [0, 1, 2].map((e) => world(m, m.indices[k + e]));
        // Every triangle faces up (its xz winding as the terrain's).
        const cross = (v[1][1] - v[0][1]) * (v[2][0] - v[0][0]) - (v[1][0] - v[0][0]) * (v[2][1] - v[0][1]);
        expect(cross, `${key} triangle ${k / 3}`).toBeGreaterThan(0);
        let longest = 0;
        for (let e = 0; e < 3; e++) {
          const [p, q] = [v[e], v[(e + 1) % 3]];
          const len = Math.hypot(q[0] - p[0], q[1] - p[1]);
          longest = Math.max(longest, len);
          // No lattice point strictly inside an edge is a vertex of this mesh or a neighbour's.
          const steps = Math.round(Math.max(Math.abs(q[0] - p[0]), Math.abs(q[1] - p[1])) / step);
          for (let s = 1; s < steps; s++) {
            const t = `${p[0] + ((q[0] - p[0]) * s) / steps},${p[1] + ((q[1] - p[1]) * s) / steps}`;
            expect(used.has(t), `${key}: T-junction at ${t}`).toBe(false);
          }
        }
        if (longest > 1) {
          open++;
          // An open block lies where the depth saturates, so the coarse triangles carry exactly what the fine ones would.
          for (let e = 0; e < 3; e++) expect(m.depth[m.indices[k + e]]).toBe(255);
        } else fine++;
      }
    }
    expect(open).toBeGreaterThan(1000);
    expect(fine).toBeGreaterThan(open);
  });
});

describe('the root fallback', () => {
  it('is one mesh 3 cm below the waterline in the grid frame with the reserved entity id', () => {
    expect(fallback.t).toEqual([g.originX, fn.waterline - WATER_FALLBACK_DROP, g.originZ]);
    expect(WATER_FALLBACK_DROP).toBe(0.03);
    const base = reservedEntityBase(g);
    const id = base + WATER_FALLBACK_OFFSET;
    const taken = (e: number): boolean =>
      e - base < 64 * 64 // buildings, their interiors and room shells
      || (e >= base + ABUTMENT_OFFSET && e < base + BRIDGE_SPAN_OFFSET + BRIDGE_SPAN_COUNT)
      || (e >= base + PROP_OFFSET && e < base + PROP_OFFSET + MAX_PROPS)
      || (e >= base + SHARD_TERRAIN_OFFSET && e <= base + ROOT_TERRAIN_OFFSET);
    expect(taken(id)).toBe(false);
    const p = preparedWater('water-fallback', fallback, R.water!.tileMetres);
    expect([p.min, p.max]).toEqual([[0, 0, 0], [L, 0, L]]);
  });

  it('covers the whole river: every point below the waterline on a 2 m grid lies in one of its triangles', () => {
    let wet = 0;
    for (let z = g.originZ + 0.7; z < g.originZ + L; z += 2) {
      for (let x = g.originX + 0.3; x < g.originX + L; x += 2) {
        if (Math.abs(fn.river.across(x, z)) > W + 1) continue;
        if (!(fn.height(x, z) < fn.waterline)) continue;
        wet++;
        expect(covers(fallback, x, z), `${x}, ${z}`).toBe(true);
      }
    }
    expect(wet).toBeGreaterThan(5000);
    // Tessellated at about 8 m: far fewer triangles than the cells together.
    const cellTris = [...cells.values()].reduce((s, m) => s + m.indices.length / 3, 0);
    expect(fallback.indices.length / 3).toBeLessThan(cellTris / 10);
  });

  it('carries the depth from the world height', () => {
    for (let v = 0; v < fallback.positions.length / 3; v++) {
      const [x, z] = world(fallback, v);
      const want = Math.round(Math.min(1, Math.max(0, (fn.waterline - fn.height(x, z)) / WATER_DEPTH_RANGE_METRES)) * 255);
      expect(fallback.depth[v]).toBe(want);
    }
  });
});

describe('the water material images', () => {
  it('is a small flat base colour and a 256 x 256 wave normal map', () => {
    const { baseColor, normal } = waterImages();
    expect(baseColor.width).toBeLessThanOrEqual(16);
    for (let i = 4; i < baseColor.rgba.length; i += 4) expect([...baseColor.rgba.subarray(i, i + 4)]).toEqual([...baseColor.rgba.subarray(0, 4)]);
    expect([normal.width, normal.height]).toEqual([256, 256]);
    // Mostly up (+z in tangent space, the blue channel), with some waves.
    let minB = 255, spread = 0;
    for (let i = 0; i < normal.rgba.length; i += 4) {
      minB = Math.min(minB, normal.rgba[i + 2]);
      spread = Math.max(spread, Math.abs(normal.rgba[i] - 128));
    }
    expect(minB).toBeGreaterThan(200);
    expect(spread).toBeGreaterThan(8);
  });

  it('is a gentle ripple: decoded, its RMS tilt is about 5.8 degrees and its steepest about 12.7 (WAVE_STRENGTH 0.012, R48)', () => {
    // At 0.06 the map alone was 25.8 degrees RMS and 48.4 at most; the renderer's two samples combined reached 35 RMS,
    // and at a low view half the river reflected the ground (Astra, round 10). The tilt is read back from the bytes.
    const img = waveNormalImage(256);
    let sum = 0, max = 0;
    for (let i = 0; i < img.rgba.length; i += 4) {
      const [x, y, z] = [0, 1, 2].map((c) => img.rgba[i + c] / 127.5 - 1);
      const tilt = (Math.atan2(Math.hypot(x, y), z) * 180) / Math.PI;
      sum += tilt * tilt;
      max = Math.max(max, tilt);
    }
    const rms = Math.sqrt(sum / (img.rgba.length / 4));
    expect(rms).toBeGreaterThan(5.5);
    expect(rms).toBeLessThan(6.1);
    expect(max).toBeGreaterThan(12);
    expect(max).toBeLessThan(13.5);
  });

  it('tiles without a seam: across the wrap the step is no larger than between neighbours inside', () => {
    const img = waveNormalImage(256);
    const at = (x: number, y: number, c: number): number => img.rgba[(y * 256 + x) * 4 + c];
    let inside = 0, seam = 0;
    for (let y = 0; y < 256; y++) {
      for (let c = 0; c < 3; c++) {
        for (let x = 0; x < 255; x++) inside = Math.max(inside, Math.abs(at(x + 1, y, c) - at(x, y, c)), Math.abs(at(y, x + 1, c) - at(y, x, c)));
        seam = Math.max(seam, Math.abs(at(0, y, c) - at(255, y, c)), Math.abs(at(y, 0, c) - at(y, 255, c)));
      }
    }
    expect(inside).toBeGreaterThan(0);
    expect(seam).toBeLessThanOrEqual(inside);
  });
});
