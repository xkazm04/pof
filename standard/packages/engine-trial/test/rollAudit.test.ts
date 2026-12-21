import { expect,test } from 'vitest';
import { JOINT_INDEX, jointPosition, worldJoints, type JointName } from '@pof-std/engine-motion';
import { settleHolds } from '../src/rollFit.ts';
import { grip, loadAudit, supportAudit } from '../src/rollSupportAudit.ts';
import { deformationAudit } from '../src/rollDeformation.ts';
import { stressCases } from '../src/rollStress.ts';
import { garment, ground } from '../src/rollSurface.ts';
import { LAST, playback, rig, score } from '../src/rollScore.ts';

test('sole grip measures the worst chord during one hold, independent of toe rocker or replant', () => {
  const gripTest = grip(Uint32Array.of(0,1));
  const sample = (t:number,x:number,h:number,z:number) =>
    gripTest.add(t,Float64Array.of(x,h,z, .20,.008,0));
  sample(0,0,0,0);
  sample(.25,.003,.006,.004);
  sample(.5,0,.009,0);
  sample(.75,.05,.024,0);
  sample(1,1,0,0);
  sample(1.25,1.001,0,0);
  const result = gripTest.read();
  expect(result.distanceMm).toBeCloseTo(5,9);
  expect(result.vertex).toBe(0);
  expect(result.from).toBe(0);
  expect(result.to).toBe(.25);
  expect(result.longestHoldTicks).toBe(1.25);
  expect(result.peakVertices).toBe(2);
  expect(result.events).toBe(3);
});

test('the surface audit rejects an airborne score and still reports the actual geometry count', () => {
  const rows = Array.from({length:LAST+1},(_,t)=>{
    const row = score(t);
    row[0] += 300;
    return row;
  });
  const actor = garment(rows), action = playback(rows);
  const supports = supportAudit(actor), skin = deformationAudit(actor);
  const p = new Float64Array(actor.mesh.positions.length);
  for (let t=0;t<=LAST;t++) {
    const pose = action.pose(t);
    actor.place(pose,t,p);
    supports.add(t,ground(actor.patches,p),p);
    if (t===1) skin.add(t,pose,p);
  }
  const r = supports.read();
  expect(r.contactOrder.pass).toBe(false);
  expect(r.ground.pass).toBe(false);
  expect(r.plantedFeet.pass).toBe(false);
  expect(r.nearGroundSlip.pass).toBe(false);
  expect(r.rollingSlip.pass).toBe(false);
  expect(r.clearance.pass).toBe(true);
  expect(r.fingers.pass).toBe(true);
  const d = skin.read();
  expect(d.foldedTriangles.trianglesPerPose).toBe(actor.mesh.indices.length/3);
  expect(d.clothing.testedPairs).toBeGreaterThan(500);
  expect(d.clothing.constructionJoints).not.toContain('thigh.r/satchel');
});

test('tracks a toe drag before a declared heel catch separately from the lock', () => {
  const rows = Array.from({length:LAST+1},(_,t)=>score(t));
  const actor = garment(rows), audit = supportAudit(actor);
  const p = new Float64Array(actor.mesh.positions.length).fill(1);
  const vertex = actor.patches.find(r=>r.name==='foot.r')!.indices[0];
  for (let t=0;t<=LAST;t++) {
    const y = t>=58 && t<=62 ? .008 : .1;
    p.set([0,y,Math.min(0,t-60)*.015],3*vertex);
    audit.add(t,ground(actor.patches,p),p);
  }
  const {plantedFeet,nearGroundSlip} = audit.read();
  expect(plantedFeet.measured.find(c=>c.from===60)!.slip.distanceMm).toBe(0);
  expect(nearGroundSlip.maxMm).toBeCloseTo(30);
  expect(nearGroundSlip.pass).toBe(false);
});

test('allows the contact to move across the back but catches a sliding hem', () => {
  const g = garment(Array.from({length:LAST+1},(_,t)=>score(t)));
  const audit = supportAudit(g);
  const p = new Float64Array(g.mesh.positions.length).fill(1);
  const names = ['guard.r','blade.r','back.upper','back.middle','back.lower','seat.l'];
  const vertices = names.map(name=>g.patches.find(r=>r.name===name)!.indices[0]);
  for (let t=0;t<=LAST;t++) {
    for (const [j,v] of vertices.entries()) {
      const dt = t-(47+j);
      p.set([0,dt===0 || dt===1 ? .005 : .05,.10*j+(j===5 ? .021 : .003)*dt],v*3);
    }
    audit.add(t,ground(g.patches,p),p);
  }
  const {rollingSlip} = audit.read();
  expect(rollingSlip.pass).toBe(false);
  expect(rollingSlip.measured.find(r=>r.part==='back.upper')!.distanceMm).toBeCloseTo(3);
  expect(rollingSlip.maxMm).toBeCloseTo(21);
  expect(rollingSlip.measured.find(r=>r.part==='seat.l')!.vertex).toBe(vertices[5]);
});

test('checks the actual support under load between release and catch, allowing free flight', () => {
  const track = loadAudit([1,0,0,3]);
  track.add(0,{'palm.l':.005,head:.001});
  track.add(.5,{'fingers.l':.009});
  track.add(1.5,{'palm.l':.035,'guard.r':.029});
  expect(track.read().pass).toBe(true);
  track.add(2.5,{'guard.r':.013,head:.004});
  const result = track.read();
  expect(result.maxGapMm).toBe(13);
  expect(result.unsupported).toBe(1);
  expect(result.peakLoadWithoutSupport).toBe(1.5);
  expect(result.pass).toBe(false);
});

test('the finishing pass reduces toe and digit chatter without changing other poses', () => {
  const rows = Array.from({length:LAST+1},(_,t)=>score(t));
  const initial = rows.map(r=>r.slice());
  const settled = settleHolds(rows);
  expect(rows).toEqual(initial);
  for (const t of [2,23,46,54,60,81,99]) expect(settled[t]).toEqual(initial[t]);
  function roughness(data:number[][],j:JointName,from:number,to:number) {
    const motion = playback(data);
    const points = Array.from({length:to-from+1},(_,i)=>
      jointPosition(worldJoints(motion.pose(i+from),rig),j));
    let sum = 0;
    for (let t=1;t+1<points.length;t++) for (let k=0;k<3;k++) {
      sum += (points[t-1][k]-2*points[t][k]+points[t+1][k])**2;
    }
    return sum;
  }
  for (const [j,from,to] of [['toe.r',27,38],['middle3.r',39,42],['toe.l',82,95]] as const) {
    expect(roughness(settled,j,from,to)).toBeLessThan(roughness(rows,j,from,to));
  }
});

test('adds distinct off-clip stress poses including both knees folded together', () => {
  const cases = [...stressCases()];
  expect(new Set(cases.map(({pose})=>pose.local.join(','))).size).toBe(384);
  expect(cases.filter(v=>v.test==='open')).toHaveLength(180);
  expect(cases.filter(v=>v.test==='inward')).toHaveLength(180);
  const both = cases.filter(v=>v.test==='both');
  expect(both).toHaveLength(24);
  for (const {pose} of both) for (const leg of ['shin.l','shin.r'] as const) {
    const w = pose.local[4*JOINT_INDEX[leg]+3];
    expect(360*Math.acos(Math.abs(w))/Math.PI).toBeGreaterThan(140);
  }
});
