/**
 * The motion contract of spec section 6.8, as a skeleton the later tasks fill:
 *
 *   advanceMotion(state, input, contacts, ticks) -> MotionState   serialisable, replayable
 *   samplePose(state, alpha, rig) -> Pose                         local joint transforms
 *
 * (`inspectPose` arrives with Task 12.) The simulation advances whole ticks; `samplePose` draws the pose `alpha` of
 * the way from the state's tick to the next and is pure: sampling never advances a spring, a curve or anything else,
 * so a pose can be inspected as often as wanted (round 12, section 4). `MotionState` is plain data (numbers, strings
 * and arrays) so it survives `structuredClone` and JSON byte for byte; it gains fields only when a task uses them.
 *
 * The state holds the tick, the root's placement, joint tracks (curves of anatomical angles), the springs that follow
 * some of those tracks and, while the character walks, the gait (gait.ts: the walk plan, the foot locks and their
 * diagnostics). The simulation owns the root: a walk command moves it along the commanded path (and the world may push
 * it); the gait reads it and never moves it. Actions, contacts and interruptions arrive with Task 5.
 */
import type { Vec2 } from './balance.ts';
import { checkCurve, sampleCurve, type Curve } from './curves.ts';
import { sampleGait, startGait, stepGait, type GaitState, type WalkCommand } from './gait.ts';
import type { Pose, Transform } from './pose.ts';
import type { Quat, Vec3 } from './quat.ts';
import {
  anatomicalRotation,
  HUMANOID_RIG,
  insideSwingLimits,
  isSwingLimited,
  JOINT_INDEX,
  JOINT_NAMES,
  localRotation,
  REST_ANGLES,
  swingCone,
  swingLimit,
  swingTwistAngles,
  type AnatomicalAngles,
  type JointName,
  type RigInstance,
} from './rig.ts';
import { checkSpring, springStep, TICK_SECONDS, type SpringParams, type SpringState } from './spring.ts';

/**
 * A joint's timing: a curve of its anatomical angles `[flex, abduct, twist]` in degrees, over ticks. The angles are
 * absolute (from the neutral pose, as `localRotation` takes them), and every key lies inside the joint's limits.
 */
export interface JointTrack {
  readonly joint: JointName;
  readonly curve: Curve;
}

/**
 * A spring that follows a joint's track (or the joint's rest angles when it has none) and replaces the track's angles
 * in the pose with its own lagging ones. `spring` is its state at the motion state's tick. A spring stays off the
 * joints whose angle order is singular inside their limits (root, pelvis, upperarm, thigh: see `anatomicalRotation`),
 * where interpolating angles crosses an ambiguous split.
 */
export interface JointSpring {
  readonly joint: JointName;
  readonly params: SpringParams;
  readonly spring: SpringState;
}

export interface MotionState {
  /** Whole ticks since the state began (60 per second). */
  readonly tick: number;
  /** Where the character's object space stands in the world (the actor's row transform). */
  readonly root: Transform;
  readonly tracks: readonly JointTrack[];
  readonly springs: readonly JointSpring[];
  /** The walk, while there is one (omitted before the first walk command). */
  readonly gait?: GaitState;
}

/** What the character is asked to do. Task 5 adds intent and interruptions. */
export interface MotionInput {
  /** Walk this path (from where the root stands; the path's first point is replaced by it), replacing any walk. */
  readonly walk?: WalkCommand;
  /**
   * A displacement of the root on the ground (metres) by the world, applied on the first tick advanced: a shove. The
   * gait keeps its planted feet while the legs can, and otherwise steps to recover; before the first walk there is no
   * gait, and the body moves as it stands.
   */
  readonly push?: Vec2;
}

/** What the world tells the character (ground, obstacles, the carried object). Empty until Tasks 4 and 5. */
export interface MotionContacts {}

export interface MotionStateInit {
  readonly root?: Transform;
  readonly tracks?: readonly JointTrack[];
  readonly springs?: readonly ({ readonly joint: JointName } & SpringParams)[];
}

/** A joint's angles when nothing drives it: its rest (bind) angles, the A-pose, so an untracked arm clears the torso. */
const restAngles = (joint: JointName): AnatomicalAngles => REST_ANGLES[joint] ?? [0, 0, 0];

/** The joint's target angles at time `t`: its track's value, or its rest angles. */
function targetAt(tracks: readonly JointTrack[], joint: JointName, t: number): number[] {
  const track = tracks.find((k) => k.joint === joint);
  return track ? sampleCurve(track.curve, t) : [...restAngles(joint)];
}

const CHANNELS = ['flex', 'abduct', 'twist'] as const;

