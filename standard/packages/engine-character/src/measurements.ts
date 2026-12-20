/**
 * Body measurements and the trial's two presets.
 *
 * A body is the rig's skeletal measurements (engine-motion's `RigMeasurements`, from which `rigFor` builds the rest
 * skeleton) plus the girths the body generator shapes the torso with. Lengths are metres; `headScale` is a ratio.
 *
 * Reference proportions, as fractions of stature H, from Winter, "Biomechanics and Motor Control of Human Movement"
 * (4th ed., 2009), Fig. 4.1, after Drillis and Contini (1966): hip joint height 0.530 H, shoulder to wrist 0.332 H
 * (upper arm 0.186 + forearm 0.146), hand length 0.108 H, foot length 0.152 H, biacromial breadth 0.259 H. The hip
 * joint centres sit about 0.1 H apart (36 % of the inter-ASIS distance either side of the midline, Bell, Pedersen
 * and Brand, J Biomech 23(6), 1990). An average adult's hand breadth is about 0.45 of its length. The presets depart
 * from these on purpose, as stylised characters: each departure is stated beside its value.
 */
import type { RigMeasurements } from '@pof-std/engine-motion';

export interface BodyMeasurements extends RigMeasurements {
  /** Round the chest at the nipples. */
  readonly chestGirth: number;
  /** Round the natural waist. */
  readonly waistGirth: number;
  /** Round the hips at the widest point of the buttocks. */
  readonly hipGirth: number;
}

/** The miller: stocky, about 1.72 m, a head 8 % above adult proportion, broad hands, a heavy waist. */
export const MILLER: BodyMeasurements = Object.freeze({
  height: 1.72,
  headScale: 1.08,
  pelvisHeight: 0.93,
  // 0.515 H: a little shorter in the leg than Winter's 0.530 H, for a stocky build.
  legLength: 0.885,
  // 0.328 H, close to Winter's 0.332 H.
  armLength: 0.565,
  // Shoulder joint centres; the rig's acromion landmarks sit 0.01 H further out each side (0.404 m apart, against Winter's 0.259 H = 0.445 m biacromial breadth for an average adult).
  shoulderWidth: 0.37,
  // A broad pelvis, above Bell's 0.1 H.
  hipWidth: 0.18,
  // 0.110 H, about Winter's 0.108 H.
  handLength: 0.19,
  // Broad hands: 0.52 of the hand's length against an average 0.45.
  handBreadth: 0.098,
  footLength: 0.265,
  chestGirth: 1.06,
  // A heavy waist, nearly the chest's girth.
  waistGirth: 1.04,
  hipGirth: 1.04,
});

/** The apprentice: lean, about 1.66 m, an adult head, longer limbs for his height. */
export const APPRENTICE: BodyMeasurements = Object.freeze({
  height: 1.66,
  headScale: 1,
  pelvisHeight: 0.945,
  // 0.545 H: longer in the leg than Winter's 0.530 H.
  legLength: 0.905,
  // 0.340 H: longer in the arm than Winter's 0.332 H.
  armLength: 0.565,
  shoulderWidth: 0.34,
  hipWidth: 0.165,
  handLength: 0.182,
  // 0.45 of the hand's length, the average.
  handBreadth: 0.082,
  footLength: 0.255,
  chestGirth: 0.88,
  waistGirth: 0.74,
  hipGirth: 0.88,
});

/** The same body with every length times `factor` and the head's proportion kept: `scaled(MILLER, 1.1)` is the 10 % variation. */
export function scaled(m: BodyMeasurements, factor: number): BodyMeasurements {
  if (!Number.isFinite(factor) || factor <= 0) throw new RangeError(`scaled: factor ${factor} must be a positive finite number`);
  return Object.freeze({
    height: m.height * factor,
    headScale: m.headScale,
    pelvisHeight: m.pelvisHeight * factor,
    legLength: m.legLength * factor,
    armLength: m.armLength * factor,
    shoulderWidth: m.shoulderWidth * factor,
    hipWidth: m.hipWidth * factor,
    handLength: m.handLength * factor,
    handBreadth: m.handBreadth * factor,
    footLength: m.footLength * factor,
    chestGirth: m.chestGirth * factor,
    waistGirth: m.waistGirth * factor,
    hipGirth: m.hipGirth * factor,
  });
}
