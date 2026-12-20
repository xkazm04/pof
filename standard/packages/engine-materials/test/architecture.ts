/**
 * The swatch sheet's architectural fixtures: an L-shaped corner and a small shopfront, as axis-aligned boxes on a
 * ground plane, ray cast with a perspective camera and shaded by `shadeLit` with a sun visibility from a shadow ray.
 * Spheres alone hide what a town is made of: walls, ground and roofs, where two shaded walls of a corner share the
 * same normal y and a storefront in shade must still read (ledger R48, Astra round 10).
 *
 * Only for the picture a person looks at; nothing here is normative.
 */
import { REFERENCE_MATERIALS, shadeLit, skyColor, toDisplay, type LightInputs, type LookDefinition, type SurfaceInputs, type Vec3 } from '../src/index.ts';

interface Box {
  min: Vec3;
  max: Vec3;
  surface: SurfaceInputs;
}

interface Hit {
  t: number;
  normal: Vec3;
  surface: SurfaceInputs;
}

const byId = (id: string): SurfaceInputs => REFERENCE_MATERIALS.find((m) => m.id === id)!.surface;
const flat = (base: Vec3, family: SurfaceInputs['family'], roughness = 0.9): SurfaceInputs =>
  ({ baseColor: base, baseColorCoarse: base, normal: [0, 1, 0], geometricNormal: [0, 1, 0], roughness, metallic: 0, occlusion: 1, emissive: [0, 0, 0], ...(family ? { family } : {}) });

const PLASTER = byId('plaster');
const TIMBER = byId('timber');
const PAVING = flat([0.3, 0.28, 0.25], 'stone', 0.85);
const ROOF = flat([0.36, 0.11, 0.06], 'painted', 0.8);
const AWNING = flat([0.55, 0.13, 0.08], 'fabric');
const INTERIOR = flat([0.06, 0.045, 0.035], 'timber');
const SHUTTER = flat([0.03, 0.2, 0.22], 'painted', 0.7);

const box = (min: Vec3, max: Vec3, surface: SurfaceInputs): Box => ({ min, max, surface });

/** An L-shaped house: two wings meeting at the origin, walls of plaster, a timber sill band and a flat roof slab. */
const L_CORNER: Box[] = [
  box([0, 0, 0], [7, 3.2, 2.4], PLASTER),
  box([0, 0, 0], [2.4, 4.2, 7], PLASTER),
  box([-0.15, 3.2, -0.15], [7.15, 3.45, 2.55], ROOF),
  box([-0.15, 4.2, -0.15], [2.55, 4.45, 7.15], ROOF),
  box([-0.05, 0, -0.05], [7.05, 0.35, 2.45], TIMBER),
  box([-0.05, 0, -0.05], [2.45, 0.35, 7.05], TIMBER),
  box([3, 1.2, -0.12], [3.25, 2.3, 0], SHUTTER),
  box([4.25, 1.2, -0.12], [4.5, 2.3, 0], SHUTTER),
  box([-0.12, 1.4, 3.5], [0, 2.5, 3.75], SHUTTER),
  box([-0.12, 1.4, 4.75], [0, 2.5, 5], SHUTTER),
];

/**
 * A shopfront whose front faces -z, away from the sun: plaster piers and lintel round an opening, a dark interior a
 * metre behind it, a timber counter in the opening, and a fabric awning over it.
 */
const SHOPFRONT: Box[] = [
  box([0, 0, 0], [1.2, 3.6, 3], PLASTER),
  box([4.2, 0, 0], [5.4, 3.6, 3], PLASTER),
  box([1.2, 2.5, 0], [4.2, 3.6, 3], PLASTER),
  box([1.2, 0, 1], [4.2, 2.5, 3], INTERIOR),
  box([1.3, 0, -0.1], [4.1, 0.95, 0.5], TIMBER),
  box([0.9, 2.35, -1.3], [4.5, 2.45, 0], AWNING),
  box([-0.2, 3.6, -0.2], [5.6, 3.85, 3.2], ROOF),
  box([0.2, 0, -0.05], [1, 0.4, 0], TIMBER),
  box([4.4, 0, -0.05], [5.2, 0.4, 0], TIMBER),
];