/**
 * Refuses a key outside the joint's limits. Inside the limits an angle triple names its rotation once: every range but
 * the root's (which tracks may not drive) is narrower than a full turn, so `a` and `a + 360` cannot both pass, and the
 * dual triple (180 - flex, abduct + 180, twist + 180) falls outside. Without it, keys naming the same rotation by two
 * triples (twist 20 and twist 380) would interpolate through a full spin: the hemisphere flip of review focus 1.
 */
function checkLimits(track: JointTrack): void {
  const limits = HUMANOID_RIG.joints[JOINT_INDEX[track.joint]].limits;
  track.curve.keys.forEach((k, i) => {
    CHANNELS.forEach((ch, c) => {
      const [lo, hi] = limits[ch];
      const v = k.value[c];
      if (v < lo || v > hi) throw new RangeError(`motion: the track of '${track.joint}' has ${ch} ${v} at key ${i} (t ${k.t}), outside the joint's limits ${lo}..${hi}`);
    });
    // The pelvis, upper arms and thighs are limited in swing-twist form (rig.ts): the key's rotation must also lie in
    // the swing cone and twist range, so a key the solvers' clamp would call outside is refused here too.
    if (isSwingLimited(track.joint)) {
      const q = anatomicalRotation(track.joint, [k.value[0], k.value[1], k.value[2]]);
      if (!insideSwingLimits(track.joint, q, limits)) {
        const s = swingTwistAngles(track.joint, q);
        throw new RangeError(`motion: the track of '${track.joint}' at key ${i} (t ${k.t}) swings ${s.swing.toFixed(1)} toward azimuth ${s.azimuth.toFixed(1)} with twist ${s.twist.toFixed(1)}, outside the joint's swing cone ${swingLimit(swingCone(limits, track.joint), s.azimuth).toFixed(1)} or twist range ${limits.twist[0]}..${limits.twist[1]}`);
      }
    }
  });
}

/** +0 for -0, so a value survives JSON (which writes -0 as 0) and stays deep-equal after a reload. */
const plus0 = (v: number): number => v + 0;

/** Throws a `RangeError` unless the root has a finite position and a finite unit rotation (within 1e-6). */
function checkRoot(root: Transform): void {
  if (root.position.length !== 3 || !root.position.every(Number.isFinite)) throw new RangeError(`motion: the root's position [${root.position.join(', ')}] must be three finite numbers`);
  const q = root.rotation;
  const len = Math.hypot(q[0], q[1], q[2], q[3]);
  if (q.length !== 4 || !q.every(Number.isFinite) || !(Math.abs(len - 1) <= 1e-6)) {
    throw new RangeError(`motion: the root's rotation [${q.join(', ')}] must be a finite unit quaternion (length ${len}, tolerance 1e-6)`);
  }
}

function checkJoint(joint: JointName, what: string, seen: Set<string>): void {
  if (!Object.hasOwn(JOINT_INDEX, joint)) throw new RangeError(`motion: ${what} names the joint '${joint}', which the rig does not have`);
  if (joint === 'root') throw new RangeError(`motion: ${what} names 'root'; the root's placement is the state's root, not a joint angle`);
  if (seen.has(joint)) throw new RangeError(`motion: ${what} names '${joint}' twice`);
  seen.add(joint);
}

/**
 * A copy of a curve as plain data (arrays and numbers, an omitted key left out), so the state survives JSON and
 * `structuredClone` byte for byte whatever array type or extra keys the caller's curve had.
 */
function plainCurve(c: Curve): Curve {
  const keys = c.keys.map((k) => ({
    t: plus0(k.t),
    value: Array.from(k.value, plus0),
    kind: k.kind,
    ...(k.ease === undefined ? {} : { ease: [plus0(k.ease[0]), plus0(k.ease[1])] as const }),
  }));
  return c.offset === undefined ? { keys } : { keys, offset: plus0(c.offset) };
}

/**
 * A state at tick 0: the root and tracks checked (a finite position, a unit rotation, every key inside its joint's
 * limits), -0 turned into 0, each spring resting on its joint's target. Throws a `RangeError` by name.
 */
export function createMotionState(init: MotionStateInit): MotionState {
  const tracks = (init.tracks ?? []).map((k): JointTrack => ({ joint: k.joint, curve: plainCurve(k.curve) }));
  const seenTracks = new Set<string>();
  for (const k of tracks) {
    checkJoint(k.joint, 'a track', seenTracks);
    checkCurve(k.curve);
    if (k.curve.keys[0].value.length !== 3) throw new RangeError(`motion: the track of '${k.joint}' has ${k.curve.keys[0].value.length} values per key, not three angles [flex, abduct, twist]`);
    checkLimits(k);
  }
  const seenSprings = new Set<string>();
  const springs = (init.springs ?? []).map((s): JointSpring => {
    checkJoint(s.joint, 'a spring', seenSprings);
    const params = { frequency: s.frequency, damping: s.damping };
    checkSpring(params, TICK_SECONDS);
    return { joint: s.joint, params, spring: { position: targetAt(tracks, s.joint, 0), velocity: [0, 0, 0] } };
  });
  const root = init.root ?? { position: [0, 0, 0], rotation: [0, 0, 0, 1] };
  checkRoot(root);
  return {
    tick: 0,
    root: { position: Array.from(root.position, plus0) as Vec3, rotation: Array.from(root.rotation, plus0) as Quat },
    tracks,
    springs,
  };
}

