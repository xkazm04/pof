import { describe, expect, it } from 'vitest';
import {
  anatomicalAngles,
  BALANCE_MARGIN,
  balancePelvis,
  bodyMass,
  centreOfMass,
  clampLimits,
  extrapolatedCom,
  footprint,
  GRAVITY,
  JOINT_INDEX,
  localRotation,
  restPose,
  rigFor,
  SEGMENTS,
  solveTwoBone,
  SPINE_LEVELS,
  stabilityMargin,
  supportRegion,
  worldJoints,
  type AnatomicalAngles,
  type JointName,
  type Load,
  type Pose,
  type Quat,
  type RigInstance,
  type RigMeasurements,
  type Vec2,
  type Vec3,
} from '../src/index.ts';

/** The miller's skeleton (engine-character's MILLER, copied: engine-character depends on this package, not the reverse). */
const MILLER: RigMeasurements = {
  height: 1.72,
  headScale: 1.08,
  pelvisHeight: 0.93,
  legLength: 0.885,
  armLength: 0.565,
  shoulderWidth: 0.37,
  hipWidth: 0.18,
  handLength: 0.19,
  handBreadth: 0.098,
  footLength: 0.265,
};
const rig = rigFor(MILLER);
const SACK: Load = { massKg: 16, socket: 'shoulder.r' };

const at = (p: Pose, r: RigInstance, name: JointName): Vec3 => {
  const w = worldJoints(p, r);
  const o = JOINT_INDEX[name] * 3;
  return [w.positions[o], w.positions[o + 1], w.positions[o + 2]];
};
const rotationAt = (p: Pose, r: RigInstance, name: JointName): Quat => {
  const w = worldJoints(p, r);
  const o = JOINT_INDEX[name] * 4;
  return [w.rotations[o], w.rotations[o + 1], w.rotations[o + 2], w.rotations[o + 3]];
};
const ground = (v: Vec3): Vec2 => [v[0], v[2]];
const dist2 = (a: Vec2, b: Vec2): number => Math.hypot(a[0] - b[0], a[1] - b[1]);
const dist = (a: Vec3, b: Vec3): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
/** The angle in degrees between two rotations: 2 atan2 of the relative rotation's vector and scalar parts, exact for small angles (acos of a dot product near 1 is not). */
const rotationAngle = (a: Quat, b: Quat): number => {
  const [x, y, z, w] = [
    a[3] * b[0] - a[0] * b[3] - a[1] * b[2] + a[2] * b[1],
    a[3] * b[1] + a[0] * b[2] - a[1] * b[3] - a[2] * b[0],
    a[3] * b[2] - a[0] * b[1] + a[1] * b[0] - a[2] * b[3],
    a[3] * b[3] + a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  ];
  return (2 * Math.atan2(Math.hypot(x, y, z), Math.abs(w)) * 180) / Math.PI;
};

function posed(r: RigInstance, angles: Partial<Record<JointName, AnatomicalAngles>>): Pose {
  const p = restPose(r);
  for (const [name, a] of Object.entries(angles) as [JointName, AnatomicalAngles][]) p.local.set(localRotation(r, name, a), JOINT_INDEX[name] * 4);
  return p;
}

const bothFeet = (p: Pose) => supportRegion([footprint(p, rig, 'l'), footprint(p, rig, 'r')]);

describe('segment masses and the centre of mass', () => {
  it("sums Winter's segment fractions to the whole body", () => {
    expect(SEGMENTS).toHaveLength(16);
    const total = SEGMENTS.reduce((s, g) => s + g.mass, 0);
    expect(Math.abs(total - 1)).toBeLessThan(1e-9);
  });

  it('derives the body mass from the stature and puts the standing centre of mass at about 0.55 of it', () => {
    expect(bodyMass(MILLER)).toBeCloseTo(25 * 1.72 * 1.72, 9);
    const c = centreOfMass(restPose(rig), rig);
    expect(c[1] / MILLER.height).toBeGreaterThan(0.53);
    expect(c[1] / MILLER.height).toBeLessThan(0.58);
    expect(Math.abs(c[0])).toBeLessThan(1e-6);
  });

  it('moves the combined centre of mass toward a load by its share of the mass', () => {
    const p = restPose(rig);
    const body = centreOfMass(p, rig);
    const both = centreOfMass(p, rig, SACK);
    const s = rig.sockets['shoulder.r'].rest;
    const m = bodyMass(MILLER);
    for (let k = 0; k < 3; k++) expect(both[k]).toBeCloseTo((body[k] * m + s[k] * 16) / (m + 16), 9);
  });
});

