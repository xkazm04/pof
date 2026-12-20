/**
 * The capsule preview: a pose drawn as one capsule per bone, front and side views side by side, for the early motion
 * checks before the generated body exists (the owner's first checkpoint watches this figure walk and lift). Node
 * only: it draws with engine-cook's flat rasteriser, which is not browser-safe, so this is the one file of
 * engine-motion that depends on engine-cook and `index.ts` does not export it. Writing frames to a video is Task 4's.
 *
 * The views are orthographic and fixed on the first pose's root (so travel shows as movement across the frame), lit
 * by the rasteriser's fixed light from the camera's upper left. A thin ground slab at y = 0 shows the soles' contact.
 * Colours: the left side warm, the right side cool, the midline grey, the head light.
 */
import { rasterize, type RasterMesh, type RawImage } from '@pof-std/engine-cook';
import { worldTransforms, type Pose } from './pose.ts';
import { affineCompose, affineMultiply, affineTransformPoint, type Vec3 } from './quat.ts';
import { HUMANOID_RIG, JOINT_INDEX, JOINT_NAMES, type JointName, type RigInstance } from './rig.ts';

/** The background colour of every preview frame. */
export const PREVIEW_BACKGROUND: readonly [number, number, number, number] = [236, 233, 226, 255];

const VIEW_HEIGHT = 480;
const VIEW_WIDTH = 320;
/** The vertical span a view shows, in metres, from 0.1 below the ground. */
const SPAN = 2.2;

/** The colour strip the capsules sample: midline, left, right, head, ground, the ground's second tile colour, a carried sack. */
const SWATCHES = [[150, 156, 168], [214, 120, 64], [62, 146, 160], [236, 205, 178], [120, 112, 100], [150, 142, 128], [196, 172, 120]] as const;
const MIDLINE = 0, LEFT = 1, RIGHT = 2, HEAD = 3, GROUND = 4, GROUND_ALT = 5, SACK = 6;
const TEXTURE: RawImage = { width: SWATCHES.length, height: 1, rgba: Uint8Array.from(SWATCHES.flatMap((c) => [...c, 255])) };
const swatchU = (k: number): number => (k + 0.5) / SWATCHES.length;

/**
 * Capsule radii (design, fractions of a 1.75 m stature, scaled with the body), keyed by the base name of the joint
 * that ends each bone: the bone from a joint's parent to the joint.
 */
const RADIUS: Readonly<Record<string, number>> = {
  pelvis: 0, spine1: 0.085, spine2: 0.09, chest: 0.095, neck: 0.08, head: 0.04,
  clavicle: 0.035, upperarm: 0.035, 'upperarm.twist': 0.042, forearm: 0.042, 'forearm.twist': 0.034, hand: 0.032,
  thumb1: 0.012, thumb2: 0.011, thumb3: 0.009,
  index1: 0.011, index2: 0.01, index3: 0.008, middle1: 0.011, middle2: 0.01, middle3: 0.008,
  ring1: 0.011, ring2: 0.01, ring3: 0.008, pinky1: 0.01, pinky2: 0.009, pinky3: 0.007,
  thigh: 0.06, shin: 0.06, foot: 0.045, toe: 0.035,
};
const HEAD_RADIUS = 0.095;
const TOE_RADIUS = 0.03;
/** Joints that end no drawn bone: the face sits inside the head capsule, the apron is a garment. */
const UNDRAWN = /^(root|jaw|eye|lid|brow|mouth|cheek|apron)/;

const baseName = (name: string): string => name.replace(/\.(l|r|back)$/, '');
const swatchOf = (name: string): number => (name.endsWith('.l') ? LEFT : name.endsWith('.r') ? RIGHT : MIDLINE);

