/**
 * Fit movement to contacts offline. Each row is an error in multiples of its tolerance.
 * A row may constrain a pose or the change in a channel between nearby poses. That
 * locality keeps the normal equations narrow, even for a long performance.
 */
export interface DifferenceLimit {
  readonly channel: number;
  /** A change ending at this tick, or a second difference centred at this tick. */
  readonly order: 1 | 2;
  readonly from: number;
  readonly to: number;
  readonly min: number;
  readonly max: number;
  readonly tolerance: number;
}

export interface TrajectoryProblem {
  /** One vector of controls per tick. The solver leaves the original action untouched. */
  readonly seed: readonly (readonly number[])[];
  /** Rows in fixed order for this tick. Repeated evaluations must give the same result. */
  errors(tick: number, controls: readonly number[]): readonly number[];
  /** Optional coupled errors for a pair of neighbouring poses. For example
   * the geodesic distance between orientations depends on several channels. */
  transition?(tick: number, before: readonly number[], now: readonly number[]): readonly number[];
  /** Optional paths in task space. Smooth the actual trail of a heel,
   * for example, even when its motion spans many rotational controls.
   * The sample must keep the same coordinates in the same order. */
  readonly markers?: {
    sample(tick: number, controls: readonly number[]): readonly number[];
    readonly acceleration: number;
    readonly jerk: number;
  };
  /** Allowed change in each channel over a tick, in each order of difference. */
  readonly speed?: readonly number[];
  readonly limits?: readonly DifferenceLimit[];
  readonly acceleration: readonly number[];
  readonly jerk?: readonly number[];
}

export interface FitStep {
  readonly iteration: number;
  readonly error: number;
  readonly gain: number;
  readonly damping: number;
}

class NormalMatrix {
  readonly n: number;
  readonly width: number;
  readonly entries: Float64Array;
  readonly rhs: Float64Array;

  constructor(n: number, width: number) {
    this.n = n;
    this.width = width;
    this.entries = new Float64Array(n * width);
    this.rhs = new Float64Array(n);
  }

  /** Add J'J and -J'e for a frame. Each column holds one control's derivatives. */
  pose(start: number, e: readonly number[], columns: Float64Array[]): void {
    const { entries, width, rhs } = this;
    for (let i = 0; i < columns.length; i++) {
      const col = columns[i];
      const p = i + start;
      let v = 0;
      for (let k = 0; k < e.length; k++) v += col[k] * e[k];
      rhs[p] -= v;
      for (let j = 0; j <= i; j++) {
        const other = columns[j];
        let h = 0;
        for (let k = 0; k < e.length; k++) h += col[k] * other[k];
        entries[p * width + i - j] += h;
      }
    }
  }

  difference(start: number, stride: number, coeff: readonly number[], error: number, weight: number): void {
    for (let i = 0; i < coeff.length; i++) {
      const p = start + i * stride;
      this.rhs[p] -= coeff[i] * weight * error;
      for (let j = 0; j <= i; j++) {
        this.entries[p * this.width + (i - j) * stride] += coeff[i] * coeff[j] * weight * weight;
      }
    }
  }

  /** Banded Cholesky. A[i, j] with j <= i lives at i * width + i - j. */
  solve(damping: number): Float64Array {
    const { n, width: w, entries: a, rhs: x } = this;
    for (let i = 0; i < n; i++) {
      const base = i * w;
      const lo = Math.max(0, i - w + 1);
      let h = a[base] + damping;
      for (let j = lo; j < i; j++) {
        const ij = base + i - j;
        let v = a[ij];
        for (let k = 1; k <= j - lo; k++) v -= a[ij + k] * a[j * w + k];
        v /= a[j * w];
        a[ij] = v;
        h -= v * v;
        x[i] -= v * x[j];
      }
      if (!(h > 0)) throw new RangeError('Trajectory solve needs finite errors and positive damping');
      a[base] = Math.sqrt(h);
      x[i] /= a[base];
    }
    for (let i = n - 1; i >= 0; i--) {
      const hi = Math.min(n, i + w);
      for (let j = i + 1; j < hi; j++) x[i] -= a[j * w + j - i] * x[j];
      x[i] /= a[i * w];
    }
    return x;
  }
}

function differencing(p: TrajectoryProblem, frames: number[][], matrix?: NormalMatrix): number {
  const d = frames[0].length;
  let sum = 0;
  function apply(weights: readonly number[], coeff: readonly number[]): void {
    for (let t = 0; t <= frames.length - coeff.length; t++) {
      for (let c = 0; c < d; c++) {
        const w = 1 / weights[c];
        let v = 0;
        for (let k = 0; k < coeff.length; k++) v += frames[t + k][c] * coeff[k];
        const e = v * w;
        sum += e * e;
        matrix?.difference(t * d + c, d, coeff, e, w);
      }
    }
  }
  if (p.speed) apply(p.speed, [-1, 1]);
  apply(p.acceleration, [1, -2, 1]);
  if (p.jerk) apply(p.jerk, [-1, 3, -3, 1]);
  for (const bound of p.limits ?? []) {
    const { channel, order, from, to, min, max, tolerance } = bound;
    const coeff = order === 1 ? [-1, 1] : [1, -2, 1];
    for (let t = Math.max(1, from); t <= Math.min(frames.length - order, to); t++) {
      const first = t - 1;
      let v = 0;
      for (let k = 0; k < coeff.length; k++) v += frames[first + k][channel] * coeff[k];
      const violation = v - Math.min(max, Math.max(min, v));
      if (violation === 0) continue;
      const e = violation / tolerance;
      sum += e * e;
      matrix?.difference(first * d + channel, d, coeff, e, 1 / tolerance);
    }
  }
  return sum;
}

