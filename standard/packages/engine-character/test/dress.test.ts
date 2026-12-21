import { describe, expect, it } from 'vitest';
import { JOINT_INDEX, quatMultiply, worldJoints, palette, restPose, rigFor, quatFromAxisAngle } from '@pof-std/engine-motion';
import { skinDirections, skinPositions } from '@pof-std/engine-render3d';
import { bagDeflection, COURIER, buildCourier, checkSkinnedMesh, foldedTriangles } from '../src/index.ts';
import { DressRig } from '../src/dressRig.ts';
import { Pattern } from '../src/dressMesh.ts';
import { armholeSamples } from '../src/shoulder.ts';
import { wristSamples } from '../src/hands.ts';
import { boots } from '../src/boots.ts';
import { cuffSize, trousers } from '../src/trousers.ts';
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

  it('shares the gusset without flipping at a deep asymmetric hip bend', () => {
    for (const other of [-10,60,130]) for (const yaw of [0,16,30]) {
      const pose = poseWith(rig,{ 'shin.r':[110,0,0], 'shin.l':[150,0,0] });
      // As in the roll, open the knee laterally and then raise and turn
      // the thigh. Axial twist after the lift points the knee inwards.
      const bend = (pitch: number,flare: number,turn: number) => quatMultiply(
        quatFromAxisAngle([0,1,0],turn*Math.PI/180),
        quatMultiply(quatFromAxisAngle([1,0,0],-pitch*Math.PI/180),quatFromAxisAngle([0,0,1],flare*Math.PI/180)),
      );
      pose.local.set(bend(other,-6,-9),4*JOINT_INDEX['thigh.r']);
      pose.local.set(bend(135,7,yaw),4*JOINT_INDEX['thigh.l']);
      expect(foldedTriangles(legs,dress.skin(pose),skin),`other ${other}, yaw ${yaw}`).toEqual([]);
    }
  });

  it('allows the knee to turn inward at the top of an asymmetric lift', () => {
    for (const hip of [124,135]) for (const other of [-10,60,130]) for (const turn of [0,16,30]) {
      for (const left of [true,false]) {
        const pose = poseWith(rig, {
          'thigh.l': left ? [hip,7,turn] : [other,7,9],
          'thigh.r': left ? [other,7,9] : [hip,7,turn],
          'shin.l': [left ? 150 : 110,0,0], 'shin.r': [left ? 110 : 150,0,0],
        });
        expect(foldedTriangles(legs,dress.skin(pose),skin),`hip ${hip}, other ${other}, turn ${turn}`).toEqual([]);
      }
    }
  });

  it('brings the calf close to the back of the thigh at full flexion', () => {
    const pose = poseWith(rig,{'shin.l':[150,0,0]});
    const p = new Float64Array(legs.positions.length);
    skinPositions(legs.positions,legs.joints,legs.weights,dress.skin(pose),p);
    const [cx,cy] = dress.at('shin.l');
    const calf:number[] = [], thigh:number[] = [];
    // Sample the two inside edges away from their shared crease.
    for (let i=0;i<legs.labels.length;i++) {
      if (legs.groups[legs.labels[i]].name!=='trousers') continue;
      const [x,y,z] = legs.positions.subarray(i*3,i*3+3);
      if (Math.abs(x-cx)>.013 || z>-.05 || Math.abs(y-cy)<.074) continue;
      if (y>cy-.13 && y<cy+.14) (y>cy ? thigh : calf).push(i*3);
    }
    let gap = Infinity;
    for (const a of calf) for (const b of thigh) {
      gap = Math.min(gap,Math.hypot(p[a]-p[b],p[a+1]-p[b+1],p[a+2]-p[b+2]));
    }
    expect(gap).toBeGreaterThan(.002);
    expect(gap).toBeLessThan(.010);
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

describe('courier, assembled mesh', () => {
  const { dress, mesh } = buildCourier(rig);

  it('is a well formed coloured skin with active helper joints', () => {
    const palette = dress.skin(restPose(rig));
    expect(palette.length/12).toBeGreaterThan(70);
    expect(checkSkinnedMesh(mesh,palette.length/12)).toEqual([]);
    expect(mesh.colors.length).toBe(4*mesh.labels.length);
    expect(mesh.groups.map(g=>g.name)).toContain('guard.r');
  });

  it('matches positions and packed skin weights at the armholes, collar and cuffs', () => {
    const rings = new Map<string,Set<string>>();
    for (let i=0; i<mesh.labels.length; i++) {
      const name = mesh.groups[mesh.labels[i]].name;
      if (!['trousers','jerkin','scarf','neck'].includes(name) && !/^(cap|guard|sleeve|arm|bracer|palm|shaft)\./.test(name)) continue;
      if (!rings.has(name)) rings.set(name,new Set());
      rings.get(name)!.add([
        ...mesh.positions.subarray(3*i,3*i+3),
        ...mesh.joints.subarray(4*i,4*i+4),
        ...mesh.weights.subarray(4*i,4*i+4),
      ].join(','));
    }
    const collar = [...rings.get('scarf')!];
    for (const name of ['jerkin','neck']) {
      expect(collar.filter(v=>rings.get(name)!.has(v))).toHaveLength(48);
    }
    for (const s of ['l','r']) {
      const shaft = rings.get('shaft.'+s)!;
      expect([...shaft].filter(v=>rings.get('trousers')!.has(v))).toHaveLength(cuffSize);
      const cap = s==='l' ? 'cap' : 'guard';
      const edge = rings.get(cap+'.'+s)!;
      expect([...edge].filter(v=>rings.get('jerkin')!.has(v))).toHaveLength(armholeSamples);
      const parts = [...(s==='l' ? [cap] : [cap,'sleeve']),'arm','bracer','palm'].map(key=>key+'.'+s);
      for (let i=0; i<parts.length-1; i++) {
        const a = rings.get(parts[i])!, b = rings.get(parts[i+1])!;
        expect([...a].filter(v=>b.has(v)).length,parts[i]).toBe(wristSamples);
      }
    }
  });

  it('keeps the duplicated UV edge of a smoothed grid closed', () => {
    const patch = new Pattern(dress);
    patch.part('tube', () => {
      patch.grid(8,4,(u,v,i) => {
        const a = i%8*Math.PI/4;
        return { p:[Math.sin(a),v,Math.cos(a)], c:[0,0,0], w:'chest', uv:[u,v] };
      },{ loop:true });
    });
    patch.relax(Array.from({length:27},(_,i)=>9+i),6,0.55);
    for (let j=1; j<=3; j++) {
      expect(patch.vertices[9*j].p).toEqual(patch.vertices[9*j+8].p);
    }
  });

  it('lets the bag hang freely but lifts it as the belt comes up', () => {
    const rest = worldJoints(restPose(rig),rig);
    expect(bagDeflection(rest,0)).toBe(0);
    expect(bagDeflection(rest,-12)).toBe(-12);
    const pose = poseWith(rig, { spine1: [27,0,0], spine2: [26,0,0], chest: [19,0,0] });
    expect(bagDeflection(worldJoints(pose,rig),4)).toBeLessThan(-15);
    expect(foldedTriangles(mesh,dress.skin(pose,{ bag:4,hair:25 }),skin)).toEqual([]);
  });

  it('bends the loose ends of the ponytail while its root stays attached to the tie', () => {
    const pose = restPose(rig);
    const base = new Float64Array(mesh.positions.length), flex = base.slice();
    for (const [hairTip,out] of [[0,base],[13,flex]] as const) {
      const pal = dress.skin(pose,{hair:24,hairTip});
      skinPositions(mesh.positions,mesh.joints,mesh.weights,pal,out);
      expect(foldedTriangles(mesh,pal,skin)).toEqual([]);
    }
    function range(label:string) {
      const delta:number[] = [];
      mesh.labels.forEach((g,i)=>{
        if (mesh.groups[g].name===label) delta.push(Math.hypot(
          flex[i*3]-base[i*3],flex[i*3+1]-base[i*3+1],flex[i*3+2]-base[i*3+2],
        ));
      });
      return [Math.min(...delta),Math.max(...delta)];
    }
    expect(range('tie')).toEqual([0,0]);
    const [root,tip] = range('tail');
    expect(root).toBe(0);
    expect(tip).toBeGreaterThan(0.018);
  });

  it('moves both irises together, furrows the brow and presses the lips during the blink', () => {
    const pose = restPose(rig);
    const palette = dress.skin(pose,{ blink:0.43, focus:[-3,2], furrow:1, pressLips:1 });
    const moved = new Float64Array(mesh.positions.length);
    skinPositions(mesh.positions,mesh.joints,mesh.weights,palette,moved);
    function range(label: string,axis: number) {
      const shifts: number[] = [];
      mesh.labels.forEach((g,i) => {
        if (mesh.groups[g].name===label) shifts.push(moved[3*i+axis]-mesh.positions[3*i+axis]);
      });
      return [Math.min(...shifts),Math.max(...shifts)];
    }
    for (const s of ['l','r']) {
      const [left,right] = range('eye.'+s,0);
      expect(left).toBeCloseTo(-0.003,5);
      expect(right).toBeCloseTo(0,5);
      expect(range('eye.'+s,1)[1]).toBeGreaterThan(0.001);
      expect(range('brow.'+s,1)[0]).toBeLessThan(-0.005);
    }
    const [low,high] = range('mouth',1);
    expect(low).toBeLessThan(-0.003);
    expect(high).toBeGreaterThan(0.001);
    expect(foldedTriangles(mesh,palette,skin)).toEqual([]);
  });

  it('rolls the eyelid over the eye with the head tilted', () => {
    const pose = poseWith(rig, { neck: [29,30,9], head: [14,8,7] });
    for (const blink of [0,0.25,0.5,0.75,1]) {
      expect(foldedTriangles(mesh,dress.skin(pose,{ blink }),skin)).toEqual([]);
    }
  });

  it('spreads, curls and opposes the thumb without folding a finger web or the palm', () => {
    for (const flex of [0,35,72]) {
      const pose = poseWith(rig, {
        'hand.r': [-55,4,0], 'thumb1.r': flex ? [10,21,24] : [-18,-13,0],
        'thumb2.r': [flex*0.56,0,0], 'thumb3.r': [flex*0.46,0,0],
        'index1.r': [flex,flex ? 1 : 10,0], 'index2.r': [flex*1.18,0,0], 'index3.r': [flex*0.7,0,0],
        'middle1.r': [flex,1,0], 'middle2.r': [flex*1.18,0,0], 'middle3.r': [flex*0.7,0,0],
        'ring1.r': [flex,flex ? 1 : 7,0], 'ring2.r': [flex*1.18,0,0], 'ring3.r': [flex*0.7,0,0],
        'pinky1.r': [flex,flex ? 1 : 17,0], 'pinky2.r': [flex*1.18,0,0], 'pinky3.r': [flex*0.7,0,0],
      });
      expect(foldedTriangles(mesh,dress.skin(pose),skin)).toEqual([]);
    }
  });

  it('holds the waist, shoulder guard and bracer together in a forward reach and tuck', () => {
    for (const [lift,elbow,pronate,hip] of [[60,45,20,60],[135,80,-80,114],[145,137,-65,124],[98,150,82,110]]) {
      const pose = poseWith(rig, {
        'upperarm.r': [lift,16,-14], 'upperarm.twist.r': [0,0,-12],
        'forearm.r': [elbow,0,0], 'forearm.twist.r': [0,0,pronate],
        'clavicle.r': [12,12,0], 'thigh.l': [hip,5,0], 'shin.l': [150,0,0],
        spine1: [18,0,4], spine2: [15,0,10], chest: [13,0,14],
      });
      expect(foldedTriangles(mesh,dress.skin(pose),skin),`reach ${lift}, hip ${hip}`).toEqual([]);
    }
  });
});
