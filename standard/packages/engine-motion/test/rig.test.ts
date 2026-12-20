import { describe, expect, it } from 'vitest';
import {
  affineCompose,
  affineMultiply,
  affineTransformPoint,
  anatomicalAngles,
  anatomicalRotation,
  HUMANOID_RIG,
  insideSwingLimits,
  isSwingLimited,
  JOINT_AXES,
  JOINT_INDEX,
  JOINT_NAMES,
  LANDMARKS,
  localRotation,
  quatRotate,
  REST_ANGLES,
  rigFor,
  SOCKETS,
  swingCone,
  swingLimit,
  swingTwistAngles,
  type AnatomicalAngles,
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

/** Three bodies for the checks that must hold for any body: the adult, a tall broad one, a short narrow one. */
const BODIES: RigMeasurements[] = [
  ADULT,
  { ...ADULT, height: 1.95, pelvisHeight: 1.08, legLength: 1.03, armLength: 0.66, shoulderWidth: 0.44, hipWidth: 0.2, headScale: 0.9 },
  { ...ADULT, height: 1.55, pelvisHeight: 0.84, legLength: 0.8, armLength: 0.5, shoulderWidth: 0.3, hipWidth: 0.15, handLength: 0.165, footLength: 0.235, headScale: 1.2 },
];

const SIDES = ['l', 'r'] as const;
const DEG = Math.PI / 180;
const MM = 0.001;
const posIn = (w: ArrayLike<number>, name: JointName): Vec3 => {
  const o = JOINT_INDEX[name] * 12;
  return [w[o + 9], w[o + 10], w[o + 11]];
};
const at = (r: RigInstance, name: JointName): Vec3 => posIn(r.restWorld, name);
const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len = (a: Vec3): number => Math.hypot(a[0], a[1], a[2]);
const dist = (a: Vec3, b: Vec3): number => len(sub(a, b));
const angleDeg = (a: Vec3, b: Vec3): number => Math.acos(Math.min(1, Math.max(-1, dot(a, b) / (len(a) * len(b))))) / DEG;
const limitsOf = (name: JointName) => HUMANOID_RIG.joints[JOINT_INDEX[name]].limits;
const sided = (base: string, side: 'l' | 'r'): JointName => `${base}.${side}` as JointName;
/** A point given in a joint's rest frame, in the figure's frame. */
const local = (r: RigInstance, name: JointName, p: Vec3): Vec3 => affineTransformPoint(r.inverseBind, JOINT_INDEX[name] * 12, p);

/** Every joint's world transform with `joint` alone posed at `angles` (anatomical degrees) and the rest at rest. */
function posedWorld(r: RigInstance, joint: JointName, angles: AnatomicalAngles): Float64Array {
  const world = new Float64Array(JOINT_NAMES.length * 12);
  const m = new Float64Array(12);
  HUMANOID_RIG.joints.forEach((j, i) => {
    const o = i * 12;
    if (j.name === joint) affineCompose(m, 0, localRotation(r, joint, angles), [r.restLocal[o + 9], r.restLocal[o + 10], r.restLocal[o + 11]]);
    else m.set(r.restLocal.subarray(o, o + 12));
    if (j.parent === null) world.set(m, o);
    else affineMultiply(world, o, world, JOINT_INDEX[j.parent] * 12, m, 0);
  });
  return world;
}
/** Where a joint's local direction points in the figure's frame, with that joint posed. */
const posedDirection = (w: Float64Array, name: JointName, d: Vec3): Vec3 => {
  const o = JOINT_INDEX[name] * 12;
  return [w[o] * d[0] + w[o + 3] * d[1] + w[o + 6] * d[2], w[o + 1] * d[0] + w[o + 4] * d[1] + w[o + 7] * d[2], w[o + 2] * d[0] + w[o + 5] * d[1] + w[o + 8] * d[2]];
};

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
    expect(Object.isFrozen(JOINT_AXES)).toBe(true);
    expect(Object.isFrozen(JOINT_AXES['shin.l'].flex)).toBe(true);
  });
});

