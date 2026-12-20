import { describe, expect, it } from 'vitest';
import {
  advanceMotion,
  atSpeed,
  createMotionState,
  DEFAULT_WALK,
  gaitPose,
  holdLock,
  jointPosition,
  LOCK_REACH,
  LOCK_TWIST,
  HIP_TURN,
  stanceTwist,
  MAX_STEP_GAIT,
  MAX_STEP_TO_HIP,
  REFERENCE_HIP_HEIGHT,
  planSteps,
  planWalk,
  RECOVERY_STEP,
  rigFor,
  rootAt,
  samplePose,
  standingFeet,
  walkRoute,
  walkTiming,
  worldJoints,
  type FootLock,
  type MotionState,
  type PlannedStep,
  type RigMeasurements,
  type Vec2,
  type WalkParams,
  type WalkPlan,
} from '../src/index.ts';

/** The miller's skeleton (engine-character's MILLER, copied: engine-character depends on this package, not the reverse). */
const MILLER: RigMeasurements = {
  height: 1.72,
  headScale: 1.08,
  pelvisHeight: 0.93,
  legLength: 0.885,
  armLength: 0.565,
  shoulderWidth: 0.37,
  hipWidth: 0.18,
  handLength: 0.19,
  handBreadth: 0.098,
  footLength: 0.265,
};
const rig = rigFor(MILLER);
const DEG = Math.PI / 180;
const TICKS = 60;

const START = standingFeet([0, 0], 0, DEFAULT_WALK.stepWidth);
const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));
const dist2 = (a: Vec2, b: Vec2): number => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** The steps landed while the root moved at the cruise speed (both the lift and the landing). */
function cruiseSteps(plan: WalkPlan, speed: number): PlannedStep[] {
  return plan.steps.filter((s) => rootAt(plan, s.lift).speed > speed * 0.995 && rootAt(plan, s.land).speed > speed * 0.995 && s.kind === 'walk');
}

/** Mean step length (distance between successive landings of opposite feet, along the path) and cadence (steps per second) in cruise. */
function cruiseRhythm(plan: WalkPlan, speed: number): { stepLength: number; cadence: number; width: number } {
  const steps = cruiseSteps(plan, speed);
  const lengths: number[] = [];
  const periods: number[] = [];
  const widths: number[] = [];
  for (let i = 1; i < steps.length; i++) {
    const a = steps[i - 1];
    const b = steps[i];
    if (a.side === b.side) continue;
    const h = b.to.heading;
    const fwd: Vec2 = [Math.sin(h), Math.cos(h)];
    const left: Vec2 = [Math.cos(h), -Math.sin(h)];
    const d: Vec2 = [b.to.position[0] - a.to.position[0], b.to.position[1] - a.to.position[1]];
    lengths.push(d[0] * fwd[0] + d[1] * fwd[1]);
    widths.push(Math.abs(d[0] * left[0] + d[1] * left[1]));
    periods.push((b.land - a.land) / TICKS);
  }
  const mean = (v: number[]): number => v.reduce((s, x) => s + x, 0) / v.length;
  expect(lengths.length).toBeGreaterThan(4);
  return { stepLength: mean(lengths), cadence: 1 / mean(periods), width: mean(widths) };
}

