import { describe, expect, it } from 'vitest';
import {
  affineCompose,
  affineMultiply,
  affineTransformPoint,
  blendPoses,
  DEFORMING_JOINTS,
  JOINT_INDEX,
  JOINT_NAMES,
  localRotation,
  palette,
  restPose,
  rigFor,
  worldTransforms,
  type JointName,
  type Pose,
  type Quat,
  type RigInstance,
  type RigMeasurements,
  type Vec3,
} from '../src/index.ts';

/** An ordinary adult, independent of the presets in engine-character (which depends on this package). */
const ADULT: RigMeasurements = {
  height: 1.75,
  headScale: 1,
  pelvisHeight: 0.96,
  legLength: 0.92,
  armLength: 0.58,
  shoulderWidth: 0.37,
  hipWidth: 0.175,
  handLength: 0.19,
  handBreadth: 0.085,
  footLength: 0.265,
};
const BODIES: RigMeasurements[] = [
  ADULT,
  { ...ADULT, height: 1.95, pelvisHeight: 1.08, legLength: 1.03, armLength: 0.66, shoulderWidth: 0.44, hipWidth: 0.2, headScale: 0.9 },
  { ...ADULT, height: 1.55, pelvisHeight: 0.84, legLength: 0.8, armLength: 0.5, shoulderWidth: 0.3, hipWidth: 0.15, handLength: 0.165, footLength: 0.235, headScale: 1.2 },
];
const IDENTITY = [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0];

const posOf = (w: ArrayLike<number>, name: JointName): Vec3 => {
  const o = JOINT_INDEX[name] * 12;
  return [w[o + 9], w[o + 10], w[o + 11]];
};
const dist = (a: Vec3, b: Vec3): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const quatAt = (p: Pose, name: JointName): Quat => {
  const o = JOINT_INDEX[name] * 4;
  return [p.local[o], p.local[o + 1], p.local[o + 2], p.local[o + 3]];
};
const qdot = (a: readonly number[], b: readonly number[]): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];

/** `base` (the rest pose when omitted) with `joint` set to anatomical `angles`. */
function posed(r: RigInstance, joint: JointName, angles: readonly [number, number, number], base: Pose = restPose(r)): Pose {
  const p: Pose = { root: { position: [...base.root.position] as Vec3, rotation: [...base.root.rotation] as Quat }, local: base.local.slice() };
  p.local.set(localRotation(r, joint, angles), JOINT_INDEX[joint] * 4);
  return p;
}