describe('the joint limits', () => {
  it('hold the published ranges: knee and elbow flex 0..150 with no hyperextension, hip, ankle and wrist', () => {
    for (const side of SIDES) {
      expect(limitsOf(sided('shin', side)).flex).toEqual([0, 150]);
      expect(limitsOf(sided('forearm', side)).flex).toEqual([0, 150]);
      expect(limitsOf(sided('thigh', side)).flex).toEqual([-30, 120]);
      expect(limitsOf(sided('thigh', side)).abduct).toEqual([-30, 45]);
      expect(limitsOf(sided('foot', side)).flex).toEqual([-50, 20]);
      expect(limitsOf(sided('hand', side)).flex).toEqual([-70, 80]);
      // Hinges: the knee and the elbow do not swing sideways.
      expect(limitsOf(sided('shin', side)).abduct).toEqual([0, 0]);
      expect(limitsOf(sided('forearm', side)).abduct).toEqual([0, 0]);
      // Pronation and supination live in the forearm twist joint, 80 degrees each way.
      expect(limitsOf(sided('forearm.twist', side)).twist).toEqual([-80, 80]);
      // A finger's middle joint does not bend backwards.
      expect(limitsOf(sided('index2', side)).flex[0]).toBe(0);
      // The eyes: pitch in flex, yaw in abduct, no torsion.
      expect(limitsOf(sided('eye', side))).toEqual({ flex: [-35, 45], abduct: [-45, 45], twist: [0, 0] });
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

  it('are ordered, within a half turn, the same on both sides, and contain the rest angles', () => {
    for (const j of HUMANOID_RIG.joints) {
      for (const axis of ['flex', 'abduct', 'twist'] as const) {
        const [lo, hi] = j.limits[axis];
        expect(lo, `${j.name}.${axis}`).toBeLessThanOrEqual(hi);
        expect(lo, `${j.name}.${axis}`).toBeGreaterThanOrEqual(-180);
        expect(hi, `${j.name}.${axis}`).toBeLessThanOrEqual(180);
      }
      const rest = REST_ANGLES[j.name] ?? [0, 0, 0];
      (['flex', 'abduct', 'twist'] as const).forEach((axis, k) => {
        expect(rest[k], `${j.name}.${axis}`).toBeGreaterThanOrEqual(j.limits[axis][0]);
        expect(rest[k], `${j.name}.${axis}`).toBeLessThanOrEqual(j.limits[axis][1]);
      });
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
    for (const side of SIDES) {
      for (const lm of [`heel.${side}`, `ball.${side}`, `toeTip.${side}`] as const) expect(r.landmarks[lm].rest[1], lm).toBeCloseTo(0, 6);
    }
    for (const name of JOINT_NAMES) expect(at(r, name)[1], name).toBeGreaterThanOrEqual(0);
    expect(r.landmarks.crown.rest[1]).toBeCloseTo(ADULT.height, 3);
  });

  it('honours the pelvis height, arm length (along the bones) and leg length within 1 mm', () => {
    expect(Math.abs(at(r, 'pelvis')[1] - ADULT.pelvisHeight)).toBeLessThan(MM);
    for (const side of SIDES) {
      const along = dist(at(r, sided('upperarm', side)), at(r, sided('forearm', side))) + dist(at(r, sided('forearm', side)), at(r, sided('hand', side)));
      expect(Math.abs(along - ADULT.armLength)).toBeLessThan(MM);
      // Leg length: hip joint centre to the floor.
      expect(Math.abs(at(r, sided('thigh', side))[1] - ADULT.legLength)).toBeLessThan(MM);
      // Hand length: wrist to the middle fingertip.
      expect(Math.abs(dist(at(r, sided('hand', side)), r.landmarks[`fingertip.${side}`].rest) - ADULT.handLength)).toBeLessThan(MM);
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
    for (let k = 0; k < world.length; k++) expect(Math.abs(world[k] - r.restWorld[k])).toBeLessThan(1e-9);
    const product = new Float64Array(12);
    for (let i = 0; i < JOINT_NAMES.length; i++) {
      affineMultiply(product, 0, r.restWorld, i * 12, r.inverseBind, i * 12);
      expect([...product].map((v) => Math.round(v * 1e9) / 1e9 + 0), JOINT_NAMES[i]).toEqual([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0]);
    }
  });

  it('places the fingers along a hand of plausible proportions (measured in the hand\'s frame)', () => {
    const inHand = (name: JointName): Vec3 => local(r, 'hand.l', at(r, name));
    // Down the hand is the hand frame's -Y: the middle finger reaches furthest, the little finger least.
    const reach = (f: string): number => -inHand(`${f}3.l` as JointName)[1];
    expect(reach('middle')).toBeGreaterThan(reach('index'));
    expect(reach('middle')).toBeGreaterThan(reach('ring'));
    expect(reach('pinky')).toBeLessThan(reach('ring'));
    // The knuckle row runs front (index) to back (little finger); the thumb sits forward of the index and nearer the wrist.
    expect(inHand('index1.l')[2]).toBeGreaterThan(inHand('pinky1.l')[2]);
    expect(inHand('thumb1.l')[2]).toBeGreaterThan(inHand('index1.l')[2]);
    expect(inHand('thumb1.l')[1]).toBeGreaterThan(inHand('index1.l')[1]);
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

  it('places every socket and landmark on its declared joint: the rest point is the joint\'s rest transform of its offset', () => {
    for (const [table, attachments] of [[SOCKETS, r.sockets], [LANDMARKS, r.landmarks]] as const) {
      for (const [name, joint] of Object.entries(table)) {
        const a = (attachments as Record<string, { joint: JointName; offset: Vec3; rest: Vec3 }>)[name];
        expect(a.joint, name).toBe(joint);
        const p = affineTransformPoint(r.restWorld, JOINT_INDEX[joint] * 12, a.offset);
        for (let k = 0; k < 3; k++) expect(a.rest[k], name).toBeCloseTo(p[k], 9);
      }
    }
    // The grip sits in the palm beyond the wrist, the shoulder load on top of the shoulder, the gaze between the eyes.
    const inHand = local(r, 'hand.l', r.sockets['grip.l'].rest);
    expect(inHand[1]).toBeLessThan(0);
    expect(inHand[1]).toBeGreaterThan(-ADULT.handLength);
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

  it('caps the head at 1.2 so the chin stays above the base of the neck', () => {
    expect(() => rigFor({ ...ADULT, headScale: 1.21 })).toThrow(/headScale/);
    const biggest = rigFor({ ...ADULT, headScale: 1.2 });
    expect(biggest.landmarks.chin.rest[1] - at(biggest, 'neck')[1]).toBeGreaterThan(0.012 * ADULT.height);
  });
});

describe('the A-pose', () => {
  const r = rigFor(ADULT);

  it('is the hanging pose with the arms abducted 45 degrees and the elbows bent 15', () => {
    for (const side of SIDES) {
      expect(REST_ANGLES[sided('upperarm', side)]).toEqual([0, 45, 0]);
      expect(REST_ANGLES[sided('forearm', side)]).toEqual([15, 0, 0]);
      const shoulder = at(r, sided('upperarm', side));
      const elbow = at(r, sided('forearm', side));
      const wrist = at(r, sided('hand', side));
      const upper = sub(elbow, shoulder);
      expect(angleDeg(upper, [0, -1, 0])).toBeCloseTo(45, 9);
      expect(upper[2]).toBeCloseTo(0, 12);
      expect(Math.sign(upper[0])).toBe(side === 'l' ? 1 : -1);
      expect(angleDeg(upper, sub(wrist, elbow))).toBeCloseTo(15, 9);
      // The elbow bends the anatomical way: the forearm swings forward.
      expect(wrist[2]).toBeGreaterThan(elbow[2]);
    }
  });

  it('keeps every arm bone along its joint frame\'s -Y, and the clavicle along its frame\'s lateral X', () => {
    for (const side of SIDES) {
      const chain: [string, string][] = [['upperarm', 'upperarm.twist'], ['upperarm.twist', 'forearm'], ['forearm', 'forearm.twist'], ['forearm.twist', 'hand'], ['hand', 'middle1']];
      for (const [joint, child] of chain) {
        const t = local(r, sided(joint, side), at(r, sided(child, side)));
        expect(Math.abs(t[0]) + Math.abs(t[2]), `${joint}.${side}`).toBeLessThan(1e-9);
        expect(t[1], `${joint}.${side}`).toBeLessThan(0);
      }
      const c = local(r, sided('clavicle', side), at(r, sided('upperarm', side)));
      expect(Math.abs(c[1]) + Math.abs(c[2])).toBeLessThan(1e-9);
      expect(Math.sign(c[0])).toBe(side === 'l' ? 1 : -1);
    }
  });
});

describe('the joint axes', () => {
  const r = rigFor(ADULT);
  const signed = (name: JointName, ch: 'flex' | 'abduct' | 'twist'): Vec3 => {
    const a = JOINT_AXES[name][ch];
    return [a.axis[0] * a.sign, a.axis[1] * a.sign, a.axis[2] * a.sign];
  };

  it('reproduce every rest local rotation from the neutral pose and the rest angles', () => {
    const m = new Float64Array(12);
    JOINT_NAMES.forEach((name, i) => {
      const o = i * 12;
      affineCompose(m, 0, localRotation(r, name, REST_ANGLES[name] ?? [0, 0, 0]), [r.restLocal[o + 9], r.restLocal[o + 10], r.restLocal[o + 11]]);
      for (let k = 0; k < 12; k++) expect(Math.abs(m[k] - r.restLocal[o + k]), `${name}[${k}]`).toBeLessThan(1e-12);
    });
  });

  it('are unit axes, the right side mirrors the left ((x, y, z) -> (x, -y, -z)), and the eyes turn together instead', () => {
    for (const name of JOINT_NAMES) {
      for (const ch of ['flex', 'abduct', 'twist'] as const) {
        expect(len(JOINT_AXES[name][ch].axis), `${name}.${ch}`).toBeCloseTo(1, 12);
        expect(JOINT_AXES[name][ch].motion.length, `${name}.${ch}`).toBeGreaterThan(0);
      }
      if (!name.endsWith('.l')) continue;
      const right = (name.slice(0, -2) + '.r') as JointName;
      for (const ch of ['flex', 'abduct', 'twist'] as const) {
        const [x, y, z] = signed(name, ch);
        const expected: Vec3 = name === 'eye.l' ? [x, y, z] : [x, -y, -z];
        const got = signed(right, ch);
        for (let k = 0; k < 3; k++) expect(got[k], `${right}.${ch}`).toBeCloseTo(expected[k], 12);
      }
    }
  });

  it('+flex bends the knee backward and the elbow forward, on both sides', () => {
    for (const side of SIDES) {
      const knee = sided('shin', side);
      const bent = posedWorld(r, knee, [90, 0, 0]);
      const kneeAt = at(r, knee);
      const ankle = posIn(bent, sided('foot', side));
      expect(ankle[2] - kneeAt[2]).toBeLessThan(-0.9 * dist(kneeAt, at(r, sided('foot', side))));
      expect(ankle[0]).toBeCloseTo(kneeAt[0], 9);

      const elbow = sided('forearm', side);
      const elbowAt = at(r, elbow);
      const fore = dist(elbowAt, at(r, sided('hand', side)));
      expect(posIn(posedWorld(r, elbow, [90, 0, 0]), sided('hand', side))[2] - elbowAt[2]).toBeGreaterThan(0.95 * fore);
      // At flex 0 the arm is straight: shoulder to wrist is the whole arm.
      expect(dist(at(r, sided('upperarm', side)), posIn(posedWorld(r, elbow, [0, 0, 0]), sided('hand', side)))).toBeCloseTo(ADULT.armLength, 9);
    }
  });

  it('+flex swings the hip and the shoulder forward, +abduct moves the thigh and the upper arm away from the midline, on both sides', () => {
    for (const side of SIDES) {
      const out = side === 'l' ? 1 : -1;
      const hip = sided('thigh', side);
      expect(posIn(posedWorld(r, hip, [90, 0, 0]), sided('shin', side))[2]).toBeGreaterThan(0.3);
      expect(out * (posIn(posedWorld(r, hip, [0, 30, 0]), sided('shin', side))[0] - at(r, sided('shin', side))[0])).toBeGreaterThan(0.1);

      const shoulder = sided('upperarm', side);
      const s = at(r, shoulder);
      const forward = posIn(posedWorld(r, shoulder, [90, 0, 0]), sided('forearm', side));
      expect(forward[2] - s[2]).toBeGreaterThan(0.25);
      expect(forward[0]).toBeCloseTo(s[0], 9);
      const raised = posIn(posedWorld(r, shoulder, [0, 90, 0]), sided('forearm', side));
      expect(raised[1]).toBeCloseTo(s[1], 9);
      expect(out * (raised[0] - s[0])).toBeGreaterThan(0.25);
    }
  });

  it('+twist turns the thigh and the upper arm outward, and the trunk toward the figure\'s left; +abduct leans the trunk left', () => {
    for (const side of SIDES) {
      const out = side === 'l' ? 1 : -1;
      const toe = sided('toe', side);
      expect(out * (posIn(posedWorld(r, sided('thigh', side), [0, 0, 30]), toe)[0] - at(r, toe)[0])).toBeGreaterThan(0.02);
      // External rotation of the A-posed arm swings the forward-bent forearm outward.
      const wrist = sided('hand', side);
      expect(out * (posIn(posedWorld(r, sided('upperarm', side), [0, 45, 40]), wrist)[0] - at(r, wrist)[0])).toBeGreaterThan(0.01);
    }
    // The jaw sits about 2.7 cm in front of the spine's axis, so a 20-degree turn carries it about 9 mm left.
    expect(posIn(posedWorld(r, 'chest', [0, 0, 20]), 'jaw')[0]).toBeGreaterThan(0.005);
    expect(posIn(posedWorld(r, 'chest', [0, 10, 0]), 'head')[0]).toBeGreaterThan(0.01);
    expect(posIn(posedWorld(r, 'spine2', [30, 0, 0]), 'head')[2]).toBeGreaterThan(0.1);
  });

  it('give the eyes a pitch and a yaw: the yaw turns both eyes the same way, the pitch looks down', () => {
    for (const side of SIDES) {
      const eye = sided('eye', side);
      expect(JOINT_AXES[eye].flex.motion).toMatch(/^pitch/);
      expect(JOINT_AXES[eye].abduct.motion).toMatch(/^yaw/);
      const yawed = posedDirection(posedWorld(r, eye, [0, 20, 0]), eye, [0, 0, 1]);
      expect(yawed[0]).toBeCloseTo(Math.sin(20 * DEG), 9);
      const pitched = posedDirection(posedWorld(r, eye, [20, 0, 0]), eye, [0, 0, 1]);
      expect(pitched[1]).toBeCloseTo(-Math.sin(20 * DEG), 9);
    }
  });

  it('are three orthonormal axes for every joint of every body (the foot\'s twist is vertical, apart from its eversion)', () => {
    // JOINT_AXES is a module constant; a body changes only the neutral orientations, which are rotations and keep the
    // axes orthonormal in the parent's frame too. Both are checked for three bodies.
    for (const body of BODIES) {
      const rb = rigFor(body);
      for (const name of JOINT_NAMES) {
        const o = JOINT_INDEX[name] * 4;
        const nq = [rb.neutralLocal[o], rb.neutralLocal[o + 1], rb.neutralLocal[o + 2], rb.neutralLocal[o + 3]] as [number, number, number, number];
        for (const frame of ['neutral', 'parent'] as const) {
          const axes = (['flex', 'abduct', 'twist'] as const).map((ch) => (frame === 'neutral' ? signed(name, ch) : quatRotate(nq, signed(name, ch))));
          for (let i = 0; i < 3; i++) {
            expect(len(axes[i]), `${name} ${frame}`).toBeCloseTo(1, 12);
            for (let k = i + 1; k < 3; k++) expect(Math.abs(dot(axes[i], axes[k])), `${name} ${frame} ${i}.${k}`).toBeLessThan(1e-12);
          }
        }
      }
    }
    for (const side of SIDES) {
      const foot = JOINT_AXES[sided('foot', side)];
      expect(foot.twist.axis).toEqual([0, 1, 0]);
      expect(foot.abduct.axis).toEqual([0, 0, 1]);
      expect(limitsOf(sided('foot', side)).twist).toEqual([0, 0]);
    }
  });

  it('derive the thumb\'s axes from its ray: flex and abduct perpendicular to it, twist along it', () => {
    for (const side of SIDES) {
      const t1 = sided('thumb1', side);
      const ray = local(r, sided('hand', side), at(r, sided('thumb2', side)));
      const base = local(r, sided('hand', side), at(r, t1));
      const d = sub(ray, base);
      const u: Vec3 = [d[0] / len(d), d[1] / len(d), d[2] / len(d)];
      expect(dot(signed(t1, 'flex'), u)).toBeCloseTo(0, 12);
      expect(dot(signed(t1, 'abduct'), u)).toBeCloseTo(0, 12);
      expect(Math.abs(dot(signed(t1, 'twist'), u))).toBeCloseTo(1, 12);
      // Flexion carries the thumb tip toward the little finger (back), palmar abduction away from the palm.
      const tipFlexed = quatRotate(localRotation(r, t1, [30, 0, 0]), d);
      expect(tipFlexed[2]).toBeLessThan(d[2]);
      const palmar = side === 'l' ? -1 : 1;
      const tipAbducted = quatRotate(localRotation(r, t1, [0, 30, 0]), d);
      expect(palmar * (tipAbducted[0] - d[0])).toBeGreaterThan(0);
    }
  });
});

describe('anatomicalAngles, the inverse of localRotation', () => {
  /** A small seeded generator (an LCG), so the samples are the same on every run. */
  function seeded(seed: number): () => number {
    let s = seed >>> 0;
    return () => {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
      return s / 2 ** 32;
    };
  }
  const sameRotation = (a: readonly number[], b: readonly number[]): number => 1 - Math.abs(a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3]);

  it('gives back angles drawn inside each joint\'s limits, for every joint of every body, within 1e-6 degrees', () => {
    const rand = seeded(20261220);
    let checked = 0;
    for (const body of BODIES) {
      const rb = rigFor(body);
      for (const j of HUMANOID_RIG.joints) {
        const { flex, abduct, twist } = j.limits;
        for (let n = 0; n < 40; n++) {
          const draw = (range: readonly [number, number]): number => range[0] + (range[1] - range[0]) * rand();
          // The root's ranges are full turns, where both triples are inside its limits and the |flex| <= 90 one is
          // returned (documented), so its flex is drawn there.
          const f = j.name === 'root' ? -89 + 178 * rand() : draw(flex);
          // Away from the singularity at flex +-90 (tested on its own below).
          if (Math.abs(Math.abs(f) - 90) < 1) continue;
          const angles: AnatomicalAngles = [f, draw(abduct), draw(twist)];
          const back = anatomicalAngles(rb, j.name, localRotation(rb, j.name, angles));
          for (let k = 0; k < 3; k++) expect(Math.abs(back[k] - angles[k]), `${j.name} [${angles.join(', ')}] -> [${back.join(', ')}]`).toBeLessThan(1e-6);
          checked++;
        }
      }
    }
    expect(checked).toBeGreaterThan(3 * 71 * 35);
  });

  it('at the singularity (flex 90) returns twist 0 with the turn on abduct, which reproduces the rotation exactly', () => {
    const rb = rigFor(ADULT);
    for (const [joint, angles] of [['thigh.l', [90, 20, 10]], ['thigh.r', [90, -10, 30]], ['upperarm.l', [90, 30, 20]], ['pelvis', [90, 10, -40]]] as const) {
      const q = localRotation(rb, joint, angles);
      const back = anatomicalAngles(rb, joint, q);
      expect(back[0], joint).toBeCloseTo(90, 9);
      expect(back[2], joint).toBe(0);
      expect(sameRotation(localRotation(rb, joint, back), q), joint).toBeLessThan(1e-12);
    }
    // A hinge at 90 has nothing to split: its angles come back whole.
    const knee = anatomicalAngles(rb, 'forearm.l', localRotation(rb, 'forearm.l', [90, 0, 0]));
    expect(knee.map((v) => Math.round(v * 1e9) / 1e9 + 0)).toEqual([90, 0, 0]);
  });

  it('reads the rest pose back as REST_ANGLES', () => {
    const rb = rigFor(ADULT);
    for (const name of JOINT_NAMES) {
      // The rest local rotation (equal to restLocal's rotation, tested above).
      const want = REST_ANGLES[name] ?? [0, 0, 0];
      const back = anatomicalAngles(rb, name, localRotation(rb, name, want));
      for (let k = 0; k < 3; k++) expect(Math.abs(back[k] - want[k]), `${name}[${k}]`).toBeLessThan(1e-9);
    }
  });

  it('names exactly the joints where the singularity is harmful: flex +-90 inside the limits with both abduct and twist free', () => {
    const harmful = HUMANOID_RIG.joints
      .filter((j) => {
        const { flex, abduct, twist } = j.limits;
        const reaches = (flex[0] <= 90 && 90 <= flex[1]) || (flex[0] <= -90 && -90 <= flex[1]);
        return reaches && abduct[1] > abduct[0] && twist[1] > twist[0];
      })
      .map((j) => j.name);
    expect(harmful).toEqual(['root', 'pelvis', 'upperarm.l', 'upperarm.r', 'thigh.l', 'thigh.r']);
  });
});

describe('the swing-twist limits of the pelvis, upper arms and thighs', () => {
  it('limits exactly the joints whose angle order is singular inside their ranges', () => {
    expect(JOINT_NAMES.filter(isSwingLimited)).toEqual(['pelvis', 'upperarm.l', 'upperarm.r', 'thigh.l', 'thigh.r']);
  });

  it('builds each cone from the AAOS ranges: the upper arm 150 forward and out, 60 back, 30 across, linear between', () => {
    const arm = swingCone(HUMANOID_RIG.joints[JOINT_INDEX['upperarm.l']].limits);
    expect(arm).toEqual({ forward: 150, lateral: 150, back: 60, medial: 30 });
    expect(swingCone(HUMANOID_RIG.joints[JOINT_INDEX['thigh.r']].limits)).toEqual({ forward: 120, lateral: 45, back: 30, medial: 30 });
    // Horizontal (a swing of 90) at 45 degrees across the front and 60 behind the side: 135 + 60 of horizontal sweep.
    expect(swingLimit(arm, -45)).toBeCloseTo(90, 12);
    expect(swingLimit(arm, 150)).toBeCloseTo(90, 12);
    expect(swingLimit(arm, 270)).toBeCloseTo(30, 12);
  });

  it('reads a pure flex or abduct as its own swing and twist, the same on both sides', () => {
    for (const side of ['l', 'r'] as const) {
      for (const base of ['upperarm', 'thigh'] as const) {
        const j = `${base}.${side}` as JointName;
        const flex = swingTwistAngles(j, anatomicalRotation(j, [30, 0, 0]));
        expect(flex.swing).toBeCloseTo(30, 9);
        expect(flex.azimuth).toBeCloseTo(0, 9);
        expect(flex.twist).toBeCloseTo(0, 9);
        const out = swingTwistAngles(j, anatomicalRotation(j, [0, 40, 20]));
        expect(out.swing).toBeCloseTo(40, 9);
        expect(out.azimuth).toBeCloseTo(90, 9);
        expect(out.twist).toBeCloseTo(20, 9);
      }
    }
    // At the singular flex 90, abduct and twist turn about the same axis (the bone): (90, 45, 40) is a twist of -5.
    expect(swingTwistAngles('upperarm.l', anatomicalRotation('upperarm.l', [90, 45, 40])).twist).toBeCloseTo(-5, 9);
  });

  it('shapes the arm and hip cones so overhead variants, deep squats with the knees out and a sumo squat are inside', () => {
    const inside = (j: JointName, a: AnatomicalAngles): boolean => insideSwingLimits(j, anatomicalRotation(j, a));
    for (const side of ['l', 'r'] as const) {
      // The arm overhead tilted a little toward the midline, and a little behind the side.
      expect(inside(`upperarm.${side}`, [140, 10, 25])).toBe(true);
      expect(inside(`upperarm.${side}`, [-10, 140, -25])).toBe(true);
      // A deep squat with the knees a little out: the thigh at the 120 flexion limit, turned out.
      expect(inside(`thigh.${side}`, [120, 10, 15])).toBe(true);
    }
    // The shaped points themselves: horizontal flexion and extension of the arm kept, the hip's flexed-and-out corner.
    const arm = swingCone(HUMANOID_RIG.joints[JOINT_INDEX['upperarm.l']].limits, 'upperarm.l');
    expect(swingLimit(arm, -45)).toBeCloseTo(90, 12);
    expect(swingLimit(arm, 150)).toBeCloseTo(90, 12);
    expect(swingLimit(arm, -20)).toBeCloseTo(145, 12);
    const hip = swingCone(HUMANOID_RIG.joints[JOINT_INDEX['thigh.l']].limits, 'thigh.l');
    expect(swingLimit(hip, 20)).toBeCloseTo(120, 12);
    expect(swingLimit(hip, 45)).toBeCloseTo(112, 12);
    expect(swingLimit(hip, 90)).toBeCloseTo(45, 12);
    // Without its joint the cone is the plain four sides (the AAOS cardinals, linear between).
    expect(swingCone(HUMANOID_RIG.joints[JOINT_INDEX['thigh.l']].limits).between).toBeUndefined();
  });

  it('holds the A-pose inside, and refuses an arm raised sideways and swung back that the angle box allows', () => {
    for (const j of JOINT_NAMES.filter(isSwingLimited)) {
      expect(insideSwingLimits(j, anatomicalRotation(j, REST_ANGLES[j] ?? [0, 0, 0])), j).toBe(true);
    }
    // (-60, 150, 0) lies in the box but swings 115.7 degrees toward azimuth 163.9, where the cone allows 71.6.
    expect(insideSwingLimits('upperarm.l', anatomicalRotation('upperarm.l', [-60, 150, 0]))).toBe(false);
  });
});