/**
 * The state `ticks` whole ticks later. A walk command in `input` starts (or replaces) the walk at the state's tick.
 * Per tick: every spring steps toward its joint's target at the new tick, and the gait moves the root along its plan
 * (with `input.push` added on the first tick) and checks its foot locks (`stepGait`). Pure; the input state is not
 * changed. `contacts` is the contract's slot and is not read yet.
 */
export function advanceMotion(state: MotionState, input: MotionInput, contacts: MotionContacts, ticks: number): MotionState {
  void contacts;
  if (!(Number.isInteger(ticks) && ticks >= 0)) throw new RangeError(`advanceMotion: ticks ${ticks} must be a whole number of at least 0`);
  if (input.push !== undefined && !(input.push.length === 2 && input.push.every(Number.isFinite))) throw new RangeError('advanceMotion: push must be two finite numbers [x, z]');
  let tick = state.tick;
  let springs = state.springs;
  let root = state.root;
  let gait = input.walk ? startGait(state.gait, state.root, state.tick, input.walk) : state.gait;
  for (let n = 0; n < ticks; n++) {
    tick += 1;
    const t = tick;
    springs = springs.map((s) => ({ ...s, spring: springStep(s.spring, targetAt(state.tracks, s.joint, t), TICK_SECONDS, s.params) }));
    if (gait) {
      const next = stepGait(gait, tick, n === 0 ? input.push : undefined);
      gait = next.gait;
      // The gait walks on the ground plane; the height the character stands at is the root's own.
      root = { ...next.root, position: [next.root.position[0], state.root.position[1], next.root.position[2]] };
    } else if (n === 0 && input.push) {
      // No walk yet, so no planted feet to keep: the shove moves the body whole.
      const [x, y, z] = root.position;
      root = { ...root, position: [x + input.push[0], y, z + input.push[1]] };
    }
  }
  return { tick, root, tracks: state.tracks, springs, ...(gait ? { gait } : {}) };
}

/**
 * The pose `alpha` (0..1) of the way from the state's tick to the next. Tracks are evaluated at `tick + alpha`. A
 * spring's angles are interpolated between its state now and the step `advanceMotion` would take next, computed here
 * and not stored, so alpha 1 equals alpha 0 one tick later. A joint with neither stands at its rest angles
 * (`REST_ANGLES`, the A-pose; 0 for most joints), so an empty state samples to `restPose`. While there is a gait,
 * the walking body (`sampleGait`) is the pose and its placement, and tracks and springs replace their own joints on
 * it. Pure.
 */
export function samplePose(state: MotionState, alpha: number, rig: RigInstance): Pose {
  if (!(alpha >= 0 && alpha <= 1)) throw new RangeError(`samplePose: alpha ${alpha} lies outside 0..1`);
  const t = state.tick + alpha;
  const base = state.gait ? sampleGait(state.gait, t, rig) : undefined;
  const angles = new Map<JointName, number[]>();
  for (const k of state.tracks) angles.set(k.joint, sampleCurve(k.curve, t));
  for (const s of state.springs) {
    const next = springStep(s.spring, targetAt(state.tracks, s.joint, state.tick + 1), TICK_SECONDS, s.params);
    const now = s.spring.position;
    angles.set(s.joint, now.map((v, d) => v + (next.position[d] - v) * alpha));
  }
  const local = new Float32Array(JOINT_NAMES.length * 4);
  local.set([0, 0, 0, 1], 0);
  for (let i = 1; i < JOINT_NAMES.length; i++) {
    const name = JOINT_NAMES[i];
    const a = angles.get(name);
    if (a) local.set(localRotation(rig, name, [a[0], a[1], a[2]]), i * 4);
    else if (base) local.set(base.local.subarray(i * 4, i * 4 + 4), i * 4);
    else local.set(localRotation(rig, name, restAngles(name)), i * 4);
  }
  if (base) {
    const p = base.root.position;
    return { root: { ...base.root, position: [p[0], p[1] + state.root.position[1], p[2]] }, local };
  }
  return { root: { position: [...state.root.position] as Vec3, rotation: [...state.root.rotation] as Quat }, local };
}