describe('the pose and forward kinematics', () => {
  it('holds one quaternion per joint in rig order, the root slot at the identity, and the root at the origin', () => {
    const r = rigFor(ADULT);
    const p = restPose(r);
    expect(p.local).toBeInstanceOf(Float32Array);
    expect(p.local.length).toBe(JOINT_NAMES.length * 4);
    expect([...p.local.subarray(0, 4)]).toEqual([0, 0, 0, 1]);
    expect(p.root).toEqual({ position: [0, 0, 0], rotation: [0, 0, 0, 1] });
  });

  it('reproduces the rest skeleton of rigFor from the rest pose, every joint within 1e-6, for three bodies', () => {
    for (const m of BODIES) {
      const r = rigFor(m);
      const w = worldTransforms(restPose(r), r);
      expect(w).toBeInstanceOf(Float32Array);
      expect(w.length).toBe(JOINT_NAMES.length * 12);
      for (let k = 0; k < w.length; k++) expect(Math.abs(w[k] - r.restWorld[k]), `float ${k} (${JOINT_NAMES[Math.floor(k / 12)]})`).toBeLessThan(1e-6);
    }
  });

  it('gives the identity palette for the rest pose within 1e-6, 12 floats per deforming joint (root skipped)', () => {
    expect(DEFORMING_JOINTS).toEqual(JOINT_NAMES.slice(1));
    for (const m of BODIES) {
      const r = rigFor(m);
      const pal = palette(restPose(r), r);
      expect(pal).toBeInstanceOf(Float32Array);
      expect(pal.length).toBe(70 * 12);
      for (let j = 0; j < 70; j++) {
        for (let k = 0; k < 12; k++) expect(Math.abs(pal[j * 12 + k] - IDENTITY[k]), `${DEFORMING_JOINTS[j]}[${k}]`).toBeLessThan(1e-6);
      }
    }
  });

  it('bends a joint: only its descendants move, and the bone keeps its length', () => {
    const r = rigFor(ADULT);
    const rest = worldTransforms(restPose(r), r);
    const w = worldTransforms(posed(r, 'shin.l', [90, 0, 0]), r);
    // The knee bends 90: the ankle swings behind the knee, level with it, at the shank's length.
    const knee = posOf(w, 'shin.l');
    const ankle = posOf(w, 'foot.l');
    expect(dist(knee, ankle)).toBeCloseTo(dist(posOf(rest, 'shin.l'), posOf(rest, 'foot.l')), 6);
    expect(Math.abs(ankle[1] - knee[1])).toBeLessThan(1e-6);
    expect(ankle[2]).toBeLessThan(knee[2] - 0.3);
    for (const name of ['thigh.l', 'shin.l', 'foot.r', 'toe.r', 'hand.l', 'head'] as const) {
      expect(dist(posOf(w, name), posOf(rest, name)), name).toBeLessThan(1e-6);
    }
    expect(dist(posOf(w, 'toe.l'), posOf(rest, 'toe.l'))).toBeGreaterThan(0.3);
  });

  it('packs the palette as world times inverse bind, so a bound point follows its joint', () => {
    const r = rigFor(ADULT);
    const p = posed(r, 'forearm.l', [100, 0, 0]);
    const w = worldTransforms(p, r);
    const pal = palette(p, r);
    for (const name of ['forearm.l', 'hand.l', 'index3.l', 'pelvis'] as const) {
      const j = JOINT_INDEX[name];
      const want = new Float64Array(12);
      affineMultiply(want, 0, w, j * 12, r.inverseBind, j * 12);
      const at = DEFORMING_JOINTS.indexOf(name) * 12;
      for (let k = 0; k < 12; k++) expect(Math.abs(pal[at + k] - want[k]), `${name}[${k}]`).toBeLessThan(1e-6);
    }
    // The olecranon, carried by the forearm: its rest position under the forearm's palette entry is where the posed
    // forearm puts the landmark's offset.
    const ole = r.landmarks['olecranon.l'];
    const viaPalette = affineTransformPoint(pal, DEFORMING_JOINTS.indexOf('forearm.l') * 12, ole.rest);
    const viaJoint = affineTransformPoint(w, JOINT_INDEX['forearm.l'] * 12, ole.offset);
    expect(dist(viaPalette, viaJoint)).toBeLessThan(1e-6);
    expect(dist(viaPalette, ole.rest)).toBeGreaterThan(0.005);
  });

  it('leaves the root transform out of the object-space transforms and the palette (the renderer applies it as the row)', () => {
    const r = rigFor(ADULT);
    const a = posed(r, 'spine1', [20, 5, 10]);
    const b: Pose = { root: { position: [3, 0.5, -7], rotation: [0, Math.SQRT1_2, 0, Math.SQRT1_2] }, local: a.local.slice() };
    expect([...worldTransforms(b, r)]).toEqual([...worldTransforms(a, r)]);
    expect([...palette(b, r)]).toEqual([...palette(a, r)]);
  });

  it('writes into a caller-owned output array and returns it', () => {
    const r = rigFor(ADULT);
    const p = posed(r, 'upperarm.r', [40, 60, 10]);
    const w = new Float32Array(JOINT_NAMES.length * 12);
    const pal = new Float32Array(70 * 12);
    expect(worldTransforms(p, r, w)).toBe(w);
    expect(palette(p, r, pal)).toBe(pal);
    expect([...w]).toEqual([...worldTransforms(p, r)]);
    expect([...pal]).toEqual([...palette(p, r)]);
  });

  it('refuses a pose or an output array of the wrong length by name', () => {
    const r = rigFor(ADULT);
    expect(() => worldTransforms({ root: restPose(r).root, local: new Float32Array(8) }, r)).toThrow(/pose.*71 joints/);
    expect(() => worldTransforms(restPose(r), r, new Float32Array(12))).toThrow(RangeError);
    expect(() => palette(restPose(r), r, new Float32Array(71 * 12))).toThrow(RangeError);
  });

  it('refuses a rotation in the root slot of local (it belongs in pose.root), and accepts the negated identity', () => {
    const r = rigFor(ADULT);
    const p = restPose(r);
    p.local.set([0, Math.sin(0.3), 0, Math.cos(0.3)], 0);
    expect(() => worldTransforms(p, r)).toThrow(/root's slot.*pose\.root/);
    expect(() => palette(p, r)).toThrow(/root's slot/);
    expect(() => blendPoses(p, restPose(r), 0.5)).toThrow(/root's slot/);
    p.local.set([-0, -0, -0, -1], 0);
    expect([...worldTransforms(p, r)]).toEqual([...worldTransforms(restPose(r), r)]);
  });
});

describe('blending poses', () => {
  it('interpolates between q and -q as q throughout, with no spin (the hemisphere case)', () => {
    const r = rigFor(ADULT);
    const a = posed(r, 'thigh.r', [-20, 10, 30], posed(r, 'upperarm.l', [70, 40, 20]));
    a.root.rotation = [0, Math.sin(0.4), 0, Math.cos(0.4)];
    const neg: Pose = {
      root: { position: [...a.root.position] as Vec3, rotation: a.root.rotation.map((v) => -v) as Quat },
      local: a.local.map((v) => -v),
    };
    for (let k = 0; k <= 8; k++) {
      const t = k / 8;
      const b = blendPoses(a, neg, t);
      for (const name of JOINT_NAMES) {
        // The same rotation (|dot| = 1) at every step: neither a spin through 360 nor a detour.
        expect(1 - Math.abs(qdot(quatAt(b, name), quatAt(a, name))), `${name} at ${t}`).toBeLessThan(1e-6);
      }
      expect(1 - Math.abs(qdot(b.root.rotation, a.root.rotation))).toBeLessThan(1e-12);
    }
  });

  it('turns halfway at half weight, and blends the root position linearly', () => {
    const r = rigFor(ADULT);
    const a = restPose(r);
    const b = posed(r, 'shin.l', [90, 0, 0]);
    b.root.position = [2, 0, 4];
    const h = blendPoses(a, b, 0.5);
    const want = localRotation(r, 'shin.l', [45, 0, 0]);
    expect(1 - Math.abs(qdot(quatAt(h, 'shin.l'), want))).toBeLessThan(1e-6);
    expect(h.root.position).toEqual([1, 0, 2]);
    expect([...blendPoses(a, b, 0).local]).toEqual([...a.local]);
    expect([...blendPoses(a, b, 1).local]).toEqual([...b.local]);
  });

  it('refuses poses of different lengths or a weight outside 0..1', () => {
    const r = rigFor(ADULT);
    const a = restPose(r);
    expect(() => blendPoses(a, { root: a.root, local: new Float32Array(4) }, 0.5)).toThrow(RangeError);
    expect(() => blendPoses(a, a, 1.5)).toThrow(RangeError);
    expect(() => blendPoses(a, a, Number.NaN)).toThrow(RangeError);
  });
});

describe('affineMultiply keeps its behaviour without allocating', () => {
  it('may write over either input', () => {
    const a = new Float64Array(12);
    const b = new Float64Array(12);
    affineCompose(a, 0, [0.1, 0.2, 0.3, 0.927], [1, 2, 3]);
    affineCompose(b, 0, [-0.3, 0.1, 0.2, 0.927], [-1, 0.5, 2]);
    const want = new Float64Array(12);
    affineMultiply(want, 0, a, 0, b, 0);
    const intoA = a.slice();
    affineMultiply(intoA, 0, intoA, 0, b, 0);
    const intoB = b.slice();
    affineMultiply(intoB, 0, a, 0, intoB, 0);
    expect([...intoA]).toEqual([...want]);
    expect([...intoB]).toEqual([...want]);
  });
});
