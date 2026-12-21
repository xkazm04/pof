import {
  jointPosition, jointRotation, quatConjugate, quatMultiply, quatRotate, quatSlerp, type JointName,
} from '@pof-std/engine-motion';
import { add, clamp, ramp, type DressRig } from './dressRig.ts';
import { blend, type Skin } from './dressMesh.ts';

/**
 * Hinge in local Y, e.g. a knee. In the half-angle frame a point d up the limb
 * and r behind the pivot would end up at d cos(a/2) - r sin(a/2). At 150°
 * this goes negative for most of a human calf. Put supports along each inner
 * edge and displace just that side of the cloth toward its own limb. Supports
 * keep the rotation of the limb. A separate half frame carries the outside arc.
 */
export function hingeSkin(rig: DressRig, parent: JointName, child: JointName,
  radius: number, along: number[], span: number, squeeze = 0) {
  const centre = rig.bend('cap.'+child, parent, child, 0.5);
  function supports(side: number, joint: JointName) {
    return along.map(d => rig.helper('press.'+joint+'.'+d, w => {
      const qa = jointRotation(w, parent), qb = jointRotation(w, child);
      const q = quatSlerp(qa, qb, 0.5);
      const cos = Math.min(1, Math.abs(quatMultiply(quatConjugate(qa), qb)[3]));
      const sin = Math.sqrt(1 - cos * cos);
      // In a deep bend, let the two soft surfaces come closer away
      // from the crease. Keep the centre of the joint unchanged.
      const compress = squeeze * ramp(0,.110,d) * ramp(.18,.84,sin) * ramp(.24,.12,d);
      const pressure = (radius + 0.006 - compress) * sin - d * cos;
      // Ease into compression without a one-frame change of speed.
      const lift = pressure > 0.008 ? pressure : Math.max(0,pressure) ** 2 * (0.016-pressure) / 0.008 ** 2;
      return { p: add(jointPosition(w, child), quatRotate(q, [0, side * lift, 0])), q: side > 0 ? qa : qb };
    }));
  }
  const up = supports(1, parent), down = supports(-1, child);
  return (distance: number, back: number): Skin => {
    const d = Math.abs(distance), row = distance > 0 ? up : down;
    let i = 0;
    while (i+2 < along.length && d > along[i+1]) i++;
    const t = clamp((d-along[i])/(along[i+1]-along[i]));
    const shifted = blend(row[i], row[i+1], t);
    let skin = blend(distance > 0 ? parent : child, shifted, clamp(back/radius));
    if (d < 0.001) {
      // The two equal and opposite displacements cancel precisely at the crease.
      skin = blend(parent, child, 0.5);
    }
    const cap = ramp(span,0,d) * ramp(0.35*radius, -0.15*radius, back);
    return blend(skin, centre, cap);
  };
}
