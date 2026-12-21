/** Full-resolution deliverables. The side view is exposed at 120 Hz
 * and also printed at 60 Hz. The other cameras use the same timeline. */
import { join } from 'node:path';
import { shoot, type CaptureFrame } from './rollCaptureNode.ts';
import { film, sheet } from './rollMediaNode.ts';
import { follow, type Angle } from './rollStage.ts';

const width = 1920, height = 1080;
const look = 'realistic-v1';
const angles: Angle[] = ['side','gameplay','front'];

async function takeAngle(take: CaptureFrame, angle: Angle, out: string, last: number, samples: number) {
  const name = join(out,`roll-${angle}.mp4`);
  const side = angle === 'side';
  const ticks = Array.from({length: last+1},(_,i)=>i).filter(t=>t%3===0 || t===last);
  const grid = side ? sheet(7,Math.ceil(ticks.length/7),480,270) : undefined;
  const start = Date.now();
  async function* frames() {
    for (let tick=0;tick<=last;tick+=side ? .5 : 1) {
      const frame = await take({tick, width, height, look, samples, camera:follow(angle,tick)});
      const slot = ticks.indexOf(tick);
      if (slot>=0) grid?.add(frame,slot,tick);
      if (tick%10===0 || tick===last) {
        process.stdout.write(`${angle} ${tick}/${last} at ${((Date.now()-start)/1000).toFixed(1)} s\n`);
      }
      yield frame;
    }
  }
  if (side) {
    await film(join(out,'roll-halfspeed.mp4'),width,height,60,frames(),name);
    await grid!.save(join(out,'roll-sheet.png'));
  } else await film(name,width,height,60,frames());
}

export async function rollFilm(rows: number[][], out: string, samples = 16, view = 'all') {
  const selected = angles.filter(a=>view==='all' || a===view);
  if (!selected.length) throw new RangeError('Choose all, side, gameplay or front');
  await shoot(rows,async take=>{
    for (const angle of selected) await takeAngle(take,angle,out,rows.length-1,samples);
  });
}