describe('the support region and the extrapolated centre of mass (Hof 2008)', () => {
  it('extrapolates the centre of mass by its velocity over the pendulum frequency', () => {
    const x = extrapolatedCom([0.1, 0.2], [0.5, -0.3], 0.9);
    const w0 = Math.sqrt(GRAVITY / 0.9);
    expect(x[0]).toBeCloseTo(0.1 + 0.5 / w0, 12);
    expect(x[1]).toBeCloseTo(0.2 - 0.3 / w0, 12);
    expect(() => extrapolatedCom([0, 0], [0, 0], 0)).toThrow(/leg length/);
  });

  it('builds the support region as the hull of the footprints, with a signed margin', () => {
    const square: Vec2[] = [[0, 0], [1, 0], [1, 1], [0, 1]];
    const region = supportRegion([square, [[0.5, 0.5]], [[2, 0.5]]]);
    expect(region).toHaveLength(5);
    expect(stabilityMargin([0.5, 0.5], region)).toBeCloseTo(0.5, 12);
    expect(stabilityMargin([3, 0.5], region)).toBeCloseTo(-1, 12);
    expect(() => supportRegion([])).toThrow(/footprint/);
  });

  it('puts the extrapolated centre of mass of a standing figure inside its support region', () => {
    const p = restPose(rig);
    const region = bothFeet(p);
    const com = centreOfMass(p, rig);
    const x = extrapolatedCom(ground(com), [0, 0], MILLER.legLength);
    expect(stabilityMargin(x, region)).toBeGreaterThan(0.03);
    // Walking at 1.2 m/s, the extrapolated point runs ahead of the standing feet: the walking centre of mass may leave them.
    const walking = extrapolatedCom(ground(com), [0, 1.2], MILLER.legLength);
    expect(stabilityMargin(walking, region)).toBeLessThan(0);
  });
});

