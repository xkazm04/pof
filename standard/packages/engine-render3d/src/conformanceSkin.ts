/**
 * The conformance steps of skinning (`skinning.ts`, Skinning in the executor contract): the identity palette, a bar bent
 * 90 degrees, two rows sharing one mesh under their own palettes, a raised limb kept by the pose's bounds, a posed
 * caster in the shadow map, the pose refusals, and the refusal of a `skin1` mesh by an executor without the capability.
 * Pure data, as `conformanceBoundary3.ts`. No expected value is typed in and none comes from the skinning code under
 * test: each depth and position is the geometry of the bend worked out here by hand (a rotation of a plane, seen down
 * -Z), each colour is `litFragment` or `unlitFragment`, each shadow `shadowMapOf` of the posed casters.
 *
 * Every step uses the base frame (the camera at the origin looking down -Z, `ortho(-2, 2, -2, 2, 1, 11)`, 64 x 64), so a
 * pixel's centre is at world x = (px + 0.5) / 16 - 2, y = 2 - (py + 0.5) / 16, and a point at view z has depth
 * (-z - 1) / 10.
 */
import { emptyBatch } from './changes.ts';
import type { WorldChangeBatch } from './changes.ts';
import { SHADOW_LIGHT, shadowBlock, shadowMapOf } from './conformanceBoundary3.ts';
import { depthAt, litFrame, litStep, SUN_ONLY } from './conformanceLit.ts';
import type { FixtureQuad, LitStep, LitView } from './conformanceLit.ts';
import { LEFT, RIGHT, baseFrame, sample, worldOf } from './conformanceParts.ts';
import type { ConformanceSample, ConformanceView, DrawnStep } from './conformanceParts.ts';
import { ROW_PART } from './frame.ts';
import type { FrameRequest } from './frame.ts';
import { litFragment, unlitFragment } from './litRules.ts';
import { translateScale } from './mat4.ts';
import type { MaterialCommand, MeshCommand, ResourceBatch } from './resources.ts';
import { flatMaterial, pms1Mesh } from './sceneBuilders.ts';
import { IDENTITY_PALETTE, paletteOf, skin1From } from './skinning.ts';
import type { PoseBatch, PoseRefusalReason } from './skinning.ts';

type Rgba = readonly [number, number, number, number];
type Vec3 = [number, number, number];

/** A step whose rows are posed: the pose batch (seq 1) is applied after the step's resources and world. */
export interface PosedStep extends DrawnStep {
  pose: PoseBatch;
}

/** A pose batch the rules refuse, the reason and entry they must name. */
export interface RefusedPose {
  name: string;
  batch: PoseBatch;
  reason: PoseRefusalReason;
  index: number;
}

