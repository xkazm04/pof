/**
 * `npm run trial:character -- preview --scenario walk|lift-blockout --out <dir>`: the first moving evidence of the
 * character motion phase (owner checkpoint 1): the capsule figure from `@pof-std/engine-motion/previewNode`, a side
 * view and a three-quarter view side by side, filmed at 30 frames a second from the 60 Hz simulation (every second
 * tick), encoded to H.264 by ffmpeg from raw frames piped to it (no frame files), plus a contact sheet of the side view
 * (every sixth frame, the first and last kept, numbered).
 *
 * - `walk`: the miller stands, walks 6 m straight at 1.25 m/s, turns 90 degrees left, walks 2 m and stops. The gait
 *   and the step planner drive him; the simulation's root follows the commanded path. Locked feet show as red dots.
 * - `lift-blockout`: from a wide stance the miller bends to a sack in front of his feet, grips it, lifts it to his
 *   chest, puts it on his right shoulder and settles: round 12's lift beats as stop keys only (a blockout, so every
 *   beat arrives and halts), solved by the two-bone IK and the balance of Task 3. No gait.
 *
 * Exit 0 written, 1 failed, 2 bad arguments.
 */
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { MILLER } from '@pof-std/engine-character';
import { drawText, encodePng, fillRect, type RawImage } from '@pof-std/engine-cook';
import {
  armAbductionFor,
  attachmentPosition,
  balancePelvis,
  blendPoses,
  clampLimits,
  DEFAULT_WALK,
  distributeLook,
  JOINT_INDEX,
  jointPosition,
  jointRotation,
  localRotation,
  quatRotate,
  rigFor,
  advanceMotion,
  createMotionState,
  sampleCurve,
  samplePose,
  solveTwoBone,
  worldJoints,
  type AnatomicalAngles,
  type Curve,
  type Diagnostic,
  type JointName,
  type Pose,
  type Quat,
  type MotionState,
  type RigInstance,
  type Vec2,
  type Vec3,
} from '@pof-std/engine-motion';
import { figureMeshes, groundTiles, renderView, sackMesh, type CapsuleView, type PreviewMark } from '@pof-std/engine-motion/previewNode';

interface Io { log(s: string): void; error(s: string): void }

/** ffmpeg as the plan names it (C:/ffmpeg/bin/ffmpeg); `POF_FFMPEG` overrides it. */
const FFMPEG = process.env.POF_FFMPEG ?? 'C:/ffmpeg/bin/ffmpeg';
const VIEW_W = 480;
const VIEW_H = 540;
/** Pixels per metre: the 1.72 m miller is about 380 px tall. */
const SCALE = 220;
const INK = [40, 38, 34, 255] as const;
const LOCK_DOT = [200, 40, 40] as const;
const TARGET_DOT = [40, 110, 200] as const;

export const SCENARIOS = ['walk', 'lift-blockout'] as const;
export type Scenario = (typeof SCENARIOS)[number];

/** One filmed tick: the pose, what else to draw, and where the camera looks. */
export interface Shot {
  readonly tick: number;
  readonly pose: Pose;
  readonly sack?: { readonly a: Vec3; readonly b: Vec3; readonly radius: number };
  readonly marks: readonly PreviewMark[];
  readonly focus: Vec3;
}

export interface ScenarioRun {
  readonly shots: readonly Shot[];
  readonly diagnostics: readonly Diagnostic[];
  readonly notes: readonly string[];
}

const rig: RigInstance = rigFor(MILLER);

// ---------------------------------------------------------------------------------------------------------------------
// walk

