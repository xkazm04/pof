import { describe, expect, it } from 'vitest';
import { centreOfMass, JOINT_INDEX, jointPosition, worldJoints } from '@pof-std/engine-motion';
import { course, fastRotations, LAST, playback, poseAt, rig, score } from '../src/rollScore.ts';
import { floorFit, garment, ground } from '../src/rollSurface.ts';
import { expressionAt } from '../src/rollActor.ts';
import { overlap } from '../src/rollOverlap.ts';
import { blockoutMetrics } from '../src/rollPreview.ts';

describe('the courier dodge', () => {
  it('can scrub the through keys without changing motion or moving the centre off course', () => {
    const first = poseAt(46, score(46));
    const distance = course(75)[2] - course(25)[2];
    expect(distance).toBeGreaterThan(3);
    expect(distance).toBeLessThan(3.5);
    for (let t = 0; t <= LAST; t += 0.5) {
      const row = score(t);
      expect(row).toHaveLength(42);
      const com = centreOfMass(poseAt(t, row), rig);
      expect(com[1]).toBeCloseTo(row[0] / 100, 6);
      expect(com[0]).toBeCloseTo(course(t)[0], 6);
      expect(com[2]).toBeCloseTo(course(t)[2], 6);
    }
    expect(poseAt(46, score(46))).toEqual(first);
  });

  it('pushes forward smoothly and carries the launch speed into the first support', () => {
    const speed = (t: number) => 6000*(course(t+0.005)[2]-course(t-0.005)[2]);
    for (const t of [1,13,25,27,75,99]) expect(speed(t)).toBeCloseTo(3.5,5);
    for (const t of [39,43,46]) expect(speed(t)).toBeCloseTo(4.245,5);
    for (let t=0.25; t<LAST; t+=0.25) {
      const sideways = (course(t)[0]-course(t-0.25)[0])*240;
      expect(Math.abs(Math.atan2(sideways,speed(t)))).toBeLessThan(5*Math.PI/180);
    }
  });

  it('finds the floor before gathering and opens the eyes ahead of the catch', () => {
    expect(expressionAt(24).focus![1]).toBeLessThan(-2);
    expect(expressionAt(47).blink).toBe(1);
    expect(expressionAt(56).blink).toBeLessThan(0.2);
    expect(expressionAt(60).focus![1]).toBeGreaterThan(2);
    expect(expressionAt(83).pressLips).toBeCloseTo(0);
  });

  it('opens both hands before loading them and curls the fingers on release', () => {
    for (const s of ['r','l'] as const) {
      function span(t: number) {
        const w = worldJoints(poseAt(t,score(t)),rig);
        const a = jointPosition(w,`thumb3.${s}`), b = jointPosition(w,`index3.${s}`);
        return Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]);
      }
      const touch = s==='r' ? 39 : 40;
      expect(span(20)).toBeLessThan(0.065);
      expect(span(touch-1)).toBeGreaterThan(0.11);
      expect(span(touch+3)).toBeGreaterThan(0.10);
      // The trailing hand follows the wrist around a few ticks later.
      if (s==='r') expect(span(54)).toBeLessThan(0.085);
      else expect(span(54)).toBeGreaterThan(0.10);
      const relaxed = span(s==='r' ? 57 : 60);
      expect(relaxed).toBeLessThan(0.085);
      expect(span(66)).toBeGreaterThan(relaxed + 0.012);
      expect(span(87)).toBeLessThan(0.065);
    }
  });

  it('uses the same rotation distances in the speed constraint and in the actual rig', () => {
    const names = ['pelvis','upperarm.r','thigh.r','upperarm.l','thigh.l'] as const;
    for (const t of [5,29,44,47,51,58,65,84]) {
      const pair = [score(t-1),score(t)];
      const [a,b] = pair.map(fastRotations);
      const [u,v] = pair.map((row,i)=>poseAt(t+i-1,row).local);
      names.forEach((name,j)=>{
        const k = 4*JOINT_INDEX[name];
        const guided = a[j].reduce((r,x,i)=>r+x*b[j][i],0);
        const actual = u.slice(k,k+4).reduce((r,x,i)=>r+x*v[k+i],0);
        expect(Math.abs(actual)).toBeCloseTo(Math.abs(guided),6);
      });
    }
  });

  it('keeps follow-through in time when scrubbing subframes or replaying backwards', () => {
    const rows = Array.from({ length: LAST+1 }, (_,t)=>score(t));
    const a = overlap(rows), b = overlap(rows);
    const samples = rows.map((_,t)=>a(t).hair);
    expect(a(-1).hair).toBe(0);
    expect(a(-1).hairTip).toBe(0);
    expect(Math.max(...rows.map((_,t)=>Math.abs(a(t).hairTip)))).toBeGreaterThan(3);
    expect(Math.max(...samples)).toBeGreaterThan(10);
    expect(Math.min(...samples)).toBeLessThan(-5);
    for (let t=LAST; t>=0; t-=0.5) {
      expect(a(t)).toEqual(b(t));
      expect(a(t).hair).toBeGreaterThanOrEqual(-16);
      expect(a(t).hair).toBeLessThanOrEqual(31);
      expect(Math.abs(a(t).hairTip)).toBeLessThanOrEqual(13);
      const change = a(t).hair-a(Math.max(t-2,0)).hair;
      expect(change*a(t).hairTip).toBeLessThanOrEqual(0);
    }
  });

  it('checks the fast floor heights against every decoded vertex from the same dressed pose', () => {
    const rows = Array.from({ length: LAST+1 }, (_,t)=>score(t));
    const fast = floorFit(rows);
    const { patches, place } = garment(rows);
    const action = playback(rows);
    const left = patches.find(p=>p.name==='foot.l')!;
    for (const t of [9,32,40,44,47,50,53,56,60,64,78]) {
      const pose = action.pose(t);
      const p = place(pose,t);
      const full = ground(patches,p).gap;
      const { gap:reduced,toe } = fast(pose,t);
      expect(left.indices.some(i=>toe.every((v,k)=>Math.abs(v-p[i*3+k])<1e-6))).toBe(true);
      for (const name in full) expect(reduced[name],name).toBeCloseTo(full[name],6);
      expect(Object.keys(full)).toContain('seat.l');
      expect(Object.keys(full)).toContain('blade.r');
    }
    const p0 = action.controls(49);
    const a = action.controls(49-1e-5), b = action.controls(49+1e-5);
    expect(p0).toEqual(rows[49]);
    expect(p0.every((x,j)=>Math.abs(a[j]+b[j]-2*x)<1e-7)).toBe(true);
  });

  it('carries contact points across each frame pair and samples the actual satchel', () => {
    const rows = Array.from({length:LAST+1},(_,t)=>score(t));
    const fast = floorFit(rows);
    const {mesh,place,patches} = garment(rows);
    const group = mesh.groups.findIndex(g=>g.name==='satchel');
    const bag = Array.from(mesh.labels.keys()).filter(i=>mesh.labels[i]===group);
    const bottom = (p: Float64Array) => {
      let v = 0;
      for (let i=1; i<p.length; i+=3) if (p[i]<p[3*v+1]) v = (i-1)/3;
      return v;
    };
    const impact = ground(patches,place(poseAt(48,rows[48]),48)).lowest;
    const hip = ground(patches,place(poseAt(55,rows[55]),55)).lowest;
    for (const t of [47,48,49,50,53,55,56,57,58,59,64]) {
      const current = poseAt(t,rows[t]);
      const a = place(poseAt(t-1,rows[t-1]),t-1);
      const b = place(current,t);
      for (const q of fast(current,t).bag) {
        expect(bag.some(i=>q.every((x,k)=>Math.abs(x-b[i*3+k])<1e-6))).toBe(true);
      }
      const deltas = fast.drift(t,rows[t-1],rows[t]);
      const reference = [bottom(a),bottom(b)].flatMap(i=>[0,2].map(j=>b[i*3+j]-a[i*3+j]));
      const carry = (i:number,w:number) => {
        for (const j of [0,2]) reference.push(w*(b[i*3+j]-a[i*3+j]));
      };
      if (t===48 || t===49) {
        carry(impact['blade.r'],.68);
        carry(impact['guard.r'],.38);
      }
      if (t>=55 && t<=57) carry(hip['seat.l'],1.15);
      expect(deltas).toHaveLength(reference.length);
      reference.forEach((v,i)=>expect(deltas[i]).toBeCloseTo(v,6));
    }
  });

  it('measures a missed plant and excludes the heel outside its lock interval', () => {
    const m = blockoutMetrics(Array.from({ length: LAST + 1 }, (_, t) => score(t)));
    expect(m.drift[0].heel).toBe('unmeasured');
    expect(m.drift[2].forefoot).toBeGreaterThan(0.02);
    expect(m.sequence.some(c => c.max > 0.02)).toBe(true);
    expect(m.minimum).toBeLessThan(-0.01);
  });
});