function hitBox(o: Vec3, d: Vec3, b: Box): Hit | undefined {
  let near = -Infinity;
  let far = Infinity;
  let axis = 0;
  for (let i = 0; i < 3; i++) {
    if (Math.abs(d[i]) < 1e-12) {
      if (o[i] < b.min[i] || o[i] > b.max[i]) return undefined;
      continue;
    }
    let t0 = (b.min[i] - o[i]) / d[i];
    let t1 = (b.max[i] - o[i]) / d[i];
    if (t0 > t1) [t0, t1] = [t1, t0];
    if (t0 > near) {
      near = t0;
      axis = i;
    }
    far = Math.min(far, t1);
  }
  if (near > far || near <= 1e-4) return undefined;
  const normal: [number, number, number] = [0, 0, 0];
  normal[axis] = d[axis] > 0 ? -1 : 1;
  return { t: near, normal, surface: b.surface };
}

function trace(boxes: readonly Box[], o: Vec3, d: Vec3): Hit | undefined {
  let best: Hit | undefined;
  for (const b of boxes) {
    const h = hitBox(o, d, b);
    if (h && (!best || h.t < best.t)) best = h;
  }
  if (d[1] < -1e-9) {
    const t = -o[1] / d[1];
    if (t > 1e-4 && (!best || t < best.t)) best = { t, normal: [0, 1, 0], surface: PAVING };
  }
  return best;
}

export interface Fixture {
  text: string;
  boxes: readonly Box[];
  eye: Vec3;
  target: Vec3;
}

export const ARCHITECTURE: readonly Fixture[] = [
  { text: 'L corner, the shaded side', boxes: L_CORNER, eye: [-7.5, 2, -6.5], target: [2, 2, 2] },
  { text: 'L corner, the sun side', boxes: L_CORNER, eye: [11, 3, 10], target: [3, 1.8, 3] },
  { text: 'shopfront in shade', boxes: SHOPFRONT, eye: [0.5, 1.7, -6.5], target: [2.7, 1.7, 1] },
];

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const unit = (v: Vec3): Vec3 => {
  const l = Math.hypot(v[0], v[1], v[2]);
  return [v[0] / l, v[1] / l, v[2] / l];
};
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/**
 * One display pixel of a fixture at screen position (sx, sy), each in -1..1 (y up), for an image of aspect `aspect`
 * (width over height), with a vertical field of view of 50 degrees.
 */
export function architecturePixel(look: LookDefinition, light: LightInputs, f: Fixture, sx: number, sy: number, aspect: number): readonly number[] {
  const forward = unit(sub(f.target, f.eye));
  const right = unit(cross(forward, [0, 1, 0]));
  const up = cross(right, forward);
  const k = Math.tan((25 * Math.PI) / 180);
  const d = unit([
    forward[0] + right[0] * sx * k * aspect + up[0] * sy * k,
    forward[1] + right[1] * sx * k * aspect + up[1] * sy * k,
    forward[2] + right[2] * sx * k * aspect + up[2] * sy * k,
  ]);
  const hit = trace(f.boxes, f.eye, d);
  if (!hit) return toDisplay(look, skyColor(look, light, d), light.exposure);
  const p: Vec3 = [f.eye[0] + d[0] * hit.t, f.eye[1] + d[1] * hit.t, f.eye[2] + d[2] * hit.t];
  const lifted: Vec3 = [p[0] + hit.normal[0] * 1e-3, p[1] + hit.normal[1] * 1e-3, p[2] + hit.normal[2] * 1e-3];
  const facing = hit.normal[0] * light.sunDirection[0] + hit.normal[1] * light.sunDirection[1] + hit.normal[2] * light.sunDirection[2] > 0;
  const sunVisibility = facing && !trace(f.boxes, lifted, light.sunDirection) ? 1 : 0;
  const surface: SurfaceInputs = { ...hit.surface, normal: hit.normal, geometricNormal: hit.normal };
  const view: Vec3 = [-d[0], -d[1], -d[2]];
  return shadeLit(look, surface, { ...light, sunVisibility, view, distance: hit.t, height: p[1], cameraHeight: f.eye[1] }).display;
}
