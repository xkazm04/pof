import { course, poseAt } from './rollScore.ts';

/** A relaxed contrapposto for inspection. Fit the bank, height and both
 * ankle angles so the soles lie flat. Borrow the finger spread partway
 * through the reach and remove the path offset. */
export function standing() {
  const pose = poseAt(34,[
    96.64719,3,-6.40271,-6,-2,-7,7,-1,-2,-7,
    5,-4,10,6,2.15271,-2.98838,0,
    20,13,6,18,1.0247,-6.04521,0,
    0,1,-11,15,-14,28,8,2,0,
    2,1,-6,11,-11,16,18,5,0,
  ]);
  const [x,y,z] = pose.root.position;
  const path = course(34);
  pose.root.position = [x-path[0],y,z-path[2]];
  return pose;
}
