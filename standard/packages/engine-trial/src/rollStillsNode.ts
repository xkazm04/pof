import { join } from 'node:path';
import { jointPosition, worldJoints } from '@pof-std/engine-motion';
import { shoot, type CaptureFrame } from './rollCaptureNode.ts';
import { kinematics } from './rollKinematics.ts';
import { sheet } from './rollMediaNode.ts';
import { course, poseAt, rig } from './rollScore.ts';
import { follow } from './rollStage.ts';

const look = 'realistic-v1';

async function turnaround(take:CaptureFrame, out:string, samples:number) {
  const width = 800, height = 1344;
  const grid = sheet(4,1,width,height);
  for (const [i,azimuth] of [0,-38,-90,180].entries()) {
    const frame = await take({tick:-1,relaxed:true,width,height,look,samples,
      camera:{azimuth,elevation:5,span:1.96,centre:[0,.879,0]}});
    grid.add(frame,i);
  }
  await grid.save(join(out,'turnaround.png'));
}

async function portraits(rows:number[][], take:CaptureFrame, out:string, samples:number) {
  const width = 1120, height = 1120;
  const grid = sheet(3,1,width,height);
  const lens = {width,height,look,samples} as const;
  grid.add(await take({...lens,tick:-1,relaxed:true,state:{focus:[1.6,.55]},
    camera:{azimuth:10,elevation:6,span:.402,centre:[.01,1.596,.023]}}),0);
  const [x,y,z] = jointPosition(worldJoints(poseAt(41,rows[41]),rig),'hand.r');
  grid.add(await take({...lens,tick:41,
    camera:{azimuth:-33,elevation:46,span:.297,centre:[x+.066,y+.026,z+.033]}}),1);
  const tick = kinematics(rows).tuck.tick;
  grid.add(await take({...lens,tick,
    camera:{azimuth:-108,elevation:10,span:1.24,centre:[0,.553,course(tick)[2]-.035]}}),2);
  await grid.save(join(out,'closeups.png'));
}

/** Only Poof's actor ID gets ink. Keep the actual film cameras. */
async function outlines(take:CaptureFrame, out:string) {
  const width = 384, height = 216;
  const grid = sheet(6,6,width,height);
  let i=0;
  for (const angle of ['side','gameplay'] as const) {
    for (const tick of [15,25,32,37,39,41,42,43,45,47,48,51,54,57,60,66,74,81]) {
      grid.add(await take({tick,look,width:width*2,height:height*2,silhouette:true,camera:follow(angle,tick)}),i++,tick);
    }
  }
  await grid.save(join(out,'silhouette.png'));
}

export async function rollStills(rows:number[][], out:string, samples=16) {
  await shoot(rows,async take=>{
    await turnaround(take,out,samples);
    await portraits(rows,take,out,samples);
    await outlines(take,out);
  });
}
