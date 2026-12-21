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

const smooth = (t: number) => t<=0 ? 0 : t>=1 ? 1 : t*t*(3-2*t);

/** A protective squeeze at the roll, open again before the heel seeks the ground. */
export function blinkAt(tick: number): number {
  return smooth((tick-41)/5)*(1-smooth((tick-49)/6));
}

/** The eyes find the hand plant before the chin drops, then pick the
 * exit up before the head has finished the turn. Travel is in mm. */
export function expressionAt(t: number): DressState {
  const phase = (a: number,b: number) => smooth((t-a)/(b-a));
  const down = phase(19,24)*(1-phase(28,33));
  const glance = phase(25,31)*(1-phase(35,42));
  const ahead = phase(49,54)*(1-phase(55,59));
  const up = phase(30,34)*(1-phase(36,41))+phase(53,61)*(1-phase(66,75));
  const brace = phase(20,31)*(1-phase(62,78));
  const squeeze = blinkAt(t);
  return {
    focus:[-1.7*glance+2.6*ahead,2.25*up-3.1*down],
    furrow:0.83*brace+0.17*squeeze,
    pressLips:0.20*phase(0,14)+0.66*phase(23,39)-0.86*phase(61,82),
    blink:squeeze+(1-squeeze)*(0.12*brace+0.045*down),
  };
}

export function courierActor(rows?: number[][]): RollActor {
  const lag = rows && overlap(rows);
  const { mesh, dress } = buildCourier(rig);
  return { mesh, colors: mesh.colors, skin: (pose,tick,state) => dress.skin(pose,{ ...expressionAt(tick), ...lag?.(tick), ...state }) };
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
