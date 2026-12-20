import { jointPosition, jointRotation, quatRotate, type JointName, type Vec3, type WorldJoints } from '@pof-std/engine-motion';
import { SIDES } from './rollScore.ts';

export function point(w: WorldJoints, j: JointName, x: number, y: number, z: number): Vec3 {
  const p = jointPosition(w, j);
  const v = quatRotate(jointRotation(w, j), [x, y, z]);
  return [p[0] + v[0], p[1] + v[1], p[2] + v[2]];
}

export interface Volume {
  name: string;
  section: number;
  spheres: [Vec3, number][];
}

/** Short overlapping spheres approximate the clothed silhouette for self contact. */
export function volumes(w: WorldJoints): Volume[] {
  const regions: Volume[] = [];
  function region(name: string, section: number, ...spheres: [Vec3, number][]) {
    regions.push({ name, section, spheres });
  }
  region('skull', 0,
    [point(w, 'head', 0, 0.063, -0.02), 0.132],
    [point(w, 'head', 0, 0.019, 0.058), 0.086],
    [point(w, 'head', 0, -0.032, 0.053), 0.058]);
  region('ribs', 1,
    [point(w, 'chest', 0, 0.003, 0.006), 0.152],
    [point(w, 'spine2', 0, 0.016, 0.002), 0.139],
    [point(w, 'spine1', 0, 0.022, 0.001), 0.121]);
  for (const s of SIDES) {
    const sign = s === 'r' ? -1 : 1;
    const limb = (name: string, id: number, ...spheres: [Vec3, number][]) =>
      region(name + '.' + s, id, ...spheres);
    limb('hip', 2, [jointPosition(w, `thigh.${s}`), 0.106]);
    limb('sleeve', 3,
      [point(w, `upperarm.${s}`, 0, -0.106, 0), 0.068],
      [point(w, `upperarm.${s}`, 0, -0.185, 0), 0.063],
      [point(w, `upperarm.${s}`, 0, -0.266, 0), 0.055],
      [jointPosition(w, `forearm.${s}`), 0.05]);
    limb('brace', 4,
      [point(w, `forearm.${s}`, 0, -0.052, 0), 0.054],
      [point(w, `forearm.${s}`, 0, -0.127, 0), 0.053],
      [point(w, `forearm.${s}`, 0, -0.202, 0), 0.043]);
    limb('hand', 5,
      [jointPosition(w, `hand.${s}`), 0.039],
      [point(w, `hand.${s}`, 0, -0.076, 0.016), 0.05],
      [point(w, `hand.${s}`, 0, -0.09, -0.026), 0.039],
      [jointPosition(w, `thumb3.${s}`), 0.028],
      [jointPosition(w, `index3.${s}`), 0.032],
      [jointPosition(w, `ring3.${s}`), 0.034]);
    limb('thigh', 6,
      [point(w, `thigh.${s}`, 0, -0.119, 0), 0.096],
      [point(w, `thigh.${s}`, 0, -0.211, 0.012), 0.092],
      [point(w, `thigh.${s}`, 0, -0.311, 0.012), 0.079],
      [jointPosition(w, `shin.${s}`), 0.071]);
    limb('shin', 7,
      [point(w, `shin.${s}`, 0, -0.083, -0.005), 0.065],
      [point(w, `shin.${s}`, 0, -0.164, -0.014), 0.072],
      [point(w, `shin.${s}`, 0, -0.267, -0.007), 0.063],
      [point(w, `shin.${s}`, 0, -0.364, -0.004), 0.051]);
    limb('boot', 8,
      [jointPosition(w, `foot.${s}`), 0.073],
      [point(w, `foot.${s}`, 0, -0.023, 0.069), 0.063],
      [point(w, `toe.${s}`, -sign * 0.009, 0.012, 0.025), 0.059]);
  }
  return regions;
}

function adjacent(a: Volume, b: Volume): boolean {
  const i = Math.min(a.section, b.section), j = Math.max(a.section, b.section);
  const same = a.name.slice(-2) === b.name.slice(-2);
  return (i === 0 && j === 1) || (i === 1 && (j === 2 || j === 3)) ||
    (i === 2 && (j === 2 || j === 6)) || (same && ((i === 3 && j === 4) || (i === 4 && j === 5) ||
    (i === 6 && j === 7) || (i === 7 && j === 8)));
}

export function separations(w: WorldJoints, visit: (a: Volume, b: Volume, gap: number) => void): void {
  const all = volumes(w);
  for (let i = 0; i < all.length; i++) {
    for (let j = i + 1; j < all.length; j++) {
      const a = all[i], b = all[j];
      if (adjacent(a, b)) continue;
      let min = Infinity;
      for (const [p, r] of a.spheres) {
        for (const [q, s] of b.spheres) {
          const x = p[0] - q[0], y = p[1] - q[1], z = p[2] - q[2];
          const gap = Math.sqrt(x*x+y*y+z*z) - r - s;
          if (gap < min) min = gap;
        }
      }
      visit(a, b, min);
    }
  }
}
