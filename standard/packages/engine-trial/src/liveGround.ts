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
