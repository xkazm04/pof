/**
 * `@pof-std/engine-motion`: the owned motion of the 3D trial's characters (character motion phase).
 *
 * Bodies come from engine-character and motion from our own action data, solvers and published biomechanics numbers
 * written in code with their source named; no third-party body, clip or motion capture enters (the owner's decision
 * of 2026-12-20). This package starts with the humanoid rig and its maths; the pose core, solvers, gait, action
 * language and the motion contract arrive with their tasks (docs/superpowers/plans/2026-12-20-poof-3d-trial-character-motion.md).
 */
export * from './quat.ts';
export * from './rig.ts';