describe('walk timing (round 12 defaults)', () => {
  it('DEFAULT_WALK is round 12 block, and the timing follows from it', () => {
    expect(DEFAULT_WALK).toMatchObject({
      speed: 1.25, stepLength: 0.65, stanceFraction: 0.61, stepWidth: 0.16, footClearance: 0.065,
      pelvisYaw: 5, pelvisRoll: 3.5, armSwing: 18, forwardLean: 4, stiffness: 0.35, effort: 0.4,
    });
    expect(DEFAULT_WALK.load).toBeUndefined();
    const t = walkTiming(DEFAULT_WALK);
    // 1.25 m/s over 0.65 m steps: 1.92 steps per second, a stride of 1.04 s, double support 2 x (0.61 - 0.5) = 22 %.
    expect(t.cadence).toBeCloseTo(1.25 / 0.65, 9);
    expect(t.cycleSeconds).toBeCloseTo((2 * 0.65) / 1.25, 9);
    expect(t.doubleSupport).toBeCloseTo(0.22, 9);
  });

  it('at speed 1.25 the stance fraction of every cruise cycle is within 2 % of stanceFraction', () => {
    const plan = planWalk([[0, 0], [0, 12]], DEFAULT_WALK, START);
    const steps = cruiseSteps(plan, 1.25);
    let checked = 0;
    for (let i = 0; i < steps.length; i++) {
      const next = steps.slice(i + 1).find((s) => s.side === steps[i].side);
      if (!next) continue;
      const stance = next.lift - steps[i].land;
      const cycle = next.land - steps[i].land;
      expect(Math.abs(stance / cycle - DEFAULT_WALK.stanceFraction)).toBeLessThanOrEqual(0.02);
      checked++;
    }
    expect(checked).toBeGreaterThanOrEqual(6);
  });

  it('the 15 % faster walk raises cadence and step length both (neither alone)', () => {
    const fast = atSpeed(DEFAULT_WALK, DEFAULT_WALK.speed * 1.15);
    const a = cruiseRhythm(planWalk([[0, 0], [0, 14]], DEFAULT_WALK, START), DEFAULT_WALK.speed);
    const b = cruiseRhythm(planWalk([[0, 0], [0, 14]], fast, START), fast.speed);
    expect(b.cadence / a.cadence).toBeGreaterThan(1.03);
    expect(b.stepLength / a.stepLength).toBeGreaterThan(1.03);
    // Together they make the speed: 1.15 within 1 %.
    expect(((b.cadence * b.stepLength) / (a.cadence * a.stepLength))).toBeCloseTo(1.15, 2);
  });

  it('a load of 16 kg shortens the step by 5-15 % and widens the stance', () => {
    const loaded: WalkParams = { ...DEFAULT_WALK, load: { massKg: 16, support: 'shoulder.r' } };
    const a = cruiseRhythm(planWalk([[0, 0], [0, 14]], DEFAULT_WALK, START), DEFAULT_WALK.speed);
    const b = cruiseRhythm(planWalk([[0, 0], [0, 14]], loaded, START), DEFAULT_WALK.speed);
    const shorter = 1 - b.stepLength / a.stepLength;
    expect(shorter).toBeGreaterThanOrEqual(0.05);
    expect(shorter).toBeLessThanOrEqual(0.15);
    expect(b.width).toBeGreaterThan(a.width + 0.005);
  });
});

describe('the step planner', () => {
  it('a stop places both feet within 5 cm of the target and ends with zero root velocity', () => {
    const plan = planWalk([[0, 0], [0, 4]], DEFAULT_WALK, START);
    const target = standingFeet([0, 4], 0, DEFAULT_WALK.stepWidth);
    const last = { l: START.l, r: START.r };
    for (const s of plan.steps) last[s.side] = s.to;
    expect(dist2(last.l.position, target.l.position)).toBeLessThanOrEqual(0.05);
    expect(dist2(last.r.position, target.r.position)).toBeLessThanOrEqual(0.05);
    const end = rootAt(plan, plan.end);
    expect(end.speed).toBe(0);
    expect(dist2(end.position, [0, 4])).toBeLessThanOrEqual(0.01);
    expect(rootAt(plan, plan.end - 1).position).toEqual(end.position);
    expect(plan.steps[plan.steps.length - 1].kind).toBe('stop');
  });

  it('a 90 degree turn completes in 2-3 steps', () => {
    const plan = planWalk([[0, 0], [0, 6], [2, 6]], DEFAULT_WALK, START);
    const turning = plan.steps.map((s, i) => ({ i, d: Math.abs(wrap(s.to.heading - s.from.heading)) }));
    const first = turning.find((s) => s.d > 5 * DEG)!.i;
    // The turn is complete at the first step after which both feet face the new heading within 5 degrees.
    const feet = { l: START.l, r: START.r };
    let done = -1;
    for (let i = 0; i < plan.steps.length; i++) {
      feet[plan.steps[i].side] = plan.steps[i].to;
      const off = (f: { heading: number }, side: 'l' | 'r'): number => Math.abs(wrap(f.heading - (90 * DEG + (side === 'l' ? 1 : -1) * plan.timing.toeOut)));
      if (i >= first && off(feet.l, 'l') < 5 * DEG && off(feet.r, 'r') < 5 * DEG) {
        done = i;
        break;
      }
    }
    expect(done - first + 1).toBeGreaterThanOrEqual(2);
    expect(done - first + 1).toBeLessThanOrEqual(3);
  });

  it('turns in place up to 180 degrees with the root kept where it stands', () => {
    const plan = planWalk([[0, 0], [0, -2]], DEFAULT_WALK, START);
    expect(plan.turns.length).toBe(1);
    const turn = plan.turns[0];
    const inPlace = plan.steps.filter((s) => s.land <= turn.to + 1);
    expect(inPlace.length).toBeGreaterThanOrEqual(2);
    expect(inPlace.length).toBeLessThanOrEqual(5);
    for (let t = 0; t <= turn.to; t++) expect(dist2(rootAt(plan, t).position, [0, 0])).toBeLessThanOrEqual(0.01);
    expect(Math.abs(wrap(rootAt(plan, turn.to).heading - Math.PI))).toBeLessThan(1e-9);
    // No step turns a foot more than the hips allow against the other foot.
    const feet = { l: START.l, r: START.r };
    for (const s of plan.steps) {
      feet[s.side] = s.to;
      expect(Math.abs(wrap(feet.l.heading - feet.r.heading)) * (1 / DEG)).toBeLessThanOrEqual(70 + 1e-6);
    }
  });

  it('planSteps is the plan\'s step list', () => {
    const path: Vec2[] = [[0, 0], [0, 3]];
    expect(planSteps(path, DEFAULT_WALK, START)).toEqual(planWalk(path, DEFAULT_WALK, START).steps);
  });

  it('refuses a bad path or parameters by name', () => {
    expect(() => planWalk([], DEFAULT_WALK, START)).toThrow(/path/);
    expect(() => planWalk([[0, 0], [Number.NaN, 1]], DEFAULT_WALK, START)).toThrow(/path/);
    expect(() => planWalk([[0, 0], [0, 1]], { ...DEFAULT_WALK, speed: 0 }, START)).toThrow(/speed/);
    expect(() => planWalk([[0, 0], [0, 1]], { ...DEFAULT_WALK, stanceFraction: 0.45 }, START)).toThrow(/stanceFraction/);
  });
});

