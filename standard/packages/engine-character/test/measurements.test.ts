import { JOINT_INDEX, rigFor, type JointName, type RigInstance, type Vec3 } from '@pof-std/engine-motion';
import { describe, expect, it } from 'vitest';
import { APPRENTICE, MILLER, scaled, type BodyMeasurements } from '../src/index.ts';

const at = (r: RigInstance, name: JointName): Vec3 => {
  const o = JOINT_INDEX[name] * 12;
  return [r.restWorld[o + 9], r.restWorld[o + 10], r.restWorld[o + 11]];
};
const dist = (a: Vec3, b: Vec3): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const MM = 0.001;

/** Every length of a measurement record: all keys but the head's proportion, which is a ratio. */
const lengthKeys = (m: BodyMeasurements): (keyof BodyMeasurements)[] =>
  (Object.keys(m) as (keyof BodyMeasurements)[]).filter((k) => k !== 'headScale');

describe('the presets', () => {
  it('make the miller stocky and about 1.72 m, with a head 8 % above adult proportion, broad hands and a heavy waist', () => {
    expect(MILLER.height).toBeCloseTo(1.72, 6);
    expect(MILLER.headScale).toBeCloseTo(1.08, 6);
    // Broad hands: breadth to length above the apprentice's and above an average adult's 0.45.
    expect(MILLER.handBreadth / MILLER.handLength).toBeGreaterThan(APPRENTICE.handBreadth / APPRENTICE.handLength);
    expect(MILLER.handBreadth / MILLER.handLength).toBeGreaterThan(0.45);
    // Heavy waist: nearly as wide round as the chest, where the apprentice's narrows.
    expect(MILLER.waistGirth / MILLER.chestGirth).toBeGreaterThan(0.95);
    expect(APPRENTICE.waistGirth / APPRENTICE.chestGirth).toBeLessThan(0.9);
  });

  it('make the apprentice lean and about 1.66 m, with longer limbs for his height', () => {
    expect(APPRENTICE.height).toBeCloseTo(1.66, 6);
    expect(APPRENTICE.headScale).toBe(1);
    expect(APPRENTICE.legLength / APPRENTICE.height).toBeGreaterThan(MILLER.legLength / MILLER.height);
    expect(APPRENTICE.armLength / APPRENTICE.height).toBeGreaterThan(MILLER.armLength / MILLER.height);
    expect(APPRENTICE.chestGirth).toBeLessThan(MILLER.chestGirth);
  });

  it('are frozen', () => {
    expect(Object.isFrozen(MILLER)).toBe(true);
    expect(Object.isFrozen(APPRENTICE)).toBe(true);
  });
});

describe('scaled', () => {
  it('scales every length by the factor, keeps the head proportion, and leaves the input alone', () => {
    const tall = scaled(MILLER, 1.1);
    for (const k of lengthKeys(MILLER)) expect(tall[k], k).toBeCloseTo(MILLER[k] * 1.1, 12);
    expect(tall.headScale).toBe(MILLER.headScale);
    expect(tall.height).toBeCloseTo(1.892, 12);
    expect(MILLER.height).toBeCloseTo(1.72, 12);
    expect(Object.isFrozen(tall)).toBe(true);
  });

  it('refuses a factor that is not a positive finite number', () => {
    expect(() => scaled(MILLER, 0)).toThrow(RangeError);
    expect(() => scaled(MILLER, -1)).toThrow(RangeError);
    expect(() => scaled(MILLER, Number.POSITIVE_INFINITY)).toThrow(RangeError);
  });
});

describe('the presets on the rig', () => {
  for (const [label, m] of [['MILLER', MILLER], ['APPRENTICE', APPRENTICE], ['scaled(MILLER, 1.1)', scaled(MILLER, 1.1)]] as const) {
    it(`${label}: soles on y = 0, crown at the height, pelvis height, arm and leg length within 1 mm`, () => {
      const r = rigFor(m);
      for (const side of ['l', 'r'] as const) {
        for (const lm of [`heel.${side}`, `ball.${side}`, `toeTip.${side}`] as const) expect(r.landmarks[lm].rest[1], lm).toBeCloseTo(0, 6);
        expect(Math.abs(dist(at(r, `upperarm.${side}`), at(r, `hand.${side}`)) - m.armLength)).toBeLessThan(MM);
        expect(Math.abs(at(r, `thigh.${side}`)[1] - m.legLength)).toBeLessThan(MM);
      }
      expect(Math.abs(at(r, 'pelvis')[1] - m.pelvisHeight)).toBeLessThan(MM);
      expect(Math.abs(r.landmarks.crown.rest[1] - m.height)).toBeLessThan(MM);
    });
  }

  it('gives the 10 % variation a skeleton 10 % larger in every joint position', () => {
    const base = rigFor(MILLER);
    const tall = rigFor(scaled(MILLER, 1.1));
    for (let k = 0; k < base.restWorld.length; k += 12) {
      for (let c = 9; c < 12; c++) expect(Math.abs(tall.restWorld[k + c] - base.restWorld[k + c] * 1.1)).toBeLessThan(1e-5);
    }
  });
});
