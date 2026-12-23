import { createPoofExecutor } from '@pof-std/engine-exec-poof';
import { LOOKS, lookHash, normalizeOr, UP } from '@pof-std/engine-materials';
import type { Vec3 } from '@pof-std/engine-motion';
import {
  createHandlePool, emptyBatch, flatMaterial, identity, LAYOUT_STRIDE, lookTo, multiply, ortho,
  perspective, pms1Mesh, rgba8Texture, ROW_PART, translateScale, worldOf,
  type FrameRequest, type ResourceCommand,
} from '@pof-std/engine-render3d';
import type { Body, Setup } from './liveContract.ts';
import { slabHeight, type Course, type Feature } from './liveGround.ts';
import type { Animated } from './liveMotion.ts';
import type { Character } from './liveRowan.ts';
import { minus, plus, times } from './liveLimb.ts';
import { DEG } from './rollScore.ts';

export function courseCommands(features: readonly Feature[]): ResourceCommand[] {
  const pos: number[] = [], normals: number[] = [], indices: number[] = [], uvs: number[] = [];
  const point = (p: Vec3, n: readonly number[]) => {
    uvs.push(p[0], p[2]);
    normals.push(...n);
    pos.push(...p);
  };
  // Use a separate quantisation range for the curved rocks. Packing
  // them with the whole course moves a ring by as much as 5 mm.
  const rock: number[] = [], smooth: number[] = [], dome: number[] = [], map: number[] = [];
  const walls: number[] = [], sides: number[] = [], outward: number[] = [];
  const quad = (i: number, a: number[]) => a.push(i,i+1,i+2,i,i+2,i+3);
  quad(0, indices);
  // Exact 5 mm and 10 mm units in pms1. Every metre line, tread
  // and ramp endpoint lands on a representable coordinate.
  for (const [x,z] of [[-160,-160],[-160,495.35],[167.675,495.35],[167.675,-160]]) point([x,0,z], UP);
  for (const p of features) {
    if (p.type === 'ellipsoid') {
      const [x,y,z] = p.center, [a,b,c] = p.radii;
      const start = rock.length / 3;
      const rays = 80, rings = 26;
      for (let j = 0; j <= rings; j++) for (let i = 0; i < rays; i++) {
        const t = j*Math.PI/(2*rings), s = i*2*Math.PI/rays;
        const u = Math.sin(t)*Math.cos(s), v = Math.cos(t), w = Math.sin(t)*Math.sin(s);
        rock.push(x+a*u,y+b*v,z+c*w);
        smooth.push(...normalizeOr([u/a,v/b,w/c], UP));
        map.push(x+a*u,z+c*w);
        const l = start + j*rays + i, r = start + j*rays + (i+1)%rays;
        if (j) {
          dome.push(l-rays,r,l);
          if (j>1) dome.push(l-rays,r-rays,r);
        }
      }
      continue;
    }
    const [x,z] = p.min, [X,Z] = p.max;
    const top: Vec3[] = [[x,z],[x,Z],[X,Z],[X,z]].map(([u,v]) => [u,slabHeight(p,u,v),v]);
    const n = normalizeOr([(top[0][1] - top[3][1])/(X-x), 1, (top[0][1] - top[1][1])/(Z-z)],UP);
    quad(pos.length/3, indices);
    top.forEach(v => point(v,n));
    top.forEach((v,i) => {
      const b = top[(i+1)%4];
      if (!v[1] && !b[1]) return;
      quad(walls.length/3,sides);
      walls.push(...v,v[0],0,v[2],b[0],0,b[2],...b);
      for (let k = 0; k < 4; k++) outward.push(...normalizeOr([v[2]-b[2],0,b[0]-v[0]], UP));
    });
  }
  function mesh(id: number, positions: number[], elements: number[], directions: number[], uv?: number[]) {
    const m = pms1Mesh(id, positions, [{ indices: elements }], uv);
    const dv = new DataView(m.vertices.buffer);
    for (let i = 0; i < positions.length; i++) {
      dv.setInt8(Math.floor(i/3)*LAYOUT_STRIDE.pms1 + 8 + i%3, Math.round(directions[i]*127));
    }
    return m;
  }
  const grid = rgba8Texture(44, 256, 256, true, (x, y, level) => {
    const size = 256 >> level;
    const cov = (v: number) => Math.min(1, Math.max(0, size*0.01 - Math.min(v,size-1-v)));
    const q = Math.round(111 + 27 * (1-cov(x))*(1-cov(y)));
    return [q,q,q-4,255];
  }, 9);
  return [
    mesh(40,pos,indices,normals,uvs), mesh(41,walls,sides,outward), grid,
    ...(rock.length ? [mesh(45,rock,dome,smooth,map)] : []),
    { ...flatMaterial(42, [255,255,255,255]), family:'ground', textures:[44,0,0,0,0] },
    { ...flatMaterial(43, [119,115,108,255]), family:'ground' },
  ];
}