/** The walk scenario: 0.5 s standing, the walk command, and the body settling after the stop. Every tick is simulated; even ticks are filmed. */
export function walkScenario(): ScenarioRun {
  const path: Vec2[] = [[0, 0], [0, 6], [2, 6]];
  const abduction = armAbductionFor(rig, MILLER.waistGirth);
  const body = MILLER;
  const GO = 30;
  // Standing (a walk to where he stands: no steps), then the walk command, through the motion contract: the state
  // advances a tick at a time and every second tick is sampled.
  let state: MotionState = advanceMotion(createMotionState({}), { walk: { path: [[0, 0]], body, armAbduction: abduction } }, {}, 0);
  const shots: Shot[] = [];
  let end = Infinity;
  for (let tick = 0; tick <= end; tick++) {
    // The walk command is given on the tick it starts, and that tick is advanced like every other, so the state's tick
    // is the loop's tick throughout.
    if (tick === GO) {
      state = advanceMotion(state, { walk: { path, params: DEFAULT_WALK, body, armAbduction: abduction } }, {}, 1);
      end = state.gait!.startTick + state.gait!.plan.end + 30;
    } else if (tick > 0) state = advanceMotion(state, {}, {}, 1);
    if (state.tick !== tick) throw new Error(`walk: the state's tick ${state.tick} is not the film's tick ${tick}`);
    if (tick % 2 !== 0) continue;
    const pose = samplePose(state, 0, rig);
    const marks: PreviewMark[] = state.gait!.locks.map((l) => ({ at: [l.anchor.position[0], 0.002, l.anchor.position[1]], rgb: LOCK_DOT, radius: 4 }));
    shots.push({ tick: state.tick, pose, marks, focus: [state.root.position[0], 0.86, state.root.position[2]] });
  }
  const gait = state.gait!;
  const root = state.root;
  const p = gait.plan;
  const turning = p.steps.filter((s) => Math.abs(Math.atan2(Math.sin(s.to.heading - s.from.heading), Math.cos(s.to.heading - s.from.heading))) > (5 * Math.PI) / 180);
  const last = { l: p.start.l, r: p.start.r };
  for (const s of p.steps) last[s.side] = s.to;
  const notes = [
    `steps ${p.steps.length} (${p.steps.map((s) => s.kind[0]).join('')}), ${turning.length} of them turning the foot more than 5 degrees`,
    `cadence ${(p.timing.cadence * 60).toFixed(1)} steps/min, step ${p.timing.stepLength.toFixed(3)} m, stance ${(p.timing.stanceFraction * 100).toFixed(0)} %, arm abduction ${abduction.toFixed(1)} deg`,
    `stop: root at [${root.position[0].toFixed(3)}, ${root.position[2].toFixed(3)}], feet l [${last.l.position.map((v) => v.toFixed(3)).join(', ')}] r [${last.r.position.map((v) => v.toFixed(3)).join(', ')}]`,
  ];
  return { shots, diagnostics: gait.diagnostics, notes };
}

// ---------------------------------------------------------------------------------------------------------------------
// lift-blockout

/** Round 12's lift beats (file 25, section 5), in ticks from the action's start. */
const BEATS = { prepare: 0, descend: 25, grip: 43, takeWeight: 56, drive: 76, raise: 101, transfer: 119, settle: 135, ready: 150 } as const;
const BEAT_TICKS = Object.values(BEATS);
/** Standing before the action and settling after it (ticks). */
const PRE = 24;
const POST = 36;

/** A curve of stop keys only, one value list per beat (the blockout: every beat arrives and halts). */
const stops = (values: readonly (readonly number[])[]): Curve => ({ keys: values.map((value, i) => ({ t: BEAT_TICKS[i], value: [...value], kind: 'stop' as const })) });

/**
 * The beats as numbers (design, after round 12's example action): knee flexion, hips back (m), the trunk's forward
 * bend (pelvis and spine together), the lean to the left (degrees), the sack's centre (world, the root at the origin
 * facing +Z) and its long axis (from the bottom to the tied neck: upright on the floor, tipping onto the right shoulder
 * front to back), and how much of the sack's 16 kg the body carries.
 */
