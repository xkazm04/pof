/**
 * `trial:character -- turnaround`: the generated body (engine-character's `buildBody`) posed through engine-motion's
 * forward kinematics, skinned on the CPU with the boundary's arithmetic (engine-render3d's `skinPositions`) and drawn
 * with engine-cook's flat rasteriser: front, three-quarter, side and back views on one PNG, flat-shaded by a fixed
 * light so the form reads. `--closeup` draws instead the shoulder, armpit, elbow, knee and wrist at the deformation
 * tests' extreme poses.
 *
 * The named poses are picture fixtures, not motion data: anatomical angle tables (degrees, `[flex, abduct, twist]`
 * from the neutral pose) turned into rotations by `localRotation` only.
 */
import { writeFileSync } from 'node:fs';
import { APPRENTICE, BODY_TOPOLOGY, LABELS, MILLER, buildBody, scaled, type BodyMeasurements, type SkinnedMesh } from '@pof-std/engine-character';
import { encodePng, rasterize, type RasterMesh, type RawImage } from '@pof-std/engine-cook';
import {
  JOINT_INDEX,
  REST_ANGLES,
  localRotation,
  palette,
  restPose,
  rigFor,
  worldTransforms,
  type AnatomicalAngles,
  type JointName,
  type Pose,
  type RigInstance,
  type Vec3,
} from '@pof-std/engine-motion';
import { skinPositions } from '@pof-std/engine-render3d';

export const USAGE = 'usage: trial:character -- turnaround --body miller|apprentice [--scale <k>] [--pose <name>] [--closeup] --out <png>';

export type Angles = Partial<Record<JointName, AnatomicalAngles>>;
const both = (base: string, a: AnatomicalAngles): Angles => ({ [`${base}.l`]: a, [`${base}.r`]: a }) as Angles;

/**
 * The upper arm's abduction that lets a hanging arm clear the trunk: the smallest whole degree at which the elbow and
 * the wrist, less the arm's own radius there, stand 1 cm outside the trunk's surface at their height. Measured on the
 * generated body, whose trunk is built from the chest, waist and hip girths (so it is computed from the girths).
 */
export function relaxedAbduction(mesh: SkinnedMesh, rig: RigInstance): number {
  const P = mesh.positions;
  const trunk = new Set(['pelvis', 'abdomen', 'chest'].map((l) => LABELS.indexOf(l as (typeof LABELS)[number])));
  const halfWidth = (y: number): number => {
    let w = 0;
    for (let v = 0; v < mesh.labels.length; v++) if (trunk.has(mesh.labels[v]) && Math.abs(P[v * 3 + 1] - y) < 0.015) w = Math.max(w, Math.abs(P[v * 3]));
    return w;
  };
  const ringRadius = (ring: string, joint: JointName): number => {
    const o = JOINT_INDEX[joint] * 12;
    const c: Vec3 = [rig.restWorld[o + 9], rig.restWorld[o + 10], rig.restWorld[o + 11]];
    return Math.max(...BODY_TOPOLOGY.rings.get(ring)!.map((v) => Math.hypot(P[v * 3] - c[0], P[v * 3 + 1] - c[1], P[v * 3 + 2] - c[2])));
  };
  const rElbow = ringRadius('arm.l:e2', 'forearm.l');
  const rWrist = ringRadius('arm.l:w', 'hand.l');
  for (let a = 0; a <= 45; a++) {
    const pose = posed(rig, { 'upperarm.l': [0, a, 0], 'forearm.l': [10, 0, 0] });
    const w = worldTransforms(pose, rig);
    const at = (j: JointName): Vec3 => [w[JOINT_INDEX[j] * 12 + 9], w[JOINT_INDEX[j] * 12 + 10], w[JOINT_INDEX[j] * 12 + 11]];
    const e = at('forearm.l');
    const h = at('hand.l');
    if (e[0] - rElbow >= halfWidth(e[1]) + 0.01 && h[0] - rWrist >= halfWidth(h[1]) + 0.01) return a;
  }
  return 45;
}

