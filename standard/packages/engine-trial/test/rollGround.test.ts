import { expect, test } from 'vitest';
import { positionsOf, uvsOf } from '@pof-std/engine-render3d';
import { court, floorLight, plaster } from '../src/rollGround.ts';
import { daylight, follow } from '../src/rollStage.ts';
import { course } from '../src/rollScore.ts';

test('sky occlusion follows posed soles over the full track and fades off the ground', () => {
  const ground = court();
  const uv = uvsOf(ground), points = positionsOf(ground);
  // Derive the map from the centre vertex and two points on the flat rim.
  const du = (uv[2+32*2]-uv[0])/(points[3+32*3]-points[0]);
  const dv = (uv[3]-uv[1])/(points[5]-points[2]);
  const indices = [0,1,2,0,2,3];
  const sole = [-.07,0,-.17, .07,0,-.17, .07,0,.17, -.07,0,.17];
  for (const tick of [0,48,100]) {
    const z = course(tick)[2];
    const sample = (y:number, offset:number) => {
      const t = floorLight(indices,sole,[.25,y,z],z);
      const col = Math.floor(t.width*(uv[0]+du*(.25+offset-points[0])));
      const row = Math.floor(t.height*(uv[1]+dv*(z-points[2])));
      expect(t.srgb).toBe(false);
      return t.levels[0][4*(row*t.width+col)];
    };
    expect(sample(0,0)).toBeLessThan(80);
    expect(sample(0,.1)).toBeGreaterThan(150);
    expect(sample(0,.8)).toBe(255);
    expect(sample(.15,0)).toBeGreaterThan(190);
    expect(sample(1.25,0)).toBe(255);
  }
});

test('the plaster pattern stays fixed from frame to frame and includes filtered levels', () => {
  const a = plaster(128), b = plaster(128);
  expect(a.srgb).toBe(true);
  expect(a.levels).toHaveLength(8);
  expect(a.levels.every((level,i) => level.every((v,k)=>b.levels[i][k]===v))).toBe(true);
  expect(a.levels[0][64*(128+1)*4]).toBeGreaterThan(a.levels[0][0]+15);
});

test('film cameras keep the ground and the standing head in frame at running height', () => {
  for (const kind of ['side','gameplay','front'] as const) {
    for (const t of [0,16,75,93,100]) {
      const c = follow(kind,t);
      const f = daylight(c,{width:1920,height:1080},t,1,'realistic-v1',course(t)[2]);
      const project = (m:Float32Array,p:number[]) =>
        [0,1,2,3].map(i=>p.reduce((s,v,k)=>s+m[i+4*k]*v,0));
      for (const h of [0,1.77]) {
        const eye = project(f.view,[0,h,course(t)[2],1]);
        const [x,y,z,w] = project(f.projection,eye);
        expect(Math.max(Math.abs(x/w),Math.abs(y/w))).toBeLessThan(0.94);
        expect(z/w).toBeGreaterThan(0);
        expect(z/w).toBeLessThan(1);
      }
    }
  }
  expect(follow('side',48).distance).toBeUndefined();
});
