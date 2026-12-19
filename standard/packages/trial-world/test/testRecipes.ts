import type { Recipe } from '../src/recipe.ts';

/** The trial's 1024 m world: 32 x 32 cells of 32 m at origin (-512, -512). */
export const KM: Recipe = {
  id: 'test-1km',
  seed: 20261218,
  grid: { originX: -512, originZ: -512, cellSize: 32, cellsX: 32, cellsZ: 32, shardCells: 4, heightMin: -64, heightMax: 192 },
  heightSpacing: 0.5,
  detailTexels: 1024,
  coarseTexels: 128,
  shardTexels: 256,
  rootTexels: 1024,
  gutter: 8,
  assetTexelsMax: 1024,
  supercompression: 'none',
  jobs: 8,
  town: { centre: [-150, 160], radius: 90, buildings: [20, 30] },
  bridge: { a: [60, -10], b: [100, -60] },
  routes: { ruralMetres: [6000, 8000], margin: 48, approachMetres: 300, orbitRadius: 40 },
};

/** A 64 m world of 2 x 2 cells, the size of the committed miniature world. */
export const MINI: Recipe = {
  id: 'test-mini',
  seed: 7,
  grid: { originX: 0, originZ: 0, cellSize: 32, cellsX: 2, cellsZ: 2, shardCells: 2, heightMin: -16, heightMax: 48 },
  heightSpacing: 0.5,
  detailTexels: 64,
  coarseTexels: 16,
  shardTexels: 32,
  rootTexels: 32,
  gutter: 8,
  assetTexelsMax: 256,
  supercompression: 'none',
  jobs: 2,
  town: { centre: [18, 44], radius: 12, buildings: [1, 1] },
  bridge: { a: [40, 26], b: [52, 14] },
  routes: { ruralMetres: [100, 200], margin: 4, approachMetres: 20, orbitRadius: 6 },
};

/** A 128 m world of 4 x 4 cells for the seam tests. */
export const FOUR: Recipe = {
  ...MINI,
  id: 'test-four',
  grid: { originX: -64, originZ: -64, cellSize: 32, cellsX: 4, cellsZ: 4, shardCells: 2, heightMin: -16, heightMax: 48 },
  town: { centre: [-30, 30], radius: 16, buildings: [2, 4] },
  bridge: { a: [20, 0], b: [40, -20] },
};

/** Seeded points in [min, min + size) on both axes. */
export function seededPoints(seed: number, n: number, min: number, size: number, next: (s: number) => () => number): [number, number][] {
  const r = next(seed);
  const out: [number, number][] = [];
  for (let i = 0; i < n; i++) out.push([min + r() * size, min + r() * size]);
  return out;
}