/** The named poses for a body (the relaxed abduction depends on the body). */
export function namedPoses(mesh: SkinnedMesh, rig: RigInstance): Record<string, Angles> {
  const hang = relaxedAbduction(mesh, rig);
  return {
    // The bind pose: the A-pose of REST_ANGLES.
    rest: {},
    // Arms hanging, abducted just enough to clear the trunk, elbows a little bent, palms to the thighs.
    'neutral-relaxed': { ...both('upperarm', [0, hang, 0]), ...both('forearm', [10, 0, 0]) },
    // Crouched to grip a sack on the ground in front: the pelvis tipped forward 30, thighs 80 forward of vertical,
    // shins leaning 20 so the knees come over the toes, ankles dorsiflexed 20 to keep the soles flat; the trunk 65
    // forward in all, the head raised to look ahead and down. The arms hang plumb from the shoulders (65 of flexion
    // against a trunk leaning 65), 18 apart, the shoulder girdles 10 forward and 10 up: the load close to the body. A
    // reach further forward (flexion 80) folds a triangle at each front armpit crease, which needs a helper joint the
    // rig does not have yet (ruling R16); the forward-raise test reports it.
    'reach-low': {
      pelvis: [30, 0, 0],
      ...both('thigh', [110, 6, 0]),
      ...both('shin', [100, 0, 0]),
      ...both('foot', [20, 0, 0]),
      spine1: [15, 0, 0],
      spine2: [12, 0, 0],
      chest: [8, 0, 0],
      neck: [-20, 0, 0],
      head: [-12, 0, 0],
      ...both('clavicle', [10, 10, 0]),
      ...both('upperarm', [65, 18, 0]),
      ...both('forearm', [20, 0, 0]),
    },
    // A sack on the right shoulder: the shoulder girdle raised, the arm out to the side a little above the shoulder and
    // turned out so the forearm folds up and the hand comes back over the shoulder (about 12 cm above the acromion and
    // 7 cm in front, found by a search over these angles for the miller and the apprentice), the elbow high; the trunk
    // leaning a little left; the left arm hanging.
    carry: {
      'clavicle.r': [0, 15, 0],
      'upperarm.r': [10, 80, 30],
      'upperarm.twist.r': [0, 0, 30],
      'forearm.r': [145, 0, 0],
      'hand.r': [-40, 0, 0],
      spine1: [0, 4, 0],
      spine2: [0, 3, 0],
      chest: [0, 2, 0],
      neck: [0, -5, 0],
      head: [0, -3, 0],
      'upperarm.l': [0, hang + 4, 0],
      'forearm.l': [12, 0, 0],
    },
  };
}

/** The deformation tests' extreme poses, for the close-ups. */
export const EXTREMES: readonly { name: string; angles: Angles; joint: JointName; azimuth: number }[] = [
  { name: 'shoulder raised 150 (clavicle 25 + arm 125), front', angles: { 'upperarm.l': [0, 125, 0], 'clavicle.l': [0, 25, 0] }, joint: 'upperarm.l', azimuth: 0 },
  { name: 'shoulder raised 150, back', angles: { 'upperarm.l': [0, 125, 0], 'clavicle.l': [0, 25, 0] }, joint: 'upperarm.l', azimuth: 180 },
  { name: 'upper arm alone at 150, front', angles: { 'upperarm.l': [0, 150, 0] }, joint: 'upperarm.l', azimuth: 0 },
  { name: 'arm hanging (neutral 0), front', angles: { 'upperarm.l': [0, 0, 0] }, joint: 'upperarm.l', azimuth: 0 },
  { name: 'elbow 140, side', angles: { 'forearm.l': [140, 0, 0] }, joint: 'forearm.l', azimuth: 90 },
  { name: 'elbow 90, side', angles: { 'forearm.l': [90, 0, 0] }, joint: 'forearm.l', azimuth: 90 },
  { name: 'knee 130, side', angles: { 'shin.l': [130, 0, 0] }, joint: 'shin.l', azimuth: 90 },
  { name: 'forearm twist 90, side', angles: { 'forearm.twist.l': [0, 0, 90] }, joint: 'forearm.twist.l', azimuth: 90 },
];

