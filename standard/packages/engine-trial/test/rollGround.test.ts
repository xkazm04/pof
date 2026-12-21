import { expect, test } from 'vitest';
import { uvsOf } from '@pof-std/engine-render3d';
import { court, floorLight, plaster } from '../src/rollGround.ts';
import { course } from '../src/rollScore.ts';

test('sky occlusion follows posed soles over the full track and fades off the ground', () => {
  const uv = uvsOf(court());
  const indices = [0,1,2,0,2,3];
  const sole = [-.07,0,-.17, .07,0,-.17, .07,0,.17, -.07,0,.17];
  for (const tick of [0,48,100]) {
    const z = course(tick)[2];
    const sample = (y:number, offset:number) => {
      const t = floorLight(indices,sole,[.25,y,z],z);
      const col = Math.floor(t.width*(uv[0]+(uv[4]-uv[0])*(64+.25+offset)/128));
      const row = Math.floor(t.height*(uv[1]+(uv[3]-uv[1])*(64+z)/128));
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
