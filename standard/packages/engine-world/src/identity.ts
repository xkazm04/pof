import { cellIndex, type Grid } from './grid.ts';

export const ENTITIES_PER_CELL = 2048;
/** A cell's terrain entity. */
export const TERRAIN_LOCAL = 0;

/** Stable id: 1 + cellIndex * 2048 + local. Id 0 is never an entity. */
export function cellEntityId(g: Grid, x: number, z: number, local: number): number {
  if (!Number.isInteger(local) || local < 0 || local >= ENTITIES_PER_CELL) {
    throw new RangeError(`local entity ${local} is outside 0..${ENTITIES_PER_CELL - 1}`);
  }
  return 1 + cellIndex(g, x, z) * ENTITIES_PER_CELL + local;
}

/** First id past every cell's range; ids from here up are reserved for non-cell entities. */
export function reservedEntityBase(g: Grid): number {
  return 1 + g.cellsX * g.cellsZ * ENTITIES_PER_CELL;
}

/** Inverse of cellEntityId; undefined for 0, non-integers and reserved ids. */
export function entityCell(g: Grid, id: number): { x: number; z: number; local: number } | undefined {
  if (!Number.isInteger(id) || id < 1 || id >= reservedEntityBase(g)) return undefined;
  const n = id - 1;
  const index = Math.floor(n / ENTITIES_PER_CELL);
  return { x: index % g.cellsX, z: Math.floor(index / g.cellsX), local: n % ENTITIES_PER_CELL };
}
