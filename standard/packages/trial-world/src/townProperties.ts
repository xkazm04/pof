/**
 * The three testable properties of the street town (plan P5, Task 3 ruling 8), as functions of a `TownPlan`.
 *
 * - `frontage`: every building's front (the middle of its local +z edge) stands within `setbackMax` of the
 *   edge of a street (`streetWidth / 2` from its centreline), of the ring lane (the road half-width from the
 *   loop) or of the square (outside it, beside one of its sides), and faces that edge: its facing is within
 *   15 degrees of the direction to the nearest centreline point, or of the square side's inward normal. Returns
 *   one line per building that fails; empty when all pass.
 * - `enclosure`: the share of the square's perimeter, sampled every 0.5 m, that has a building front (its front
 *   edge) within `setbackMax + 1` m; samples inside a street's mouth count as unbuilt.
 * - `sightline`: whether the segment from `mill-approach` at eye height (`EYE_HEIGHT` above the ground) to the
 *   middle of the upper half of the landmark's front crosses another building's box (its footprint, turned
 *   with it, from its ground to its height). Returns the index of the first lot it crosses, or undefined when
 *   the line is clear.
 */
import { segmentDistSq, type Vec2 } from './geometry2d.ts';
import { EYE_HEIGHT, type TownPlan } from './townPlan.ts';
import { sidePoint, squareDistance } from './townGrid.ts';

const FACING = Math.cos((15 * Math.PI) / 180);
const EPS = 1e-6;
const dot = (a: Vec2, b: Vec2): number => a[0] * b[0] + a[1] * b[1];

export function frontage(plan: TownPlan): string[] {
  const { grid } = plan;
  const ways: { a: Vec2; b: Vec2; half: number; id: string }[] = [
    ...grid.streets.map((s) => ({ a: s.mouth, b: s.end, half: grid.streetHalf, id: s.id })),
    ...grid.loop.map((p, i) => ({ a: p, b: grid.loop[(i + 1) % grid.loop.length], half: plan.laneHalf, id: `lane-${i}` })),
  ];
  const failures: string[] = [];
  plan.lots.forEach((l, i) => {
    const F: Vec2 = [(l.front[0][0] + l.front[1][0]) / 2, (l.front[0][1] + l.front[1][1]) / 2];
    const f: Vec2 = [Math.sin(l.yaw), Math.cos(l.yaw)];
    // The square: outside it, beside a side, facing in.
    const rel: Vec2 = [F[0] - grid.centre[0], F[1] - grid.centre[1]];
    const a = dot(rel, grid.u), b = dot(rel, grid.n);
    const d = squareDistance(grid, F[0], F[1]);
    if (d >= -EPS && d <= plan.setbackMax + EPS) {
      const normal: Vec2 | undefined = Math.abs(a) <= grid.half ? [grid.n[0] * Math.sign(b), grid.n[1] * Math.sign(b)]
        : Math.abs(b) <= grid.half ? [grid.u[0] * Math.sign(a), grid.u[1] * Math.sign(a)] : undefined;
      if (normal !== undefined && -dot(f, normal) >= FACING) return;
    }
    for (const w of ways) {
      const vx = w.b[0] - w.a[0], vz = w.b[1] - w.a[1];
      const t = Math.min(1, Math.max(0, ((F[0] - w.a[0]) * vx + (F[1] - w.a[1]) * vz) / (vx * vx + vz * vz)));
      const q: Vec2 = [w.a[0] + vx * t, w.a[1] + vz * t];
      const dist = Math.hypot(q[0] - F[0], q[1] - F[1]);
      const back = dist - w.half;
      if (back < -EPS || back > plan.setbackMax + EPS || dist === 0) continue;
      if (dot(f, [(q[0] - F[0]) / dist, (q[1] - F[1]) / dist]) >= FACING) return;
    }
    failures.push(`lot ${i} (${l.asset}) at ${l.at[0].toFixed(2)}, ${l.at[1].toFixed(2)}: its front faces no street, lane or square edge within ${plan.setbackMax} m`);
  });
  return failures;
}

export function enclosure(plan: TownPlan): number {
  const { grid } = plan;
  const reach = (plan.setbackMax + 1) ** 2;
  let total = 0, built = 0;
  for (let side = 0; side < 4; side++) {
    const mouths = grid.streets.filter((s) => s.side === side);
    for (let along = -grid.half; along < grid.half - EPS; along += 0.5) {
      total++;
      if (mouths.some((s) => Math.abs(along - s.offset) <= grid.streetHalf)) continue;
      const [x, z] = sidePoint(grid, side, along, grid.half);
      if (plan.lots.some((l) => segmentDistSq(x, z, l.front[0], l.front[1]) <= reach)) built++;
    }
  }
  return built / total;
}

export function sightline(plan: TownPlan): number | undefined {
  const [ex, ey, ez] = [plan.millApproach[0], plan.millApproach[1] + EYE_HEIGHT, plan.millApproach[2]];
  const [tx, ty, tz] = plan.sightTarget;
  for (let i = 0; i < plan.lots.length; i++) {
    const l = plan.lots[i];
    if (l.landmark) continue;
    // Into the lot's frame: world = (x cos + z sin, -x sin + z cos) + at.
    const c = Math.cos(l.yaw), s = Math.sin(l.yaw);
    const local = (wx: number, wz: number): Vec2 => {
      const dx = wx - l.at[0], dz = wz - l.at[1];
      return [dx * c - dz * s, dx * s + dz * c];
    };
    const [x0, z0] = local(ex, ez);
    const [x1, z1] = local(tx, tz);
    let lo = 0, hi = 1;
    const slab = (p: number, q: number, min: number, max: number): boolean => {
      const d = q - p;
      if (Math.abs(d) < 1e-12) return p >= min && p <= max;
      let t0 = (min - p) / d, t1 = (max - p) / d;
      if (t0 > t1) [t0, t1] = [t1, t0];
      lo = Math.max(lo, t0);
      hi = Math.min(hi, t1);
      return lo <= hi;
    };
    if (slab(x0, x1, -l.half[0], l.half[0]) && slab(z0, z1, -l.half[1], l.half[1]) && slab(ey, ty, l.y, l.y + l.height)) return i;
  }
  return undefined;
}
