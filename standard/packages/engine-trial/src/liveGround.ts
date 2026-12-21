/** Runtime geometry from the shared course. No station identifiers or events. */
import type { Vec3 } from '@pof-std/engine-motion';

export type XZ = [number, number];
type Footprint = { min: XZ; max: XZ };
export type Slab = Footprint & (
  | { type: 'box'; height: number }
  | { type: 'ramp'; axis: 'x' | 'z'; h0: number; h1: number }
);
export type Rock = { type: 'ellipsoid'; center: Vec3; radii: Vec3 };
export type Feature = Slab | Rock;

// Clearance rises quadratically with distance from a tread, in metres.
export const lipCurvature = 1.24;

export interface Course {
  stations: { primitives: Feature[] }[];
  look: {
    sunDirection: Vec3;
    sunColour: Vec3;
    sunIntensity: number;
    ambient: Vec3;
    sky: string;
  };
  cameras: {
    gameplay: { fovYDeg: number; pitchDownDeg: number; yawDeg: number; distance: number; targetOffset: Vec3 };
    side: { fovYDeg: number; offset: Vec3; lookAtOffset: Vec3 };
  };
}

export function slabHeight(p: Slab, x: number, z: number) {
  if (p.type === 'box') return p.height;
  const t = p.axis === 'x'
    ? (x - p.min[0]) / (p.max[0] - p.min[0])
    : (z - p.min[1]) / (p.max[1] - p.min[1]);
  return p.h0 + (p.h1 - p.h0) * t;
}

function overlaps(p: Feature, x: number, z: number, r: number) {
  if (p.type === 'ellipsoid') {
    return Math.abs(x - p.center[0]) <= r + p.radii[0] && Math.abs(z - p.center[2]) <= r + p.radii[2];
  }
  return x + r >= p.min[0] && x - r <= p.max[0] && z + r >= p.min[1] && z - r <= p.max[1];
}

/** Select just the features that can touch one actor before testing skin vertices. */
export class Ground {
  readonly features: readonly Feature[];

  constructor(features: readonly Feature[]) {
    this.features = features;
  }

  near(x: number, z: number, radius: number) {
    return new Ground(this.features.filter(p => overlaps(p, x, z, radius)));
  }

  height(x: number, z: number): number {
    let h = 0;
    for (let i = 0; i < this.features.length; i++) {
      const p = this.features[i];
      if (p.type === 'ellipsoid') {
        const u = (x - p.center[0]) / p.radii[0];
        const w = (z - p.center[2]) / p.radii[2];
        const d = 1 - u * u - w * w;
        if (d >= 0) h = Math.max(h, p.center[1] + p.radii[1] * Math.sqrt(d));
      } else if (x >= p.min[0] && x <= p.max[0] && z >= p.min[1] && z <= p.max[1]) {
        h = Math.max(h, slabHeight(p, x, z));
      }
    }
    return h;
  }

  /** Height seen by a swinging limb. A parabolic approach to an edge
   * gives it time to lift before its centre crosses the riser. On a
   * convex rock test several nested horizontal cross sections. */
  envelope(x: number, z: number, curvature = 1.2, rampCurvature?: number) {
    let result = 0;
    for (const p of this.features) {
      if (p.type === 'ellipsoid') {
        const [a,b,c] = p.radii;
        const u = x-p.center[0], w = z-p.center[2];
        const d = Math.hypot(u/a,w/c);
        const r = d > 0 ? Math.hypot(u,w)/d : 0;
        for (let j = 0; j <= 10; j++) {
          const s = j/10;
          const edge = Math.max(0,d-s)*r;
          result = Math.max(result,p.center[1] + b*Math.sqrt(1-s*s) - curvature*edge*edge);
        }
      } else if (p.type === 'ramp' && rampCurvature) {
        // Maximise height minus squared distance over the entire ramp.
        // On a plane the maximum lies uphill by slope/(2*curvature).
        // Clamp that point to the patch to round a crest continuously.
        const axis = p.axis === 'x' ? 0 : 1;
        const slope = (p.h1-p.h0)/(p.max[axis]-p.min[axis]);
        const ahead = slope/(2*rampCurvature);
        const u = Math.min(p.max[0],Math.max(p.min[0],x+(axis === 0 ? ahead : 0)));
        const v = Math.min(p.max[1],Math.max(p.min[1],z+(axis === 1 ? ahead : 0)));
        result = Math.max(result,slabHeight(p,u,v)-rampCurvature*((x-u)**2+(z-v)**2));
      } else {
        const u = Math.min(p.max[0], Math.max(x, p.min[0]));
        const v = Math.min(p.max[1], Math.max(z, p.min[1]));
        const d = (x-u)**2 + (z-v)**2;
        result = Math.max(result, slabHeight(p,u,v) - curvature*d);
      }
    }
    return result;
  }

  /** Fit an attitude across a support patch. Clip cliffs so they cannot turn
   * the whole body vertical. Clearance always uses the exact height instead. */
  normal(x: number, z: number, radius: number, maxSlope = 0.48): Vec3 {
    const a = (this.height(x - radius, z) - this.height(x + radius, z)) / (2 * radius);
    const b = (this.height(x, z - radius) - this.height(x, z + radius)) / (2 * radius);
    const up = Math.max(1, Math.hypot(a, b) / maxSlope);
    const k = 1 / Math.hypot(a, up, b);
    return [a * k, up * k, b * k];
  }
}