/** The rest pose with the given joints at anatomical angles (from the neutral pose). */
export function posed(rig: RigInstance, angles: Angles): Pose {
  const p = restPose(rig);
  for (const [joint, a] of Object.entries(angles) as [JointName, AnatomicalAngles][]) {
    p.local.set(localRotation(rig, joint, a ?? REST_ANGLES[joint] ?? [0, 0, 0]), JOINT_INDEX[joint] * 4);
  }
  return p;
}

/** The mesh skinned under the pose, lowered or raised so the lowest point stands on y = 0 (the feet stay on the floor). */
export function skinnedOnFloor(mesh: SkinnedMesh, rig: RigInstance, pose: Pose): Float32Array {
  const out = new Float32Array(mesh.positions.length);
  skinPositions(mesh.positions, mesh.joints, mesh.weights, palette(pose, rig), out);
  let lo = Infinity;
  for (let i = 1; i < out.length; i += 3) lo = Math.min(lo, out[i]);
  for (let i = 1; i < out.length; i += 3) out[i] -= lo;
  return out;
}

/** Skin, the placeholders (cool grey, so nobody judges them as the body) and the floor. */
const SWATCHES = [[222, 178, 146], [158, 166, 178], [122, 116, 108]] as const;
const TEXTURE: RawImage = { width: SWATCHES.length, height: 1, rgba: Uint8Array.from(SWATCHES.flatMap((c) => [...c, 255])) };
const swatchUv = (k: number, n: number): Float32Array => {
  const uv = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) {
    uv[i * 2] = (k + 0.5) / SWATCHES.length;
    uv[i * 2 + 1] = 0.5;
  }
  return uv;
};
export const BACKGROUND: [number, number, number, number] = [238, 236, 231, 255];

function rasterMeshes(mesh: SkinnedMesh, positions: Float32Array): RasterMesh[] {
  const V = positions.length / 3;
  const skin = swatchUv(0, V);
  const placeholder = swatchUv(1, V);
  const floor: RasterMesh = {
    positions: Float32Array.from([-1.5, -0.01, -1.5, 1.5, -0.01, -1.5, 1.5, -0.01, 1.5, -1.5, -0.01, 1.5]),
    uvs: swatchUv(2, 4),
    indices: Uint32Array.from([0, 2, 1, 0, 3, 2]),
  };
  return [
    floor,
    ...mesh.groups.map((g) => ({ positions, uvs: g.name === 'skin' ? skin : placeholder, indices: mesh.indices.slice(g.first, g.first + g.count) })),
  ];
}

/** Pastes images side by side. */
function row(images: readonly RawImage[]): RawImage {
  const W = images.reduce((s, i) => s + i.width, 0);
  const H = Math.max(...images.map((i) => i.height));
  const rgba = new Uint8Array(W * H * 4);
  let x0 = 0;
  for (const img of images) {
    for (let y = 0; y < img.height; y++) rgba.set(img.rgba.subarray(y * img.width * 4, (y + 1) * img.width * 4), (y * W + x0) * 4);
    x0 += img.width;
  }
  return { width: W, height: H, rgba };
}
function column(images: readonly RawImage[]): RawImage {
  const W = Math.max(...images.map((i) => i.width));
  const rgba = new Uint8Array(W * images.reduce((s, i) => s + i.height, 0) * 4);
  let y0 = 0;
  for (const img of images) {
    for (let y = 0; y < img.height; y++) rgba.set(img.rgba.subarray(y * img.width * 4, (y + 1) * img.width * 4), ((y0 + y) * W) * 4);
    y0 += img.height;
  }
  return { width: W, height: y0, rgba };
}

