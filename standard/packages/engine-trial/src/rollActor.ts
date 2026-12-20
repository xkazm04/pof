/** The trial actor shared by the GPU stage and the CPU evidence pass. */
import { buildBody, buildCourier, LABELS, type SkinnedMesh } from '@pof-std/engine-character';
import { palette, type Pose } from '@pof-std/engine-motion';
import { COURIER, rig } from './rollScore.ts';

export interface RollActor {
  mesh: SkinnedMesh;
  /** Linear RGBA8 multipliers for Poof's color0. */
  colors: Uint8Array;
  skin(pose: Pose, tick: number): Float32Array;
}

export function courierActor(): RollActor {
  const { mesh, dress } = buildCourier(rig);
  return { mesh, colors: mesh.colors, skin: pose => dress.skin(pose) };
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
