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
 * In this task the state holds the tick, the root's placement, joint tracks (curves of anatomical angles) and the
 * springs that follow some of those tracks. Gait, actions, contacts and interruptions arrive with Tasks 4 and 5.
 */
import { checkCurve, sampleCurve, type Curve } from './curves.ts';
import type { Pose, Transform } from './pose.ts';
import type { Quat, Vec3 } from './quat.ts';
import { JOINT_INDEX, JOINT_NAMES, localRotation, type AnatomicalAngles, type JointName, type RigInstance } from './rig.ts';
import { checkSpring, springStep, TICK_SECONDS, type SpringParams, type SpringState } from './spring.ts';

/** A joint's timing: a curve of its anatomical angles `[flex, abduct, twist]` in degrees, over ticks. */
export interface JointTrack {
  readonly joint: JointName;
  readonly curve: Curve;
}

/**
 * A spring that follows a joint's track (or the neutral angles when the joint has none) and replaces the track's
 * angles in the pose with its own lagging ones. `spring` is its state at the motion state's tick.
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
}

/** What the character is asked to do. Empty until Tasks 4 and 5 add intent, steering and interruptions. */
export interface MotionInput {}

/** What the world tells the character (ground, obstacles, the carried object). Empty until Tasks 4 and 5. */
export interface MotionContacts {}

export interface MotionStateInit {
  readonly root?: Transform;
  readonly tracks?: readonly JointTrack[];
  readonly springs?: readonly ({ readonly joint: JointName } & SpringParams)[];
}

const NEUTRAL: AnatomicalAngles = [0, 0, 0];

/** The joint's target angles at time `t`: its track's value, or the neutral angles. */
function targetAt(tracks: readonly JointTrack[], joint: JointName, t: number): number[] {
  const track = tracks.find((k) => k.joint === joint);
  return track ? sampleCurve(track.curve, t) : [...NEUTRAL];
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
    t: k.t,
    value: Array.from(k.value),
    kind: k.kind,
    ...(k.ease === undefined ? {} : { ease: [k.ease[0], k.ease[1]] as const }),
  }));
  return c.offset === undefined ? { keys } : { keys, offset: c.offset };
}

/** A state at tick 0: the tracks checked, each spring resting on its joint's target. Throws a `RangeError` by name. */
export function createMotionState(init: MotionStateInit): MotionState {
  const tracks = (init.tracks ?? []).map((k): JointTrack => ({ joint: k.joint, curve: plainCurve(k.curve) }));
  const seenTracks = new Set<string>();
  for (const k of tracks) {
    checkJoint(k.joint, 'a track', seenTracks);
    checkCurve(k.curve);
    if (k.curve.keys[0].value.length !== 3) throw new RangeError(`motion: the track of '${k.joint}' has ${k.curve.keys[0].value.length} values per key, not three angles [flex, abduct, twist]`);
  }
  const seenSprings = new Set<string>();
  const springs = (init.springs ?? []).map((s): JointSpring => {
    checkJoint(s.joint, 'a spring', seenSprings);
    const params = { frequency: s.frequency, damping: s.damping };
    checkSpring(params, TICK_SECONDS);
    return { joint: s.joint, params, spring: { position: targetAt(tracks, s.joint, 0), velocity: [0, 0, 0] } };
  });
  const root = init.root ?? { position: [0, 0, 0], rotation: [0, 0, 0, 1] };
  return {
    tick: 0,
    root: { position: [...root.position] as Vec3, rotation: [...root.rotation] as Quat },
    tracks,
    springs,
  };
}

/**
 * The state `ticks` whole ticks later: per tick, every spring steps toward its joint's target at the new tick. Pure;
 * the input state is not changed. `input` and `contacts` are the contract's slots and are not read yet.
 */
export function advanceMotion(state: MotionState, input: MotionInput, contacts: MotionContacts, ticks: number): MotionState {
  void input;
  void contacts;
  if (!(Number.isInteger(ticks) && ticks >= 0)) throw new RangeError(`advanceMotion: ticks ${ticks} must be a whole number of at least 0`);
  let tick = state.tick;
  let springs = state.springs;
  for (let n = 0; n < ticks; n++) {
    tick += 1;
    const t = tick;
    springs = springs.map((s) => ({ ...s, spring: springStep(s.spring, targetAt(state.tracks, s.joint, t), TICK_SECONDS, s.params) }));
  }
  return { tick, root: state.root, tracks: state.tracks, springs };
}

/**
 * The pose `alpha` (0..1) of the way from the state's tick to the next. Tracks are evaluated at `tick + alpha`. A
 * spring's angles are interpolated between its state now and the step `advanceMotion` would take next, computed here
 * and not stored, so alpha 1 equals alpha 0 one tick later. A joint with neither stands at the neutral pose (all its
 * angles 0: arms hanging), the anatomical zero, not the rest (bind) pose. Pure.
 */
export function samplePose(state: MotionState, alpha: number, rig: RigInstance): Pose {
  if (!(alpha >= 0 && alpha <= 1)) throw new RangeError(`samplePose: alpha ${alpha} lies outside 0..1`);
  const t = state.tick + alpha;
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
    local.set(localRotation(rig, name, a ? [a[0], a[1], a[2]] : NEUTRAL), i * 4);
  }
  return { root: { position: [...state.root.position] as Vec3, rotation: [...state.root.rotation] as Quat }, local };
}
