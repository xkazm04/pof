import type { RigInstance } from '@pof-std/engine-motion';
import { arms } from './arms.ts';
import { boots } from './boots.ts';
import { fastenings } from './fastenings.ts';
import { face } from './face.ts';
import { eyes } from './eyes.ts';
import { neck } from './neck.ts';
import { ears } from './ears.ts';
export { bagDeflection } from './satchel.ts';
import { satchel } from './satchel.ts';
import { sling } from './sling.ts';
import { scarf } from './scarf.ts';
import { hair } from './hair.ts';
import { hands } from './hands.ts';
import { Pattern } from './dressMesh.ts';
import { DressRig } from './dressRig.ts';
export type { DressState } from './dressRig.ts';
import { tunic } from './tunic.ts';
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
  const legs = trousers(pattern, COURIER, 0.975);
  const vest = tunic(pattern);
  fastenings(pattern,vest);
  boots(pattern, legs);
  arms(pattern);
  hands(pattern);
  const expressionAt = face(pattern);
  eyes(pattern,expressionAt);
  ears(pattern);
  hair(pattern);
  const throat = scarf(pattern,vest);
  neck(pattern,throat);
  sling(pattern);
  satchel(pattern);
  return { mesh: pattern.finish(), dress };
}