const VIEW_W = 720;
const VIEW_H = 960;
/** Pixels per metre: the same for every body, so their sizes compare. */
const VIEW_SCALE = 420;

/** Front, three-quarter (front left), side (the figure's left) and back, 2,880 x 960 pixels. */
export function turnaroundImage(mesh: SkinnedMesh, rig: RigInstance, pose: Pose): RawImage {
  const positions = skinnedOnFloor(mesh, rig, pose);
  const meshes = rasterMeshes(mesh, positions);
  const centre: [number, number, number] = [0, VIEW_H / 2 / VIEW_SCALE - 0.08, 0];
  return row([0, 45, 90, 180].map((azimuthDegrees) => rasterize(meshes, TEXTURE, { azimuthDegrees, width: VIEW_W, height: VIEW_H, scale: VIEW_SCALE, centre }, { background: [...BACKGROUND], shade: true })));
}

/** The extreme poses close up, four to a row, each 520 x 520 pixels at 1,500 pixels per metre round its joint. */
export function closeupImage(mesh: SkinnedMesh, rig: RigInstance): RawImage {
  const tiles = EXTREMES.map((x) => {
    const pose = posed(rig, x.angles);
    const out = new Float32Array(mesh.positions.length);
    skinPositions(mesh.positions, mesh.joints, mesh.weights, palette(pose, rig), out);
    const w = worldTransforms(pose, rig);
    const o = JOINT_INDEX[x.joint] * 12;
    const centre: [number, number, number] = [w[o + 9], w[o + 10], w[o + 11]];
    return rasterize(rasterMeshes(mesh, out), TEXTURE, { azimuthDegrees: x.azimuth, width: 520, height: 520, scale: 1500, centre }, { background: [...BACKGROUND], shade: true });
  });
  return column([row(tiles.slice(0, 4)), row(tiles.slice(4, 8))]);
}

const BODIES: Readonly<Record<string, BodyMeasurements>> = { miller: MILLER, apprentice: APPRENTICE };

export async function run(argv: string[], io: { log(s: string): void; error(s: string): void }): Promise<number> {
  let body: string | undefined;
  let k = 1;
  let poseName = 'rest';
  let closeup = false;
  let out: string | undefined;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--body') body = argv[++i];
    else if (a === '--scale') k = Number(argv[++i]);
    else if (a === '--pose') poseName = argv[++i] ?? '';
    else if (a === '--closeup') closeup = true;
    else if (a === '--out') out = argv[++i];
    else {
      io.error(`unknown argument ${a}\n${USAGE}`);
      return 2;
    }
  }
  if (body === undefined || !(body in BODIES) || out === undefined || !(k > 0 && Number.isFinite(k))) {
    io.error(USAGE);
    return 2;
  }
  const m = k === 1 ? BODIES[body] : scaled(BODIES[body], k);
  const rig = rigFor(m);
  const mesh = buildBody(m, rig);
  const poses = namedPoses(mesh, rig);
  if (!closeup && !(poseName in poses)) {
    io.error(`unknown pose ${poseName}; the poses are ${Object.keys(poses).join(', ')}`);
    return 2;
  }
  const image = closeup ? closeupImage(mesh, rig) : turnaroundImage(mesh, rig, posed(rig, poses[poseName]));
  writeFileSync(out, await encodePng(image));
  const triangles = mesh.indices.length / 3;
  const skinTriangles = mesh.groups.find((g) => g.name === 'skin')!.count / 3;
  io.log(`${body}${k === 1 ? '' : ` x${k}`} ${closeup ? 'close-ups' : poseName}: ${mesh.positions.length / 3} vertices, ${triangles} triangles (${skinTriangles} skin, ${triangles - skinTriangles} placeholder); relaxed abduction ${relaxedAbduction(mesh, rig)} degrees -> ${out}`);
  return 0;
}
