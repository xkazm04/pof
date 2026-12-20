import { describe, expect, it } from 'vitest';
import { buildTerrainMesh, cellBounds, encodePhf1, heightfieldTriangles, TERRAIN_STRIDE, type Heightfield } from '../src/index.ts';
import { heightfieldOf, shard, world } from './fixtureWorld.ts';

function field(samples: number, spacing = 1): Heightfield {
  const heights = new Uint16Array(samples * samples).map((_, i) => (i * 7919) % 65536);
  const h = { samples, spacing, heightMin: -10, heightMax: 30, heights };
  encodePhf1(h); // the field is representable
  return h;
}

const vx = (m: { vertices: Float32Array }, v: number): number[] => [m.vertices[v * 5], m.vertices[v * 5 + 1], m.vertices[v * 5 + 2]];

describe('buildTerrainMesh', () => {
  it('has a 20-byte vertex', () => expect(TERRAIN_STRIDE).toBe(20));

  it('matches heightfieldTriangles with no skirt and one part', () => {
    const h = field(65);
    const m = buildTerrainMesh(h, { stride: 1, skirtMetres: 0 });
    expect(m.vertices.length / 5).toBe(4225);
    expect([...m.indices]).toEqual([...heightfieldTriangles(65, 1)]);
    expect([...m.parts]).toEqual([0, 24576]);
    expect(m.skirtTriangles).toBe(0);
    expect(m.surfaceTriangles).toBe(8192);
    expect([...m.vertices.subarray(5 * 66, 5 * 66 + 5)]).toEqual([1, Math.fround(-10 + (40 * h.heights[66]) / 65535), 1, 1 / 64, 1 / 64].map(Math.fround));
  });

  it('adds an outward 4 m skirt', () => {
    const h = field(65);
    const m = buildTerrainMesh(h, { stride: 4, skirtMetres: 4 });
    expect(m.surfaceTriangles).toBe(512);
    expect(m.skirtTriangles).toBe(128);
    // Part 0 is every index (what the colour and id passes draw); part 1 the surface alone (no skirt casts a shadow).
    expect([...m.parts]).toEqual([0, 640 * 3, 0, 512 * 3]);
    const grid = 17 * 17;
    const surface = new Set<string>();
    for (let v = 0; v < grid; v++) surface.add(vx(m, v).join());
    let walls = 0;
    for (let t = m.surfaceTriangles; t < m.surfaceTriangles + m.skirtTriangles; t++) {
      const [a, b, c] = [0, 1, 2].map((k) => m.indices[t * 3 + k]);
      const p = [a, b, c].map((i) => vx(m, i));
      const u = p[1].map((x, k) => x - p[0][k]);
      const w = p[2].map((x, k) => x - p[0][k]);
      const normal = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
      const centre = [0, 1, 2].map((k) => (p[0][k] + p[1][k] + p[2][k]) / 3);
      expect(normal[0] * (centre[0] - 32) + normal[2] * (centre[2] - 32)).toBeGreaterThan(0);
      walls++;
    }
    expect(walls).toBe(128);
    for (let v = grid; v < m.vertices.length / 5; v++) {
      const [x, y, z] = vx(m, v);
      const top = vx(m, 0).length && [...Array(grid).keys()].find((i) => vx(m, i)[0] === x && vx(m, i)[2] === z);
      expect(top).toBeDefined();
      expect(y).toBe(Math.fround(vx(m, top as number)[1] - 4));
    }
  });

  it('detail skirt counts', () => {
    const m = buildTerrainMesh(field(65), { stride: 1, skirtMetres: 4 });
    expect(m.surfaceTriangles).toBe(8192);
    expect(m.skirtTriangles).toBe(512);
    expect([...m.parts]).toEqual([0, (8192 + 512) * 3, 0, 8192 * 3]);
  });

  it('the surface part holds exactly the indices of the same field drawn without a skirt', () => {
    const h = field(33);
    const skirted = buildTerrainMesh(h, { stride: 2, skirtMetres: 4 });
    const bare = buildTerrainMesh(h, { stride: 2, skirtMetres: 0 });
    expect([...skirted.indices.subarray(skirted.parts[2], skirted.parts[2] + skirted.parts[3])]).toEqual([...bare.indices]);
  });

  it('cuts the root into 64 parts', () => {
    const h = field(513);
    const m = buildTerrainMesh(h, { stride: 1, skirtMetres: 0, partCells: 64 });
    expect(m.parts.length).toBe(128);
    for (let k = 0; k < 64; k++) {
      expect(m.parts[k * 2 + 1]).toBe(24576);
      expect(m.parts[k * 2]).toBe(k * 24576);
      const sx = k % 8;
      const sz = Math.floor(k / 8);
      for (let i = m.parts[k * 2]; i < m.parts[k * 2] + 24576; i += 97) {
        const [x, , z] = vx(m, m.indices[i]);
        expect(Math.floor(x / 64)).toBeGreaterThanOrEqual(sx);
        expect(Math.floor(x / 64)).toBeLessThanOrEqual(sx + 1 - (x % 64 === 0 ? 0 : 1) + 0);
        expect(Math.floor(z / 64)).toBeGreaterThanOrEqual(sz);
        expect(x).toBeGreaterThanOrEqual(sx * 64);
        expect(x).toBeLessThanOrEqual(sx * 64 + 64);
        expect(z).toBeGreaterThanOrEqual(sz * 64);
        expect(z).toBeLessThanOrEqual(sz * 64 + 64);
      }
    }
  });

  it('rejects a partCells that cannot work', () => {
    expect(() => buildTerrainMesh(field(65), { stride: 1, skirtMetres: 4, partCells: 32 })).toThrow(RangeError);
    expect(() => buildTerrainMesh(field(65), { stride: 1, skirtMetres: 0, partCells: 24 })).toThrow(RangeError);
  });

  it('uses u16 indices up to 65535 vertices and u32 above', () => {
    expect(buildTerrainMesh(field(255), { stride: 1, skirtMetres: 0 }).indices).toBeInstanceOf(Uint16Array); // 65025
    expect(buildTerrainMesh(field(257), { stride: 1, skirtMetres: 0 }).indices).toBeInstanceOf(Uint32Array); // 66049
  });

  it('gives two meshes bit-identical world positions on a shared edge', () => {
    const left = buildTerrainMesh(heightfieldOf(5), { stride: 1, skirtMetres: 0 });
    const right = buildTerrainMesh(heightfieldOf(29), { stride: 1, skirtMetres: 0 });
    const a = cellBounds(world.grid, 0, 0);
    const b = cellBounds(world.grid, 1, 0);
    expect(shard.cells.length).toBe(4);
    for (let j = 0; j < 65; j++) {
      const l = vx(left, j * 65 + 64);
      const r = vx(right, j * 65);
      expect(Math.fround(a.minX + l[0])).toBe(Math.fround(b.minX + r[0]));
      expect(l[1]).toBe(r[1]);
    }
  });
});