describe('simulation authority', () => {
  /** Runs the walk command through advanceMotion and returns the state per tick. */
  function run(path: Vec2[], params: WalkParams, ticks: number): MotionState[] {
    let s = advanceMotion(createMotionState({}), { walk: { path, params, body: MILLER } }, {}, 1);
    const out = [s];
    for (let i = 1; i < ticks; i++) {
      s = advanceMotion(s, {}, {}, 1);
      out.push(s);
    }
    return out;
  }

  it("the root's travel equals the commanded path within 1 cm, and the gait never moves the root", () => {
    const states = run([[0, 0], [0, 5]], DEFAULT_WALK, 8 * TICKS);
    const plan = states[0].gait!.plan;
    for (const s of states) {
      // On the commanded line x = 0, and exactly where the simulation's timeline puts it.
      expect(Math.abs(s.root.position[0])).toBeLessThanOrEqual(0.01);
      const r = rootAt(plan, s.tick - s.gait!.startTick);
      expect(s.root.position[0]).toBeCloseTo(r.position[0], 9);
      expect(s.root.position[2]).toBeCloseTo(r.position[1], 9);
    }
    const end = states[states.length - 1];
    expect(Math.hypot(end.root.position[0], end.root.position[2] - 5)).toBeLessThanOrEqual(0.01);
    // Sampling the gait leaves the state as it was.
    const before = structuredClone(end);
    samplePose(end, 0.5, rig);
    expect(end).toEqual(before);
  });

  it("the steps never change the root's travel: two step lengths, one timeline", () => {
    const path: Vec2[] = [[0, 0], [0, 6], [2, 6]];
    const a = planWalk(path, { ...DEFAULT_WALK, stepLength: 0.5 }, START);
    const b = planWalk(path, { ...DEFAULT_WALK, stepLength: 0.8 }, START);
    expect(a.root).toEqual(b.root);
    expect(a.steps).not.toEqual(b.steps);
  });
});

