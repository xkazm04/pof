import { quatMultiply, type Pose, type Vec3 } from '@pof-std/engine-motion';
import { type playback } from './rollScore.ts';
import { type ActorFrame, type Input, type Start } from './liveContract.ts';
import { type Ground, type XZ } from './liveGround.ts';
import { type Character } from './liveRowan.ts';
import { skinBounds } from './liveBounds.ts';
import { orient, worldRows, type Skin } from './liveSkin.ts';
import { advanceStride, jogging, startStride, trackHeight, type Travel } from './liveStride.ts';
import { bank, clamp, ease, local, mix, pitch, plus, setLocal } from './liveLimb.ts';
import { rollFilter } from './liveFilter.ts';
import { angle, clock, duration, launch, redirect, resume, rollPhase, type Roll } from './liveRoll.ts';

function recoil(p: Pose, from: XZ, heading: number, age: number) {
  const impulse = ease(0, 5, age) * ease(23, 5, age);
  const x = from[0]*Math.cos(heading) - from[1]*Math.sin(heading);
  const z = from[0]*Math.sin(heading) + from[1]*Math.cos(heading);
  const lean = quatMultiply(bank(x*0.15*impulse), pitch(-z*0.17*impulse));
  setLocal(p, 'chest', quatMultiply(local(p,'chest'), lean));
  setLocal(p, 'neck', quatMultiply(local(p,'neck'), lean));
}

export interface Animated {
  skin: Skin;
  root: Vec3;
  collider: ActorFrame['collider'];
  state: string;
}

export function record(frame: Animated): ActorFrame {
  return { palette: worldRows(frame.skin), collider: frame.collider, state: frame.state, lod: 'lod0' };
}

export function player(c: Character, world: Ground, action: ReturnType<typeof playback>, start: Start) {
  const { rig, surface } = c;
  const t: Travel = {
    x: start.position[0], z: start.position[2],
    yaw: Math.atan2(...start.facing), speed: start.speed,
  };
  let stride = startStride(rig, world, t);
  let roll: Roll | undefined;
  let previous: Pose | undefined, last: Pose | undefined;
  let predict: ReturnType<typeof rollFilter>;
  let queue: { heading: number } | undefined;
  let dipAge = 17, turnRate = 0;
  let hit: { from: XZ; age: number } | undefined;
  const measure = skinBounds(surface);

  function tick(input: Input): Animated {
    const target = Math.hypot(...input.stick);
    const heading = target > 0.01 ? Math.atan2(...input.stick) : t.yaw;
    if (roll && roll.age === duration+roll.gather) {
      roll = undefined;
    }
    if (input.roll) {
      queue = { heading };
      if (roll) dipAge = 0;
    }
    if (queue && !roll) {
      roll = launch(rig,world,t,stride,queue.heading);
      predict = rollFilter(action,rig,world,roll,previous,last);
      queue = undefined;
      turnRate = 0;
    }
    if (input.hit) hit = { from: input.hit.from, age: 0 };
    if (roll) roll.age++;
    const age = roll ? clock(roll) : 0;
    if (roll && age <= resume) {
      Object.assign(t,roll.along(roll.age));
    } else {
      if (roll) stride = roll.live;
      // Brake before reaching the desired direction. The swing foot can
      // follow a changing goal, but an instantaneous turn changes its
      // landing position discontinuously.
      // A queued roll already has the new direction. Starting a jog
      // turn first would swing a free leg across the next take-off.
      const error = queue && turnRate === 0 ? 0 : angle(heading-t.yaw);
      const accel = 0.032;
      const speed = Math.min(0.163,Math.sqrt(2*accel*Math.abs(error)+0.25*accel*accel)-0.5*accel);
      turnRate += clamp(Math.sign(error)*speed-turnRate,-accel,accel);
      t.yaw += turnRate;
      // Shorten the stride on a tight bend. Otherwise the supporting
      // leg reaches full extension before the trailing heel can lift.
      t.speed += clamp(target*(1-0.95*Math.abs(turnRate))-t.speed,-0.18,0.18);
      t.x += Math.sin(t.yaw)*t.speed/60;
      t.z += Math.cos(t.yaw)*t.speed/60;
      advanceStride(rig, world, t, stride, error-turnRate,turnRate);
    }
    const ground = world.near(t.x, t.z, 3.6);
    const blend = ease(0,10,age)*ease(60,49,age);
    const pose = roll ? predict() : jogging(rig, ground, t, stride);
    if (roll && age > resume) {
      redirect(pose,roll.straight[age-resume-1],jogging(rig,ground,t,stride));
    }
    previous = last;
    last = { root: { rotation:pose.root.rotation, position: [...pose.root.position] }, local:pose.local.slice() };
    if (dipAge < 16) {
      // Let the impulse decay across the transition into the next gather.
      const dip = 0.2 * ease(0,6.6,++dipAge) * ease(16,6.6,dipAge);
      setLocal(pose,'chest',quatMultiply(local(pose,'chest'),pitch(dip)));
    }
    if (hit) {
      recoil(pose, hit.from, t.yaw, ++hit.age);
      if (hit.age >= 23) hit = undefined;
    }
    const matrices = orient(c.skin(pose, roll ? rollPhase(age) : 0), pose.root.rotation);
    const origin = pose.root.position;
    const cap = mix(0.062,0.008,ease(13,20,age)*ease(53,45,age));
    const over = ease(11,19,age)*ease(48,40,age);
    const support = measure(ground,origin,matrices,over>0);
    const gap = mix(support.gap,support.lip,over);
    origin[1] += clamp(gap, 0.002, cap)-gap;
    const { cx, cz, lowest, highest } = support;
    const center = plus(origin, [cx, (lowest+highest)*0.5, cz]);
    return {
      skin: { origin, matrices }, root: [t.x, trackHeight(ground,t), t.z],
      collider: { center, height: highest-lowest, radius: mix(0.27,0.38,blend) },
      state: hit ? 'hit' : roll ? 'roll.' + roll.lead : t.speed > 0.1 ? 'jog' : 'idle',
    };
  }
  return { tick };
}
