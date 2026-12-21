/** Offline acceptance report for the filmed action. No capsule proxies.
 * Surface and collision measurements follow the actual 8-bit weights
 * and decoded skin positions, including between 60 Hz film frames. */
import { garment, ground } from './rollSurface.ts';
import { LAST, playback } from './rollScore.ts';
import { stressAudit } from './rollStress.ts';
import { loadAudit, supportAudit } from './rollSupportAudit.ts';
import { deformationAudit } from './rollDeformation.ts';
import { kinematics } from './rollKinematics.ts';
import { outlineAudit } from './rollOutline.ts';

export function audit(rows:number[][]) {
  const {centreTraceMetres,tuck,...motion} = kinematics(rows);
  const g = garment(rows), action = playback(rows);
  const p = new Float64Array(g.mesh.positions.length);
  const contactLoad = loadAudit(action.loads);
  const support = supportAudit(g), deformation = deformationAudit(g), outline = outlineAudit(g);
  for (let k=0;k<=LAST*16;k++) {
    const t = k/16, pose = action.pose(t);
    const h = ground(g.patches,g.place(pose,t,p));
    support.add(t,h,p);
    contactLoad.add(t,h.gap);
    if (k%4===0) deformation.add(t,pose,p);
    if (k%16===0) outline.add(t,pose,p,h);
  }
  const {palms,patches,...contacts} = support.read();
  const checks = {...contacts,loadedSupport:contactLoad.read(),...motion,...deformation.read(),bendStress:stressAudit(g),readability:outline.read()};
  const failed = Object.entries(checks).filter(([,v])=>!v.pass).map(([name])=>name);
  return {
    actor:'Trail courier', action:'Running right shoulder roll',
    pass:failed.length===0, failed,
    sampling:{
      filmHz:60, jointDeltasHz:60, surfaceHz:240, surfaceSamples:4*LAST+1,
      groundHz:960, groundSamples:16*LAST+1,
      firstTick:0, lastTick:LAST, rollFrom:25, rollTo:75,
      axes:'Y up, +Z travel, +X character left. Distances are in metres unless marked mm.',
      geometry:'Full posed garment with decoded skin1 positions. UV seam duplicates share positions and weights. Ground is y = 0.',
      qualifications:'Sampled evidence, with geometric proxies for readability and momentum. Contact tolerances come from ROLL.md. Numerical continuity tolerance, jog band and silhouette criteria are local checks.',
    },
    checks,
    tuck,
    traces:{ centreTraceMetres,patches,palms },
  };
}