export interface SkinScene {
  /**
   * A bar with blended weights as `pms1` (row 0) and as its `skin1` twin (row 1), at the same place with the same entity
   * id. Each frame of `pairs` draws row 0 alone, then the same frame draws row 1 alone; the two captures must be byte
   * for byte the same, unlit and lit, before any pose (the bind pose) and after `pose` (the identity palette).
   */
  identity: PosedStep & { pairs: [FrameRequest, FrameRequest][]; view: ConformanceView };
  /**
   * A two-joint bar on a row turned 45 degrees about +Y: in its bind pose a straight strip running away from the camera
   * to the right; `pose` bends its second segment 90 degrees toward the camera, so the bar is a V whose depth is
   * (4 - |x|) / 10 across the screen. Above it a second row, a flat quad whose right edge is blended 191 / 64 between a
   * joint that moves 8 m toward the camera and one that stays: posed, the quad slopes toward the camera by the weighted
   * average of the two joints' images, so a skinner that ignores the weights, takes slot 0 alone, pairs a slot's joint
   * with another slot's weight, or divides by 256 draws other depths there. `bind` before the pose, `bent` after.
   */
  bend: PosedStep & { bind: ConformanceView; bent: ConformanceView };
  /**
   * Two rows of one `skin1` quad. Lit: `before` both in the bind pose; `pose` tilts the left row 30 degrees about a line
   * through its bottom edge, so its palette carries a translation a normal must not take (its normal and its depth
   * change; the right row has no pose and stays in its bind pose); `second` (seq 2) tilts the right row the other way and
   * leaves the left one as `pose` left it: `after`.
   */
  sharedMesh: PosedStep & { before: LitView; tilted: LitView; second: PoseBatch; after: LitView };
  /**
   * A figure below the frustum's bottom edge, its rest-pose sphere wholly outside it; `pose` raises its arm above its
   * head, into the frame. `rest` shows nothing of it; `raised` shows the arm. `restRadius` and `poseRadius` are the two
   * radii: an executor that culls by the create-time radius alone drops the arm.
   */
  bounds: PosedStep & { rest: ConformanceView; raised: ConformanceView; centre: Vec3; restRadius: number; poseRadius: number };
  /**
   * A skinned bar casts onto a receiver; the caster is not drawn in colour. `bind` under the bind pose; `posed` after
   * `pose` bends the bar's second segment up: the receiver is shadowed under the bent segment and lit where the straight
   * one was. Needs a shadow map.
   */
  shadow: PosedStep & { bind: LitView; posed: LitView; expect: { casters: number } };
  /**
   * The bent bar of `bend` (row 0), a `pms1` quad (row 1) and a second skinned bar (row 2). `pose` poses rows 0 and 2;
   * `view` is the bend's. `destroy` (revision 2) destroys row 2. Each of `refused` (seq 2, or 3 for the gap) is then
   * refused with its reason at its entry, and changes nothing: the capture stays byte for byte the same. `next` (seq 2)
   * straightens the bar: `straight`.
   */
  poseRefusals: PosedStep & { view: ConformanceView; destroy: WorldChangeBatch; refused: RefusedPose[]; next: PoseBatch; straight: ConformanceView };
  /** A batch whose second command is a `skin1` mesh (refused by an executor without the capability), then a `pms1` one in its place. */
  unsupported: { skinned: ResourceBatch; plain: ResourceBatch; index: number };
}

const BAR_ENTITY = 901;
const FACTOR: [number, number, number, number] = [176, 120, 64, 255];
const WHITE: Rgba = [255, 255, 255, 255];

/** A rotation of `deg` degrees about +X, +Y or +Z as a column-major 4 x 4 matrix, then a translation by `t`. */
function rotation(axis: 'x' | 'y' | 'z', deg: number, t: Vec3 = [0, 0, 0]): Float32Array {
  const c = Math.cos((deg * Math.PI) / 180);
  const s = Math.sin((deg * Math.PI) / 180);
  const cols = axis === 'x' ? [1, 0, 0, 0, c, s, 0, -s, c] : axis === 'y' ? [c, 0, -s, 0, 1, 0, s, 0, c] : [c, s, 0, -s, c, 0, 0, 0, 1];
  return Float32Array.of(cols[0], cols[1], cols[2], 0, cols[3], cols[4], cols[5], 0, cols[6], cols[7], cols[8], 0, t[0], t[1], t[2], 1);
}

/** A rotation about `axis` through `pivot`: p -> R (p - pivot) + pivot. */
function about(axis: 'x' | 'y' | 'z', deg: number, pivot: Vec3): Float32Array {
  const r = rotation(axis, deg);
  const t: Vec3 = [0, 1, 2].map((a) => pivot[a] - (r[a] * pivot[0] + r[4 + a] * pivot[1] + r[8 + a] * pivot[2])) as Vec3;
  return rotation(axis, deg, t);
}

