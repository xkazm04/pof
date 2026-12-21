import { expect, it } from 'vitest';
import { playback, score } from '../src/rollScore.ts';
import { REGIONS } from '../src/liveContract.ts';
import { Ground } from '../src/liveGround.ts';
import { rowan } from '../src/liveRowan.ts';
import { clearance, lipClearance } from '../src/liveSkin.ts';
import { skinBounds } from '../src/liveBounds.ts';
import { player } from '../src/liveMotion.ts';

it('matches brute force on every pose, including crests, toe-off and rolling over a step', () => {
  const ground = new Ground([
    { type:'ramp', axis:'x', min:[-2,-1], max:[-1,1], h0:0, h1:0.3 },
    { type:'ramp', axis:'x', min:[-1,-1], max:[0,1], h0:0.3, h1:0 },
    { type:'box', min:[0.6,-1], max:[1.5,1], height:0.15 },
    { type:'ellipsoid', center:[2,0,0], radii:[0.4,0.14,0.36] },
  ]);
  const action = playback(Array.from({ length:101 }, (_,i) => score(i)));
  let error = 0, visited = 0, total = 0, braced = 0, tucked = 0, swept = 0;
  for (const body of ['A','B'] as const) {
    const actor = rowan(body);
    const { surface } = actor;
    const points = new Float32Array(surface.bind.length);
    const fast = skinBounds(surface);
    const poses: Parameters<typeof fast>[] = [];
    const move = player(actor,ground,action,{ body, position:[-2,0,0], facing:[1,0], speed:3.5 });
    for (let i=0;i<100;i++) {
      const { skin } = move.tick({ stick:[3.5,0], roll:i===18, hit:i===56 ? { from:[0,1] } : null });
      const { origin, matrices } = skin;
      poses.push([ground,origin,matrices,true]);
      const result = fast(ground,origin,matrices,true);
      if (result.rim.length) {
        // A preview can be high before ground fitting. The same vertices
        // must be checked along their paths after the fit.
        const first = skinBounds(surface)(ground,origin,matrices,true);
        const [x,y,z] = origin;
        const high = skinBounds(surface)(ground,[x,y+0.35,z],matrices,true);
        expect(high.rim).toEqual(first.rim);
        swept += high.rim.length;
      }
      surface.deform(matrices,points);
      const { gap, head } = clearance(ground,origin,points,surface.region);
      const lip = lipClearance(ground,origin,points,gap);
      let low = Infinity, high = -Infinity, x = 0, y = 0, z = 0;
      for (let j=0;j<points.length;j+=3) {
        low = Math.min(low,points[j+1]);
        high = Math.max(high,points[j+1]);
        x += points[j];
        y += points[j+1];
        z += points[j+2];
      }
      const n = points.length/3;
      if (i>=32 && i<=50) for (const side of ['l','r'] as const) {
        const probe = fast(ground,origin,matrices,true,side);
        const palm = REGIONS.indexOf(side==='l' ? 'palmL' : 'palmR');
        const finger = REGIONS.indexOf(side==='l' ? 'fingersL' : 'fingersR');
        let hand = Infinity;
        for (let v=0;v<n;v++) {
          const id = surface.region[v];
          if (id!==palm && id!==finger) continue;
          const h = ground.height(origin[0]+points[3*v],origin[2]+points[3*v+2]);
          hand = Math.min(hand,origin[1]+points[3*v+1]-h);
        }
        expect(probe.gap).toBeCloseTo(gap,6);
        if (head<gap+0.125) {
          expect(probe.head).toBeCloseTo(head,6);
          tucked++;
        }
        if (hand<gap+0.125) {
          expect(probe.hand).toBeCloseTo(hand,6);
          braced++;
        }
      }
      error = Math.max(error,Math.abs(gap-result.gap),Math.abs(lip-result.lip),
        Math.abs(low-result.lowest),Math.abs(high-result.highest),Math.abs(result.cx-x/n),Math.abs(result.cy-y/n),Math.abs(result.cz-z/n));
      visited += result.visited;
      total += n;
    }
    // Alternate distant poses. A hint from the preceding call must not
    // remove a toe, a fingertip or the crown on an unrelated frame.
    for (let i=0;i<100;i+=7) {
      const sample = poses[(i+37)%100];
      const first = fast(...sample);
      fast(...poses[i]);
      const again = fast(...sample);
      expect([again.lowest,again.highest,again.gap,again.lip]).toEqual([first.lowest,first.highest,first.gap,first.lip]);
    }
  }
  expect(swept).toBeGreaterThan(0);
  expect(braced).toBeGreaterThan(0);
  expect(tucked).toBeGreaterThan(0);
  expect(error).toBeLessThan(0.000001);
  expect(visited).toBeLessThan(total*0.25);
});