const LIFT = {
  knees: stops([[4], [60], [95], [98], [55], [18], [8], [6], [5]]),
  hipsBack: stops([[0], [0.15], [0.22], [0.23], [0.12], [0.03], [0.01], [0.01], [0.01]]),
  torso: stops([[0], [30], [53], [53], [30], [10], [4], [2], [2]]),
  leanLeft: stops([[0], [0], [0], [0], [0], [0], [8], [5], [4]]),
  sack: stops([[0, 0.3, 0.4], [0, 0.3, 0.4], [0, 0.3, 0.4], [0, 0.3, 0.4], [0, 0.6, 0.31], [-0.03, 1.1, 0.25], [-0.22, 1.5, -0.02], [-0.22, 1.48, -0.03], [-0.22, 1.48, -0.03]]),
  sackAxis: stops([[0, 1, 0], [0, 1, 0], [0, 1, 0], [0, 1, 0], [0, 1, 0.15], [0, 0.8, 0.6], [0, 0.25, 1], [0, 0.22, 1], [0, 0.22, 1]]),
  carried: stops([[0], [0], [0], [0], [1], [1], [1], [1], [1]]),
} as const;
/** The sack: 16 kg, drawn as a capsule 0.58 m long end to end, of radius 0.14 m (design). */
const SACK_KG = 16;
const SACK_HALF = 0.15;
const SACK_RADIUS = 0.14;
/** The feet: a wide, staggered stance, ankle centres 0.36 m apart (round 12's stanceWidth), the left foot 5 cm ahead. */
const FEET = { l: [0.18, 0.05], r: [-0.18, 0] } as const;

const DEG = Math.PI / 180;
const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const scale3 = (v: Vec3, k: number): Vec3 => [v[0] * k, v[1] * k, v[2] * k];
const len = (v: Vec3): number => Math.hypot(v[0], v[1], v[2]);
const lerp3 = (a: Vec3, b: Vec3, t: number): Vec3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const smooth = (u: number): number => {
  const x = Math.min(1, Math.max(0, u));
  return x * x * (3 - 2 * x);
};

function setAngles(pose: Pose, joint: JointName, a: AnatomicalAngles): void {
  const l = rig.rig.joints[JOINT_INDEX[joint]].limits;
  const c: AnatomicalAngles = [Math.min(l.flex[1], Math.max(l.flex[0], a[0])), Math.min(l.abduct[1], Math.max(l.abduct[0], a[1])), Math.min(l.twist[1], Math.max(l.twist[0], a[2]))];
  pose.local.set(localRotation(rig, joint, c), JOINT_INDEX[joint] * 4);
}

/** A pose with every joint at its anatomical neutral, the arms hanging a little abducted, the root at the origin. */
function neutralPose(): Pose {
  const pose: Pose = { root: { position: [0, 0, 0], rotation: [0, 0, 0, 1] }, local: new Float32Array(rig.rig.joints.length * 4) };
  pose.local.set([0, 0, 0, 1], 0);
  for (let i = 1; i < rig.rig.joints.length; i++) pose.local.set(localRotation(rig, rig.rig.joints[i].name, [0, 0, 0]), i * 4);
  const abduction = armAbductionFor(rig, MILLER.waistGirth);
  for (const s of ['l', 'r'] as const) {
    setAngles(pose, `upperarm.${s}`, [0, abduction, 0]);
    setAngles(pose, `forearm.${s}`, [12, 0, 0]);
  }
  return pose;
}

/** The sack's frame at time t: its centre and its long axis (bottom to neck, unit). */
function sackAt(t: number): { centre: Vec3; axis: Vec3 } {
  const c = sampleCurve(LIFT.sack, t) as Vec3;
  const a = sampleCurve(LIFT.sackAxis, t) as Vec3;
  return { centre: c, axis: scale3(a, 1 / len(a)) };
}

/**
 * The grips on the sack: the right hand at the tied neck (the axis's top end); the left on the sack's left side while
 * it stands, moving under its front as it rises, to push it up onto the shoulder from beneath.
 */
function gripsAt(t: number): { r: Vec3; l: Vec3 } {
  const s = sackAt(t);
  const under = smooth((t - BEATS.drive) / (BEATS.transfer - BEATS.drive));
  const side = lerp3([1, 0, 0], [0.35, -0.94, 0], under);
  return {
    r: add(s.centre, scale3(s.axis, SACK_HALF + SACK_RADIUS * 0.8)),
    l: add(add(s.centre, scale3(s.axis, 0.04 + 0.1 * under)), scale3(side, (SACK_RADIUS * 0.95) / len(side))),
  };
}

/** The leg's span from hip joint to ankle with the knee flexed k degrees. */
function legSpan(k: number): number {
  const at = (j: JointName): Vec3 => {
    const o = JOINT_INDEX[j] * 12;
    return [rig.restWorld[o + 9], rig.restWorld[o + 10], rig.restWorld[o + 11]];
  };
  const a = len(sub(at('shin.l'), at('thigh.l')));
  const b = len(sub(at('foot.l'), at('shin.l')));
  return Math.sqrt(a * a + b * b + 2 * a * b * Math.cos(k * DEG));
}

