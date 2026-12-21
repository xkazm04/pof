import { describe, expect, it } from 'vitest';
import { fitTrajectory } from '../src/trajectory.ts';

describe('offline contact fitting', () => {
  it('carries velocity through unconstrained keys and preserves its input', () => {
    const seed = Array.from({ length: 41 }, () => [0, 0]);
    const result = fitTrajectory({
      seed, acceleration: [0.2, 0.1], jerk: [0.1, 0.3],
      errors: (t, [a, b]) => t === 0 || t === 40 ? [a + b - t, a - b - 2] : [],
    }, 24);
    result.forEach(([x, y], i) => {
      expect(x).toBeCloseTo(i / 2 + 1, 3);
      expect(y).toBeCloseTo(i / 2 - 1, 3);
    });
    expect(seed.every(([x, y]) => x === 0 && y === 0)).toBe(true);
  });

  it('holds a nonlinear contact while smoothing both sides of the plant', () => {
    const seed = Array.from({ length: 15 }, (_, i) => [1 + i * 0.25]);
    const problem = {
      seed, speed: [1], acceleration: [0.1],
      errors: (t: number, [x]: readonly number[]) => t >= 4 && t <= 9 ? [100 * (x * x - 4)] : [x - seed[t][0]],
    };
    const result = fitTrajectory(problem, 12);
    expect(fitTrajectory(problem, 12)).toEqual(result);
    for (let t = 4; t <= 9; t++) expect(result[t][0]).toBeCloseTo(2, 3);
    expect(result[10][0]).toBeLessThan(2.2);
  });

  it('applies velocity limits at an interval and acceleration at its centre', () => {
    const seed = [[0], [1], [4], [9], [16]];
    const path = fitTrajectory({
      seed, acceleration: [Infinity],
      limits: [
        { channel: 0, order: 1, from: 1, to: 1, min: 0, max: 0, tolerance: 0.001 },
        { channel: 0, order: 2, from: 3, to: 3, min: -1, max: 0, tolerance: 0.001 },
      ],
      errors: (t, [x]) => [x - seed[t][0]],
    }, 8);
    expect(path[0][0]).toBeCloseTo(0.5, 4);
    expect(path[1][0]).toBeCloseTo(0.5, 4);
    expect(path[2][0] - 2 * path[3][0] + path[4][0]).toBeCloseTo(0, 4);
  });

  it('fits a coupled limit on the length of a step across two axes', () => {
    const seed = [[0,0],[6,8]];
    const path = fitTrajectory({
      seed, acceleration: [Infinity,Infinity],
      errors: (t,[x,y])=>[x-seed[t][0],y-seed[t][1]],
      transition: (_, [a,b],[x,y])=>[(Math.hypot(x-a,y-b)-6)*100],
    },12);
    expect(path[0][0]).toBeCloseTo(1.2,2);
    expect(path[0][1]).toBeCloseTo(1.6,2);
    expect(path[1][0]).toBeCloseTo(4.8,2);
    expect(path[1][1]).toBeCloseTo(6.4,2);
    expect(seed).toEqual([[0,0],[6,8]]);
  });

  it('fits a coupled marker jerk across the full four-frame matrix band', () => {
    const seed = [[0,0],[0,0],[0,0],[0,1]];
    const path = fitTrajectory({
      seed, acceleration: [Infinity,Infinity],
      errors: (t,[x,y])=>[x-seed[t][0],y-seed[t][1]],
      markers: {
        acceleration: Infinity, jerk: 1,
        sample: (t,[x,y])=>[x+(t+1)*y],
      },
    },8);
    // The marker third difference is j dot x. Minimise its square
    // plus squared distance to the seed by projecting along j.
    const j = [-1,-1,3,6,-3,-9,1,4];
    const c = 4/(1+j.reduce((s,x)=>s+x*x,0));
    path.flat().forEach((x,i)=>expect(x).toBeCloseTo(seed.flat()[i]-c*j[i],6));
  });

  it('accepts a view of the input controls as a marker path', () => {
    const seed = [[0],[1],[6],[1],[0]];
    const errors = (t: number,[x]: readonly number[])=>[x-seed[t][0]];
    const direct = fitTrajectory({ seed,errors,acceleration:[0.6],jerk:[1.2] },8);
    const mapped = fitTrajectory({
      seed,errors,acceleration:[Infinity],
      markers: { sample: (_,row)=>row, acceleration:0.6, jerk:1.2 },
    },8);
    mapped.forEach(([x],i)=>expect(x).toBeCloseTo(direct[i][0],6));
  });

  it('lets nonlinear marker positions follow a straight path', () => {
    const seed = Array.from({length:7},(_,i)=>[1+i/3]);
    const problem = {
      seed, acceleration: [Infinity],
      errors: (t: number, [x]: readonly number[])=>t===0 || t===6 ? [x-seed[t][0]] : [],
      markers: {
        acceleration: 1, jerk: 0.6,
        sample: (_: number,[x]: readonly number[])=>[x*x],
      },
    };
    const path = fitTrajectory(problem,16);
    path.forEach(([x],i)=>expect(x*x).toBeCloseTo(1+8*i/6,4));
    const markers = { ...problem.markers, sample: (t: number)=>t<3 ? [1] : [] };
    expect(()=>fitTrajectory({ ...problem,markers },1)).toThrow(/marker count/);
    expect(()=>fitTrajectory({ ...problem,markers: { ...markers,jerk: 0 } },1)).toThrow(/tolerance/);
  });

  it('refuses invalid channel shapes and unstable residual counts', () => {
    const basic = { seed: [[0]], acceleration: [1], errors: () => [1] };
    expect(() => fitTrajectory({ ...basic, acceleration: [] }, 1)).toThrow(/tolerance/);
    expect(() => fitTrajectory({ ...basic, errors: (_, [v]) => v === 0 ? [] : [v] }, 1)).toThrow(/residual/);
  });
});
