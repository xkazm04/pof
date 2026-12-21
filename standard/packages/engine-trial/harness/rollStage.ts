import { createPoofExecutor } from '@pof-std/engine-exec-poof';
import { jointsOf, weightsOf, positionsOf, skinPositions, emptyBatch, translateScale, type ExecutorInfo } from '@pof-std/engine-render3d';
import type { LookId } from '@pof-std/engine-materials';
import type { DressState } from '@pof-std/engine-character';
import { restPose } from '@pof-std/engine-motion';
import { bareActor, courierActor, type RollActor } from '../src/rollActor.ts';
import { course, playback, rig } from '../src/rollScore.ts';
import { standing } from '../src/rollStanding.ts';
import { detector, exposures } from '../src/rollSamples.ts';
import { floorLight } from '../src/rollGround.ts';
import { daylight, stage, type Camera } from '../src/rollStage.ts';

export interface Shot {
  tick: number;
  camera: Camera;
  width: number;
  height: number;
  look?: LookId;
  samples?: number;
  radius?: number;
  state?: DressState;
  relaxed?: boolean;
  silhouette?: boolean;
}

export type Model = 'body' | 'courier';
interface Stage {
  init(rows: number[][], model: Model): Promise<ExecutorInfo>;
  take(shot: Shot): Promise<string>;
  close(): void;
}
declare global {
  interface Window { courier: Stage }
}

async function loadPaint() {
  const file = await fetch('/courier-paint.png');
  if (!file.ok) throw new Error('Missing courier paint');
  const bitmap = await createImageBitmap(await file.blob(), { colorSpaceConversion:'none' });
  const canvas = new OffscreenCanvas(bitmap.width,bitmap.height);
  const c = canvas.getContext('2d')!;
  c.drawImage(bitmap,0,0);
  bitmap.close();
  return c.getImageData(0,0,canvas.width,canvas.height);
}

const ex = createPoofExecutor();
let actor: RollActor;
let set: ReturnType<typeof stage>;
let animation: ReturnType<typeof playback>;
let frame = 0;
let mesh: { positions:Float32Array; posed:Float64Array; joints:Uint8Array; weights:Uint8Array };
const canvas = document.createElement('canvas');
document.body.appendChild(canvas);
window.courier = {
  async init(rows, model) {
    actor = model === 'body' ? bareActor() : courierActor(rows);
    set = stage(actor,model==='courier' ? await loadPaint() : undefined);
    animation = playback(rows);
    const positions = positionsOf(set.body);
    mesh = { positions,posed:new Float64Array(positions.length),
      joints:jointsOf(set.body)!,weights:weightsOf(set.body)! };
    const init = await ex.init({ canvas, api: 'webgl2', width: 960, height: 540 });
    if (!init.ok) throw new Error(init.detail);
    const resources = await ex.applyResources({ seq: 1, commands: set.commands });
    if (!resources.ok) throw new Error(JSON.stringify(resources));
    const create = ex.applyWorld(set.world);
    if (!create.ok) throw new Error(JSON.stringify(create));
    return init.info;
  },

  async take({ tick, camera, width, height, state, relaxed, silhouette, samples = 1, radius, look = 'stylised-v1' }) {
    const pose = relaxed ? standing() : tick < 0 ? restPose(rig) : animation.pose(tick);
    const batch = emptyBatch(++frame + 1);
    batch.transform = { handles: Uint32Array.of(set.handle), transforms: translateScale(...pose.root.position, 1) };
    const placement = ex.applyWorld(batch);
    if (!placement.ok) throw new Error(JSON.stringify(placement));
    const matrices = actor.skin(pose,tick,state).slice(0,set.count*12);
    skinPositions(mesh.positions,mesh.joints,mesh.weights,matrices,mesh.posed);
    const floor = floorLight(set.body.lods[0].indices,mesh.posed,pose.root.position,tick<0 ? 0 : course(tick)[2]);
    const resources = await ex.applyResources({ seq:frame+1,commands:[floor] });
    if (!resources.ok) throw new Error(JSON.stringify(resources));
    const result = ex.applyPoses!({
      seq: frame, handles: batch.transform.handles, jointCounts: Uint16Array.of(set.count),
      matrices, boundsRadii: Float32Array.of(2.5),
    });
    if (!result.ok) throw new Error(JSON.stringify(result));
    const light = exposures(samples,radius);
    const sum = samples>1 ? detector(width,height) : undefined;
    for (const sample of light) {
      const f = daylight(camera, { width, height }, frame, set.handle, look, tick < 0 ? 0 : course(tick)[2], sample);
      const { color, entityIds } = await ex.capture(f);
      if (!entityIds.includes(1)) throw new Error(`No actor pixels at ${tick}`);
      if (silhouette) {
        for (let i=0;i<entityIds.length;i++) {
          const value = entityIds[i]===1 ? 28 : 246;
          color[i*4] = color[i*4+1] = color[i*4+2] = value;
          color[i*4+3] = 255;
        }
      }
      if (!sum) return color.toBase64();
      sum.add(color);
    }
    return sum!.read().toBase64();
  },
  close() { ex.destroy(); },
};
