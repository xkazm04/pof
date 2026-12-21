import {
  blendPoses, centreOfMass, JOINT_INDEX, JOINT_NAMES, quatFromTo, quatMultiply, type JointName,
  type Pose, type RigInstance, type Vec3,
} from '@pof-std/engine-motion';
import { course, playback, type Side } from './rollScore.ts';
import { type ActorFrame, type Input, type Start } from './liveContract.ts';
import { type Ground, type XZ } from './liveGround.ts';
import { type Character } from './liveRowan.ts';
import { clearance, orient, worldRows, type Skin } from './liveSkin.ts';
import { advanceStride, jogging, scaleOf, startStride, type Travel } from './liveStride.ts';
import { bank, clamp, ease, local, minus, mix, pitch, plus, setLocal, yaw } from './liveLimb.ts';

const reflected = JOINT_NAMES.map(name =>
  JOINT_INDEX[name.replace(/\.[lr]$/, s => s === '.r' ? '.l' : '.r') as JointName]);

export function mirror(pose: Pose) {
  const q = pose.local.slice();
  reflected.forEach((source, i) => {
    const j = 4*source;
    pose.local.set([q[j], -q[j+1], -q[j+2], q[j+3]], 4*i);
  });
}

export const angle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

interface Roll {
  age: number;
  speed: number;
  startYaw: number;
  heading: number;
  lead: Side;
}

const length = course(75)[2] - course(25)[2];

function rollPose(action: ReturnType<typeof playback>, r: RigInstance, ground: Ground, t: Travel, roll: Roll) {
  const u = roll.age;
  const phase = 25 + u;
  const pose = action.pose(phase);
  if (roll.lead === 'l') mirror(pose);
  const tilt = ease(3, 15, u) * ease(48, 34, u);
  const normal = ground.normal(t.x, t.z, 0.53);
  const slope = quatFromTo([0,1,0], [normal[0]*tilt, mix(1,normal[1],tilt), normal[2]*tilt]);
  pose.root = { position: [0,0,0], rotation: quatMultiply(slope, yaw(t.yaw)) };
  const centre: Vec3 = [t.x, ground.height(t.x,t.z) + action.controls(phase)[0] * scaleOf(r) / 100, t.z];
  pose.root.position = minus(centre, centreOfMass(pose, r));
  return pose;
}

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
  let hit: { from: XZ; age: number } | undefined;
  const points = new Float32Array(surface.bind.length);

  function tick(input: Input): Animated {
    const target = Math.hypot(...input.stick);
    const heading = target > 0.01 ? Math.atan2(...input.stick) : t.yaw;
    if (input.roll && (!roll || roll.age >= 37)) {
      roll = {
        age: 0, speed: clamp(t.speed, 2.5, 4.5), startYaw: t.yaw,
        heading: t.yaw + angle(heading - t.yaw),
        lead: (stride.phase + 0.47) % 2 < 1 ? 'r' : 'l',
      };
    }
    if (input.hit) hit = { from: input.hit.from, age: 0 };
    if (roll && roll.age < 50) {
      const u = ++roll.age;
      const travel = 3.25 * (0.6 + 0.4 * roll.speed / 3.5);
      const dz = travel * (course(u+25)[2] - course(u+24)[2]) / length;
      const steer = ease(34, 49, u);
      const aim = roll.heading + angle(heading - roll.heading) * steer;
      t.yaw = mix(roll.startYaw, aim, ease(0, 12, u));
      const d = mix(dz, target/60, steer);
      t.x += Math.sin(aim)*d;
      t.z += Math.cos(aim)*d;
      t.speed = mix(roll.speed, target, steer);
      if (u === 39) stride = startStride(rig, world, t, roll.lead === 'r' ? 0.17 : 1.17);
      else advanceStride(rig, world, t, stride);
    } else {
      roll = undefined;
      t.speed += clamp(target - t.speed, -0.29, 0.25);
      t.yaw += clamp(angle(heading-t.yaw), -0.22, 0.22);
      t.x += Math.sin(t.yaw)*t.speed/60;
      t.z += Math.cos(t.yaw)*t.speed/60;
      advanceStride(rig, world, t, stride);
    }
    const ground = world.near(t.x, t.z, 3.6);
    const blend = roll ? ease(0, 10, roll.age) * ease(50, 39, roll.age) : 0;
    let pose: Pose;
    if (roll && blend > 0) {
      pose = rollPose(action, rig, ground, t, roll);
      if (blend < 1) pose = blendPoses(jogging(rig, ground, t, stride), pose, blend);
    } else pose = jogging(rig, ground, t, stride);
    if (hit) {
      recoil(pose, hit.from, t.yaw, ++hit.age);
      if (hit.age >= 23) hit = undefined;
    }
    const matrices = orient(c.skin(pose, roll ? roll.age + 25 : 0), pose.root.rotation);
    surface.deform(matrices, points);
    const origin = pose.root.position;
    const support = clearance(ground, origin, points, surface.region);
    const desired = mix(clamp(support.gap, 0.001, 0.065), 0.003, blend);
    origin[1] += desired - support.gap;
    let cx = 0, cz = 0, low = Infinity, high = -Infinity;
    for (let i = 0; i < points.length; i += 3) {
      cx += points[i];
      cz += points[i+2];
      low = Math.min(low, points[i+1]);
      high = Math.max(high, points[i+1]);
    }
    const center = plus(origin, [3*cx/points.length, (low+high)*0.5, 3*cz/points.length]);
    return {
      skin: { origin, matrices }, root: [t.x, ground.height(t.x,t.z), t.z],
      collider: { center, height: high-low, radius: mix(0.27,0.38,blend) },
      state: hit ? 'hit' : roll ? 'roll.' + roll.lead : t.speed > 0.1 ? 'jog' : 'idle',
    };
  }
  return { tick };
}
