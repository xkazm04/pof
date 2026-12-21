/** The trial actor shared by the GPU stage and the CPU evidence pass. */
import { buildBody, buildCourier, LABELS, type DressState, type SkinnedMesh } from '@pof-std/engine-character';
import { palette, type Pose } from '@pof-std/engine-motion';
import { overlap } from './rollOverlap.ts';
import { COURIER, rig } from './rollScore.ts';

export interface RollActor {
  mesh: SkinnedMesh;
  /** Linear RGBA8 multipliers for Poof's color0. */
  colors: Uint8Array;
  skin(pose: Pose, tick: number, state?: DressState): Float32Array;
}

/** A protective squeeze at the roll, open again before the heel seeks the ground. */
export function blinkAt(tick: number): number {
  const smooth = (t: number) => t<=0 ? 0 : t>=1 ? 1 : t*t*(3-2*t);
  return smooth((tick-41)/5)*(1-smooth((tick-49)/6));
}

export function courierActor(rows?: number[][]): RollActor {
  const lag = rows && overlap(rows);
  const { mesh, dress } = buildCourier(rig);
  return { mesh, colors: mesh.colors, skin: (pose,tick,state) => dress.skin(pose,{ blink:blinkAt(tick), ...lag?.(tick), ...state }) };
}

export function bareActor(): RollActor {
  const mesh = buildBody(COURIER, rig);
  const colors = new Uint8Array(mesh.labels.length * 4);
  mesh.labels.forEach((v, i) => {
    const label = LABELS[v];
    const rgb = /neck|head|hand/.test(label) ? [204, 106, 62] :
      /thigh|pelvis|knee/.test(label) ? [29, 34, 45] :
      /foot|shin|forearm/.test(label) ? [72, 25, 13] : [8, 82, 91];
    colors.set([...rgb, 255], i * 4);
  });
  return { mesh, colors, skin: pose => palette(pose, rig) };
}