/** A pose batch of whole rows: per row its handle, its palette (a matrix per joint) and its bounds radius. */
export function poseOf(seq: number, rows: readonly { handle: number; joints: readonly ArrayLike<number>[]; radius: number }[]): PoseBatch {
  return {
    seq,
    handles: Uint32Array.from(rows, (r) => r.handle),
    jointCounts: Uint16Array.from(rows, (r) => r.joints.length),
    matrices: Float32Array.from(rows.flatMap((r) => r.joints.flatMap((m) => (m.length === 16 ? paletteOf(m) : Array.from(m))))),
    boundsRadii: Float32Array.from(rows, (r) => r.radius),
  };
}

/**
 * A two-segment strip in the plane z = 0 facing +Z: segment A over x in [a0, a1] on joint 0, segment B over [a1, b1] on
 * joint 1, both y in [-h, h], each its own four vertices (rigid segments). `blend` puts the bar's first vertex at
 * 100 / 155 between the two joints, so the identity step's mesh has a vertex of two influences.
 */
function bar(id: number, a0: number, a1: number, b1: number, h: number, blend = false): { pms1: MeshCommand; skin1: MeshCommand } {
  const positions = [a0, -h, 0, a1, -h, 0, a1, h, 0, a0, h, 0, a1, -h, 0, b1, -h, 0, b1, h, 0, a1, h, 0];
  const pms1 = pms1Mesh(id, positions, [{ indices: [0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7] }]);
  const joints = [0, 1, 2, 3, 4, 5, 6, 7].flatMap((v) => (blend && v === 0 ? [0, 1, 0, 0] : v < 4 ? [0, 0, 0, 0] : [1, 0, 0, 0]));
  const weights = [0, 1, 2, 3, 4, 5, 6, 7].flatMap((v) => (blend && v === 0 ? [100, 155, 0, 0] : [255, 0, 0, 0]));
  return { pms1, skin1: skin1From(pms1, joints, weights) };
}

/** A sample of an unlit row of the factor `FACTOR` at view depth `depth`. */
const unlitAt = (name: string, x: number, y: number, entityId: number, depth: number): ConformanceSample =>
  ({ ...sample(name, x, y, entityId, unlitFragment({ material: flatMaterial(1, FACTOR), texels: {}, tint: WHITE }).color), depth });
const backgroundAt = (name: string, x: number, y: number): ConformanceSample => ({ ...sample(name, x, y, 0, [0, 0, 0]), depth: 1 });
/** World x and y of pixel (px, py)'s centre. */
const worldX = (px: number): number => (px + 0.5) / 16 - 2;
const worldY = (py: number): number => 2 - (py + 0.5) / 16;
const listOf = (n: number, handles: readonly number[]): FrameRequest => ({ ...baseFrame(n), draw: { handles: Uint32Array.from(handles), lods: new Uint8Array(handles.length) } });

function identityStep(): SkinScene['identity'] {
  const { pms1, skin1 } = bar(2, -1.2, 0.1, 1.3, 0.35, true);
  const skin: MeshCommand = { ...skin1, id: 3 };
  const at = translateScale(0.2, 0.1, -5, 1.5);
  const { world, handles } = worldOf([
    { entity: BAR_ENTITY, mesh: 2, material: 1, at },
    { entity: BAR_ENTITY, mesh: 3, material: 1, at },
  ]);
  // World metres about the translation: the bar's farthest corner, scaled, and a centimetre for the quantisation.
  const radius = Math.hypot(1.3, 0.35) * 1.5 + 0.01;
  world.create.boundsRadii.fill(radius);
  const lit = (n: number, h: number): FrameRequest => ({ ...litFrame(n, 'realistic-v1'), draw: { handles: Uint32Array.of(h), lods: new Uint8Array(1) } });
  return {
    resources: { seq: 1, commands: [pms1, skin, flatMaterial(1, FACTOR)] },
    world,
    pose: poseOf(1, [{ handle: handles[1], joints: [IDENTITY_PALETTE, IDENTITY_PALETTE], radius }]),
    pairs: [[listOf(951, [handles[0]]), listOf(951, [handles[1]])], [lit(952, handles[0]), lit(952, handles[1])]],
    view: { frame: listOf(953, [handles[1]]), samples: [unlitAt('the bar', 32, 33, BAR_ENTITY, depthAt(-5))] },
  };
}

