import { expect,test } from 'vitest';
import { grip, supportAudit } from '../src/rollSupportAudit.ts';
import { deformationAudit } from '../src/rollDeformation.ts';
import { garment, ground } from '../src/rollSurface.ts';
import { LAST, playback, score } from '../src/rollScore.ts';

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
  expect(r.clearance.pass).toBe(true);
  expect(r.fingers.pass).toBe(true);
  const d = skin.read();
  expect(d.foldedTriangles.trianglesPerPose).toBe(actor.mesh.indices.length/3);
  expect(d.clothing.testedPairs).toBeGreaterThan(500);
  expect(d.clothing.constructionJoints).not.toContain('thigh.r/satchel');
});
