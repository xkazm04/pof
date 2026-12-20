import { describe, expect, it } from 'vitest';
import { palette, restPose, rigFor, quatFromAxisAngle } from '@pof-std/engine-motion';
import { skinDirections, skinPositions } from '@pof-std/engine-render3d';
import { COURIER, checkSkinnedMesh, foldedTriangles } from '../src/index.ts';
import { DressRig } from '../src/dressRig.ts';
import { Pattern } from '../src/dressMesh.ts';
import { boots } from '../src/boots.ts';
import { trousers } from '../src/trousers.ts';
import { poseWith } from './deformation.ts';

const rig = rigFor(COURIER);
const dress = new DressRig(rig);
const pattern = new Pattern(dress);
const supports = trousers(pattern, COURIER);
boots(pattern,supports);
const legs = pattern.finish();
const skin = { positions: skinPositions, directions: skinDirections };

describe('courier, fitted legs', () => {
  it('extends the standard palette without changing its slots or storing placement in the bend frames', () => {
    const pose = restPose(rig);
    const base = palette(pose,rig);
    const bind = dress.skin(pose);
    expect(bind.slice(0,base.length)).toEqual(base);
    expect(checkSkinnedMesh(legs,bind.length/12)).toEqual([]);
    const p = new Float64Array(legs.positions.length);
    skinPositions(legs.positions,legs.joints,legs.weights,bind,p);
    expect(p.every((v,i) => Math.abs(v-legs.positions[i]) < 1e-6)).toBe(true);
    pose.root.position = [-2,1,3];
    pose.root.rotation = quatFromAxisAngle([0,1,0],-2);
    expect(dress.skin(pose)).toEqual(bind);
  });

  it('keeps the boot uppers oriented through the toe break and ankle roll', () => {
    for (const [ankle,toe] of [[-40,-60],[25,-70],[0,-55],[25,0]]) {
      const pose = poseWith(rig, {
        'foot.l': [ankle,0,0], 'toe.l': [toe,0,0],
        'foot.r': [ankle,0,0], 'toe.r': [toe,0,0],
      });
      expect(foldedTriangles(legs,dress.skin(pose),skin)).toEqual([]);
    }
  });

  it('preserves all face orientations from a straight knee through a deep tuck', () => {
    for (const [hip,knee] of [[0,0],[44,85],[90,115],[110,140],[125,155],[135,150]]) {
      const pose = poseWith(rig, {
        'thigh.l': [hip,0,0], 'thigh.r': [hip,0,0],
        'shin.l': [knee,0,0], 'shin.r': [knee,0,0],
        spine1: [15,0,0], spine2: [15,0,0], chest: [10,0,0],
      });
      expect(foldedTriangles(legs,dress.skin(pose),skin),`hip ${hip}, knee ${knee}`).toEqual([]);
    }
  });
});