/**
 * The blended quad of the bend step: x in [-1.5, 1.5], y in [-0.4, 0.4], its row 10 m away at y = 1.2. Its left edge is
 * on joint 0 alone; its right edge names joint 1 in slot 0 with weight 191 and joint 0 in slot 1 with weight 64. The
 * blend is lopsided on purpose: at 128 / 127 a skinner that swaps the slots' weights moves the edge by 1 / 255 of the
 * joint's travel, under the depth tolerance.
 */
const BLEND_ENTITY = 902;
const BLEND_LIFT = 8;
const BLEND_WEIGHT = 191;
function blendQuad(): MeshCommand {
  const plain = pms1Mesh(8, [-1.5, -0.4, 0, 1.5, -0.4, 0, 1.5, 0.4, 0, -1.5, 0.4, 0], [{ indices: [0, 1, 2, 0, 2, 3] }]);
  const right = [1, 0, 0, 0];
  const rightWeights = [BLEND_WEIGHT, 255 - BLEND_WEIGHT, 0, 0];
  return skin1From(plain, [0, 0, 0, 0, ...right, ...right, 0, 0, 0, 0], [255, 0, 0, 0, ...rightWeights, ...rightWeights, 255, 0, 0, 0]);
}
const BLEND_ROW = () => translateScale(0, 1.2, -10, 1);
/** The blended quad's joints: joint 0 stays, joint 1 lifts the vertices on it 8 m along the row's +Z, toward the camera. */
const BLEND_POSE = () => [IDENTITY_PALETTE, translateScale(0, 0, BLEND_LIFT, 1)];
/** Its radius once posed: the right edge's corner, 1.5 across, 0.4 up and 8 x 191 / 255 toward the camera; a centimetre over. */
const BLEND_RADIUS = Math.hypot(1.5, 0.4, (BLEND_LIFT * BLEND_WEIGHT) / 255) + 0.01;

/**
 * The blended quad's samples. Its x and y do not move (the lift is along the view axis); posed, its right edge sits at
 * z = 8 x 191 / 255 in the row's frame, the weighted average of the lifted image (8) and the staying one (0), and the
 * quad is one plane from there to its left edge at 0, so at world x its view z is -10 + 8 (191 / 255)(x + 1.5) / 3.
 * In the bind pose it is flat at view z -10.
 */
function blendSamples(bent: boolean): ConformanceSample[] {
  return [16, 40, 51].map((px) => {
    const z = -10 + (bent ? ((BLEND_LIFT * BLEND_WEIGHT) / 255) * ((worldX(px) + 1.5) / 3) : 0);
    return unlitAt(`the blended quad ${bent ? 'sloping toward the camera' : 'flat'} at ${px}, 12`, px, 12, BLEND_ENTITY, depthAt(z));
  });
}

/** The bar of the bend steps: segment A over x in [-1.4, 0], B over [0, 1.4], half height 0.3. */
const BEND_BAR = () => bar(2, -1.4, 0, 1.4, 0.3);
/** The bar's row: a turn of 45 degrees about +Y, 5 m in front of the camera. */
const BEND_ROW = () => rotation('y', 45, [0, 0, -5]);
/** The bend: segment B a quarter turn about the bar's own +Y at the elbow (the origin), so +X goes to +Z, toward the camera after the row's turn. */
const BEND = () => rotation('y', -90);
const BEND_RADIUS = Math.hypot(1.4, 0.3);

/**
 * The bend's samples. In the row's frame segment A runs along -X from the elbow and, bent, segment B along +Z; the row
 * turns both by 45 degrees about +Y, so a point of A at world x has view z = -5 + |x| and so has a point of the bent B
 * (x = sin 45 x', z = -5 + cos 45 x'). Straight, B runs away: z = -5 - x. Both reach |x| = 1.4 cos 45 = 0.99.
 */