/** A low-poly capsule from `a` to `b` of radius `r`: a cylinder with hemispherical ends (a sphere when a = b). */
function capsule(a: Vec3, b: Vec3, r: number, swatch: number): RasterMesh {
  const AROUND = 10;
  const CAP = 3;
  let d: Vec3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const len = Math.hypot(d[0], d[1], d[2]);
  d = len > 1e-9 ? [d[0] / len, d[1] / len, d[2] / len] : [0, 1, 0];
  // Two directions perpendicular to the axis.
  const helper: Vec3 = Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  let u: Vec3 = [d[1] * helper[2] - d[2] * helper[1], d[2] * helper[0] - d[0] * helper[2], d[0] * helper[1] - d[1] * helper[0]];
  const ul = Math.hypot(u[0], u[1], u[2]);
  u = [u[0] / ul, u[1] / ul, u[2] / ul];
  const v: Vec3 = [d[1] * u[2] - d[2] * u[1], d[2] * u[0] - d[0] * u[2], d[0] * u[1] - d[1] * u[0]];
  // Rings from the pole beyond a to the pole beyond b: [centre, ring radius].
  const rings: [Vec3, number][] = [];
  for (let k = 0; k <= CAP; k++) {
    const th = -Math.PI / 2 + (k / CAP) * (Math.PI / 2);
    rings.push([[a[0] + d[0] * r * Math.sin(th), a[1] + d[1] * r * Math.sin(th), a[2] + d[2] * r * Math.sin(th)], r * Math.cos(th)]);
  }
  for (let k = 0; k <= CAP; k++) {
    const th = (k / CAP) * (Math.PI / 2);
    rings.push([[b[0] + d[0] * r * Math.sin(th), b[1] + d[1] * r * Math.sin(th), b[2] + d[2] * r * Math.sin(th)], r * Math.cos(th)]);
  }
  const positions = new Float32Array(rings.length * AROUND * 3);
  rings.forEach(([c, rr], k) => {
    for (let j = 0; j < AROUND; j++) {
      const ph = (j / AROUND) * 2 * Math.PI;
      const cs = Math.cos(ph) * rr, sn = Math.sin(ph) * rr;
      positions.set([c[0] + u[0] * cs + v[0] * sn, c[1] + u[1] * cs + v[1] * sn, c[2] + u[2] * cs + v[2] * sn], (k * AROUND + j) * 3);
    }
  });
  const indices: number[] = [];
  for (let k = 0; k + 1 < rings.length; k++) {
    for (let j = 0; j < AROUND; j++) {
      const p0 = k * AROUND + j, p1 = k * AROUND + ((j + 1) % AROUND);
      const q0 = p0 + AROUND, q1 = p1 + AROUND;
      indices.push(p0, q0, p1, p1, q0, q1);
    }
  }
  const uvs = new Float32Array((positions.length / 3) * 2);
  for (let i = 0; i < uvs.length; i += 2) {
    uvs[i] = swatchU(swatch);
    uvs[i + 1] = 0.5;
  }
  return { positions, uvs, indices: Uint32Array.from(indices) };
}

/** An axis-aligned box from `lo` to `hi`. */
function box(lo: Vec3, hi: Vec3, swatch: number): RasterMesh {
  const positions = new Float32Array(8 * 3);
  for (let i = 0; i < 8; i++) positions.set([i & 1 ? hi[0] : lo[0], i & 2 ? hi[1] : lo[1], i & 4 ? hi[2] : lo[2]], i * 3);
  const faces = [[0, 1, 3, 2], [4, 6, 7, 5], [0, 4, 5, 1], [2, 3, 7, 6], [0, 2, 6, 4], [1, 5, 7, 3]];
  const indices = Uint32Array.from(faces.flatMap(([a, b, c, d]) => [a, b, c, a, c, d]));
  const uvs = new Float32Array(16).map((_, i) => (i % 2 === 0 ? swatchU(swatch) : 0.5));
  return { positions, uvs, indices };
}

/** The capsules of one pose, in the world (the root's placement applied). */
export function figureMeshes(p: Pose, rig: RigInstance): RasterMesh[] {
  return figure(p, rig);
}

