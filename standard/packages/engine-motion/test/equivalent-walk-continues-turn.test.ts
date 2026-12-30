import { describe, expect, it } from 'vitest';
import { MILLER } from '@pof-std/engine-character';
import { advanceMotion, createMotionState, quatRotate, rigFor, samplePose, type WalkCommand } from '@pof-std/engine-motion';

describe('repeating a walk command', () => {
  it('continues the same turn when the body measurements arrive in a different property order', () => {
    const walk: WalkCommand = { path: [[0, 0], [3, 0]], body: MILLER };
    const rig = rigFor(MILLER);
    const turning = advanceMotion(createMotionState({}), { walk }, {}, 20);
    const { footLength, ...otherMeasurements } = MILLER;
    const reorderedBody = { footLength, ...otherMeasurements };

    const continued = advanceMotion(turning, {}, {}, 15);
    const repeated = advanceMotion(turning, { walk: { ...walk, body: reorderedBody } }, {}, 15);

    const expected = quatRotate(samplePose(continued, 0, rig).root.rotation, [0, 0, 1]);
    const actual = quatRotate(samplePose(repeated, 0, rig).root.rotation, [0, 0, 1]);
    expect(Math.hypot(actual[0] - expected[0], actual[2] - expected[2])).toBeLessThan(1e-6);
  });
});
