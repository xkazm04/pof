/**
 * Plane geometry on the world's x/z plane and the yaw convention the planners share.
 *
 * Yaw: 0 looks toward +z, positive yaw turns toward +x, so the direction of yaw `a` is
 * (sin a, cos a). A rotation by `a` about +Y (right-handed) maps the local +z axis onto that
 * direction and the local +x axis onto (cos a, -sin a). Quaternions are (x, y, z, w).
 */

export type Vec2 = [number, number];

/** The yaw that looks along (dx, dz). */
export function yawOf(dx: number, dz: number): number {
  return Math.atan2(dx, dz);
}

/** The unit quaternion (x, y, z, w) of a rotation by `yaw` about +Y. */
export function yawQuat(yaw: number): [number, number, number, number] {
  return [0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2)];
}

/** The yaw of a rotation about +Y given as a quaternion (x, y, z, w); throws for one that also tilts (a grounded rock's). */
export function quatYaw(q: readonly number[]): number {
  if (Math.abs(q[0]) > 1e-12 || Math.abs(q[2]) > 1e-12) throw new RangeError(`quatYaw: ${q.join(', ')} is not a turn about +Y alone`);
  return 2 * Math.atan2(q[1], q[3]);
}

/**
 * The yaw of any rotation that turns about +Y first and then tilts about a level axis (a grounded rock's, grounding.ts):
 * the twist about +Y of the quaternion, exactly that first turn. For a turn about +Y alone it equals `quatYaw`.
 */
export function twistYaw(q: readonly number[]): number {
  return 2 * Math.atan2(q[1], q[3]);
}

/** A local x/z offset turned by `yaw` (see the convention above). */
export function rotate(x: number, z: number, yaw: number): Vec2 {
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  return [x * c + z * s, -x * s + z * c];
}

/** Wraps an angle into (-pi, pi]. */
export function wrapAngle(a: number): number {
  let r = a % (2 * Math.PI);
  if (r <= -Math.PI) r += 2 * Math.PI;
  else if (r > Math.PI) r -= 2 * Math.PI;
  return r;
}

/** The four world corners of a local rectangle (corners min/min, max/min, max/max, min/max) scaled, turned by `yaw` and moved to `at`. */
export function placedRect(min: Vec2, max: Vec2, at: Vec2, yaw: number, scale = 1): Vec2[] {
  const local: Vec2[] = [[min[0], min[1]], [max[0], min[1]], [max[0], max[1]], [min[0], max[1]]];
  return local.map(([x, z]) => {
    const [rx, rz] = rotate(x * scale, z * scale, yaw);
    return [at[0] + rx, at[1] + rz];
  });
}

/** The axis-aligned bounds of a point set: [minX, minZ, maxX, maxZ]. */
export function boundsOf(points: readonly Vec2[]): [number, number, number, number] {
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (const [x, z] of points) {
    if (x < x0) x0 = x;
    if (z < z0) z0 = z;
    if (x > x1) x1 = x;
    if (z > z1) z1 = z;
  }
  return [x0, z0, x1, z1];
}

/** Squared distance from (x, z) to the segment a-b. */
export function segmentDistSq(x: number, z: number, a: Vec2, b: Vec2): number {
  const vx = b[0] - a[0], vz = b[1] - a[1];
  const len2 = vx * vx + vz * vz;
  let t = len2 > 0 ? ((x - a[0]) * vx + (z - a[1]) * vz) / len2 : 0;
  if (t < 0) t = 0;
  else if (t > 1) t = 1;
  const px = a[0] + vx * t - x, pz = a[1] + vz * t - z;
  return px * px + pz * pz;
}

/** Whether the point lies inside the convex polygon (either winding). */
export function insideConvex(x: number, z: number, poly: readonly Vec2[]): boolean {
  let sign = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const c = (b[0] - a[0]) * (z - a[1]) - (b[1] - a[1]) * (x - a[0]);
    if (c !== 0) {
      if (sign === 0) sign = Math.sign(c);
      else if (Math.sign(c) !== sign) return false;
    }
  }
  return true;
}

function segmentsCross(a: Vec2, b: Vec2, c: Vec2, d: Vec2): boolean {
  const o = (p: Vec2, q: Vec2, r: Vec2): number => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  const d1 = o(c, d, a), d2 = o(c, d, b), d3 = o(a, b, c), d4 = o(a, b, d);
  return ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0));
}

/** The distance between two convex polygons; 0 when they touch or overlap. */
export function polygonDistance(p: readonly Vec2[], q: readonly Vec2[]): number {
  if (p.some(([x, z]) => insideConvex(x, z, q)) || q.some(([x, z]) => insideConvex(x, z, p))) return 0;
  let best = Infinity;
  for (let i = 0; i < p.length; i++) {
    const a = p[i], b = p[(i + 1) % p.length];
    for (let j = 0; j < q.length; j++) {
      const c = q[j], d = q[(j + 1) % q.length];
      if (segmentsCross(a, b, c, d)) return 0;
      best = Math.min(best, segmentDistSq(c[0], c[1], a, b), segmentDistSq(a[0], a[1], c, d));
    }
  }
  return Math.sqrt(best);
}

/** The distance from the segment a-b to a convex polygon; 0 when it touches or enters it. */
export function segmentPolygonDistance(a: Vec2, b: Vec2, poly: readonly Vec2[]): number {
  if (insideConvex(a[0], a[1], poly) || insideConvex(b[0], b[1], poly)) return 0;
  let best = Infinity;
  for (let i = 0; i < poly.length; i++) {
    const c = poly[i], d = poly[(i + 1) % poly.length];
    if (segmentsCross(a, b, c, d)) return 0;
    best = Math.min(best, segmentDistSq(c[0], c[1], a, b), segmentDistSq(a[0], a[1], c, d), segmentDistSq(b[0], b[1], c, d));
  }
  return Math.sqrt(best);
}

/** The distance from a convex polygon to the circle of radius `r` round `c`; 0 when the circle touches or crosses it. */
export function ringDistance(poly: readonly Vec2[], c: Vec2, r: number): number {
  let near = insideConvex(c[0], c[1], poly) ? 0 : Infinity;
  let far = 0;
  for (let i = 0; i < poly.length; i++) {
    if (near > 0) near = Math.min(near, Math.sqrt(segmentDistSq(c[0], c[1], poly[i], poly[(i + 1) % poly.length])));
    far = Math.max(far, Math.hypot(poly[i][0] - c[0], poly[i][1] - c[1]));
  }
  if (r < near) return near - r;
  if (r > far) return r - far;
  return 0;
}

/** The length of a polyline. */
export function polylineLength(points: readonly Vec2[]): number {
  let n = 0;
  for (let i = 1; i < points.length; i++) n += Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]);
  return n;
}
