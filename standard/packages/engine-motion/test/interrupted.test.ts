/** A character that is shoved, moved or told something new: what the motion state must keep when a walk is interrupted. */
import { describe, expect, it } from 'vitest';
import { advanceMotion, createMotionState, DEFAULT_WALK, DIAGNOSTICS_KEPT, MAX_PLANT_REACH, planWalk, RECOVERY_STEP, rigFor, rootAt, samplePose, type MotionInput, type MotionState, type RigMeasurements, type Vec2 } from '../src/index.ts';

/** The miller's skeleton (engine-character's MILLER, copied: engine-character depends on this package, not the reverse). */
const MILLER: RigMeasurements = {
  height: 1.72, headScale: 1.08, pelvisHeight: 0.93, legLength: 0.885, armLength: 0.565,
  shoulderWidth: 0.37, hipWidth: 0.18, handLength: 0.19, handBreadth: 0.098, footLength: 0.265,
};
const rig = rigFor(MILLER);
const step = (s: MotionState, input: MotionInput = {}, ticks = 1): MotionState => advanceMotion(s, input, {}, ticks);
const walkTo = (path: Vec2[]): MotionInput => ({ walk: { path, body: MILLER } });
/** How far the drawn body stands from the simulation's root, on the ground. */
const apart = (s: MotionState): number => {
  const p = samplePose(s, 0, rig).root.position;
  return Math.hypot(p[0] - s.root.position[0], p[2] - s.root.position[2]);
};

/** A walk of 1 m, stepped until it has settled. */
function settledWalk(): MotionState {
  let s = step(createMotionState({}), walkTo([[0, 0], [0, 1]]));
  for (let i = 0; i < 600 && !s.gait!.settled; i++) s = step(s);
  expect(s.gait!.settled).toBeDefined();
  return s;
}

describe('a shove after the walk has settled', () => {
  it('drops the old settled pose with the old plan, and settles again where the new plan ends', () => {
    let s = step(settledWalk(), { push: [0.6, 0] });
    expect(s.gait!.diagnostics.map((d) => d.code)).toContain(RECOVERY_STEP);
    expect(s.gait!.settled).toBeUndefined();
    for (let i = 0; i < 900 && !s.gait!.settled; i++) s = step(s);
    expect(s.gait!.settled).toBeDefined();
    expect(apart(s)).toBeLessThan(0.03);
  });
});

describe('the recovery step of a hard shove', () => {
  it('lands where a leg can carry the body, however hard the shove, and the body stays over its feet', () => {
    for (const push of [[0.6, 0], [0, 0.7], [-0.5, -0.5]] as Vec2[]) {
      let s = step(settledWalk(), { push });
      const reach = MAX_PLANT_REACH * s.gait!.plan.legLength;
      const first = s.gait!.plan.steps[0];
      expect(first.kind).toBe('recovery');
      const far = Math.hypot(first.to.position[0] - s.root.position[0], first.to.position[1] - s.root.position[2]);
      expect(far, `${push}`).toBeLessThanOrEqual(reach + 0.15);
      let worst = apart(s);
      for (let i = 0; i < 900 && !s.gait!.settled; i++) {
        s = step(s);
        worst = Math.max(worst, apart(s));
      }
      expect(worst, `${push}`).toBeLessThan(0.15);
    }
  });
});

describe('a walk of more than 28 minutes', () => {
  it('is planned to its end, whether it is long or slow', () => {
    const feet = { l: { position: [0.05, 0] as Vec2, heading: 0 }, r: { position: [-0.05, 0] as Vec2, heading: 0 } };
    for (const [length, speed] of [[2200, DEFAULT_WALK.speed], [40, 0.02]]) {
      const plan = planWalk([[0, 0], [0, length]], { ...DEFAULT_WALK, speed }, feet, { rig });
      expect(rootAt(plan, plan.end).position[1], `${length} m at ${speed} m/s`).toBeCloseTo(length, 6);
    }
  });
});

describe('a walk ordered with an arm angle that is not a number', () => {
  it('is refused by name, as a path or a body is, and does not reach the pose', () => {
    const s = createMotionState({});
    for (const armAbduction of [NaN, Infinity]) {
      expect(() => step(s, { walk: { path: [[0, 0], [0, 1]], body: MILLER, armAbduction } })).toThrow(`startGait: armAbduction ${armAbduction} must be a finite number of degrees`);
    }
  });
});