/** Differentiate each marker once per pose. Reuse the derivatives across
 * the three- and four-pose windows instead of rerunning forward kinematics. */
function markerLoss(markers: NonNullable<TrajectoryProblem['markers']>,
  rows: number[][], h: number, matrix?: NormalMatrix): number {
  const d = rows[0].length;
  const path = rows.map((row,t)=>[...markers.sample(t,row)]);
  const size = path[0].length;
  const check = (v: readonly number[]) => {
    if (v.length!==size) throw new RangeError('The marker count changed within the trajectory');
  };
  path.forEach(check);
  const derivatives = matrix && rows.map((row,t)=>row.map((v,k)=>{
    row[k] = v+h;
    const shifted = markers.sample(t,row);
    check(shifted);
    const col = Float64Array.from(shifted,(x,i)=>(x-path[t][i])/h);
    row[k] = v;
    return col;
  }));
  let total = 0;
  function apply(coeff: number[], tolerance: number) {
    const weights = coeff.map(x=>x/tolerance);
    for (let t=0; t<=rows.length-weights.length; t++) {
      const e = path[t].map((_,k)=>weights.reduce((s,w,j)=>s+w*path[t+j][k],0));
      for (const x of e) total += x*x;
      if (matrix && derivatives) {
        const columns = weights.flatMap((w,j)=>derivatives[t+j].map(col=>col.map(x=>x*w)));
        matrix.pose(d*t,e,columns);
      }
    }
  }
  apply([1,-2,1],markers.acceleration);
  apply([-1,3,-3,1],markers.jerk);
  return total;
}

/** Damped Gauss-Newton with backtracking. The finite difference is in the caller's control units. */
export function fitTrajectory(
  problem: TrajectoryProblem, iterations: number, onStep?: (step: FitStep) => void,
): number[][] {
  let frames = problem.seed.map(row => [...row]);
  const d = frames[0]?.length;
  if (!d || frames.some(row => row.length !== d)) throw new RangeError('A trajectory needs equally sized frames');
  for (const w of [problem.speed, problem.acceleration, problem.jerk]) {
    if (w && (w.length !== d || w.some(v => !(v > 0)))) throw new RangeError('Expected a positive tolerance per channel');
  }
  for (const b of problem.limits ?? []) {
    if (!Number.isInteger(b.channel) || b.channel < 0 || b.channel >= d || !(b.min <= b.max) ||
      !(b.tolerance > 0) || !Number.isInteger(b.from) || !Number.isInteger(b.to) || b.to < b.from) {
      throw new RangeError('Expected a valid channel, interval and tolerance for each difference limit');
    }
  }
  const markers = problem.markers;
  if (markers && (!(markers.acceleration>0) || !(markers.jerk>0))) {
    throw new RangeError('Expected positive tolerances for the marker paths');
  }
  let damping = 0.02;
  const h = 0.01;
  function loss(rows: number[][], matrix?: NormalMatrix): number {
    let total = differencing(problem, rows, matrix);
    if (markers) total += markerLoss(markers,rows,h,matrix);
    rows.forEach((row, t) => {
      function block(first: number, evaluate: ()=>readonly number[]) {
        const e = evaluate();
        for (const v of e) total += v * v;
        if (!matrix) return;
        const columns: Float64Array[] = [];
        for (let j=first; j<=t; j++) {
          const values = rows[j];
          for (let k=0; k<d; k++) {
            const v = values[k];
            values[k] = v+h;
            const ev = evaluate();
            values[k] = v;
            if (ev.length!==e.length) throw new RangeError('The residual count changed within a tick');
            const col = new Float64Array(e.length);
            for (let r=0; r<e.length; r++) col[r] = (ev[r]-e[r])/h;
            columns.push(col);
          }
        }
        matrix.pose(d*first,e,columns);
      }
      block(t,()=>problem.errors(t,row));
      const transition = problem.transition;
      if (t>0 && transition) block(t-1,()=>transition(t,rows[t-1],row));
    });
    return total;
  }
  for (let i = 0; i < iterations; i++) {
    // The last marker in a four-tick window can depend on the last
    // channel while the first one depends on the very first channel.
    const width = markers ? 4*d : (problem.jerk ? 3 : 2)*d+1;
    const matrix = new NormalMatrix(frames.length*d, width);
    const before = loss(frames, matrix);
    const delta = matrix.solve(damping);
    let after = before;
    for (let scale = 1; scale >= 1 / 64; scale /= 2) {
      const next = frames.map((row, t) => row.map((v, k) => v + delta[t * d + k] * scale));
      const candidate = loss(next);
      if (candidate < before) {
        after = candidate;
        frames = next;
        damping = Math.max(1e-5, damping * (scale >= 0.5 ? 0.45 : 1.5));
        break;
      }
    }
    if (after === before) damping *= 8;
    onStep?.({ iteration: i, error: after, gain: before - after, damping });
    if (after < 1e-10 || damping > 10 || (after < before && before - after < 1e-7 * before)) break;
  }
  return frames;
}