const look = 'realistic-v1', hash = lookHash(LOOKS[look]);

export function frameRequest(
  course: Course, mode: 'side' | 'gameplay', root: Vec3, viewport: { width: number; height: number },
  frame: number, handles: Uint32Array, lods: Uint8Array,
): FrameRequest {
  const { side, gameplay } = course.cameras;
  const { sunDirection, sunIntensity, sunColour, ambient } = course.look;
  const sun = normalizeOr(times(sunDirection,-1),UP);
  const a = gameplay.yawDeg*DEG, b = gameplay.pitchDownDeg*DEG;
  const ray: Vec3 = [Math.sin(a)*Math.cos(b), -Math.sin(b), Math.cos(a)*Math.cos(b)];
  const target = plus(root, mode === 'side' ? side.lookAtOffset : gameplay.targetOffset);
  const eye = mode === 'side' ? plus(root, side.offset) : minus(target,times(ray,gameplay.distance));
  // Keep the side far plane between stations, and bias receivers in
  // metres by a little over one texel to clear the 3x3 shadow filter.
  const mapSize = 4096, radius = 16, texel = 2*radius/mapSize;
  const light = lookTo(plus(target, times([...sun], 30)), sun.map(v => -v), UP);
  return {
    frame, tick: frame, alpha: 0, viewport, resetHistory: true,
    view: lookTo(eye, minus(target,eye), UP),
    projection: perspective(course.cameras[mode].fovYDeg*DEG, viewport.width/viewport.height, 0.1, 34),
    draw: { handles, lods },
    lighting: {
      look, lookHash: hash, sunDirection: sun, sunRadiance: times(sunColour, sunIntensity),
      skyZenith: ambient, skyHorizon: ambient, ground: ambient, fogDensity: 0, fogHeightFalloff: 0, exposure: 0.21,
    },
    shadow: {
      viewProjection: multiply(ortho(-radius,radius,-radius,radius,0.1,60), light),
      mapSize, texelWorld: texel, depthBias: 0.18*texel, normalBias: 1.4*texel, fadeStart: 0.95,
      draw: { handles, lods, parts: new Uint16Array(handles.length).fill(ROW_PART) },
    },
  };
}