describe('the same walk ordered again', () => {
  it('goes on as it was: ordering it every few ticks ends in the very state of ordering it once', () => {
    const path: Vec2[] = [[0, 0], [0, 3], [2, 3]];
    let once = step(createMotionState({}), walkTo(path));
    let again = once;
    for (let i = 1; i < 300; i++) {
      once = step(once);
      // As a steering layer does: from where the body stands, over the corners still ahead (the first leg is behind it
      // once the body is nearer the second).
      const [x, , z] = again.root.position;
      again = step(again, i % 20 === 0 ? walkTo([[x, z], ...(3 - z < x ? path.slice(2) : path.slice(1))]) : {});
    }
    expect(again.root.position[2]).toBeGreaterThan(2.5);
    expect(again).toEqual(once);
  });

  it('is a new walk when the place, the pace or the body differs, or a shove has moved it off its path', () => {
    const s = step(createMotionState({}), walkTo([[0, 0], [0, 4]]), 100);
    const started = (n: MotionState): number => n.gait!.startTick;
    expect(started(step(s, walkTo([[0, 0], [0, 4]])))).toBe(started(s));
    expect(started(step(s, walkTo([[0, 0], [0, 5]])))).toBe(s.tick);
    expect(started(step(s, { walk: { path: [[0, 0], [0, 4]], body: MILLER, params: { ...DEFAULT_WALK, speed: 1 } } }))).toBe(s.tick);
    expect(started(step(s, { walk: { path: [[0, 0], [0, 4]], body: { ...MILLER, armLength: 0.6 } } }))).toBe(s.tick);
    const shoved = step(s, { push: [0.02, 0] });
    expect(started(step(shoved, walkTo([[0, 0], [0, 4]])))).toBe(shoved.tick);
  });
});

describe('a new walk straight on, ordered while walking', () => {
  it('keeps the speed and the turn of the feet, wherever in the stride it comes', () => {
    let s = step(createMotionState({}), walkTo([[0, 0], [0, 6]]), 150);
    for (let phase = 0; phase < 12; phase++) {
      const steps = s.gait!.plan.steps.filter((p) => p.lift > s.tick - s.gait!.startTick);
      let on = step(s, walkTo([[0, 0], [0, 12]]));
      let [last, slowest] = [s.root.position[2], Infinity];
      for (let i = 0; i < 90; i++) {
        slowest = Math.min(slowest, (on.root.position[2] - last) * 60);
        last = on.root.position[2];
        on = step(on);
      }
      expect(slowest, `${phase}`).toBeGreaterThan(1.2);
      expect(on.gait!.diagnostics, `${phase}`).toEqual([]);
      // The next foot to lift is the one that was due, at the tick it was due.
      const next = on.gait!.plan.steps.find((p) => p.lift > 0)!;
      expect([next.side, Math.round(next.lift + on.gait!.startTick)], `${phase}`).toEqual([steps[0].side, Math.round(steps[0].lift + s.gait!.startTick)]);
      s = step(s, {}, 3);
    }
  });

});

describe('the pose at the tick a new walk takes over', () => {
  it('is the pose the old walk had, through a whole stride: no joint starts again', () => {
    let s = step(createMotionState({}), walkTo([[0, 0], [0, 6]]), 150);
    for (let phase = 0; phase < 66; phase += 3) {
      const on = step(s, walkTo([[0, 0], [0, 12]]), 0);
      expect(on.gait!.startTick).toBe(s.tick);
      const [a, b] = [samplePose(s, 0, rig), samplePose(on, 0, rig)];
      let worst = 0;
      for (let i = 4; i < a.local.length; i += 4) {
        const d = Math.abs(a.local[i] * b.local[i] + a.local[i + 1] * b.local[i + 1] + a.local[i + 2] * b.local[i + 2] + a.local[i + 3] * b.local[i + 3]);
        worst = Math.max(worst, 2 * Math.acos(Math.min(1, d)) * (180 / Math.PI));
      }
      expect(worst, `phase ${phase}`).toBeLessThan(1);
      expect(Math.hypot(...a.root.position.map((v, i) => v - b.root.position[i])), `phase ${phase}`).toBeLessThan(0.006);
      s = step(s, {}, 3);
    }
  });
});

