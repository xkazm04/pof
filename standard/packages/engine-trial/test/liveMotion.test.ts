import { expect, it } from 'vitest';
import { playback, score } from '../src/rollScore.ts';
import { Ground } from '../src/liveGround.ts';
import { rowan } from '../src/liveRowan.ts';
import { player, record } from '../src/liveMotion.ts';
import { REGIONS, type Input } from '../src/liveContract.ts';
import { clearance } from '../src/liveSkin.ts';

const ground = new Ground([
  { type: 'ramp', min: [-1, -3], max: [2,3], axis: 'x', h0: 0, h1: 1.092 },
  { type: 'box', min: [2,-3], max:[7,3], height:1.092 },
]);
const action = playback(Array.from({ length: 101 }, (_, t) => score(t)));

it('repeats exact world palettes after reset, reacts to a hit and clears the grade with both bodies', () => {
  for (const body of ['A','B'] as const) {
    const character = rowan(body);
    const { surface } = character;
    const points = new Float32Array(surface.bind.length);
    for (const region of REGIONS) expect(surface.region).toContain(REGIONS.indexOf(region));
    const make = () => player(character, ground, action, { body, position: [-2,0,0], facing: [1,0], speed: 3.5 });
    const main = make(), again = make();
    let min = Infinity;
    for (let i = 0; i < 80; i++) {
      const input: Input = { stick:[3.5,0], roll:i === 13, hit:i === 29 ? { from:[0,1] } : null };
      const a = main.tick(input), b = again.tick(input);
      if (i % 7 === 0) expect(record(a).palette).toEqual(record(b).palette);
      if (i === 29) expect(a.state).toBe('hit');
      if (i === 79) expect(a.state).toBe('jog');
      surface.deform(a.skin.matrices, points);
      min = Math.min(min, clearance(ground, a.skin.origin, points, surface.region).gap);
    }
    expect(min).toBeGreaterThan(-0.002);
    expect(min).toBeLessThan(0.01);
  }
});