function figure(p: Pose, rig: RigInstance): RasterMesh[] {
  const obj = worldTransforms(p, rig);
  const rootM = new Float64Array(12);
  affineCompose(rootM, 0, p.root.rotation, p.root.position);
  const world = new Float64Array(obj.length);
  for (let i = 0; i < JOINT_NAMES.length; i++) affineMultiply(world, i * 12, rootM, 0, obj, i * 12);
  const at = (name: JointName): Vec3 => {
    const o = JOINT_INDEX[name] * 12;
    return [world[o + 9], world[o + 10], world[o + 11]];
  };
  const k = rig.measurements.height / 1.75;
  const meshes: RasterMesh[] = [];
  for (const j of HUMANOID_RIG.joints) {
    if (j.parent === null || j.parent === 'root' || UNDRAWN.test(j.name)) continue;
    const r = RADIUS[baseName(j.name)];
    if (r > 0) meshes.push(capsule(at(j.parent), at(j.name), r * k, swatchOf(j.name)));
  }
  // The head, from the skull joint to the crown, inset by its radius so the top of the capsule is the crown.
  const head = at('head');
  const crown = affineTransformPoint(world, JOINT_INDEX.head * 12, rig.landmarks.crown.offset);
  const hr = HEAD_RADIUS * k;
  const up: Vec3 = [crown[0] - head[0], crown[1] - head[1], crown[2] - head[2]];
  const ul = Math.hypot(up[0], up[1], up[2]);
  const inset = Math.min(1, hr / ul);
  meshes.push(capsule(head, [crown[0] - up[0] * inset, crown[1] - up[1] * inset, crown[2] - up[2] * inset], hr, HEAD));
  for (const side of ['l', 'r'] as const) {
    const toe = `toe.${side}` as const;
    const tip = affineTransformPoint(world, JOINT_INDEX[toe] * 12, rig.landmarks[`toeTip.${side}`].offset);
    meshes.push(capsule(at(toe), tip, TOE_RADIUS * k, swatchOf(toe)));
  }
  return meshes;
}

/**
 * One preview frame per pose: the front view (camera on +Z, facing the figure) on the left half and the side view
 * (camera on the figure's left, +X) on the right half, each 320 x 480 pixels at 480 / 2.2 pixels per metre. The same
 * poses give the same pixels.
 */
export function previewFrames(poses: readonly Pose[], rig: RigInstance): RawImage[] {
  if (poses.length === 0) return [];
  const anchor = poses[0].root.position;
  const centre: [number, number, number] = [anchor[0], SPAN / 2 - 0.1, anchor[2]];
  const ground = box([anchor[0] - 1.2, -0.02, anchor[2] - 1.2], [anchor[0] + 1.2, 0, anchor[2] + 1.2], GROUND);
  const scale = VIEW_HEIGHT / SPAN;
  return poses.map((p) => {
    const meshes = [ground, ...figure(p, rig)];
    const views = [0, 90].map((azimuthDegrees) =>
      rasterize(meshes, TEXTURE, { azimuthDegrees, width: VIEW_WIDTH, height: VIEW_HEIGHT, scale, centre }, { background: [...PREVIEW_BACKGROUND], shade: true }),
    );
    const W = VIEW_WIDTH * 2;
    const rgba = new Uint8Array(W * VIEW_HEIGHT * 4);
    views.forEach((img, k) => {
      for (let y = 0; y < VIEW_HEIGHT; y++) rgba.set(img.rgba.subarray(y * VIEW_WIDTH * 4, (y + 1) * VIEW_WIDTH * 4), (y * W + k * VIEW_WIDTH) * 4);
    });
    return { width: W, height: VIEW_HEIGHT, rgba };
  });
}

// ---------------------------------------------------------------------------------------------------------------------
// Views for the motion films: a camera that can follow, look down, and show a ground of tiles and contact marks.

/** An orthographic view: azimuth as `rasterize` takes it, an elevation (degrees, looking down), the world point at the centre. */
export interface CapsuleView {
  readonly azimuthDegrees: number;
  readonly elevationDegrees?: number;
  readonly centre: Vec3;
  readonly width: number;
  readonly height: number;
  /** Pixels per metre. */
  readonly scale: number;
}

/** A dot drawn over the picture at a world point (a locked foot's contact, a target), `radius` in pixels. */
export interface PreviewMark {
  readonly at: Vec3;
  readonly rgb: readonly [number, number, number];
  readonly radius: number;
}