describe('an order to stop, given while walking', () => {
  const stop: MotionInput = { walk: { path: [[0, 0]], body: MILLER } };
  const stopNow: MotionInput = { walk: { path: [[0, 0]], body: MILLER, stopNow: true } };

  it('slows the body down over about half a metre and brings the feet together, wherever in the stride it comes', () => {
    const cruise = step(createMotionState({}), walkTo([[0, 0], [0, 8]]), 150);
    for (const phase of [0, 4, 11, 19, 28]) {
      const s = step(cruise, {}, phase);
      let [was, speed, cur] = [s, 1.25, step(s, stop)];
      for (let i = 0; i < 400 && !cur.gait!.settled; i++) {
        const v = (cur.root.position[2] - was.root.position[2]) * 60;
        expect(Math.abs(v - speed), `phase ${phase}, tick ${i}`).toBeLessThan(0.1);
        // The order may be repeated: it is the stop already under way.
        [was, speed, cur] = [cur, v, step(cur, i % 5 === 0 ? stop : {})];
      }
      const way = cur.root.position[2] - s.root.position[2];
      expect(way, `phase ${phase}`).toBeGreaterThan(0.4);
      expect(way, `phase ${phase}`).toBeLessThan(0.7);
      expect(cur.gait!.settled, `phase ${phase}`).toBeDefined();
      expect(cur.gait!.diagnostics, `phase ${phase}`).toEqual([]);
      const feet = cur.gait!.locks.map((l) => l.anchor.position[1] - cur.root.position[2]);
      expect(Math.max(...feet.map(Math.abs)), `phase ${phase}`).toBeLessThan(0.02);
    }
  }, 120_000);

  it('takes the first step to its end when it comes just after setting out, and needs no recovery step', () => {
    const start = step(createMotionState({}), walkTo([[0, 0], [0, 8]]));
    for (const after of [18, 24, 30, 34]) {
      for (const order of [stop, stopNow]) {
        let s = step(step(start, {}, after), order);
        for (let i = 0; i < 300 && !s.gait!.settled; i++) s = step(s);
        expect(s.gait!.settled, `after ${after} ticks`).toBeDefined();
        expect(s.gait!.diagnostics.length, `recovery steps after ${after} ticks`).toBe(0);
      }
    }
  }, 120_000);

  it('stops on the spot when it is asked to, also in the middle of slowing down', () => {
    const s = step(createMotionState({}), walkTo([[0, 0], [0, 8]]), 150);
    expect(step(s, stopNow, 60).root.position).toEqual(s.root.position);
    const slowing = step(s, stop, 10);
    expect(slowing.root.position[2]).toBeGreaterThan(s.root.position[2] + 0.1);
    let halted = step(slowing, stopNow);
    expect(halted.root.position).toEqual(slowing.root.position);
    // Repeated, it is the stop already made: the feet still come together.
    for (let i = 0; i < 300 && !halted.gait!.settled; i++) halted = step(halted, stopNow);
    expect(halted.gait!.settled).toBeDefined();
    expect(halted.root.position).toEqual(slowing.root.position);
  }, 120_000);
});

