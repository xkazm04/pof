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
        const along = dist(at(r, `upperarm.${side}`), at(r, `forearm.${side}`)) + dist(at(r, `forearm.${side}`), at(r, `hand.${side}`));
        expect(Math.abs(along - m.armLength)).toBeLessThan(MM);
        expect(Math.abs(at(r, `thigh.${side}`)[1] - m.legLength)).toBeLessThan(MM);
      }
      expect(Math.abs(at(r, 'pelvis')[1] - m.pelvisHeight)).toBeLessThan(MM);
      expect(Math.abs(r.landmarks.crown.rest[1] - m.height)).toBeLessThan(MM);
    });
  }

  /**
   * The rest pose must leave the arms clear of the torso, so the body generator can build arm and torso apart.
   * Assumptions, stated: the arm is a capsule of radius 0.030 H on the upper arm and 0.025 H on the forearm and hand
   * (5.2 and 4.3 cm on the miller, generous for his build). The torso at each height is an ellipse in x and z centred
   * on the midline, its breadth 0.33 of the girth there and its depth whatever makes the ellipse's perimeter
   * (Ramanujan's approximation) equal to the girth. The girth is the hip girth at hip joint height, the waist girth at
   * the navel and the chest girth at Winter's chest height 0.720 H, linear in between and held below the hips. The
   * test covers the arm between the crotch and the chest height: above that the shoulder patch joins arm and torso.
   */
  for (const [label, m] of [['MILLER', MILLER], ['APPRENTICE', APPRENTICE], ['scaled(MILLER, 1.1)', scaled(MILLER, 1.1)]] as const) {
    it(`${label}: the rest pose keeps the arms clear of the torso`, () => {
      const r = rigFor(m);
      const H = m.height;
      const levels: [number, number][] = [[m.legLength, m.hipGirth], [r.landmarks.navel.rest[1], m.waistGirth], [0.72 * H, m.chestGirth]];
      const girthAt = (y: number): number => {
        if (y <= levels[0][0]) return levels[0][1];
        for (let k = 1; k < levels.length; k++) {
          const [y0, g0] = levels[k - 1];
          const [y1, g1] = levels[k];
          if (y <= y1) return g0 + ((y - y0) / (y1 - y0)) * (g1 - g0);
        }
        return levels[levels.length - 1][1];
      };
      const perimeter = (a: number, b: number): number => Math.PI * (3 * (a + b) - Math.sqrt((3 * a + b) * (a + 3 * b)));
      const halfDepth = (a: number, g: number): number => {
        let lo = 0;
        let hi = g;
        for (let i = 0; i < 60; i++) {
          const mid = (lo + hi) / 2;
          if (perimeter(a, mid) < g) lo = mid;
          else hi = mid;
        }
        return lo;
      };
      const yLow = r.landmarks.crotch.rest[1];
      const yHigh = 0.72 * H;
      let checked = 0;
      for (const side of ['l', 'r'] as const) {
        const segments: [Vec3, Vec3, number][] = [
          [at(r, `upperarm.${side}`), at(r, `forearm.${side}`), 0.03 * H],
          [at(r, `forearm.${side}`), at(r, `hand.${side}`), 0.025 * H],
          [at(r, `hand.${side}`), r.landmarks[`fingertip.${side}`].rest, 0.025 * H],
        ];
        for (const [p, q, radius] of segments) {
          for (let t = 0; t <= 1; t += 0.02) {
            const x = p[0] + (q[0] - p[0]) * t;
            const y = p[1] + (q[1] - p[1]) * t;
            const z = p[2] + (q[2] - p[2]) * t;
            if (y < yLow || y > yHigh) continue;
            const g = girthAt(y);
            const a = 0.165 * g;
            const b = halfDepth(a, g);
            // Clear when the axis point lies outside the ellipse grown by the arm's radius.
            const inside = (x / (a + radius)) ** 2 + (z / (b + radius)) ** 2;
            expect(inside, `${side} y=${y.toFixed(3)}`).toBeGreaterThan(1);
            checked++;
          }
        }
      }
      expect(checked).toBeGreaterThan(20);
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