/**
 * The lift at time t (ticks from its start): the trunk and pelvis from the beats, the legs solved to the locked feet,
 * the balance for the load the body carries, then the hands to their grips and the gaze.
 */
function liftPose(t: number, hang: { l: Vec3; r: Vec3 }, diagnostics: Diagnostic[]): { pose: Pose; sack: Shot['sack']; marks: PreviewMark[] } {
  let pose = neutralPose();
  const knees = sampleCurve(LIFT.knees, t)[0];
  const back = sampleCurve(LIFT.hipsBack, t)[0];
  const torso = sampleCurve(LIFT.torso, t)[0];
  const lean = sampleCurve(LIFT.leanLeft, t)[0];
  // The trunk's bend: 55 % at the hips (the pelvis tilts), the rest along the spine.
  setAngles(pose, 'pelvis', [torso * 0.55, 0, 0]);
  setAngles(pose, 'spine1', [torso * 0.15, lean * 0.4, 0]);
  setAngles(pose, 'spine2', [torso * 0.15, lean * 0.35, 0]);
  setAngles(pose, 'chest', [torso * 0.15, lean * 0.25, 0]);
  // The pelvis over the feet: back by `back`, as high as a knee flexed `knees` reaches the ankles.
  const ankleY = rig.restWorld[JOINT_INDEX['foot.l'] * 12 + 10];
  const hipDrop = rig.measurements.pelvisHeight - rig.measurements.legLength;
  const hx = rig.measurements.hipWidth / 2;
  const reachY = (side: 'l' | 'r'): number => {
    const f = FEET[side];
    const dx = (side === 'l' ? hx : -hx) - f[0];
    const dz = -back - f[1];
    const span = legSpan(knees);
    return ankleY + Math.sqrt(Math.max(0, span * span - dx * dx - dz * dz));
  };
  const hipY = Math.min(reachY('l'), reachY('r'));
  pose.root.position = [0, hipY + hipDrop - rig.measurements.pelvisHeight, -back];
  const solveLegs = (p: Pose): Pose => {
    let q = p;
    for (const side of ['l', 'r'] as const) {
      const f = FEET[side];
      const ankle: Vec3 = [f[0], ankleY, f[1]];
      const w = worldJoints(q, rig);
      // The knee's pole: ahead of the knee, in the pelvis's frame turned level (forward, a little outward).
      const pelvisQ = jointRotation(w, 'pelvis');
      const fwd = quatRotate(pelvisQ, [side === 'l' ? 0.15 : -0.15, 0, 1]);
      const pole = add(lerp3(jointPosition(w, `thigh.${side}`), ankle, 0.5), [fwd[0], 0, fwd[2]]);
      const s = solveTwoBone(q, rig, `leg.${side}`, ankle, pole);
      if (s.diagnostic) diagnostics.push({ ...s.diagnostic, tick: Math.round(t) });
      q = s.pose;
      // The foot flat on the ground, facing forward.
      const w2 = worldJoints(q, rig);
      const shin = jointRotation(w2, `shin.${side}`);
      const local = quatMul(quatConj(shin), [0, 0, 0, 1]);
      q.local.set(local, JOINT_INDEX[`foot.${side}`] * 4);
    }
    return q;
  };
  pose = solveLegs(pose);
  // Balance: the load the body carries, at the grip until the transfer, then at the shoulder (blended over the transfer).
  const carried = sampleCurve(LIFT.carried, t)[0] * SACK_KG;
  if (carried > 0.01) {
    const atGrip = balancePelvis(pose, rig, { massKg: carried, socket: 'grip.r' });
    const onShoulder = balancePelvis(pose, rig, { massKg: carried, socket: 'shoulder.r' });
    pose = blendPoses(atGrip, onShoulder, smooth((t - BEATS.raise) / (BEATS.settle - BEATS.raise)));
  } else pose = balancePelvis(pose, rig);
  // The hands: from hanging to above the grips (descend), onto the grips (grip), with the sack after; the left lets go
  // after the transfer and swings back to the side.
  const grips = gripsAt(t);
  const w = worldJoints(pose, rig);
  const marks: PreviewMark[] = [];
  for (const side of ['l', 'r'] as const) {
    const grip = grips[side];
    let target: Vec3;
    const above = add(grip, [0, 0.12, -0.04]);
    if (t <= BEATS.descend) target = lerp3(hang[side], above, smooth(t / BEATS.descend));
    else if (t <= BEATS.grip) target = lerp3(above, grip, smooth((t - BEATS.descend) / (BEATS.grip - BEATS.descend)));
    else target = grip;
    if (side === 'l' && t > 132) {
      const here = jointPosition(w, 'chest');
      const rest = add([here[0], 0, here[2]], [0.3, 0.82, 0.02]);
      target = lerp3(grip, rest, smooth((t - 132) / 18));
    }
    // The wrist sits a hand's palm up the forearm from the grip.
    const shoulder = jointPosition(w, `upperarm.${side}`);
    const wrist = add(target, scale3(sub(shoulder, target), 0.085 / Math.max(1e-6, len(sub(shoulder, target)))));
    const chestQ = jointRotation(w, 'chest');
    const pole = add(shoulder, quatRotate(chestQ, [side === 'l' ? 0.5 : -0.5, -0.4, -0.6]));
    const s = solveTwoBone(pose, rig, `arm.${side}`, wrist, pole);
    if (s.diagnostic && t >= BEATS.grip) diagnostics.push({ ...s.diagnostic, tick: Math.round(t) });
    pose = s.pose;
    if (t >= BEATS.grip - 4 && !(side === 'l' && t > 140)) marks.push({ at: grip, rgb: TARGET_DOT, radius: 3 });
  }
  // The gaze: on the sack until it is in the hands, then ahead; after the settle a glance to the left.
  const s = sackAt(t);
  const ahead: Vec3 = [0.4 * smooth((t - BEATS.settle) / 15), 1.5, 3];
  const look = lerp3(s.centre, ahead, smooth((t - BEATS.takeWeight) / (BEATS.raise - BEATS.takeWeight)));
  // The head tips away from the sack as it comes onto the shoulder (kept by the look, which keeps the lean).
  const tip = 10 * smooth((t - BEATS.raise) / (BEATS.transfer - BEATS.raise));
  setAngles(pose, 'neck', [0, tip * 0.6, 0]);
  setAngles(pose, 'head', [0, tip * 0.4, 0]);
  pose = distributeLook(pose, rig, look, { eyes: 1, head: 1, neck: 1, chest: 0.3 });
  for (const side of ['l', 'r'] as const) marks.push({ at: [FEET[side][0], 0.002, FEET[side][1]], rgb: LOCK_DOT, radius: 4 });
  return { pose, sack: { a: add(s.centre, scale3(s.axis, -SACK_HALF)), b: add(s.centre, scale3(s.axis, SACK_HALF)), radius: SACK_RADIUS }, marks };
}