function bendSamples(bent: boolean): ConformanceSample[] {
  const onA = [22, 26];
  const onB = [38, 42];
  const out: ConformanceSample[] = [];
  for (const py of [30, 33]) {
    for (const px of onA) out.push(unlitAt(`segment A at ${px}, ${py}`, px, py, BAR_ENTITY, (4 - Math.abs(worldX(px))) / 10));
    for (const px of onB) out.push(unlitAt(`segment B ${bent ? 'bent toward the camera' : 'straight, running away'} at ${px}, ${py}`, px, py, BAR_ENTITY, bent ? (4 - worldX(px)) / 10 : (4 + worldX(px)) / 10));
  }
  out.push(backgroundAt('beyond the bar\'s end', 50, 32), backgroundAt('above the bar', 32, 20));
  return out;
}

function bendStep(): SkinScene['bend'] {
  const { skin1 } = BEND_BAR();
  const { world, handles } = worldOf([
    { entity: BAR_ENTITY, mesh: 2, material: 1, at: BEND_ROW() },
    { entity: BLEND_ENTITY, mesh: 8, material: 1, at: BLEND_ROW() },
  ]);
  world.create.boundsRadii.set([BEND_RADIUS, Math.hypot(1.5, 0.4) + 0.01]);
  const frame = (n: number): FrameRequest => listOf(n, handles);
  return {
    resources: { seq: 1, commands: [skin1, blendQuad(), flatMaterial(1, FACTOR)] },
    world,
    pose: poseOf(1, [
      { handle: handles[0], joints: [IDENTITY_PALETTE, BEND()], radius: BEND_RADIUS },
      { handle: handles[1], joints: BLEND_POSE(), radius: BLEND_RADIUS },
    ]),
    bind: { frame: frame(961), samples: [...bendSamples(false), ...blendSamples(false)] },
    bent: { frame: frame(962), samples: [...bendSamples(true), ...blendSamples(true)] },
  };
}

function sharedMeshStep(): SkinScene['sharedMesh'] {
  // The unit quad, every vertex on joint 1 (joint 0 unused, so a pose carries two joints).
  const plain = pms1Mesh(4, [-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], [{ indices: [0, 1, 2, 0, 2, 3] }]);
  const mesh = skin1From(plain, [0, 1, 2, 3].flatMap(() => [1, 0, 0, 0]), [0, 1, 2, 3].flatMap(() => [255, 0, 0, 0]));
  const material = flatMaterial(1, [200, 190, 170, 255]);
  const { world, handles } = worldOf([{ entity: 911, mesh: 4, material: 1, at: LEFT() }, { entity: 912, mesh: 4, material: 1, at: RIGHT() }]);
  world.create.boundsRadii.fill(Math.SQRT2);
  const centres = [-1, 1];
  /**
   * A sample of row k tilted `deg` about a line along its own +X through its bottom edge's middle, (0, -0.5): the quad's
   * local (x, y) goes to (x, -0.5 + (y + 0.5) cos, (y + 0.5) sin) and the row doubles it about its centre, so at world
   * y the plane sits at view z = -5 + (y + 1) tan(deg), and the normal is (0, -sin, cos). The pivot is off the origin so
   * the palette carries a translation, which a normal must not take: a normal skinned as a point moves by it.
   */
  const at = (f: FrameRequest, k: number, deg: number, px: number, py: number): ConformanceSample => {
    const r = (deg * Math.PI) / 180;
    const y = worldY(py);
    const z = -5 + (y + 1) * Math.tan(r);
    const fragment = litFragment(f, {
      material, texels: {}, tint: WHITE, light: [255, 255], position: [worldX(px), y, z], vertexNormal: [0, -Math.sin(r), Math.cos(r)], tangent: { direction: [1, 0, 0], sign: 1 },
    });
    return { name: `row ${k} (centre x ${centres[k]}) tilted ${deg} degrees, at ${px}, ${py}`, x: px, y: py, entityId: 911 + k, color: fragment.color, depth: depthAt(z) };
  };
  const frame = (n: number): FrameRequest => ({ ...litFrame(n, 'realistic-v1', SUN_ONLY), draw: { handles: Uint32Array.from(handles), lods: new Uint8Array(2) } });
  const view = (n: number, left: number, right: number): LitView => {
    const f = frame(n);
    return { frame: f, samples: [at(f, 0, left, 16, 24), at(f, 0, left, 16, 40), at(f, 1, right, 48, 24), at(f, 1, right, 48, 40)] };
  };
  const tilt = (deg: number) => [IDENTITY_PALETTE, about('x', deg, [0, -0.5, 0])];
  return {
    resources: { seq: 1, commands: [mesh, material] },
    world,
    before: view(971, 0, 0),
    pose: poseOf(1, [{ handle: handles[0], joints: tilt(30), radius: Math.SQRT2 }]),
    tilted: view(972, 30, 0),
    second: poseOf(2, [{ handle: handles[1], joints: tilt(-30), radius: Math.SQRT2 }]),
    after: view(973, 30, -30),
  };
}

