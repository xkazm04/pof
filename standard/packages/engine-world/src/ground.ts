import type { Grid } from './grid.ts';
import { heightAt, type Heightfield } from './phf1.ts';

/** Where a layer's terrain lies: its minimum corner and extent in metres. */
export interface TerrainFrame {
  minX: number;
  minZ: number;
  sizeX: number;
  sizeZ: number;
}

/** The frame of the whole grid (`root`), of shard (x, z) (`shard`) or of cell (x, z) (`cell`); `root` ignores x and z. */
export function layerFrame(g: Grid, level: 'root' | 'shard' | 'cell', x: number, z: number): TerrainFrame {
  if (level === 'root') return { minX: g.originX, minZ: g.originZ, sizeX: g.cellsX * g.cellSize, sizeZ: g.cellsZ * g.cellSize };
  const size = level === 'shard' ? g.shardCells * g.cellSize : g.cellSize;
  return { minX: g.originX + x * size, minZ: g.originZ + z * size, sizeX: size, sizeZ: size };
}

/** Height at (x, z) metres from the first sample, on the canonical triangles (a,c,b) and (b,c,d) at stride 1; clamped to the field. */
export function groundHeightAt(h: Heightfield, x: number, z: number): number {
  const max = h.samples - 1;
  const gx = Math.min(Math.max(x / h.spacing, 0), max);
  const gz = Math.min(Math.max(z / h.spacing, 0), max);
  const ix = Math.min(Math.floor(gx), max - 1);
  const iz = Math.min(Math.floor(gz), max - 1);
  const fx = gx - ix;
  const fz = gz - iz;
  const a = heightAt(h, ix, iz);
  const b = heightAt(h, ix + 1, iz);
  const c = heightAt(h, ix, iz + 1);
  const d = heightAt(h, ix + 1, iz + 1);
  // The diagonal runs b to c: fx + fz <= 1 is triangle (a,c,b), the rest is (b,c,d).
  return fx + fz <= 1 ? a + fx * (b - a) + fz * (c - a) : d + (1 - fx) * (c - d) + (1 - fz) * (b - d);
}