describe('foot locks', () => {
  const lock: FootLock = { side: 'r', anchor: { position: [-0.08, 0], heading: 0 }, since: 0 };

  it('holds while the leg is within 98 % of its length and releases with RECOVERY_STEP beyond', () => {
    const length = 0.8;
    const ankle: [number, number, number] = [-0.08, 0.067, 0];
    expect(holdLock(lock, [-0.08, 0.067 + 0.97 * length, 0], ankle, length)).toBeUndefined();
    const d = holdLock(lock, [-0.08, 0.067 + 0.985 * length, 0], ankle, length);
    expect(d?.code).toBe(RECOVERY_STEP);
    expect(d?.bound).toBe(LOCK_REACH);
    expect(d?.measured).toBeCloseTo(0.985, 9);
  });

  it('a shove while walking releases the stance lock with RECOVERY_STEP instead of stretching the leg', () => {
    let s = advanceMotion(createMotionState({}), { walk: { path: [[0, 0], [0, 8]], params: DEFAULT_WALK, body: MILLER } }, {}, 1);
    // Walk into cruise, then find single support (one foot locked).
    for (let i = 0; i < 2.5 * TICKS; i++) s = advanceMotion(s, {}, {}, 1);
    const locked = (st: MotionState): readonly FootLock[] => st.gait!.locks;
    while (locked(s).length !== 1) s = advanceMotion(s, {}, {}, 1);
    const side = locked(s)[0].side;
    const anchor = locked(s)[0].anchor;
    // The world shoves the body 45 cm forward over 9 ticks (5 cm a tick).
    let released = false;
    const legLength = s.gait!.plan.legLength;
    for (let i = 0; i < 40; i++) {
      s = advanceMotion(s, i < 9 ? { push: [0, 0.05] } : {}, {}, 1);
      const pose = samplePose(s, 0, rig);
      const w = worldJoints(pose, rig);
      const stillLocked = locked(s).find((l) => l.side === side && l.anchor.position[0] === anchor.position[0] && l.anchor.position[1] === anchor.position[1]);
      if (stillLocked) {
        // A held lock is never kept by stretching: the leg reaches its locked ankle (within 2 mm) and is no longer
        // than its length.
        const hip = jointPosition(w, `thigh.${side}`);
        const ankle = jointPosition(w, `foot.${side}`);
        expect(Math.hypot(hip[0] - ankle[0], hip[1] - ankle[1], hip[2] - ankle[2])).toBeLessThanOrEqual(legLength + 1e-6);
        const g = gaitPose(s.gait!.plan, s.tick - s.gait!.startTick, rig, { root: { position: [s.root.position[0], s.root.position[2]], heading: 0 } });
        expect(g.feet[side].residual).toBeLessThanOrEqual(0.002);
      } else released = true;
    }
    expect(released).toBe(true);
    const diag = s.gait!.diagnostics.find((d) => d.code === RECOVERY_STEP);
    expect(diag).toBeDefined();
    expect(diag!.measured).toBeGreaterThan(LOCK_REACH);
    expect(diag!.tick).toBeGreaterThan(0);
    expect(s.gait!.plan.steps.some((p) => p.kind === 'recovery' && p.side === side)).toBe(true);
    // The pose is still whole: no NaN anywhere.
    expect(Array.from(samplePose(s, 0, rig).local).every(Number.isFinite)).toBe(true);
  });
});

