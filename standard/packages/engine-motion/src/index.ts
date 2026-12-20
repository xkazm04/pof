/**
 * `@pof-std/engine-motion`: the owned motion of the 3D trial's characters (character motion phase).
 *
 * Bodies come from engine-character and motion from our own action data, solvers and published biomechanics numbers
 * written in code with their source named; no third-party body, clip or motion capture enters (the owner's decision
 * of 2026-12-20). So far: the humanoid rig and its maths, the pose core (forward kinematics and the skinning palette),
 * timing curves, the damped spring, the skeleton of the motion contract, the solvers (two-bone IK, the look, the reach
 * check, the joint limits), balance (segment masses, the support region, the extrapolated centre of mass, the pelvis
 * adjustment), the step planner (steps.ts) and the biomechanical gait (gait.ts); the action language arrives with its
 * task (docs/superpowers/plans/2026-12-20-poof-3d-trial-character-motion.md).
 *
 * `previewNode.ts` (the capsule preview) is Node only, because it draws with engine-cook's rasteriser, and is not
 * exported here: import it as `@pof-std/engine-motion/previewNode`.
 */
export * from './quat.ts';
export * from './rig.ts';
export * from './pose.ts';
export * from './curves.ts';
export * from './spring.ts';
export * from './motion.ts';
export * from './solvers.ts';
export * from './balance.ts';
export * from './steps.ts';
export * from './gait.ts';
export * from './trajectory.ts';
