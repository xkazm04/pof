import { describe, expect, it } from 'vitest';
import {
  affineMultiply,
  HUMANOID_RIG,
  JOINT_INDEX,
  JOINT_NAMES,
  LANDMARKS,
  rigFor,
  SOCKETS,
  type JointName,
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

const EXPECTED_NAMES = [
  'root', 'pelvis', 'spine1', 'spine2', 'chest', 'neck', 'head',
  'jaw', 'eye.l', 'eye.r', 'lid.l', 'lid.r', 'brow.l', 'brow.r', 'mouth.l', 'mouth.r', 'cheek.l', 'cheek.r',
  'clavicle.l', 'upperarm.l', 'upperarm.twist.l', 'forearm.l', 'forearm.twist.l', 'hand.l',
  'clavicle.r', 'upperarm.r', 'upperarm.twist.r', 'forearm.r', 'forearm.twist.r', 'hand.r',
  'thumb1.l', 'thumb2.l', 'thumb3.l', 'index1.l', 'index2.l', 'index3.l', 'middle1.l', 'middle2.l', 'middle3.l',
  'ring1.l', 'ring2.l', 'ring3.l', 'pinky1.l', 'pinky2.l', 'pinky3.l',
  'thumb1.r', 'thumb2.r', 'thumb3.r', 'index1.r', 'index2.r', 'index3.r', 'middle1.r', 'middle2.r', 'middle3.r',
  'ring1.r', 'ring2.r', 'ring3.r', 'pinky1.r', 'pinky2.r', 'pinky3.r',
  'thigh.l', 'shin.l', 'foot.l', 'toe.l', 'thigh.r', 'shin.r', 'foot.r', 'toe.r',
  'apron.l', 'apron.r', 'apron.back',
];

const at = (r: RigInstance, name: JointName): Vec3 => {
  const o = JOINT_INDEX[name] * 12;
  return [r.restWorld[o + 9], r.restWorld[o + 10], r.restWorld[o + 11]];
};
const dist = (a: Vec3, b: Vec3): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const limitsOf = (name: JointName) => HUMANOID_RIG.joints[JOINT_INDEX[name]].limits;
const MM = 0.001;

describe('the humanoid rig', () => {
  it('has exactly the 71 joints of the brief, in order', () => {
    expect(JOINT_NAMES).toEqual(EXPECTED_NAMES);
    expect(JOINT_NAMES).toHaveLength(71);
    expect(HUMANOID_RIG.joints.map((j) => j.name)).toEqual(EXPECTED_NAMES);
    JOINT_NAMES.forEach((name, i) => expect(JOINT_INDEX[name]).toBe(i));
  });

  it('gives every joint but the root a parent earlier in the list', () => {
    HUMANOID_RIG.joints.forEach((j, i) => {
      if (i === 0) {
        expect(j.name).toBe('root');
        expect(j.parent).toBeNull();
        return;
      }
      expect(j.parent, j.name).not.toBeNull();
      expect(JOINT_INDEX[j.parent!], j.name).toBeLessThan(i);
    });
  });

  it('deforms with every joint but the root: 70 skinned joints, within the 128 budget', () => {
    const deforming = HUMANOID_RIG.joints.filter((j) => j.deforms);
    expect(HUMANOID_RIG.joints[0].deforms).toBe(false);
    expect(deforming).toHaveLength(70);
    expect(deforming.length).toBeLessThanOrEqual(128);
  });

  it('is frozen', () => {
    expect(Object.isFrozen(HUMANOID_RIG)).toBe(true);
    expect(Object.isFrozen(HUMANOID_RIG.joints)).toBe(true);
    expect(Object.isFrozen(HUMANOID_RIG.joints[5].limits)).toBe(true);
  });
});

describe('the joint limits', () => {
  it('hold the published ranges: knee and elbow flex 0..150 with no hyperextension, hip, ankle and wrist', () => {
    for (const side of ['l', 'r'] as const) {
      expect(limitsOf(`shin.${side}`).flex).toEqual([0, 150]);
      expect(limitsOf(`forearm.${side}`).flex).toEqual([0, 150]);
      expect(limitsOf(`thigh.${side}`).flex).toEqual([-30, 120]);
      expect(limitsOf(`thigh.${side}`).abduct).toEqual([-30, 45]);
      expect(limitsOf(`foot.${side}`).flex).toEqual([-50, 20]);
      expect(limitsOf(`hand.${side}`).flex).toEqual([-70, 80]);
      // Hinges: the knee and the elbow do not swing sideways.
      expect(limitsOf(`shin.${side}`).abduct).toEqual([0, 0]);
      expect(limitsOf(`forearm.${side}`).abduct).toEqual([0, 0]);
      // Pronation and supination live in the forearm twist joint, 80 degrees each way.
      expect(limitsOf(`forearm.twist.${side}`).twist).toEqual([-80, 80]);
      // A finger's middle joint does not bend backwards.
      expect(limitsOf(`index2.${side}`).flex[0]).toBe(0);
    }
  });

  it('split the thoracolumbar and cervical ranges across the spine joints so their sums are the published totals', () => {
    const sum = (names: JointName[], axis: 'flex' | 'abduct' | 'twist'): [number, number] =>
      names.reduce<[number, number]>((s, n) => [s[0] + limitsOf(n)[axis][0], s[1] + limitsOf(n)[axis][1]], [0, 0]);
    const trunk: JointName[] = ['spine1', 'spine2', 'chest'];
    expect(sum(trunk, 'flex')).toEqual([-25, 80]);
    expect(sum(trunk, 'abduct')).toEqual([-35, 35]);
    expect(sum(trunk, 'twist')).toEqual([-45, 45]);
    const cervical: JointName[] = ['neck', 'head'];
    expect(sum(cervical, 'flex')).toEqual([-45, 45]);
    expect(sum(cervical, 'abduct')).toEqual([-45, 45]);
    expect(sum(cervical, 'twist')).toEqual([-60, 60]);
    // The humerus's rotation is split between the shoulder and its twist joint: 70 internal, 90 external.
    expect(sum(['upperarm.l', 'upperarm.twist.l'], 'twist')).toEqual([-70, 90]);
  });

  it('are ordered, within a half turn, and the same on both sides', () => {
    for (const j of HUMANOID_RIG.joints) {
      for (const axis of ['flex', 'abduct', 'twist'] as const) {
        const [lo, hi] = j.limits[axis];
        expect(lo, `${j.name}.${axis}`).toBeLessThanOrEqual(hi);
        expect(lo, `${j.name}.${axis}`).toBeGreaterThanOrEqual(-180);
        expect(hi, `${j.name}.${axis}`).toBeLessThanOrEqual(180);
      }
      if (j.name.endsWith('.l')) {
        const mirror = j.name.slice(0, -2) + '.r';
        expect(limitsOf(mirror as JointName), mirror).toEqual(j.limits);
      }
    }
  });
});

describe('rigFor', () => {
  const r = rigFor(ADULT);

  it('stands with the soles on y = 0 and nothing below the ground', () => {
    for (const side of ['l', 'r'] as const) {
      for (const lm of [`heel.${side}`, `ball.${side}`, `toeTip.${side}`] as const) expect(r.landmarks[lm].rest[1], lm).toBeCloseTo(0, 6);
    }
    for (const name of JOINT_NAMES) expect(at(r, name)[1], name).toBeGreaterThanOrEqual(0);
    expect(r.landmarks.crown.rest[1]).toBeCloseTo(ADULT.height, 3);
  });

  it('honours the pelvis height, arm length and leg length within 1 mm', () => {
    expect(Math.abs(at(r, 'pelvis')[1] - ADULT.pelvisHeight)).toBeLessThan(MM);
    for (const side of ['l', 'r'] as const) {
      expect(Math.abs(dist(at(r, `upperarm.${side}`), at(r, `hand.${side}`)) - ADULT.armLength)).toBeLessThan(MM);
      // Leg length: hip joint centre to the floor.
      expect(Math.abs(at(r, `thigh.${side}`)[1] - ADULT.legLength)).toBeLessThan(MM);
      // Hand length: wrist to the middle fingertip.
      expect(Math.abs(dist(at(r, `hand.${side}`), r.landmarks[`fingertip.${side}`].rest) - ADULT.handLength)).toBeLessThan(MM);
      // Foot length: heel to toe tip.
      expect(Math.abs(dist(r.landmarks[`heel.${side}`].rest, r.landmarks[`toeTip.${side}`].rest) - ADULT.footLength)).toBeLessThan(MM);
    }
    expect(Math.abs(dist(at(r, 'upperarm.l'), at(r, 'upperarm.r')) - ADULT.shoulderWidth)).toBeLessThan(MM);
    expect(Math.abs(dist(at(r, 'thigh.l'), at(r, 'thigh.r')) - ADULT.hipWidth)).toBeLessThan(MM);
  });

  it('follows the frame: +Y up, faces +Z, left is +X, and the right side mirrors the left', () => {
    expect(at(r, 'hand.l')[0]).toBeGreaterThan(0);
    expect(at(r, 'eye.l')[2]).toBeGreaterThan(at(r, 'head')[2]);
    expect(r.landmarks['toeTip.l'].rest[2]).toBeGreaterThan(r.landmarks['heel.l'].rest[2]);
    expect(at(r, 'head')[1]).toBeGreaterThan(at(r, 'neck')[1]);
    for (const name of JOINT_NAMES) {
      if (!name.endsWith('.l')) continue;
      const [x, y, z] = at(r, name);
      const m = at(r, (name.slice(0, -2) + '.r') as JointName);
      expect(m[0], name).toBeCloseTo(-x, 6);
      expect(m[1], name).toBeCloseTo(y, 6);
      expect(m[2], name).toBeCloseTo(z, 6);
    }
  });

  it('gives rest local transforms that compose along the parents into the rest world, and inverse binds that undo it', () => {
    const world = new Float64Array(JOINT_NAMES.length * 12);
    HUMANOID_RIG.joints.forEach((j, i) => {
      if (j.parent === null) world.set(r.restLocal.subarray(0, 12), 0);
      else affineMultiply(world, i * 12, world, JOINT_INDEX[j.parent] * 12, r.restLocal, i * 12);
    });
    for (let k = 0; k < world.length; k++) expect(Math.abs(world[k] - r.restWorld[k])).toBeLessThan(1e-6);
    const product = new Float64Array(12);
    for (let i = 0; i < JOINT_NAMES.length; i++) {
      affineMultiply(product, 0, r.restWorld, i * 12, r.inverseBind, i * 12);
      expect([...product].map((v) => Math.round(v * 1e6) / 1e6 + 0), JOINT_NAMES[i]).toEqual([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0]);
    }
  });

  it('places the fingers along a hand of plausible proportions', () => {
    // The middle finger is the longest, the little finger the shortest, and the knuckle row runs front to back.
    const tip = (f: string): number => at(r, `${f}3.l` as JointName)[1];
    expect(tip('middle')).toBeLessThan(tip('index'));
    expect(tip('middle')).toBeLessThan(tip('ring'));
    expect(tip('pinky')).toBeGreaterThan(tip('ring'));
    expect(at(r, 'index1.l')[2]).toBeGreaterThan(at(r, 'pinky1.l')[2]);
    // The thumb sits forward of the index finger and starts nearer the wrist.
    expect(at(r, 'thumb1.l')[2]).toBeGreaterThan(at(r, 'index1.l')[2]);
    expect(at(r, 'thumb1.l')[1]).toBeGreaterThan(at(r, 'index1.l')[1]);
  });

  it('puts the facial joints on the head and the apron joints round the pelvis', () => {
    const head = at(r, 'head');
    for (const name of ['jaw', 'eye.l', 'lid.l', 'brow.l', 'mouth.l', 'cheek.l'] as const) {
      expect(HUMANOID_RIG.joints[JOINT_INDEX[name]].parent, name).toBe('head');
      expect(dist(at(r, name), head), name).toBeLessThan(0.15);
    }
    const ipd = dist(at(r, 'eye.l'), at(r, 'eye.r'));
    expect(ipd).toBeGreaterThan(0.055);
    expect(ipd).toBeLessThan(0.075);
    for (const name of ['apron.l', 'apron.r', 'apron.back'] as const) {
      expect(HUMANOID_RIG.joints[JOINT_INDEX[name]].parent, name).toBe('pelvis');
    }
    expect(at(r, 'apron.l')[2]).toBeGreaterThan(0);
    expect(at(r, 'apron.back')[2]).toBeLessThan(0);
  });

  it('places every socket and landmark on its declared joint, at the joint rest plus its offset', () => {
    for (const [table, attachments] of [[SOCKETS, r.sockets], [LANDMARKS, r.landmarks]] as const) {
      for (const [name, joint] of Object.entries(table)) {
        const a = (attachments as Record<string, { joint: JointName; offset: Vec3; rest: Vec3 }>)[name];
        expect(a.joint, name).toBe(joint);
        const j = at(r, joint);
        for (let k = 0; k < 3; k++) expect(a.rest[k], name).toBeCloseTo(j[k] + a.offset[k], 6);
      }
    }
    // The grip sits in the palm below the wrist, the shoulder load on top of the shoulder, the gaze between the eyes.
    expect(r.sockets['grip.l'].rest[1]).toBeLessThan(at(r, 'hand.l')[1]);
    expect(r.sockets['grip.l'].rest[1]).toBeGreaterThan(r.landmarks['fingertip.l'].rest[1]);
    expect(r.sockets['shoulder.r'].rest[1]).toBeGreaterThan(at(r, 'upperarm.r')[1]);
    expect(r.sockets['shoulder.r'].rest[0]).toBeLessThan(0);
    expect(dist(r.sockets.gaze.rest, [0, at(r, 'eye.l')[1], at(r, 'eye.l')[2]])).toBeLessThan(1e-6);
  });

  it('scales the head without moving the crown off the stated height', () => {
    const big = rigFor({ ...ADULT, headScale: 1.08 });
    expect(big.landmarks.crown.rest[1]).toBeCloseTo(ADULT.height, 3);
    const chinToCrown = (x: RigInstance): number => x.landmarks.crown.rest[1] - x.landmarks.chin.rest[1];
    expect(chinToCrown(big) / chinToCrown(r)).toBeCloseTo(1.08, 6);
  });

  it('is deterministic', () => {
    const again = rigFor(ADULT);
    expect([...again.restWorld]).toEqual([...r.restWorld]);
    expect([...again.inverseBind]).toEqual([...r.inverseBind]);
  });

  it('refuses measurements it cannot build a skeleton from, naming the field', () => {
    expect(() => rigFor({ ...ADULT, legLength: 1.0 })).toThrow(/legLength/);
    expect(() => rigFor({ ...ADULT, height: -1 })).toThrow(/height/);
    expect(() => rigFor({ ...ADULT, armLength: Number.NaN })).toThrow(/armLength/);
    expect(() => rigFor({ ...ADULT, headScale: 2 })).toThrow(/headScale/);
  });
});