describe('fix round 1: the root timeline and the planner', () => {
  it('a walk that starts with a turn in place turns its root smoothly, never flipping (45, 90 and 180 degrees)', () => {
    for (const deg of [45, 90, 180]) {
      const a = (deg * Math.PI) / 180;
      const plan = planWalk([[0, 0], [Math.sin(a) * 2, Math.cos(a) * 2]], DEFAULT_WALK, START);
      expect(plan.turns.length).toBe(1);
      let worst = 0;
      for (let t = 1; t <= plan.end; t++) worst = Math.max(worst, Math.abs(wrap(rootAt(plan, t).heading - rootAt(plan, t - 1).heading)));
      // At most 110 degrees a second at the turn's peak: 1.83 degrees a tick.
      expect(worst / DEG, `${deg}`).toBeLessThanOrEqual(1.9);
      // It starts facing where the feet face and ends facing the path.
      expect(Math.abs(wrap(rootAt(plan, 0).heading))).toBeLessThan(1e-9);
      expect(Math.abs(wrap(rootAt(plan, plan.end).heading - a))).toBeLessThan(1e-6);
    }
  });

  it('a corner is the steering layer\'s to round (ruling R17): the root follows the planned route within 1 cm, the route stays within 15 cm of the commanded path and passes within 17 cm of its corner', () => {
    const path: Vec2[] = [[0, 0], [0, 6], [2, 6]];
    const plan = planWalk(path, DEFAULT_WALK, START);
    const route = walkRoute(path, DEFAULT_WALK.speed);
    const near = (p: Vec2, line: readonly Vec2[]): number => {
      let best = Infinity;
      for (let i = 0; i + 1 < line.length; i++) {
        const a = line[i];
        const b = line[i + 1];
        const dx = b[0] - a[0];
        const dz = b[1] - a[1];
        const l2 = dx * dx + dz * dz;
        const u = l2 > 0 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / l2)) : 0;
        best = Math.min(best, Math.hypot(a[0] + dx * u - p[0], a[1] + dz * u - p[1]));
      }
      return best;
    };
    for (let t = 0; t <= plan.end; t++) expect(near(rootAt(plan, t).position, route)).toBeLessThanOrEqual(0.01);
    for (const p of route) expect(near(p, path)).toBeLessThanOrEqual(0.15);
    // The corner's waypoint: the 0.4 m arc passes R (sqrt 2 - 1) = 16.6 cm from it; the neighbourhood stated is 17 cm.
    expect(Math.min(...route.map((p) => dist2(p, [0, 6])))).toBeLessThanOrEqual(0.17);
    expect(dist2(rootAt(plan, plan.end).position, [2, 6])).toBeLessThanOrEqual(0.01);
  });

  it('refuses a walk past the walk-run transition and caps the step, the cadence carrying the speed', () => {
    // Froude 0.5 on the reference 0.885 m hip height: 2.08 m/s.
    expect(() => walkTiming({ ...DEFAULT_WALK, speed: 2.2 })).toThrow(/walk-run transition/);
    const fast = walkTiming(atSpeed(DEFAULT_WALK, 1.6));
    expect(fast.stepLength).toBeCloseTo(MAX_STEP_GAIT * REFERENCE_HIP_HEIGHT, 9);
    expect(fast.cadence * fast.stepLength).toBeCloseTo(1.6, 9);
    expect(MAX_STEP_GAIT * REFERENCE_HIP_HEIGHT).toBeLessThan(MAX_STEP_TO_HIP * REFERENCE_HIP_HEIGHT);
  });

  it('a lock also releases when the body turns past what the hip allows over the planted foot', () => {
    const lock: FootLock = { side: 'l', anchor: { position: [0.08, 0], heading: (5 * Math.PI) / 180 }, since: 0 };
    const hip: [number, number, number] = [0.09, 0.85, 0];
    const ankle: [number, number, number] = [0.08, 0.067, 0];
    expect(holdLock(lock, hip, ankle, 0.818, { body: 35 * DEG, toeOut: 5 * DEG })).toBeUndefined();
    const d = holdLock(lock, hip, ankle, 0.818, { body: 45 * DEG, toeOut: 5 * DEG });
    expect(d?.code).toBe(RECOVERY_STEP);
    expect(d?.bound).toBe(LOCK_TWIST);
    expect(d?.measured).toBeCloseTo(45, 6);
  });
});

describe('fix round 2: start turns and bends', () => {
  it('a walk starting with any turn in place from 0 to 180 degrees keeps every planted foot within the hip\'s turn', () => {
    for (let deg = 0; deg <= 180; deg += 5) {
      const a = (deg * Math.PI) / 180;
      const plan = planWalk([[0, 0], [Math.sin(a) * 1.5, Math.cos(a) * 1.5]], DEFAULT_WALK, START);
      expect(stanceTwist(plan) / DEG, `${deg}`).toBeLessThanOrEqual(HIP_TURN + 1e-6);
    }
  });

  it('every bend from 10 to 170 degrees keeps the route within 15 cm of the commanded path (ruling R17)', () => {
    for (let deg = 10; deg <= 170; deg += 5) {
      const a = (deg * Math.PI) / 180;
      const path: Vec2[] = [[0, 0], [0, 3], [Math.sin(a) * 3, 3 + Math.cos(a) * 3]];
      const route = walkRoute(path, DEFAULT_WALK.speed);
      let worst = 0;
      for (const p of route) {
        let best = Infinity;
        for (let i = 0; i + 1 < path.length; i++) {
          const s0 = path[i];
          const s1 = path[i + 1];
          const dx = s1[0] - s0[0];
          const dz = s1[1] - s0[1];
          const u = Math.max(0, Math.min(1, ((p[0] - s0[0]) * dx + (p[1] - s0[1]) * dz) / (dx * dx + dz * dz)));
          best = Math.min(best, Math.hypot(s0[0] + dx * u - p[0], s0[1] + dz * u - p[1]));
        }
        worst = Math.max(worst, best);
      }
      expect(worst, `${deg}`).toBeLessThanOrEqual(0.15);
    }
  });
});
