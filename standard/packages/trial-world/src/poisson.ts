/**
 * A seeded Poisson-disc point set (Bridson's algorithm): points in a rectangle, no two closer than
 * `r`, in a fixed order for a given random source. The caller thins it by its own density.
 */
import type { Vec2 } from './geometry2d.ts';

export function poissonDisc(x0: number, z0: number, x1: number, z1: number, r: number, rand: () => number, tries = 20): Vec2[] {
  const cs = r / Math.SQRT2;
  const gw = Math.max(1, Math.ceil((x1 - x0) / cs));
  const gh = Math.max(1, Math.ceil((z1 - z0) / cs));
  const grid = new Int32Array(gw * gh).fill(-1);
  const out: Vec2[] = [];
  const active: number[] = [];
  const cellOf = (x: number, z: number): [number, number] => [
    Math.min(gw - 1, Math.floor((x - x0) / cs)),
    Math.min(gh - 1, Math.floor((z - z0) / cs)),
  ];
  const add = (p: Vec2): void => {
    const [i, j] = cellOf(p[0], p[1]);
    grid[j * gw + i] = out.length;
    active.push(out.length);
    out.push(p);
  };
  const far = (x: number, z: number): boolean => {
    const [i, j] = cellOf(x, z);
    for (let dj = -2; dj <= 2; dj++) {
      for (let di = -2; di <= 2; di++) {
        const a = i + di, b = j + dj;
        if (a < 0 || b < 0 || a >= gw || b >= gh) continue;
        const k = grid[b * gw + a];
        if (k >= 0 && (out[k][0] - x) ** 2 + (out[k][1] - z) ** 2 < r * r) return false;
      }
    }
    return true;
  };
  add([x0 + rand() * (x1 - x0), z0 + rand() * (z1 - z0)]);
  while (active.length > 0) {
    const ai = Math.floor(rand() * active.length);
    const p = out[active[ai]];
    let placed = false;
    for (let t = 0; t < tries; t++) {
      const a = rand() * 2 * Math.PI;
      const d = r * (1 + rand());
      const x = p[0] + Math.cos(a) * d;
      const z = p[1] + Math.sin(a) * d;
      if (x < x0 || x >= x1 || z < z0 || z >= z1 || !far(x, z)) continue;
      add([x, z]);
      placed = true;
      break;
    }
    if (!placed) {
      active[ai] = active[active.length - 1];
      active.pop();
    }
  }
  return out;
}