describe('balancePelvis', () => {
  it('leaves a balanced standing figure as it was', () => {
    const p = restPose(rig);
    const out = balancePelvis(p, rig);
    expect(out.root).toEqual(p.root);
    expect(Array.from(out.local)).toEqual(Array.from(p.local));
  });

  it('shifts the pelvis left under a 16 kg sack on the right shoulder and keeps the feet where they stand', () => {
    const p = restPose(rig);
    const body = centreOfMass(p, rig);
    const loaded = centreOfMass(p, rig, SACK);
    // The sack pulls the combined centre of mass to the right (-X).
    expect(loaded[0]).toBeLessThan(body[0] - 0.01);
    const out = balancePelvis(p, rig, SACK);
    // The pelvis moved to the figure's left (+X); the combined centre of mass is back on the feet's midline (the weight
    // shared evenly side to side) at its own place front to back.
    expect(at(out, rig, 'pelvis')[0] - at(p, rig, 'pelvis')[0]).toBeGreaterThan(0.01);
    const after = centreOfMass(out, rig, SACK);
    const midline = (at(p, rig, 'foot.l')[0] + at(p, rig, 'foot.r')[0]) / 2;
    expect(Math.abs(after[0] - midline)).toBeLessThan(0.0002);
    expect(Math.abs(after[2] - loaded[2])).toBeLessThan(0.002);
    expect(dist2(ground(after), ground(body))).toBeLessThan(0.002);
    expect(stabilityMargin(ground(after), bothFeet(out))).toBeGreaterThan(BALANCE_MARGIN);
    for (const side of ['l', 'r'] as const) {
      expect(dist(at(out, rig, `foot.${side}`), at(p, rig, `foot.${side}`))).toBeLessThan(0.001);
      expect(rotationAngle(rotationAt(out, rig, `foot.${side}`), rotationAt(p, rig, `foot.${side}`))).toBeLessThan(0.1);
    }
    expect(Array.from(out.local).every(Number.isFinite)).toBe(true);
    expect(clampLimits(out, rig).violations).toEqual([]);
  });

  it('brings the combined centre of mass back inside the support of the left foot alone by shifting the pelvis left', () => {
    // The right foot is lifted (thigh forward 40, knee bent 60), so only the left foot supports.
    const p = posed(rig, { 'thigh.r': [40, 0, 0], 'shin.r': [60, 0, 0] });
    const leftFoot = supportRegion([footprint(p, rig, 'l')]);
    const loaded = centreOfMass(p, rig, SACK);
    expect(stabilityMargin(ground(loaded), leftFoot)).toBeLessThan(0);
    const out = balancePelvis(p, rig, SACK);
    const after = centreOfMass(out, rig, SACK);
    expect(stabilityMargin(ground(after), supportRegion([footprint(out, rig, 'l')]))).toBeGreaterThan(BALANCE_MARGIN - 0.001);
    expect(at(out, rig, 'pelvis')[0] - at(p, rig, 'pelvis')[0]).toBeGreaterThan(0.05);
    expect(dist(at(out, rig, 'foot.l'), at(p, rig, 'foot.l'))).toBeLessThan(0.001);
    // The lifted leg keeps its own angles; only the standing leg is solved.
    expect(anatomicalAngles(rig, 'shin.r', [...out.local.subarray(JOINT_INDEX['shin.r'] * 4, JOINT_INDEX['shin.r'] * 4 + 4)] as Quat)[0]).toBeCloseTo(60, 3);
    expect(clampLimits(out, rig).violations).toEqual([]);
  });

  it('is a fixed point: applied to its own output, or every tick, it does not walk (no load, 16 kg, 40 kg)', () => {
    // An asymmetric standing pose: the right hand up on the shoulder load, the left arm hanging.
    const s = rig.sockets['shoulder.r'].rest;
    const base = solveTwoBone(posed(rig, { 'upperarm.l': [5, 8, 0], 'forearm.l': [15, 0, 0] }), rig, 'arm.r', [s[0] - 0.12, s[1] + 0.16, s[2] + 0.14], [s[0] - 0.6, 1.0, 0]).pose;
    const lifted = posed(rig, { 'thigh.r': [40, 0, 0], 'shin.r': [60, 0, 0] });
    for (const p of [base, lifted]) {
      for (const massKg of [0, 16, 40]) {
        const load: Load | undefined = massKg > 0 ? { massKg, socket: 'shoulder.r' } : undefined;
        const once = balancePelvis(p, rig, load);
        let again = once;
        for (let tick = 0; tick < 10; tick++) {
          again = balancePelvis(again, rig, load);
          const a = worldJoints(once, rig).positions;
          const b = worldJoints(again, rig).positions;
          let worst = 0;
          for (let k = 0; k < a.length; k++) worst = Math.max(worst, Math.abs(a[k] - b[k]));
          expect(worst, `${massKg} kg, tick ${tick}`).toBeLessThan(0.0001);
        }
      }
    }
  });

  it('places T12-L1 and L4-L5 along the spine at their vertebral levels, not at the rig joints', () => {
    const p = restPose(rig);
    const neck = at(p, rig, 'neck')[1];
    const pelvis = at(p, rig, 'pelvis')[1];
    const t12 = (neck - SPINE_LEVELS['T12-L1'] * (neck - pelvis)) / MILLER.height;
    const l45 = (neck - SPINE_LEVELS['L4-L5'] * (neck - pelvis)) / MILLER.height;
    expect(t12).toBeGreaterThan(0.63);
    expect(t12).toBeLessThan(0.67);
    expect(l45).toBeGreaterThan(0.55);
    expect(l45).toBeLessThan(0.59);
    // Below the rig's spine2 (0.685 H) and spine1 (0.613 H), where the segments used to end.
    expect(t12).toBeLessThan(at(p, rig, 'spine2')[1] / MILLER.height);
    expect(l45).toBeLessThan(at(p, rig, 'spine1')[1] / MILLER.height);
  });

  it('lowers the pelvis only as far as the straight standing leg needs to reach its foot', () => {
    const p = restPose(rig);
    const out = balancePelvis(p, rig, SACK);
    const drop = p.root.position[1] - out.root.position[1];
    expect(drop).toBeGreaterThan(0);
    expect(drop).toBeLessThan(0.005);
  });
});
