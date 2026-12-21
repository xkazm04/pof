import {
  JOINT_INDEX, affineInvert, affineMultiply, affineTransformPoint, rigFor,
  type Attachment, type JointName, type RigInstance, type Vec3,
} from '@pof-std/engine-motion';
import type { Body } from './liveContract.ts';
import type { Bone } from './kestrelImport.ts';
import { rig as actionRig } from './rollScore.ts';

/** Use Kestrel's actual segment lengths inside Poof's limb projection and
 * its centre-of-mass model. Keep the anatomical rotation channels of the
 * source action, including the clavicle's neutral frame and arm twists. */
export function kestrelRig(body: Body, bones: Bone[]): RigInstance {
  const offsets = new Map(bones.map(b=>[b.name,b.p]));
  function delta(name: string) {
    const value = offsets.get(name);
    if (!value) throw new Error('Missing Kestrel bone '+name);
    return value;
  }
  const b = body==='B';
  const thigh = -delta('Calf.L')[1], shin = -delta('Boot.L')[1];
  const upper = -delta('Fore.L')[1], fore = -delta('Hand.L')[1];
  const hip = delta('Pelvis')[1], shoulderWidth = delta('Upper.L')[0]*2;
  // The solve skeleton requires the pelvis pivot above the two hips.
  // Place its virtual pivot 1 mm higher. Skin from the hip midpoint.
  const spacer = 0.001;
  const r = rigFor({
    height:b ? 1.962 : 1.783, headScale:1.04,
    pelvisHeight:hip+spacer, legLength:hip,
    shoulderWidth, hipWidth:delta('Thigh.L')[0]*2, armLength:upper+fore,
    handBreadth:0.087*(b?1.1:1), handLength:0.187*(b?1.1:1), footLength:0.270*(b?1.1:1),
  });
  const { restLocal:local,restWorld:world,inverseBind,neutralLocal } = r;
  function set(name: JointName, p: Vec3) {
    local.set(p,12*JOINT_INDEX[name]+9);
  }
  set('spine1',[0,delta('Spine')[1]-spacer,0]);
  set('spine2',delta('Ribs'));
  set('chest',delta('Chest'));
  set('neck',delta('Neck'));
  set('head',delta('Head'));
  for (const s of ['l','r'] as const) {
    const ratio = shoulderWidth/actionRig.measurements.shoulderWidth;
    for (const joint of ['clavicle','upperarm'] as const) {
      const i = JOINT_INDEX[`${joint}.${s}`], o = 12*i;
      // Preserve the neutral socket's offset from the upper arm in
      // the original shoulder girdle, translating the whole socket.
      local.set(actionRig.restLocal.slice(o,o+12),o);
      neutralLocal.set(actionRig.neutralLocal.slice(i*4,i*4+4),i*4);
      for (let k=9;k<12;k++) local[o+k] *= ratio;
      if (joint==='clavicle') {
        const rise = actionRig.restWorld[12*JOINT_INDEX[`upperarm.${s}`]+10]-actionRig.restWorld[12*JOINT_INDEX.chest+10];
        local[o+10] -= rise*ratio;
      }
    }
    set(`upperarm.twist.${s}`,[0,-upper*0.5,0]);
    set(`forearm.${s}`,[0,-upper*0.5,0]);
    set(`forearm.twist.${s}`,[0,-fore*0.5,0]);
    set(`hand.${s}`,[0,-fore*0.5,0]);
    set(`shin.${s}`,[0,-thigh,0]);
    set(`foot.${s}`,[0,-shin,0]);
  }
  r.rig.joints.forEach(({parent},i)=>{
    const o = 12*i;
    if (parent) affineMultiply(world,o,world,12*JOINT_INDEX[parent],local,o);
    affineInvert(inverseBind,o,world,o);
  });
  function remap<T extends string>(old: Record<T,Attachment>) {
    const result = {} as Record<T,Attachment>;
    for (const name of Object.keys(old) as T[]) {
      const { joint,offset } = old[name];
      result[name] = { joint,offset,rest:affineTransformPoint(world,12*JOINT_INDEX[joint],offset) };
    }
    return result;
  }
  return { ...r, sockets:remap(r.sockets), landmarks:remap(r.landmarks) };
}