function boundsStep(): SkinScene['bounds'] {
  // The figure, its translation at its feet: a body over x in [-0.2, 0.2], y in [0, 1.4] on joint 0, and an arm over
  // x in [0.2, 0.6], y in [0.6, 1.4] on joint 1, hanging from the shoulder at (0.4, 1.4).
  const positions = [-0.2, 0, 0, 0.2, 0, 0, 0.2, 1.4, 0, -0.2, 1.4, 0, 0.2, 0.6, 0, 0.6, 0.6, 0, 0.6, 1.4, 0, 0.2, 1.4, 0];
  const plain = pms1Mesh(5, positions, [{ indices: [0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7] }]);
  const mesh = skin1From(plain, [0, 1, 2, 3, 4, 5, 6, 7].flatMap((v) => [v < 4 ? 0 : 1, 0, 0, 0]), [0, 1, 2, 3, 4, 5, 6, 7].flatMap(() => [255, 0, 0, 0]));
  const centre: Vec3 = [0, -3.7, -5];
  // Each radius is a centimetre over the farthest vertex, so the positions' 16-bit quantisation stays inside it.
  const restRadius = Math.hypot(0.6, 1.4) + 0.01;
  // The arm turned half a turn about the shoulder: (x, y) -> (0.8 - x, 2.8 - y), over y in [1.4, 2.2].
  const poseRadius = Math.hypot(0.6, 2.2) + 0.01;
  const { world, handles } = worldOf([{ entity: 921, mesh: 5, material: 1, at: translateScale(centre[0], centre[1], centre[2], 1) }]);
  world.create.boundsRadii[0] = restRadius;
  // On screen the raised arm covers x in [0.2, 0.6] and y from the frame's bottom edge (-2) up to -3.7 + 2.2 = -1.5.
  const arm: [number, number][] = [[38, 57], [38, 62], [36, 60]];
  const off: [number, number][] = [[30, 60], [45, 60]];
  const frame = (n: number): FrameRequest => listOf(n, handles);
  return {
    resources: { seq: 1, commands: [mesh, flatMaterial(1, FACTOR)] },
    world,
    pose: poseOf(1, [{ handle: handles[0], joints: [IDENTITY_PALETTE, about('z', 180, [0.4, 1.4, 0])], radius: poseRadius }]),
    rest: { frame: frame(981), samples: [...arm, ...off].map(([x, y]) => backgroundAt(`in the rest pose, nothing at ${x}, ${y}`, x, y)) },
    raised: {
      frame: frame(982),
      samples: [...arm.map(([x, y]) => unlitAt(`the raised arm at ${x}, ${y}`, x, y, 921, depthAt(-5))), ...off.map(([x, y]) => backgroundAt(`beside the arm at ${x}, ${y}`, x, y))],
    },
    centre, restRadius, poseRadius,
  };
}

