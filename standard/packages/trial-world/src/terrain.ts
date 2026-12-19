/**
 * Per-cell heightfields. Every sample sits on the world's global lattice: its coordinate is an integer
 * lattice index times `heightSpacing` from the origin, never "cell minimum + i * spacing", so the two
 * cells that share an edge evaluate bit-identical coordinates and get bit-identical heights.
 */
import { cellBounds, type Heightfield } from '@pof-std/engine-world';
import type { Recipe } from './recipe.ts';
import type { WorldFn } from './worldFn.ts';

/** The heightfield of cell (x, z): `cellSize / heightSpacing + 1` samples a side, quantised with the grid's global range. */
export function cellHeightfield(fn: WorldFn, recipe: Recipe, x: number, z: number): Heightfield {
  const g = recipe.grid;
  cellBounds(g, x, z); // throws RangeError outside the grid
  const per = g.cellSize / recipe.heightSpacing;
  if (!Number.isInteger(per)) throw new RangeError(`cellSize ${g.cellSize} / heightSpacing ${recipe.heightSpacing} is not an integer`);
  const samples = per + 1;
  const heights = new Uint16Array(samples * samples);
  const lo = g.heightMin;
  const scale = 65535 / (g.heightMax - g.heightMin);
  for (let j = 0; j < samples; j++) {
    const wz = g.originZ + (z * per + j) * recipe.heightSpacing;
    for (let i = 0; i < samples; i++) {
      const wx = g.originX + (x * per + i) * recipe.heightSpacing;
      const q = Math.round((fn.height(wx, wz) - lo) * scale);
      heights[j * samples + i] = q < 0 ? 0 : q > 65535 ? 65535 : q;
    }
  }
  return { samples, spacing: recipe.heightSpacing, heightMin: g.heightMin, heightMax: g.heightMax, heights };
}