/** A carried object drawn as a capsule from `a` to `b` (the sack). */
export function sackMesh(a: Vec3, b: Vec3, radius: number): RasterMesh {
  return capsule(a, b, radius, SACK);
}

/**
 * A ground of square tiles, `tile` metres, in two colours, covering `half` metres either side of `centre` on y = 0
 * (2 cm thick), so travel shows against the floor when the camera follows.
 */
export function groundTiles(centre: Vec3, half: number, tile: number): RasterMesh[] {
  const out: RasterMesh[] = [];
  const x0 = Math.floor((centre[0] - half) / tile);
  const z0 = Math.floor((centre[2] - half) / tile);
  const n = Math.ceil((2 * half) / tile) + 1;
  for (let i = 0; i < n; i++) {
    for (let k = 0; k < n; k++) {
      const x = (x0 + i) * tile;
      const z = (z0 + k) * tile;
      out.push(box([x, -0.02, z], [x + tile, 0, z + tile], (x0 + i + z0 + k) % 2 === 0 ? GROUND : GROUND_ALT));
    }
  }
  return out;
}

/** The point as the elevated camera sees it, expressed for the level rasteriser: turned about the screen's horizontal axis through the centre. */
function elevate(p: Vec3, v: CapsuleView): Vec3 {
  const b = ((v.elevationDegrees ?? 0) * Math.PI) / 180;
  if (b === 0) return p;
  const a = (v.azimuthDegrees * Math.PI) / 180;
  const rt: Vec3 = [Math.cos(a), 0, -Math.sin(a)];
  const tc: Vec3 = [Math.sin(a), 0, Math.cos(a)];
  const d: Vec3 = [p[0] - v.centre[0], p[1] - v.centre[1], p[2] - v.centre[2]];
  const r = d[0] * rt[0] + d[2] * rt[2];
  const t = d[0] * tc[0] + d[2] * tc[2];
  const y = d[1] * Math.cos(b) - t * Math.sin(b);
  const depth = t * Math.cos(b) + d[1] * Math.sin(b);
  return [v.centre[0] + rt[0] * r + tc[0] * depth, v.centre[1] + y, v.centre[2] + rt[2] * r + tc[2] * depth];
}

/** Where a world point lands in the view's pixels. */
export function projectToView(p: Vec3, v: CapsuleView): [number, number] {
  const q = elevate(p, v);
  const a = (v.azimuthDegrees * Math.PI) / 180;
  const dx = q[0] - v.centre[0];
  const dz = q[2] - v.centre[2];
  return [v.width / 2 + (dx * Math.cos(a) - dz * Math.sin(a)) * v.scale, v.height / 2 - (q[1] - v.centre[1]) * v.scale];
}

/** Draws the meshes through the view (lit as `previewFrames` is), then the marks over them. Deterministic. */
export function renderView(meshes: readonly RasterMesh[], v: CapsuleView, marks: readonly PreviewMark[] = []): RawImage {
  const placed = meshes.map((m): RasterMesh => {
    const positions = new Float32Array(m.positions.length);
    for (let i = 0; i < positions.length; i += 3) positions.set(elevate([m.positions[i], m.positions[i + 1], m.positions[i + 2]], v), i);
    return { positions, uvs: m.uvs, indices: m.indices };
  });
  const img = rasterize(placed, TEXTURE, { azimuthDegrees: v.azimuthDegrees, width: v.width, height: v.height, scale: v.scale, centre: [...v.centre] }, { background: [...PREVIEW_BACKGROUND], shade: true });
  for (const m of marks) {
    const [cx, cy] = projectToView(m.at, v);
    const r = m.radius;
    for (let y = Math.floor(cy - r); y <= Math.ceil(cy + r); y++) {
      for (let x = Math.floor(cx - r); x <= Math.ceil(cx + r); x++) {
        if (x < 0 || y < 0 || x >= img.width || y >= img.height || (x + 0.5 - cx) ** 2 + (y + 0.5 - cy) ** 2 > r * r) continue;
        img.rgba.set([...m.rgb, 255], (y * img.width + x) * 4);
      }
    }
  }
  return img;
}