const PLASTER: Rgba = [233, 227, 213, 255];

function shadowStep(): SkinScene['shadow'] {
  // The caster, 3 m from the camera, not drawn: segment A over x in [-1.5, -0.5], B over [-0.5, 0.5], y in [-0.25, 0.25].
  // The pose turns B a quarter turn about +Z at the elbow (-0.5, 0): it then covers x in [-0.75, -0.25], y in [0, 1].
  const { skin1 } = bar(6, -1.5, -0.5, 0.5, 0.25);
  const material = flatMaterial(60, [255, 255, 255, 255]);
  const quads: FixtureQuad[] = [{
    name: 'under segment A', entity: 931, x: 0, y: 0, z: -6, side: 4, sample: [16, 32], surface: { base: PLASTER, orm: [255, 255, 0] },
    alsoAt: [
      { name: 'under the bent segment B, lit while it is straight', sample: [24, 24] },
      { name: 'under the straight segment B, lit once it is bent', sample: [36, 32] },
      { name: 'in the open', sample: [51, 12] },
    ],
  }];
  const extra = { resources: [skin1, material], rows: [{ entity: 932, mesh: 6, material: 60, at: translateScale(0, 0, -3, 1) }] };
  // Rows in order: the receiver, then the caster, which alone is listed.
  const casters = (h: number[]) => ({ handles: Uint32Array.of(h[1]), lods: Uint8Array.of(0), parts: Uint16Array.of(ROW_PART) });
  const none = { handles: new Uint32Array(0), lods: new Uint8Array(0), parts: new Uint16Array(0) };
  const segmentA = { x: -1, y: 0, half: 0.5, z: -3, covers: (_x: number, y: number) => Math.abs(y) < 0.25 };
  const straight = shadowMapOf([segmentA, { x: 0, y: 0, half: 0.5, z: -3, covers: (_x: number, y: number) => Math.abs(y) < 0.25 }]);
  const bent = shadowMapOf([segmentA, { x: -0.5, y: 0.5, half: 0.5, z: -3, covers: (x: number) => Math.abs(x + 0.5) < 0.25 }]);
  const frame = (n: number): FrameRequest => ({ ...litFrame(n, 'realistic-v1', SHADOW_LIGHT), shadow: { ...shadowBlock(0.9), draw: none } });
  const isolates = 'a skinned caster in the shadow map: the shadow follows the pose';
  const bind = litStep(isolates, quads, [frame(991)], { needs: ['shadow-map'], shadowMap: straight, extra, casters });
  const posed = litStep(isolates, quads, [frame(992)], { needs: ['shadow-map'], shadowMap: bent, extra, casters });
  const handles = Array.from(bind.world.create.handles);
  bind.world.create.boundsRadii[1] = Math.hypot(1.5, 0.25);
  return {
    resources: bind.resources, world: bind.world,
    pose: poseOf(1, [{ handle: handles[1], joints: [IDENTITY_PALETTE, about('z', 90, [-0.5, 0, 0])], radius: Math.hypot(1.5, 1) }]),
    bind: bind.views[0], posed: posed.views[0], expect: { casters: 1 },
  };
}

