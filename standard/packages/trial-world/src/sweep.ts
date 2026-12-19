/**
 * The `rural-fast` sweep: a route that makes a streaming renderer load nearly the whole world outside
 * the town.
 *
 * Coverage is measured as the verifier does: for every 1 m step of the route, the cells within two
 * cells (Chebyshev) of the cell under it; the share of the cells whose centre lies outside the town
 * radius that some step covers. The route stays `margin` inside the grid, outside the town radius and
 * on dry ground (`height >= waterline + 0.3` at every 1 m sample) except inside the bridge site's x/z
 * bounds, which is where it crosses the river, once: it sweeps one bank, crosses at the bridge and
 * sweeps the other.
 *
 * Method: parallel lanes clipped to the allowed ground (sampled every 1 m, with a little extra height
 * over the water), split by bank; each bank's lanes visited in order, each entered at its nearer end;
 * lane ends joined by a straight segment when it is allowed, else by an A* path over a conservative
 * mask of the ground, string-pulled against the exact rule. Several lane directions and spacings are
 * tried; every plan is checked against the exact rule at 1 m samples and rejected if it breaks it;
 * the shortest plan that reaches the coverage aim and the length's lower bound wins. When none does,
 * or the winner is longer than the upper bound, `planSweep` throws naming what was reached.
 */
import { cellAt } from '@pof-std/engine-world';
import { polylineLength, segmentDistSq, type Vec2 } from './geometry2d.ts';
import type { Recipe } from './recipe.ts';
import type { WorldFn } from './worldFn.ts';

/** The share of outside-town cells the verifier requires, and the share this planner aims for. */
export const RURAL_COVERAGE = 0.88;
const AIM = 0.885;
const DRY = 0.3;
const LANE_PAD = 0.4; // extra height over the waterline a lane sample needs
const MASK_PAD = 0.6; // extra height over the waterline a mask node and its neighbours need
const EPS = 0.01;

export interface Box2 { minX: number; minZ: number; maxX: number; maxZ: number }

/** Coverage of `points` (joined by straight segments) as the verifier measures it. */
export function routeCoverage(recipe: Recipe, points: readonly Vec2[]): number {
  const g = recipe.grid;
  const [tx, tz] = recipe.town.centre;
  const covered = new Uint8Array(g.cellsX * g.cellsZ);
  const mark = (x: number, z: number): void => {
    const c = cellAt(g, x, z);
    if (c === undefined) return;
    for (let dz = -2; dz <= 2; dz++) {
      for (let dx = -2; dx <= 2; dx++) {
        const cx = c.x + dx, cz = c.z + dz;
        if (cx >= 0 && cz >= 0 && cx < g.cellsX && cz < g.cellsZ) covered[cz * g.cellsX + cx] = 1;
      }
    }
  };
  for (let i = 1; i < points.length; i++) {
    const [a, b] = [points[i - 1], points[i]];
    const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1])));
    for (let k = 0; k <= n; k++) mark(a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n);
  }
  let total = 0, hit = 0;
  for (let cz = 0; cz < g.cellsZ; cz++) {
    for (let cx = 0; cx < g.cellsX; cx++) {
      const x = g.originX + (cx + 0.5) * g.cellSize, z = g.originZ + (cz + 0.5) * g.cellSize;
      if (Math.hypot(x - tx, z - tz) <= recipe.town.radius) continue;
      total++;
      hit += covered[cz * g.cellsX + cx];
    }
  }
  return total === 0 ? 1 : hit / total;
}

