/** Off-clip inversion checks. Use both rotation conventions since
 * lifting a leg and then turning it gives a different gusset load
 * than raising an already opened knee. */
import { foldedTriangles } from '@pof-std/engine-character';
import { JOINT_INDEX, localRotation } from '@pof-std/engine-motion';
import { skinDirections, skinPositions } from '@pof-std/engine-render3d';
import { legBase, poseAt, rig, score, SIDES } from './rollScore.ts';
import type { Garment } from './rollSurface.ts';

const guide = score(50);
const turns = [0,16,30];
const hips = [100,116,124,130,135];
const trailing = [-10,20,60,95,115,130];
const bilateral = [121,125,130,135];

export function* stressCases() {
  for (const side of SIDES) {
    for (const hip of hips) for (const other of trailing) for (const yaw of turns) {
      const row = guide.slice();
      for (const s of SIDES) {
        const lift = s===side ? [hip,7,yaw,150] : [other,6,9,110];
        row.splice(legBase(s),7,...lift,0,0,0);
      }
      yield {test:'open',pose:poseAt(50,row)};
      const pose = poseAt(50,row);
      for (const s of SIDES) {
        const name = `thigh.${s}` as const;
        const q = localRotation(rig,name,s===side ? [hip,7,yaw] : [other,7,9]);
        pose.local.set(q,4*JOINT_INDEX[name]);
      }
      yield {test:'inward',pose};
    }
  }
  for (const hip of bilateral) for (const knee of [145,150]) for (const yaw of turns) {
    const row = guide.slice();
    for (const s of SIDES) row.splice(legBase(s),7,hip,7,yaw,knee,0,0,0);
    yield {test:'both',pose:poseAt(50,row)};
  }
}

export function stressAudit(g:Garment) {
  const skin = {positions:skinPositions,directions:skinDirections};
  const counts:Record<string,number> = {};
  let peak = 0, total = 0, samples = 0, first = -1;
  for (const {test,pose} of stressCases()) {
    const n = foldedTriangles(g.mesh,g.palette(pose,50),skin).length;
    if (n && !total) first = samples;
    total += n;
    peak = Math.max(peak,n);
    samples++;
    counts[test] = (counts[test]??0)+1;
  }
  return {
    samples,counts,trianglesPerPose:g.mesh.indices.length/3,peak,total,first,boundMax:0,pass:total===0 && samples===384,
    method:'Separate inversion stress tests on a fixed curled trunk. Full decoded mesh. These additional poses are outside the action and only test orientation, excluding collision, ground and timing checks.',
    degrees:{spineCurl:guide[4],neckNod:guide[7],turns,
      asymmetric:{hips,trailing,knee:150,trailingKnee:110},
      bilateral:{hips:bilateral,knees:[145,150]}},
  };
}
