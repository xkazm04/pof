import { GRAVITY } from '@pof-std/engine-motion';

// The solver works in centimetres and 60 Hz ticks.
const g = GRAVITY * 100 / 3600;
const flight = (t:number) =>
  (t>=2 && t<=7) || (t>=20 && t<=26) || (t>=45 && t<=47) || (t>=76 && t<=81) || t>=96;

/** Fit cubic B-spline control heights to the through keys. The second
 * derivative at knot i is the second difference of the control polygon.
 * Between knots it is linear, so bounding the knots bounds every subframe.
 * Apply Dykstra projections to the local triples, with a retained dual
 * correction for each constraint. The squared normal length is 1+4+1. */
export function settleLift(rows:number[][]):number[][] {
  const y = rows.map(r=>r[0]);
  const last = y.length-1;
  const dual = new Float64Array(y.length);
  const maxPasses = 100000;
  for (let pass=0; pass<maxPasses; pass++) {
    let peak = 0;
    for (let i=1;i<last;i++) {
      const above = (y[i-1]+y[i+1]-2*y[i]+g)/6;
      const step = flight(i) ? above : Math.min(above,-dual[i]);
      y[i-1] -= step;
      y[i] += 2*step;
      y[i+1] -= step;
      dual[i] += step;
      peak = Math.max(peak,Math.abs(step));
    }
    if (peak<1e-12) break;
    if (pass+1===maxPasses) throw new Error('Height projection did not converge');
  }
  // Store the interpolated heights so the fit file remains a list of
  // actual poses. Start with level load and end in free flight.
  return rows.map((r,i)=>{
    const d = i===0 ? 0 : i===last ? -g : y[i-1]+y[i+1]-2*y[i];
    return [y[i]+d/6,...r.slice(1)];
  });
}

/** Recover knot accelerations from the recorded poses. Matching the two
 * tangent velocities gives the tridiagonal system with rows (1,4,1). */
export function liftSpline(y:number[]) {
  const last = y.length-1;
  const d = new Float64Array(y.length);
  const c = new Float64Array(y.length);
  d[last] = -g;
  for (let i=1;i<last;i++) {
    c[i] = 1/(4-c[i-1]);
    d[i] = (6*(y[i-1]+y[i+1]-2*y[i])-d[i-1])*c[i];
  }
  for (let i=last-1;i>0;i--) d[i] -= c[i]*d[i+1];
  function height(t:number) {
    if (t<=0) return y[0];
    if (t>=last) return y[last];
    const i = Math.floor(t);
    const b = t-i, a = 1-b;
    return a*y[i]+b*y[i+1]+((a*a-1)*a*d[i]+(b*b-1)*b*d[i+1])/6;
  }
  return { height, loads:Array.from(d,v=>1+v/g) };
}
