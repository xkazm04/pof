import { describe, expect, it } from 'vitest';
import { groundHeightAt, layerFrame, type Grid, type Heightfield } from '../src/index.ts';

describe('groundHeightAt', () => {
  const h: Heightfield = { samples: 2, spacing: 10, heightMin: 0, heightMax: 4, heights: new Uint16Array([0, 0, 0, 65535]) };

  it('interpolates on the canonical triangles, not bilinearly', () => {
    expect(groundHeightAt(h, 5, 5)).toBeCloseTo(0, 6);
    expect(groundHeightAt(h, 7.5, 7.5)).toBeCloseTo(2, 6);
    expect(groundHeightAt(h, 10, 10)).toBeCloseTo(4, 6);
  });

  it('clamps into the field', () => {
    expect(groundHeightAt(h, -50, -50)).toBe(0);
    expect(groundHeightAt(h, 999, 999)).toBeCloseTo(4, 6);
  });
});

describe('layerFrame', () => {
  const g: Grid = { cellSize: 128, cellsX: 8, cellsZ: 8, heightMax: 100, heightMin: -10, originX: -512, originZ: -512, shardCells: 1 };
  it('frames the root, a shard and a cell', () => {
    expect(layerFrame(g, 'root', 3, 3)).toEqual({ minX: -512, minZ: -512, sizeX: 1024, sizeZ: 1024 });
    expect(layerFrame(g, 'shard', 1, 2)).toEqual({ minX: -384, minZ: -256, sizeX: 128, sizeZ: 128 });
    expect(layerFrame(g, 'cell', 1, 2)).toEqual({ minX: -384, minZ: -256, sizeX: 128, sizeZ: 128 });
  });
});
