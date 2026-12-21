import { forward } from './liveFK.ts';
/** Development actor while the exchange mesh is being prepared. */
import { buildCourier, COURIER } from '@pof-std/engine-character';
import { palette, rigFor, affineCompose, affineMultiply, affineInvert, restPose, type RigInstance, type Pose, type Vec3 } from '@pof-std/engine-motion';
import { flatMaterial } from '@pof-std/engine-render3d';
import { actorMesh } from './rollStage.ts';
import { expressionAt } from './rollActor.ts';
import { rig } from './rollScore.ts';
import { REGIONS, type Body, type Region } from './liveContract.ts';
import { surface, type Surface } from './liveSkin.ts';

export interface Character {
  rig: RigInstance;
  surface: Surface;
  skin(pose: Pose, phase: number): Float32Array;
  accessories?(): (matrices: Float32Array, origin: Vec3, free: number) => void;
}

const tall = rigFor({
  ...COURIER, height: COURIER.height * 1.1, legLength: COURIER.legLength * 1.12,
  pelvisHeight: COURIER.pelvisHeight * 1.12, shoulderWidth: COURIER.shoulderWidth * 1.15,
  hipWidth: COURIER.hipWidth * 1.15, armLength: COURIER.armLength * 1.1,
  handBreadth: COURIER.handBreadth * 1.1, handLength: COURIER.handLength * 1.1,
  footLength: COURIER.footLength * 1.1,
});

function label(name: string, x: number, y: number, z: number): Region {
  const s = x > 0 ? 'L' : 'R';
  if (/^(eye|lids|ear|hair|face|brow|mouth|lower|freckle)/.test(name)) return 'head';
  if (/^(sole|vamp)/.test(name)) return z < 0.075 ? `heel${s}` : `toe${s}`;
  if (name.startsWith('palm')) return `palm${s}`;
  if (/^(index|middle|ring|pinky|thumb)/.test(name)) return `fingers${s}`;
  if (/^(cap|guard)/.test(name)) return `shoulder${s}`;
  if (name.startsWith('arm') && Math.abs(y - 1.157) < 0.075) return `elbow${s}`;
  if (name === 'trousers' && Math.abs(y - 0.5) < 0.08) return `knee${s}`;
  if (name === 'trousers' && y > 0.82) return `hip${s}`;
  if (name === 'jerkin' && z < 0) return 'back';
  return 'other';
}

export function rowan(body: Body): Character {
  const r = body === 'A' ? rig : tall;
  const { mesh, dress } = buildCourier(rig);
  const p = mesh.positions;
  const region = mesh.labels.map((v, i) => REGIONS.indexOf(label(mesh.groups[v].name, p[3*i], p[3*i+1], p[3*i+2])));
  if (r === tall) {
    for (let i = 0; i < p.length; i += 3) {
      const x = p[i], y = p[i+1];
      p[i] = 1.1 * x + 0.05 * Math.max(-0.19, Math.min(0.19, x));
      p[i+1] = Math.min(0.975, y) * 1.12 + Math.max(0, y - 0.975) * 1.08;
      p[i+2] *= 1.1;
    }
  }
  const id = body === 'A' ? 1 : 2;
  const cmd = actorMesh({ mesh, colors: mesh.colors, skin: pose => palette(pose, r) });
  const data = surface({
    mesh: { ...cmd, id }, region,
    materials: [{ ...flatMaterial(10 + id, [255, 255, 255, 255]), vertexColor: 'tint', family: 'painted' }],
    textures: [],
  });
  const bind = forward(restPose(r), r);
  const helpers = dress.extra.slice(0, data.count - 70);
  const inverse = helpers.map(h => {
    const f = h.frame(bind, {}), a = new Float64Array(12), b = new Float64Array(12);
    affineCompose(a, 0, f.q, f.p);
    affineInvert(b, 0, a, 0);
    return b;
  });
  function skin(pose: Pose, phase: number) {
    const output = new Float32Array(data.count * 12);
    const base = palette(pose, r);
    output.set(base);
    const world = forward({ local: pose.local, root: { position: [0,0,0], rotation: [0,0,0,1] } }, r);
    const state = expressionAt(phase);
    const a = new Float64Array(12);
    helpers.forEach(({ frame }, i) => {
      const f = frame(world, state);
      affineCompose(a, 0, f.q, f.p);
      affineMultiply(output, base.length + 12*i, a, 0, inverse[i], 0);
    });
    return output;
  }
  return { rig: r, surface: data, skin };
}
