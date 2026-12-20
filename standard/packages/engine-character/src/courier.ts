import type { RigInstance } from '@pof-std/engine-motion';
import { boots } from './boots.ts';
import { Pattern } from './dressMesh.ts';
import { DressRig } from './dressRig.ts';
import { trousers } from './trousers.ts';

/** Rowan's dimensions shared by action authoring, camera composition and wardrobe. */
export const COURIER = {
  height: 1.75, headScale: 1.08, pelvisHeight: 0.975, legLength: 0.93, armLength: 0.596,
  shoulderWidth: 0.378, hipWidth: 0.181, handLength: 0.204, handBreadth: 0.098, footLength: 0.286,
  chestGirth: 0.946, waistGirth: 0.762, hipGirth: 0.938,
} as const;

export function buildCourier(rig: RigInstance) {
  const dress = new DressRig(rig);
  const pattern = new Pattern(dress);
  const legs = trousers(pattern, COURIER);
  boots(pattern, legs);
  return { mesh: pattern.finish(), dress };
}