function quatMul(a: Quat, b: Quat): Quat {
  return [
    a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
    a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
    a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
    a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
  ];
}
const quatConj = (q: Quat): Quat => [-q[0], -q[1], -q[2], q[3]];

/** The lift scenario: standing, the lift's 150 ticks, settling; even ticks are filmed. */
export function liftScenario(): ScenarioRun {
  const diagnostics: Diagnostic[] = [];
  const standing = neutralPose();
  const w0 = worldJoints(standing, rig);
  const hang = { l: attachmentPosition(w0, rig.sockets['grip.l']), r: attachmentPosition(w0, rig.sockets['grip.r']) };
  const shots: Shot[] = [];
  for (let tick = 0; tick <= PRE + BEATS.ready + POST; tick += 2) {
    const t = Math.min(BEATS.ready, Math.max(0, tick - PRE));
    const { pose, sack, marks } = liftPose(t, hang, diagnostics);
    shots.push({ tick, pose, sack, marks, focus: [0, 0.86, 0.1] });
  }
  const codes = new Map<string, number>();
  for (const d of diagnostics) codes.set(d.code, (codes.get(d.code) ?? 0) + 1);
  // The joints the blockout bends past their limits (the feet are set flat without a clamp), worst excess per joint.
  const worst = new Map<string, number>();
  for (const shot of shots) for (const v of clampLimits(shot.pose, rig).violations) worst.set(v.joint, Math.max(worst.get(v.joint) ?? 0, v.excess));
  const over = [...worst].filter(([, e]) => e > 0.5).map(([j, e]) => `${j} ${e.toFixed(1)} deg`);
  return {
    shots,
    diagnostics,
    notes: [`diagnostics: ${[...codes].map(([c, n]) => `${c} x${n}`).join(', ') || 'none'}`, `joints past their limits (worst): ${over.join(', ') || 'none'}`],
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// Film

/** The two views of a shot: the side (camera on the figure's left at the start, level) and three-quarter (front left, looking down 18 degrees). */
function views(focus: Vec3): [CapsuleView, CapsuleView] {
  return [
    { azimuthDegrees: 90, centre: focus, width: VIEW_W, height: VIEW_H, scale: SCALE },
    { azimuthDegrees: 35, elevationDegrees: 18, centre: focus, width: VIEW_W, height: VIEW_H, scale: SCALE },
  ];
}

function drawShot(shot: Shot, scenario: Scenario, frame: number): { full: RawImage; side: RawImage } {
  const meshes = [...groundTiles([shot.focus[0], 0, shot.focus[2]], 3, 0.5), ...figureMeshes(shot.pose, rig)];
  if (shot.sack) meshes.push(sackMesh(shot.sack.a, shot.sack.b, shot.sack.radius));
  const [sideView, quarterView] = views(shot.focus);
  const side = renderView(meshes, sideView, shot.marks);
  const quarter = renderView(meshes, quarterView, shot.marks);
  const W = VIEW_W * 2;
  const full: RawImage = { width: W, height: VIEW_H, rgba: new Uint8Array(W * VIEW_H * 4) };
  for (let y = 0; y < VIEW_H; y++) {
    full.rgba.set(side.rgba.subarray(y * VIEW_W * 4, (y + 1) * VIEW_W * 4), y * W * 4);
    full.rgba.set(quarter.rgba.subarray(y * VIEW_W * 4, (y + 1) * VIEW_W * 4), (y * W + VIEW_W) * 4);
  }
  fillRect(full, VIEW_W, 0, 1, VIEW_H, INK);
  drawText(full, `${scenario.toUpperCase()}  SIDE`, 10, 10, 2, INK);
  drawText(full, '3/4 FROM FRONT LEFT', VIEW_W + 10, 10, 2, INK);
  drawText(full, `FRAME ${frame}  T ${(shot.tick / 60).toFixed(2)} S`, 10, VIEW_H - 24, 2, INK);
  drawText(full, 'RED - LOCKED FOOT', VIEW_W + 10, VIEW_H - 24, 2, [200, 40, 40, 255]);
  return { full, side };
}

/** Half size by 2 x 2 averaging. */
function half(img: RawImage): RawImage {
  const w = img.width >> 1;
  const h = img.height >> 1;
  const out = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      for (let c = 0; c < 4; c++) {
        const at = (yy: number, xx: number): number => img.rgba[(yy * img.width + xx) * 4 + c];
        out[(y * w + x) * 4 + c] = (at(2 * y, 2 * x) + at(2 * y, 2 * x + 1) + at(2 * y + 1, 2 * x) + at(2 * y + 1, 2 * x + 1) + 2) >> 2;
      }
    }
  }
  return { width: w, height: h, rgba: out };
}

