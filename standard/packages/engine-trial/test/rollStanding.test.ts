import { expect,test } from 'vitest';
import { deformationAudit } from '../src/rollDeformation.ts';
import { score } from '../src/rollScore.ts';
import { standing } from '../src/rollStanding.ts';
import { garment, ground } from '../src/rollSurface.ts';

test('the turnaround stands flat in both boots, with hands clear of the legs',()=>{
  const pose = standing();
  const g = garment([score(0),score(1)]);
  const p = g.place(pose,-1);
  const {gap} = ground(g.patches,p);
  for (const foot of ['foot.l','foot.r']) {
    expect(Math.abs(gap[foot])).toBeLessThan(.0001);
    const {indices} = g.patches.find(r=>r.name===foot)!;
    for (const i of indices) {
      if (Math.abs(g.mesh.positions[3*i+1])<.00005) expect(Math.abs(p[3*i+1])).toBeLessThan(.0001);
    }
  }
  const audit = deformationAudit(g);
  audit.add(-1,pose,p);
  const result = audit.read();
  expect(result.foldedTriangles.total).toBe(0);
  expect(result.selfCrossings.total).toBe(0);
  expect(result.clothing.unexpectedCrossings).toEqual([]);
});
