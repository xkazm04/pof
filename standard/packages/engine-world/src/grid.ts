import type { World } from '@pof-std/contracts';

export type Grid = World['grid'];

function inGrid(g: Grid, x: number, z: number): boolean {
  return Number.isInteger(x) && Number.isInteger(z) && x >= 0 && z >= 0 && x < g.cellsX && z < g.cellsZ;
}

function assertCell(g: Grid, x: number, z: number): void {
  if (!inGrid(g, x, z)) throw new RangeError(`cell (${x}, ${z}) is outside the ${g.cellsX} x ${g.cellsZ} grid`);
}

/** Row-major cell index: z * cellsX + x. */
export function cellIndex(g: Grid, x: number, z: number): number {
  assertCell(g, x, z);
  return z * g.cellsX + x;
}

/** The cell containing a world position, or undefined outside the grid. */
export function cellAt(g: Grid, wx: number, wz: number): { x: number; z: number } | undefined {
  const x = Math.floor((wx - g.originX) / g.cellSize);
  const z = Math.floor((wz - g.originZ) / g.cellSize);
  return inGrid(g, x, z) ? { x, z } : undefined;
}

export function cellBounds(g: Grid, x: number, z: number): { minX: number; minZ: number; maxX: number; maxZ: number } {
  assertCell(g, x, z);
  const minX = g.originX + x * g.cellSize;
  const minZ = g.originZ + z * g.cellSize;
  return { minX, minZ, maxX: minX + g.cellSize, maxZ: minZ + g.cellSize };
}

/** The shard containing a cell. */
export function shardOf(g: Grid, x: number, z: number): { x: number; z: number } {
  assertCell(g, x, z);
  return { x: Math.floor(x / g.shardCells), z: Math.floor(z / g.shardCells) };
}
