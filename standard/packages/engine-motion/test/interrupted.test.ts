/** A character that is shoved, moved or told something new: what the motion state must keep when a walk is interrupted. */
import { describe, expect, it } from 'vitest';
import { advanceMotion, createMotionState, RECOVERY_STEP, rigFor, samplePose, type MotionInput, type MotionState, type RigMeasurements, type Vec2 } from '../src/index.ts';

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