export function planSweep(recipe: Recipe, fn: WorldFn, bridge: Box2): { points: Vec2[]; length: number; coverage: number } {
  const g = recipe.grid;
  const L = g.cellsX * g.cellSize;
  const m = recipe.routes.margin + EPS;
  const rx0 = g.originX + m, rz0 = g.originZ + m, rx1 = g.originX + L - m, rz1 = g.originZ + g.cellsZ * g.cellSize - m;
  const town: Vec2 = [recipe.town.centre[0], recipe.town.centre[1]];
  const R = recipe.town.radius + EPS;
  const wl = fn.waterline;
  const inRect = (x: number, z: number): boolean => x >= rx0 && x <= rx1 && z >= rz0 && z <= rz1;
  const inBridge = (x: number, z: number): boolean => x >= bridge.minX && x <= bridge.maxX && z >= bridge.minZ && z <= bridge.maxZ;

  /** The exact rule for a straight piece of route. */
  const segmentOk = (p: Vec2, q: Vec2): boolean => {
    if (!inRect(p[0], p[1]) || !inRect(q[0], q[1])) return false;
    if (segmentDistSq(town[0], town[1], p, q) <= R * R) return false;
    const n = Math.max(1, Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1])));
    for (let k = 0; k <= n; k++) {
      const x = p[0] + ((q[0] - p[0]) * k) / n, z = p[1] + ((q[1] - p[1]) * k) / n;
      if (!inBridge(x, z) && fn.height(x, z) < wl + DRY) return false;
    }
    return true;
  };

  /* -- the conservative mask and its banks */
  const res = L / 256;
  const N = Math.round(L / res);
  const nodeX = (i: number): number => g.originX + (i + 0.5) * res;
  const nodeZ = (j: number): number => g.originZ + (j + 0.5) * res;
  const wet = new Uint8Array(N * N);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) wet[j * N + i] = fn.height(nodeX(i), nodeZ(j)) < wl + DRY + MASK_PAD ? 1 : 0;
  const ok = new Uint8Array(N * N);
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) {
      const x = nodeX(i), z = nodeZ(j);
      if (!inRect(x, z) || Math.hypot(x - town[0], z - town[1]) < R + 2 * res) continue;
      let dry = true;
      for (let dj = -1; dj <= 1 && dry; dj++) {
        for (let di = -1; di <= 1; di++) {
          const a = i + di, b = j + dj;
          if (a >= 0 && b >= 0 && a < N && b < N && wet[b * N + a]) { dry = false; break; }
        }
      }
      ok[j * N + i] = dry ? 1 : 0;
    }
  }
  const comp = new Int32Array(N * N).fill(-1);
  let comps = 0;
  for (let s = 0; s < N * N; s++) {
    if (!ok[s] || comp[s] >= 0) continue;
    const stack = [s];
    comp[s] = comps;
    while (stack.length > 0) {
      const c = stack.pop() as number;
      const ci = c % N, cj = (c - ci) / N;
      for (let dj = -1; dj <= 1; dj++) {
        for (let di = -1; di <= 1; di++) {
          const a = ci + di, b = cj + dj;
          if (a < 0 || b < 0 || a >= N || b >= N) continue;
          const k = b * N + a;
          if (ok[k] && comp[k] < 0) { comp[k] = comps; stack.push(k); }
        }
      }
    }
    comps++;
  }
  const nodeOf = (k: number): Vec2 => [nodeX(k % N), nodeZ(Math.floor(k / N))];
  /** The nearest mask node reachable from p in a straight allowed line. */
  const attach = (p: Vec2): number => {
    const ci = Math.floor((p[0] - g.originX) / res), cj = Math.floor((p[1] - g.originZ) / res);
    for (let rad = 0; rad < N; rad++) {
      let best = -1, bd = Infinity;
      for (let dj = -rad; dj <= rad; dj++) {
        for (let di = -rad; di <= rad; di++) {
          if (Math.max(Math.abs(di), Math.abs(dj)) !== rad) continue;
          const a = ci + di, b = cj + dj;
          if (a < 0 || b < 0 || a >= N || b >= N || !ok[b * N + a]) continue;
          const q = nodeOf(b * N + a);
          const d = (q[0] - p[0]) ** 2 + (q[1] - p[1]) ** 2;
          if (d < bd && segmentOk(p, q)) { bd = d; best = b * N + a; }
        }
      }
      if (best >= 0) return best;
    }
    return -1;
  };
  const attachCache = new Map<string, number>();
  const attached = (p: Vec2): number => {
    const key = `${p[0]},${p[1]}`;
    let k = attachCache.get(key);
    if (k === undefined) { k = attach(p); attachCache.set(key, k); }
    return k;
  };

  /** A* over the mask (8-connected), then string-pulled against the exact rule. */
  const pathBetween = (p: Vec2, q: Vec2): Vec2[] | undefined => {
    if (segmentOk(p, q)) return [p, q];
    const s = attached(p), t = attached(q);
    if (s < 0 || t < 0 || comp[s] !== comp[t]) return undefined;
    const gScore = new Float64Array(N * N).fill(Infinity);
    const from = new Int32Array(N * N).fill(-1);
    const heap: [number, number][] = [];
    const push = (f: number, k: number): void => {
      heap.push([f, k]);
      let i = heap.length - 1;
      while (i > 0) {
        const up = (i - 1) >> 1;
        if (heap[up][0] <= heap[i][0]) break;
        [heap[up], heap[i]] = [heap[i], heap[up]];
        i = up;
      }
    };
    const pop = (): [number, number] => {
      const top = heap[0];
      const last = heap.pop() as [number, number];
      if (heap.length > 0) {
        heap[0] = last;
        let i = 0;
        for (;;) {
          const l = 2 * i + 1, r = l + 1;
          let mi = i;
          if (l < heap.length && heap[l][0] < heap[mi][0]) mi = l;
          if (r < heap.length && heap[r][0] < heap[mi][0]) mi = r;
          if (mi === i) break;
          [heap[mi], heap[i]] = [heap[i], heap[mi]];
          i = mi;
        }
      }
      return top;
    };
    const ti = t % N, tj = Math.floor(t / N);
    const h = (k: number): number => {
      const dx = Math.abs((k % N) - ti), dz = Math.abs(Math.floor(k / N) - tj);
      return (Math.max(dx, dz) + (Math.SQRT2 - 1) * Math.min(dx, dz)) * res;
    };
    gScore[s] = 0;
    push(h(s), s);
    while (heap.length > 0) {
      const [f, c] = pop();
      if (c === t) break;
      if (f - h(c) > gScore[c] + 1e-9) continue;
      const ci = c % N, cj = Math.floor(c / N);
      for (let dj = -1; dj <= 1; dj++) {
        for (let di = -1; di <= 1; di++) {
          if (di === 0 && dj === 0) continue;
          const a = ci + di, b = cj + dj;
          if (a < 0 || b < 0 || a >= N || b >= N) continue;
          const k = b * N + a;
          if (!ok[k]) continue;
          const ng = gScore[c] + (di !== 0 && dj !== 0 ? Math.SQRT2 : 1) * res;
          if (ng < gScore[k]) { gScore[k] = ng; from[k] = c; push(ng + h(k), k); }
        }
      }
    }
    if (from[t] < 0 && s !== t) return undefined;
    const nodes: Vec2[] = [];
    for (let k = t; k >= 0; k = k === s ? -1 : from[k]) nodes.push(nodeOf(k));
    nodes.reverse();
    const raw = [p, ...nodes, q];
    // String-pull: from each anchor, the farthest point still reachable in a straight allowed line.
    const out: Vec2[] = [p];
    let i = 0;
    while (i < raw.length - 1) {
      let j = i + 1;
      for (let k = i + 2; k < raw.length; k++) {
        if (segmentOk(raw[i], raw[k])) j = k;
        else if (k - j > 8) break;
      }
      out.push(raw[j]);
      i = j;
    }
    return out;
  };

  /* -- lanes */
  const [a, b] = [recipe.bridge.a, recipe.bridge.b];
  const bankOf = (p: Vec2): number => { const k = attached(p); return k < 0 ? -1 : comp[k]; };
  const bankA = bankOf([a[0], a[1]]);
  const bankB = bankOf([b[0], b[1]]);
  type Piece = { lane: number; p: Vec2; q: Vec2; bank: number };
  const lanesFor = (theta: number, spacing: number): Piece[] => {
    const ux = Math.cos(theta), uz = Math.sin(theta), nx = -uz, nz = ux;
    const corners: Vec2[] = [[rx0, rz0], [rx1, rz0], [rx1, rz1], [rx0, rz1]];
    const cs = corners.map(([x, z]) => x * nx + z * nz);
    const ts = corners.map(([x, z]) => x * ux + z * uz);
    const cmin = Math.min(...cs), cmax = Math.max(...cs);
    const tmin = Math.min(...ts), tmax = Math.max(...ts);
    const count = !Number.isFinite(spacing) || cmax - cmin < EPS ? 1 : Math.ceil((cmax - cmin) / spacing) + 1;
    const pieces: Piece[] = [];
    for (let l = 0; l < count; l++) {
      const c = count === 1 ? (cmin + cmax) / 2 : cmin + EPS + ((cmax - cmin - 2 * EPS) * l) / (count - 1);
      let run: Vec2[] = [];
      const flush = (): void => {
        if (run.length >= 3) {
          const p = run[0], q = run[run.length - 1];
          const bank = bankOf(p);
          if ((bank === bankA || bank === bankB) && bank >= 0) pieces.push({ lane: l, p, q, bank });
        }
        run = [];
      };
      for (let t = Math.ceil(tmin); t <= tmax; t += 1) {
        const x = c * nx + t * ux, z = c * nz + t * uz;
        const good = inRect(x, z) && Math.hypot(x - town[0], z - town[1]) > R + 1 && fn.height(x, z) >= wl + DRY + LANE_PAD;
        if (good) run.push([x, z]);
        else flush();
      }
      flush();
    }
    return pieces;
  };

  /** Orders one bank's pieces (lanes ascending or descending), each lane entered at its nearer end. */
  const order = (pieces: Piece[], bank: number, desc: boolean, start: Vec2 | undefined): Vec2[][] => {
    const lanes = [...new Set(pieces.filter((p) => p.bank === bank).map((p) => p.lane))].sort((u, v) => (desc ? v - u : u - v));
    const out: Vec2[][] = [];
    let cur = start;
    for (const l of lanes) {
      const ps = pieces.filter((p) => p.lane === l && p.bank === bank);
      const fwd = cur === undefined || Math.hypot(ps[0].p[0] - cur[0], ps[0].p[1] - cur[1]) <= Math.hypot(ps[ps.length - 1].q[0] - cur[0], ps[ps.length - 1].q[1] - cur[1]);
      const seq = fwd ? ps.map((p) => [p.p, p.q]) : [...ps].reverse().map((p) => [p.q, p.p]);
      out.push(...seq);
      cur = seq[seq.length - 1][1];
    }
    return out;
  };

  const build = (theta: number, spacing: number): { points: Vec2[]; length: number; coverage: number } | undefined => {
    const pieces = lanesFor(theta, spacing);
    let best: { segs: Vec2[][]; len: number } | undefined;
    for (const [first, second, fEnd, sEnd] of [[bankA, bankB, a, b], [bankB, bankA, b, a]] as const) {
      for (const d1 of [false, true]) {
        for (const d2 of [false, true]) {
          const s1 = order(pieces, first, d1, undefined);
          // One bank only when the river does not part the ground (then it is swept once).
          const s2 = second === first ? [] : order(pieces, second, d2, [sEnd[0], sEnd[1]]);
          const segs = [...s1, [[fEnd[0], fEnd[1]], [sEnd[0], sEnd[1]]] as Vec2[], ...s2];
          const len = polylineLength(segs.flat());
          if (best === undefined || len < best.len) best = { segs, len };
        }
      }
    }
    if (best === undefined) return undefined;
    const points: Vec2[] = [];
    for (const [p, q] of best.segs) {
      if (points.length === 0) points.push(p);
      else {
        const link = pathBetween(points[points.length - 1], p);
        if (link === undefined) return undefined;
        points.push(...link.slice(1));
      }
      points.push(q);
    }
    const dedup = points.filter((p, i) => i === 0 || p[0] !== points[i - 1][0] || p[1] !== points[i - 1][1]);
    return { points: dedup, length: polylineLength(dedup), coverage: routeCoverage(recipe, dedup) };
  };

  /**
   * The final rule, checked exactly as the verifier samples (every 1 m of every segment): the margin,
   * the town radius (segment distance), dry ground outside the bridge box, and one wet run (the
   * crossing) when the bridge ends lie on different banks. The first violation, or undefined.
   */
  const violation = (points: Vec2[]): string | undefined => {
    const mx0 = g.originX + recipe.routes.margin, mz0 = g.originZ + recipe.routes.margin;
    const mx1 = g.originX + L - recipe.routes.margin, mz1 = g.originZ + g.cellsZ * g.cellSize - recipe.routes.margin;
    let runs = 0;
    let wasWet = false;
    for (let i = 1; i < points.length; i++) {
      const [p, q] = [points[i - 1], points[i]];
      if (segmentDistSq(town[0], town[1], p, q) <= recipe.town.radius ** 2) return `segment ${i} (${p.join(', ')} -> ${q.join(', ')}) enters the town radius`;
      const n = Math.max(1, Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1])));
      for (let k = i === 1 ? 0 : 1; k <= n; k++) {
        const x = p[0] + ((q[0] - p[0]) * k) / n, z = p[1] + ((q[1] - p[1]) * k) / n;
        const at = `sample ${x.toFixed(2)}, ${z.toFixed(2)} (segment ${i})`;
        if (x < mx0 || x > mx1 || z < mz0 || z > mz1) return `${at} is within the ${recipe.routes.margin} m margin`;
        const wetHere = fn.height(x, z) < wl + DRY;
        if (wetHere && !inBridge(x, z)) return `${at} is below waterline + ${DRY} outside the bridge site`;
        if (wetHere && !wasWet) runs++;
        wasWet = wetHere;
      }
    }
    const want = bankA !== bankB ? 1 : 0;
    if (runs > 1 || runs < want) return `the route crosses water ${runs} times, ${want} expected`;
    return undefined;
  };

  const [lo, hi] = recipe.routes.ruralMetres;
  const cell = g.cellSize;
  const thetas = [0, Math.PI / 2, Math.PI / 4, (3 * Math.PI) / 4, Math.atan2(a[0] - b[0], b[1] - a[1])];
  const spacings = [Infinity, 7, 6.5, 6, 5.5, 5, 4.5, 4, 3.5, 3, 2.5, 2, 1.5, 1, 0.75, 0.5, 0.35, 0.25].map((f) => f * cell);
  // Per direction, the first spacing (widest first) whose plan obeys the rule, reaches the coverage
  // aim and the minimum length; of those, the shortest.
  let chosen: { points: Vec2[]; length: number; coverage: number } | undefined;
  let best: { coverage: number; length: number } | undefined;
  let rejected: string | undefined;
  for (const theta of thetas) {
    for (const spacing of spacings) {
      const plan = build(theta, spacing);
      if (plan === undefined) continue;
      const v = violation(plan.points);
      if (v !== undefined) {
        rejected ??= v;
        continue;
      }
      if (best === undefined || plan.coverage > best.coverage || (plan.coverage === best.coverage && plan.length < best.length)) best = plan;
      if (plan.coverage >= AIM && plan.length >= lo) {
        if (chosen === undefined || plan.length < chosen.length) chosen = plan;
        break;
      }
    }
  }
  if (chosen === undefined) {
    const reached = best === undefined ? 'no plan obeyed the route rule' : `the best plan covers ${(best.coverage * 100).toFixed(1)} % at ${best.length.toFixed(0)} m`;
    throw new Error(`planSweep: no rural-fast plan reaches ${AIM * 100} % coverage within ${lo}..${hi} m: ${reached}${rejected === undefined ? '' : `; a rejected plan: ${rejected}`}`);
  }
  if (chosen.length > hi) {
    throw new Error(`planSweep: the shortest rural-fast plan reaching ${AIM * 100} % coverage (${(chosen.coverage * 100).toFixed(1)} %) is ${chosen.length.toFixed(0)} m, above ${hi} m`);
  }
  const v = violation(chosen.points);
  if (v !== undefined) throw new Error(`planSweep: rural-fast breaks the route rule: ${v}`);
  return chosen;
}