export function skyClear(description: string): Vec3 {
  const match = description.match(/^#([0-9a-f]{6})\b/i);
  if (!match) throw new Error('Expected a six digit sky colour');
  const rgb = Number.parseInt(match[1],16);
  return [(rgb>>16)/255, ((rgb>>8)&255)/255, (rgb&255)/255];
}

/** Bound apparent size by the full standing height at the runner's
 * depth. A crouch or a dive should not toggle detail. Use a hysteresis
 * band so a pair of runners keeping pace cannot flicker between tiers. */
export function detail(frame: FrameRequest, root: Vec3, height: number, last: number) {
  const v = frame.view;
  const depth = -(v[2]*root[0]+v[6]*(root[1]+0.5*height)+v[10]*root[2]+v[14]);
  if (depth<=0) return 2;
  const pixels = 0.5*frame.viewport.height*frame.projection[5]*height/depth;
  if (pixels >= (last===0 ? 190 : 220)) return 0;
  if (pixels >= (last===2 ? 122 : 104)) return 1;
  return 2;
}

export async function makeStage(canvas: HTMLCanvasElement, course: Course, cast: Record<Body, Character>) {
  const ex = createPoofExecutor({ skyClear: skyClear(course.look.sky), doubleSidedSkin: true });
  const viewport = { width: canvas.width, height: canvas.height };
  const init = await ex.init({ canvas, api:'webgl2', presentSamples:4, ...viewport });
  if (!init.ok) throw new Error(init.detail);
  const features = course.stations.flatMap(s => s.primitives);
  const rocks = features.some(f => f.type === 'ellipsoid');
  const commands = courseCommands(features);
  const shared = new Set<number>();
  for (const c of Object.values(cast)) {
    const { mesh, materials, textures } = c.surface.model;
    commands.push(mesh);
    // Both skeletons can share the same atlas and material.
    for (const resource of [...textures,...materials]) {
      if (shared.has(resource.id)) continue;
      shared.add(resource.id);
      commands.push(resource);
    }
  }
  const applied = await ex.applyResources({ seq:1, commands });
  if (!applied.ok) throw new Error(JSON.stringify(applied));
  const pool = createHandlePool(128);
  let live = new Uint32Array(0);
  let revision = 0, seq = 0;
  function reset({ actors, camera }: Setup) {
    if (live.length) {
      const batch = emptyBatch(++revision);
      batch.destroy.handles = live;
      const gone = ex.applyWorld(batch);
      if (!gone.ok) throw new Error(JSON.stringify(gone));
      live.forEach(h => pool.free(h));
    }
    const models = actors.map(a => cast[a.body].surface);
    const heights = actors.map(a => cast[a.body].rig.measurements.height);
    const { world } = worldOf([
      ...models.map(({model}, i) => ({ entity:i+1, mesh:model.mesh.id, material:model.materials[0].id, at:identity() })),
      { entity:101, mesh:40, material:42, at:identity() },
      { entity:102, mesh:41, material:43, at:identity() },
      ...(rocks ? [{ entity:103, mesh:45, material:42, at:identity() }] : []),
    ]);
    world.revision = ++revision;
    live = Uint32Array.from(world.create.handles, () => pool.alloc());
    world.create.handles = live;
    world.create.boundsRadii.fill(3);
    world.create.boundsRadii.fill(600, actors.length);
    const placed = ex.applyWorld(world);
    if (!placed.ok) throw new Error(JSON.stringify(placed));
    const handles = live.subarray(0, actors.length);
    const transforms = new Float32Array(actors.length * 16);
    const jointCounts = Uint16Array.from(models, m => m.count);
    const matrices = new Float32Array(jointCounts.reduce((a,b) => a+b, 0) * 12);
    const boundsRadii = new Float32Array(handles.length).fill(3);
    const lods = new Uint8Array(live.length);
    return (frames: Animated[]) => {
      if (camera.mode === 'none') return lods;
      let offset = 0;
      frames.forEach(({ skin }, i) => {
        transforms.set(translateScale(...skin.origin,1), i*16);
        matrices.set(skin.matrices,offset);
        offset += skin.matrices.length;
      });
      const batch = emptyBatch(++revision);
      batch.transform = { handles, transforms };
      const moved = ex.applyWorld(batch);
      if (!moved.ok) throw new Error(JSON.stringify(moved));
      const posed = ex.applyPoses!({ seq: ++seq, handles, jointCounts, matrices, boundsRadii });
      if (!posed.ok) throw new Error(JSON.stringify(posed));
      const frame = frameRequest(course,camera.mode,frames[camera.follow].root,viewport,seq,live,lods);
      // Only index buffers change. Pose, collision and readback use the
      // same palette for every level. The shadow list shares these LODs.
      for (let i=0;i<frames.length;i++) {
        const level = detail(frame,frames[i].root,heights[i],lods[i]);
        lods[i] = Math.min(models[i].model.mesh.lods.length-1,level);
      }
      const result = ex.render(frame);
      if (!result.drawn) throw new Error(ex.stats().lastRenderError?.message ?? 'the frame could not be drawn');
      return lods;
    };
  }
  return { reset, destroy: () => ex.destroy() };
}
