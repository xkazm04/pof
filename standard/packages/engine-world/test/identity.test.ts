import { describe, expect, it } from 'vitest';
import { TERRAIN_LOCAL, cellEntityId, entityCell, reservedEntityBase } from '@pof-std/engine-world';

const g = { originX: -512, originZ: -512, cellSize: 32, cellsX: 32, cellsZ: 32, shardCells: 4, heightMin: -64, heightMax: 192 };

describe('entity identity', () => {
  it('assigns ids from cell and local index', () => {
    expect(cellEntityId(g, 0, 0, TERRAIN_LOCAL)).toBe(1);
    expect(cellEntityId(g, 31, 31, 2047)).toBe(1 + 1023 * 2048 + 2047);
    expect(reservedEntityBase(g)).toBe(1 + 1024 * 2048);
    expect(() => cellEntityId(g, 0, 0, 2048)).toThrow(RangeError);
    expect(() => cellEntityId(g, 0, 0, -1)).toThrow(RangeError);
  });
  it('round-trips and refuses ids that are not cell entities', () => {
    expect(entityCell(g, cellEntityId(g, 5, 9, 17))).toEqual({ x: 5, z: 9, local: 17 });
    expect(entityCell(g, 1)).toEqual({ x: 0, z: 0, local: 0 });
    expect(entityCell(g, reservedEntityBase(g) - 1)).toEqual({ x: 31, z: 31, local: 2047 });
    expect(entityCell(g, reservedEntityBase(g))).toBeUndefined();
    expect(entityCell(g, 0)).toBeUndefined();
    expect(entityCell(g, 1.5)).toBeUndefined();
  });
});
