import { describe, expect, it } from 'vitest';
import {
  advanceMotion,
  createMotionState,
  JOINT_INDEX,
  JOINT_NAMES,
  localRotation,
  palette,
  REST_ANGLES,
  restPose,
  rigFor,
  sampleCurve,
  samplePose,
  type Curve,
  type JointName,
  type MotionState,
  type Pose,
  type Quat,
  type RigMeasurements,
} from '../src/index.ts';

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
const RIG = rigFor(ADULT);

/** A bow: the spine flexes to 20 degrees through tick 20 and stops at tick 40 (inside the spine1 and chest limits). */
const BOW: Curve = {
  keys: [
    { t: 0, value: [0, 0, 0], kind: 'stop' },
    { t: 20, value: [12, 2, 0], kind: 'through' },
    { t: 40, value: [20, 0, 5], kind: 'stop' },
  ],
};
const quatAt = (p: Pose, name: JointName): Quat => {
  const o = JOINT_INDEX[name] * 4;
  return [p.local[o], p.local[o + 1], p.local[o + 2], p.local[o + 3]];
};
const qdot = (a: readonly number[], b: readonly number[]): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
const sameRotation = (a: readonly number[], b: readonly number[], eps = 1e-6): void => {
  expect(1 - Math.abs(qdot(a, b))).toBeLessThan(eps);
};

function aState(): MotionState {
  return createMotionState({
    root: { position: [1, 0, 2], rotation: [0, Math.sin(0.3), 0, Math.cos(0.3)] },
    tracks: [
      { joint: 'spine1', curve: BOW },
      { joint: 'chest', curve: { ...BOW, offset: 6 } },
      { joint: 'head', curve: { keys: [{ t: 0, value: [0, 0, 0], kind: 'stop' }, { t: 10, value: [-12, 0, 20], kind: 'stop' }] } },
    ],
    springs: [{ joint: 'head', frequency: 2, damping: 1 }],
  });
}