/** The contact sheet: every sixth frame's side view at half size, the first and last kept, each numbered; 8 columns. */
export function contactSheet(sides: readonly RawImage[]): RawImage {
  const picks = sides.map((_, i) => i).filter((i) => i % 6 === 0 || i === sides.length - 1);
  const cells = picks.map((i) => ({ i, img: half(sides[i]) }));
  const cw = cells[0].img.width;
  const ch = cells[0].img.height;
  const cols = 8;
  const rows = Math.ceil(cells.length / cols);
  const sheet: RawImage = { width: cols * cw, height: rows * ch, rgba: new Uint8Array(cols * cw * rows * ch * 4).fill(255) };
  cells.forEach(({ i, img }, k) => {
    const ox = (k % cols) * cw;
    const oy = Math.floor(k / cols) * ch;
    for (let y = 0; y < ch; y++) sheet.rgba.set(img.rgba.subarray(y * cw * 4, (y + 1) * cw * 4), ((oy + y) * sheet.width + ox) * 4);
    fillRect(sheet, ox, oy, cw, 1, INK);
    fillRect(sheet, ox, oy, 1, ch, INK);
    drawText(sheet, `${i}`, ox + 6, oy + 6, 2, INK);
  });
  return sheet;
}

/** Pipes raw RGBA frames into ffmpeg (H.264, yuv420p, crf 18, 30 fps). Resolves when ffmpeg exits 0. */
async function encode(frames: AsyncIterable<RawImage> | Iterable<RawImage>, width: number, height: number, out: string): Promise<void> {
  const ff = spawn(FFMPEG, ['-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${width}x${height}`, '-r', '30', '-i', '-', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '18', '-preset', 'medium', '-movflags', '+faststart', out], { stdio: ['pipe', 'ignore', 'pipe'] });
  let err = '';
  ff.stderr.on('data', (d: Buffer) => (err += d.toString()));
  const done = new Promise<void>((resolve, reject) => {
    ff.on('error', reject);
    ff.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg exited ${code}: ${err.trim()}`))));
  });
  for await (const f of frames) {
    if (!ff.stdin.write(Buffer.from(f.rgba.buffer, f.rgba.byteOffset, f.rgba.byteLength))) await new Promise<void>((r) => ff.stdin.once('drain', () => r()));
  }
  ff.stdin.end();
  await done;
}

const USAGE = 'usage: trial:character -- preview --scenario walk|lift-blockout --out <dir>';

export function parsePreviewArgs(argv: readonly string[]): { ok: true; scenario: Scenario; out: string } | { ok: false; error: string } {
  let scenario: string | undefined;
  let out: string | undefined;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--scenario') scenario = argv[++i];
    else if (a === '--out') out = argv[++i];
    else return { ok: false, error: `unknown argument ${a}\n${USAGE}` };
  }
  if (!scenario || !(SCENARIOS as readonly string[]).includes(scenario)) return { ok: false, error: `--scenario expects ${SCENARIOS.join('|')}\n${USAGE}` };
  if (!out) return { ok: false, error: `--out <dir> is required\n${USAGE}` };
  return { ok: true, scenario: scenario as Scenario, out };
}

/** The `preview` command: simulates the scenario, films it to `<out>/<scenario>.mp4` and writes `<out>/<scenario>-sheet.png`. */
export async function run(argv: string[], io: Io): Promise<number> {
  const args = parsePreviewArgs(argv);
  if (!args.ok) {
    io.error(args.error);
    return 2;
  }
  const started = Date.now();
  const result = args.scenario === 'walk' ? walkScenario() : liftScenario();
  if (!existsSync(args.out)) mkdirSync(args.out, { recursive: true });
  const sides: RawImage[] = [];
  const mp4 = join(args.out, `${args.scenario}.mp4`);
  function* frames(): Generator<RawImage> {
    for (let i = 0; i < result.shots.length; i++) {
      const { full, side } = drawShot(result.shots[i], args.ok ? args.scenario : 'walk', i);
      sides.push(side);
      yield full;
    }
  }
  await encode(frames(), VIEW_W * 2, VIEW_H, mp4);
  const sheet = join(args.out, `${args.scenario}-sheet.png`);
  writeFileSync(sheet, await encodePng(contactSheet(sides)));
  for (const n of result.notes) io.log(`${args.scenario}: ${n}`);
  for (const d of result.diagnostics.slice(0, Number(process.env.POF_PREVIEW_DIAGNOSTICS ?? 12))) io.log(`${args.scenario}: ${d.code} at tick ${d.tick ?? '?'}: ${d.detail}`);
  if (result.diagnostics.length > 12) io.log(`${args.scenario}: ... ${result.diagnostics.length - 12} more diagnostics`);
  io.log(`${args.scenario}: ${result.shots.length} frames (${(result.shots.length / 30).toFixed(1)} s) -> ${mp4}, ${sheet} (${((Date.now() - started) / 1000).toFixed(1)} s)`);
  return 0;
}