describe('a walk another way, ordered while walking', () => {
  const facing = (s: MotionState): number => 2 * Math.atan2(s.root.rotation[1], s.root.rotation[3]);
  const between = (a: number, b: number): number => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
  /** Steps for 2.5 s, past the turn or the stop: the most the speed (m/s) and the heading (degrees) change in a tick, and the slowest of the first second. */
  const follow = (s: MotionState, input: MotionInput) => {
    let [was, speed, cur] = [s, 1.25, step(s, input)];
    let [jolt, turn, slowest] = [0, 0, Infinity];
    for (let i = 0; i < 150; i++) {
      const v = Math.hypot(cur.root.position[0] - was.root.position[0], cur.root.position[2] - was.root.position[2]) * 60;
      jolt = Math.max(jolt, Math.abs(v - speed));
      turn = Math.max(turn, between(facing(cur), facing(was)) * (180 / Math.PI));
      if (i < 60) slowest = Math.min(slowest, v);
      [was, speed, cur] = [cur, v, step(cur)];
    }
    return { jolt, turn, slowest, end: cur };
  };

  it('turns the body on the move, or slows it down first where it must turn round, and never stops it dead', () => {
    const cruise = step(createMotionState({}), walkTo([[0, 0], [0, 8]]), 150);
    for (const degrees of [20, -60, 90, -120, 170]) {
      for (const phase of [4, 11, 28]) {
        const s = step(cruise, {}, phase);
        const a = (degrees * Math.PI) / 180;
        const to: Vec2 = [Math.sin(a) * 5, s.root.position[2] + Math.cos(a) * 5];
        const w = follow(s, walkTo([[0, 0], to]));
        const at = `${degrees} degrees, phase ${phase}`;
        expect(w.jolt, at).toBeLessThan(0.1);
        expect(w.turn, at).toBeLessThan(2);
        if (Math.abs(degrees) <= 60) expect(w.slowest, at).toBeGreaterThan(1.2);
        expect(w.end.gait!.diagnostics, at).toEqual([]);
        const { plan } = w.end.gait!;
        const last = rootAt(plan, plan.end).position;
        expect(Math.hypot(last[0] - to[0], last[1] - to[1]), at).toBeLessThan(1e-6);
      }
    }
  }, 120_000);

  it('goes on from the way the body faces when the order comes while it turns on the spot', () => {
    const start = step(createMotionState({}), walkTo([[0, 0], [0, -4]]));
    for (const after of [30, 50, 70, 90, 120]) {
      const s = step(start, {}, after);
      for (const walk of [walkTo([[0, 0], [4, 0]]), { walk: { path: [[0, 0]], body: MILLER, stopNow: true } } satisfies MotionInput]) {
        const on = step(s, walk, 0);
        const heading = (g: MotionState): number => rootAt(g.gait!.plan, g.tick - g.gait!.startTick).heading;
        expect(Math.abs(heading(on) - heading(s)) * (180 / Math.PI), `after ${after} ticks`).toBeLessThan(0.01);
      }
    }
  });

  it('plans one recovery step for a foot that must wait for the other to land, not one every tick', () => {
    const toward = (s: MotionState, degrees: number, metres: number, ticks: number): MotionState => {
      const a = (degrees * Math.PI) / 180;
      const [x, z] = [s.root.position[0], s.root.position[2]];
      return step(s, walkTo([[x, z], [x + Math.sin(a) * metres, z + Math.cos(a) * metres]]), ticks);
    };
    // Three turns in quick succession, the last over a foot still landing for the turn before.
    let s = toward(createMotionState({}), 177, 4.1, 6);
    s = toward(toward(s, 20, 1.8, 69), 288, 4.4, 48);
    expect(s.gait!.diagnostics).toEqual([]);
    s = toward(s, 18, 4.8, 90);
    expect(s.gait!.diagnostics.length).toBeLessThanOrEqual(4);
  });

  it('turns round without a jerk when it had only just set out', () => {
    const start = step(createMotionState({}), walkTo([[0, 0], [0, 6]]));
    for (let after = 0; after <= 24; after += 2) {
      const s = step(start, {}, after);
      let [was, cur] = [s, step(s, walkTo([[0, 0], [0.1, -4]]))];
      for (let i = 0; i < 40; i++) {
        const turned = 2 * Math.acos(Math.min(1, Math.abs(was.root.rotation[1] * cur.root.rotation[1] + was.root.rotation[3] * cur.root.rotation[3])));
        expect(turned * (180 / Math.PI), `after ${after} ticks, tick ${i}`).toBeLessThan(4);
        [was, cur] = [cur, step(cur)];
      }
      expect(cur.gait!.diagnostics, `after ${after} ticks`).toEqual([]);
    }
  }, 120_000);

  it('follows a goal that moves, however often the order is renewed', () => {
    let s = step(createMotionState({}), walkTo([[0, 0], [0, 8]]), 150);
    const from = facing(s);
    let far = 0;
    for (let i = 0; i < 240; i++) {
      // The goal stays 60 degrees to the left of the way the body faces.
      const a = facing(s) + Math.PI / 3;
      const [x, , z] = s.root.position;
      const next = step(s, i % 6 === 0 ? walkTo([[x, z], [x + Math.sin(a) * 5, z + Math.cos(a) * 5]]) : {});
      far += Math.hypot(next.root.position[0] - x, next.root.position[2] - z);
      s = next;
    }
    expect(far).toBeGreaterThan(4);
    expect(between(facing(s), from)).toBeGreaterThan(0.5);
    expect(s.gait!.diagnostics.length).toBeLessThan(3);
  }, 120_000);
});