function poseRefusalsStep(): SkinScene['poseRefusals'] {
  const { skin1 } = BEND_BAR();
  const quad = pms1Mesh(7, [-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], [{ indices: [0, 1, 2, 0, 2, 3] }]);
  const { world, handles } = worldOf([
    { entity: BAR_ENTITY, mesh: 2, material: 1, at: BEND_ROW() },
    { entity: 941, mesh: 7, material: 1, at: translateScale(-1.5, 1.5, -5, 0.5) },
    { entity: 942, mesh: 2, material: 1, at: translateScale(1.5, 1.5, -5, 0.3) },
  ]);
  world.create.boundsRadii.set([BEND_RADIUS, 0.36, 0.43]);
  const [bendRow, plainRow, doomed] = handles;
  const bent = { handle: bendRow, joints: [IDENTITY_PALETTE, BEND()], radius: BEND_RADIUS };
  const destroy = emptyBatch(2);
  destroy.destroy.handles = Uint32Array.of(doomed);
  const next = (over: Partial<PoseBatch>): PoseBatch => ({ ...poseOf(2, [bent]), ...over });
  const frame = listOf(1001, [bendRow]);
  return {
    resources: { seq: 1, commands: [skin1, quad, flatMaterial(1, FACTOR)] },
    world,
    pose: poseOf(1, [bent, { handle: doomed, joints: [IDENTITY_PALETTE, BEND()], radius: BEND_RADIUS }]),
    view: { frame, samples: bendSamples(true) },
    destroy,
    refused: [
      { name: 'a palette float that is NaN', batch: next({ matrices: poseOf(2, [bent]).matrices.map((v, i) => (i === 14 ? NaN : v)) }), reason: 'non-finite', index: 0 },
      { name: 'an infinite palette float', batch: next({ matrices: poseOf(2, [bent]).matrices.map((v, i) => (i === 21 ? Infinity : v)) }), reason: 'non-finite', index: 0 },
      { name: 'an infinite bounds radius', batch: next({ boundsRadii: Float32Array.of(Infinity) }), reason: 'non-finite', index: 0 },
      { name: 'a bounds radius below 0', batch: next({ boundsRadii: Float32Array.of(-1) }), reason: 'negative-bounds', index: 0 },
      { name: 'three joints for a mesh of two', batch: poseOf(2, [{ ...bent, joints: [IDENTITY_PALETTE, IDENTITY_PALETTE, IDENTITY_PALETTE] }]), reason: 'joint-count', index: 0 },
      { name: 'a pose for a pms1 row after a good entry', batch: poseOf(2, [{ ...bent, joints: [IDENTITY_PALETTE, IDENTITY_PALETTE] }, { handle: plainRow, joints: [IDENTITY_PALETTE], radius: 1 }]), reason: 'not-skinned', index: 1 },
      { name: 'a pose for a destroyed row after a good entry', batch: poseOf(2, [{ ...bent, joints: [IDENTITY_PALETTE, IDENTITY_PALETTE] }, { handle: doomed, joints: [IDENTITY_PALETTE, IDENTITY_PALETTE], radius: 1 }]), reason: 'stale-handle', index: 1 },
      { name: 'the same row twice', batch: poseOf(2, [bent, bent]), reason: 'duplicate-handle', index: 1 },
      { name: 'seq 3 after seq 1', batch: poseOf(3, [bent]), reason: 'seq-gap', index: 0 },
      { name: 'arrays that disagree with their counts', batch: next({ jointCounts: Uint16Array.of(2, 2) }), reason: 'malformed', index: 0 },
    ],
    next: poseOf(2, [{ ...bent, joints: [IDENTITY_PALETTE, IDENTITY_PALETTE] }]),
    straight: { frame: listOf(1002, [bendRow]), samples: bendSamples(false) },
  };
}

function unsupportedStep(): SkinScene['unsupported'] {
  const { pms1, skin1 } = BEND_BAR();
  const material: MaterialCommand = flatMaterial(1, FACTOR);
  return { skinned: { seq: 1, commands: [material, skin1] }, plain: { seq: 1, commands: [material, pms1] }, index: 1 };
}

/** Every skinning step. */
export function buildSkinScene(): SkinScene {
  return {
    identity: identityStep(),
    bend: bendStep(),
    sharedMesh: sharedMeshStep(),
    bounds: boundsStep(),
    shadow: shadowStep(),
    poseRefusals: poseRefusalsStep(),
    unsupported: unsupportedStep(),
  };
}
