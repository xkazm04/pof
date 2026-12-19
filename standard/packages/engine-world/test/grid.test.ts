import { describe, expect, it } from 'vitest';
import { cellAt, cellBounds, cellIndex, shardOf } from '@pof-std/engine-world';

const g = { originX: -512, originZ: -512, cellSize: 32, cellsX: 32, cellsZ: 32, shardCells: 4, heightMin: -64, heightMax: 192 };

describe('grid', () => {
  it('indexes cells row-major and refuses cells outside the grid', () => {
    expect(cellIndex(g, 0, 0)).toBe(0);
    expect(cellIndex(g, 31, 31)).toBe(1023);
    expect(() => cellIndex(g, 32, 0)).toThrow(RangeError);
    expect(() => cellIndex(g, -1, 0)).toThrow(RangeError);
    expect(() => cellIndex(g, 0.5, 0)).toThrow(RangeError);
  });
  it('finds the cell under a world position', () => {
    expect(cellAt(g, -512, -512)).toEqual({ x: 0, z: 0 });
    expect(cellAt(g, 511.999, 511.999)).toEqual({ x: 31, z: 31 });
    expect(cellAt(g, 512, 0)).toBeUndefined();
    expect(cellAt(g, -512.001, 0)).toBeUndefined();
    expect(cellAt(g, Number.NaN, 0)).toBeUndefined();
  });
  it('gives cell bounds', () => {
    expect(cellBounds(g, 0, 0)).toEqual({ minX: -512, minZ: -512, maxX: -480, maxZ: -480 });
    expect(cellBounds(g, 31, 31)).toEqual({ minX: 480, minZ: 480, maxX: 512, maxZ: 512 });
    expect(() => cellBounds(g, 32, 0)).toThrow(RangeError);
  });
  it('maps cells to shards', () => {
    expect(shardOf(g, 7, 12)).toEqual({ x: 1, z: 3 });
    expect(shardOf(g, 0, 0)).toEqual({ x: 0, z: 0 });
  });
});