describe('a long walk', () => {
  it('has its steps to the end of the path: the feet stop where the root does', () => {
    const plan = planWalk([[0, 0], [0, 320]], DEFAULT_WALK, { l: { position: [0.05, 0], heading: 0 }, r: { position: [-0.05, 0], heading: 0 } }, { rig });
    const last = { l: 0, r: 0 };
    for (const s of plan.steps) last[s.side] = s.to.position[1];
    expect(rootAt(plan, plan.end).position[1]).toBeCloseTo(320, 6);
    expect(last.l).toBeCloseTo(320, 1);
    expect(last.r).toBeCloseTo(320, 1);
  });
});

describe('what a tick of a walk copies', () => {
  it('carries the plan over as it is, however long the walk, and the state still survives JSON', () => {
    let s = step(createMotionState({}), walkTo([[0, 0], [0, 60]]));
    const { plan } = s.gait!;
    for (let i = 0; i < 20; i++) s = step(s);
    expect(s.gait!.plan === plan).toBe(true);
    expect(JSON.parse(JSON.stringify(s))).toEqual(s);
    // The same steps from a saved state end in the same state.
    let saved = JSON.parse(JSON.stringify(s)) as MotionState;
    for (let i = 0; i < 5; i++) [s, saved] = [step(s), step(saved)];
    expect(JSON.stringify(saved)).toBe(JSON.stringify(s));
  });
});

describe('the records of recovery steps', () => {
  it('keeps the newest and no more, so a long session and its saves do not grow', () => {
    let s = settledWalk();
    const old = Array.from({ length: DIAGNOSTICS_KEPT }, (_, i) => ({ code: RECOVERY_STEP, measured: 1, bound: 0.98, detail: '', remedy: '', tick: -DIAGNOSTICS_KEPT + i }));
    s = step({ ...s, gait: { ...s.gait!, diagnostics: old } }, { push: [0.6, 0] });
    expect(s.gait!.diagnostics).toHaveLength(DIAGNOSTICS_KEPT);
    expect(s.gait!.diagnostics[0].tick).toBe(-DIAGNOSTICS_KEPT + 1);
    expect(s.gait!.diagnostics.at(-1)!.tick).toBe(s.tick);
  });
});

describe('a shove before any walk', () => {
  it('moves the root by the push, once, on the first tick advanced', () => {
    const s = createMotionState({ root: { position: [1, 2, 3], rotation: [0, 0, 0, 1] } });
    const pushed = step(s, { push: [0.3, -0.1] }, 5);
    expect(pushed.root.position).toEqual([1.3, 2, 2.9]);
    expect(samplePose(pushed, 0, rig).root.position).toEqual([1.3, 2, 2.9]);
    expect(step(s, { push: [0.3, -0.1] }, 0).root.position).toEqual([1, 2, 3]);
    // A walk ordered next starts from where the shove left the body.
    const walking = step(pushed, walkTo([[0, 0], [1.3, 4]])).root.position;
    expect(Math.hypot(walking[0] - 1.3, walking[2] - 2.9)).toBeLessThan(0.001);
  });
});

describe('a character on raised ground', () => {
  it('keeps its height when it starts to walk, is shoved and settles, in the state and in the pose', () => {
    const at = (y: number): MotionState => createMotionState({ root: { position: [0, y, 0], rotation: [0, 0, 0, 1] } });
    let low = step(at(0), walkTo([[0, 0], [0, 1]]));
    let high = step(at(5), walkTo([[0, 0], [0, 1]]));
    for (let i = 0; i < 101 || (i < 900 && !high.gait!.settled); i++) {
      expect(high.root.position[1]).toBe(5);
      if (i % 30 === 0) {
        const [a, b] = [samplePose(low, 0.5, rig), samplePose(high, 0.5, rig)];
        expect(b.root.position[1] - a.root.position[1]).toBeCloseTo(5, 9);
        expect(b.local).toEqual(a.local);
      }
      const input = i === 100 ? { push: [0, 0.3] as Vec2 } : {};
      low = step(low, input);
      high = step(high, input);
    }
    expect(high.gait!.settled).toBeDefined();
    expect(low.root.position[1]).toBe(0);
  });
});