describe('the motion contract: state', () => {
  it('starts at tick 0 with each spring resting on its target', () => {
    const s = aState();
    expect(s.tick).toBe(0);
    expect(s.springs[0].spring).toEqual({ position: [0, 0, 0], velocity: [0, 0, 0] });
  });

  it('round-trips through structuredClone and JSON with identical bytes, before and after advancing', () => {
    for (const s of [aState(), advanceMotion(aState(), {}, {}, 17)]) {
      const json = JSON.stringify(s);
      expect(JSON.stringify(structuredClone(s))).toBe(json);
      expect(JSON.stringify(JSON.parse(json))).toBe(json);
      expect(structuredClone(s)).toEqual(s);
      expect(JSON.parse(json)).toEqual(s);
    }
  });

  it('copies the tracks into plain data, so a typed array or a later change by the caller cannot reach the state', () => {
    const value = Float32Array.from([10, 0, 0]) as unknown as number[];
    const keys = [{ t: 0, value, kind: 'stop' as const }];
    const s = createMotionState({ tracks: [{ joint: 'neck', curve: { keys } }] });
    value[0] = 99;
    expect(s.tracks[0].curve).toEqual({ keys: [{ t: 0, value: [10, 0, 0], kind: 'stop' }] });
    expect(Array.isArray(s.tracks[0].curve.keys[0].value)).toBe(true);
    expect(JSON.stringify(JSON.parse(JSON.stringify(s)))).toBe(JSON.stringify(s));
  });

  it('refuses a root that is not a finite position and a finite unit rotation, by name', () => {
    const at = (position: number[], rotation: number[]) => () => createMotionState({ root: { position, rotation } as never });
    expect(at([Number.NaN, 0, 0], [0, 0, 0, 1])).toThrow(/root's position/);
    expect(at([0, Number.POSITIVE_INFINITY, 0], [0, 0, 0, 1])).toThrow(/root's position/);
    expect(at([0, 0], [0, 0, 0, 1])).toThrow(/root's position/);
    expect(at([0, 0, 0], [0, 0, 0, 2])).toThrow(/root's rotation.*unit/);
    expect(at([0, 0, 0], [0, 0, 0, 0])).toThrow(/root's rotation/);
    expect(at([0, 0, 0], [Number.NaN, 0, 0, 1])).toThrow(/root's rotation/);
    expect(at([0, 0, 0], [0, 0, 1])).toThrow(/root's rotation/);
    expect(at([0, 0, 0], [0, Math.sin(0.2), 0, Math.cos(0.2) + 5e-7])).not.toThrow();
  });

  it('turns -0 into 0 in the root and the curves, so a state saved as JSON reloads deep-equal (Object.is)', () => {
    const s = createMotionState({
      root: { position: [-0, 0, -0], rotation: [-0, -0, -0, 1] },
      tracks: [{ joint: 'neck', curve: { keys: [{ t: -0, value: [-0, 0, -0], kind: 'stop', ease: [-0, 1] }, { t: 5, value: [10, 0, 0], kind: 'stop' }], offset: -0 } }],
    });
    const zeros = [...s.root.position, ...s.root.rotation.slice(0, 3), s.tracks[0].curve.keys[0].t, ...s.tracks[0].curve.keys[0].value, s.tracks[0].curve.keys[0].ease![0], s.tracks[0].curve.offset!];
    for (const z of zeros) expect(Object.is(z, 0)).toBe(true);
    expect(JSON.parse(JSON.stringify(s))).toEqual(s);
    expect(JSON.parse(JSON.stringify(advanceMotion(s, {}, {}, 3)))).toEqual(advanceMotion(s, {}, {}, 3));
  });

  it('refuses track keys outside the joint limits, which closes the hemisphere flip between equivalent triples', () => {
    // The reviewer's probe: twist 20 and 380 are the same rotation (quaternion dot -1); interpolating would spin 360.
    const neck: Curve = { keys: [{ t: 0, value: [10, 5, 20], kind: 'stop' }, { t: 30, value: [10, 5, 380], kind: 'stop' }] };
    expect(() => createMotionState({ tracks: [{ joint: 'neck', curve: neck }] })).toThrow(/'neck' has twist 380 at key 1 \(t 30\), outside the joint's limits -30\.\.30/);
    expect(() => createMotionState({ tracks: [{ joint: 'spine1', curve: { keys: [{ t: 0, value: [400, 0, 0], kind: 'stop' }] } }] })).toThrow(/'spine1' has flex 400.*-10\.\.30/);
    // The dual triple of upperarm [100, -20, 10] is [80, 160, 190]: outside abduct and twist.
    expect(() => createMotionState({ tracks: [{ joint: 'upperarm.l', curve: { keys: [{ t: 0, value: [80, 160, 190], kind: 'stop' }] } }] })).toThrow(/abduct 160/);
    // The upper arm is limited in swing-twist form too: (-60, 150, 0) is inside its angle box but swings outside its cone.
    expect(() => createMotionState({ tracks: [{ joint: 'upperarm.l', curve: { keys: [{ t: 0, value: [-60, 150, 0], kind: 'stop' }] } }] })).toThrow(/'upperarm\.l' at key 0 \(t 0\) swings 115\.7/);
    // The shaped cones accept the deep squat with the knees out and the arm overhead tilted across or back.
    for (const [joint, value] of [['thigh.l', [120, 10, 15]], ['upperarm.r', [140, 10, 25]], ['upperarm.l', [-10, 140, -25]]] as const) {
      expect(() => createMotionState({ tracks: [{ joint, curve: { keys: [{ t: 0, value: [...value], kind: 'stop' }] } }] }), joint).not.toThrow();
    }
    // Bounds themselves are inside.
    expect(() => createMotionState({ tracks: [{ joint: 'neck', curve: { keys: [{ t: 0, value: [-30, 35, 30], kind: 'stop' }] } }] })).not.toThrow();
  });

  it('advances deterministically: the same inputs give byte-identical states', () => {
    const a = advanceMotion(aState(), {}, {}, 600);
    const b = advanceMotion(aState(), {}, {}, 600);
    expect(a.tick).toBe(600);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });

  it('advances n ticks as n single ticks, never changes its input, and treats 0 ticks as no change', () => {
    const s = aState();
    const before = JSON.stringify(s);
    let stepped = s;
    for (let i = 0; i < 9; i++) stepped = advanceMotion(stepped, {}, {}, 1);
    expect(JSON.stringify(advanceMotion(s, {}, {}, 9))).toBe(JSON.stringify(stepped));
    expect(JSON.stringify(s)).toBe(before);
    expect(JSON.stringify(advanceMotion(s, {}, {}, 0))).toBe(before);
  });

  it('moves a spring toward its track: lagging behind it, then settling on it', () => {
    let s = aState();
    s = advanceMotion(s, {}, {}, 10);
    const head = s.springs[0].spring.position;
    // The track reaches [-12, 0, 20] at tick 10; the critically damped spring is still on its way.
    expect(head[2]).toBeGreaterThan(0);
    expect(head[2]).toBeLessThan(20);
    s = advanceMotion(s, {}, {}, 120);
    expect(Math.abs(s.springs[0].spring.position[2] - 20)).toBeLessThan(0.01);
    expect(Math.abs(s.springs[0].spring.position[0] + 12)).toBeLessThan(0.01);
  });

  it('refuses a malformed state by name', () => {
    expect(() => createMotionState({ tracks: [{ joint: 'root', curve: BOW }] })).toThrow(/root/);
    expect(() => createMotionState({ tracks: [{ joint: 'spine9' as JointName, curve: BOW }] })).toThrow(/spine9/);
    expect(() => createMotionState({ tracks: [{ joint: 'neck', curve: BOW }, { joint: 'neck', curve: BOW }] })).toThrow(/neck.*twice/);
    expect(() => createMotionState({ tracks: [{ joint: 'neck', curve: { keys: [{ t: 0, value: [1, 2], kind: 'stop' }] } }] })).toThrow(/three/);
    expect(() => createMotionState({ tracks: [{ joint: 'neck', curve: { keys: [] } }] })).toThrow(/no keys/);
    expect(() => createMotionState({ springs: [{ joint: 'neck', frequency: 20, damping: 1 }] })).toThrow(/stab/);
    expect(() => createMotionState({ springs: [{ joint: 'neck', frequency: 2, damping: 1 }, { joint: 'neck', frequency: 3, damping: 1 }] })).toThrow(/twice/);
    expect(() => advanceMotion(aState(), {}, {}, -1)).toThrow(/ticks/);
    expect(() => advanceMotion(aState(), {}, {}, 1.5)).toThrow(/ticks/);
  });
});

describe('the motion contract: samplePose', () => {
  it('is pure: sampling twice leaves the state byte-identical and gives the same pose', () => {
    const s = advanceMotion(aState(), {}, {}, 12);
    const clone = structuredClone(s);
    const json = JSON.stringify(s);
    const a = samplePose(s, 0.5, RIG);
    const b = samplePose(s, 0.5, RIG);
    expect(JSON.stringify(s)).toBe(json);
    expect(s).toEqual(clone);
    expect([...a.local]).toEqual([...b.local]);
    expect(a.root).toEqual(b.root);
  });

  it('evaluates the tracks at tick + alpha through localRotation', () => {
    const s = advanceMotion(aState(), {}, {}, 14);
    const p = samplePose(s, 0.25, RIG);
    const angles = sampleCurve(BOW, 14.25) as [number, number, number];
    sameRotation(quatAt(p, 'spine1'), localRotation(RIG, 'spine1', angles));
    // The chest's track is the same curve 6 ticks later.
    sameRotation(quatAt(p, 'chest'), localRotation(RIG, 'chest', sampleCurve(BOW, 8.25) as [number, number, number]));
  });

  it('holds untracked joints at their rest angles (the A-pose), the root slot at the identity, and returns the root', () => {
    const s = aState();
    const p = samplePose(s, 0, RIG);
    expect(p.local.length).toBe(JOINT_NAMES.length * 4);
    expect([...p.local.subarray(0, 4)]).toEqual([0, 0, 0, 1]);
    for (const name of ['upperarm.l', 'forearm.r', 'thigh.l', 'clavicle.r'] as const) sameRotation(quatAt(p, name), localRotation(RIG, name, REST_ANGLES[name] ?? [0, 0, 0]));
    expect(p.root.position).toEqual([1, 0, 2]);
    sameRotation(p.root.rotation, [0, Math.sin(0.3), 0, Math.cos(0.3)], 1e-12);
    // A fresh copy: changing the pose cannot change the state.
    p.root.position[0] = 99;
    expect(s.root.position[0]).toBe(1);
  });

  it('is continuous across a tick: alpha 1 now equals alpha 0 one tick later, springs included', () => {
    let s = advanceMotion(aState(), {}, {}, 3);
    for (let i = 0; i < 20; i++) {
      const end = samplePose(s, 1, RIG);
      s = advanceMotion(s, {}, {}, 1);
      const start = samplePose(s, 0, RIG);
      for (let k = 0; k < end.local.length; k++) expect(Math.abs(end.local[k] - start.local[k]), `tick ${s.tick} float ${k}`).toBeLessThan(1e-6);
    }
  });

  it('samples an empty state to the rest pose exactly, whose palette is the identity', () => {
    const p = samplePose(createMotionState({}), 0, RIG);
    const rest = restPose(RIG);
    expect([...p.local]).toEqual([...rest.local]);
    expect(p.root).toEqual(rest.root);
    const IDENTITY = [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0];
    palette(p, RIG).forEach((v, k) => expect(Math.abs(v - IDENTITY[k % 12])).toBeLessThan(1e-6));
  });

  it('refuses an alpha outside 0..1', () => {
    expect(() => samplePose(aState(), -0.1, RIG)).toThrow(/alpha/);
    expect(() => samplePose(aState(), 1.01, RIG)).toThrow(/alpha/);
    expect(() => samplePose(aState(), Number.NaN, RIG)).toThrow(/alpha/);
  });
});
