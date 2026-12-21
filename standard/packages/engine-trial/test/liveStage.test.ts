import { expect, it } from 'vitest';
import { positionsOf } from '@pof-std/engine-render3d';
import type { Course } from '../src/liveGround.ts';
import { courseCommands, detail, frameRequest, skyClear } from '../src/liveStage.ts';

const course: Course = {
  stations: [{ primitives:[
    { type:'box', min:[0,155], max:[4,205], height:0.15 },
    { type:'ellipsoid', center:[2,0,240], radii:[0.45,0.14,0.35] },
    { type:'ellipsoid', center:[4.5,0,240.6], radii:[0.3,0.1,0.25] },
  ] }],
  look: {
    sunDirection:[-0.45,-0.78,-0.43], sunIntensity:3, sunColour:[1,0.96,0.9],
    ambient:[0.38,0.42,0.48], sky:'#b9c4cc clear colour',
  },
  cameras: {
    side:{ fovYDeg:35, offset:[0,1,-7], lookAtOffset:[0,0.8,0] },
    gameplay:{ fovYDeg:40, pitchDownDeg:50, yawDeg:0, distance:9, targetOffset:[0,1,0] },
  },
};

it('uses the prescribed eye, target and lighting in both views, independent of the backdrop', () => {
  expect(skyClear(course.look.sky)).toEqual([185/255,196/255,204/255]);
  expect(() => skyClear('grey')).toThrow();
  for (const mode of ['side','gameplay'] as const) {
    const f = frameRequest(course,mode,[3,0.5,240],{ width:1920,height:1080 },1,new Uint32Array(2),new Uint8Array(2));
    const v = f.view;
    const targetY = mode === 'side' ? 1.3 : 1.5;
    const target = [0,1,2].map(i => v[i]*3+v[i+4]*targetY+v[i+8]*240+v[i+12]);
    expect(target[0]).toBeCloseTo(0,4);
    expect(target[1]).toBeCloseTo(0,4);
    expect(target[2]).toBeCloseTo(mode==='side' ? -Math.hypot(7,0.2) : -9,4);
    expect(f.projection[5]).toBeCloseTo(1/Math.tan(course.cameras[mode].fovYDeg*Math.PI/360));
    expect(f.lighting?.skyZenith).toEqual(course.look.ambient);
    expect(f.lighting?.sunRadiance[0]).toBe(3);
    expect(f.shadow!.mapSize).toBeGreaterThanOrEqual(2048);
    expect(f.shadow!.mapSize * f.shadow!.texelWorld).toBeGreaterThanOrEqual(30);
  }
});

it('preserves the position of both risers and the shape of the rocks through quantisation', () => {
  const commands = courseCommands(course.stations[0].primitives);
  const positions = (id: number) => {
    const mesh = commands.find(c => c.op==='createMesh' && c.id===id);
    if (!mesh || mesh.op!=='createMesh') throw new Error('Missing course mesh');
    return positionsOf(mesh);
  };
  const top = positions(40);
  expect(Array.from(top.slice(12))).toEqual(Array.from(Float32Array.of(0,0.15,155,0,0.15,205,4,0.15,205,4,0.15,155)));
  const rock = positions(45);
  let error = 0;
  for (let i=0;i<rock.length;i+=3) {
    const x = rock[i], y = rock[i+1], z = rock[i+2];
    const radius = x < 3 ? Math.hypot((x-2)/0.45,y/0.14,(z-240)/0.35)
      : Math.hypot((x-4.5)/0.3,y/0.1,(z-240.6)/0.25);
    error = Math.max(error,Math.abs(1-radius));
  }
  expect(error).toBeLessThan(0.0002);
});

it('keeps the follower at full detail and uses stable tiers for distant characters', () => {
  for (const mode of ['side','gameplay'] as const) {
    const f = frameRequest(course,mode,[0,0,0],{ width:1920,height:1080 },1,new Uint32Array(2),new Uint8Array(2));
    expect(f.draw!.lods).toBe(f.shadow!.draw.lods);
    for (const height of [1.783,1.962]) {
      expect(detail(f,[0,0,0],height,2)).toBe(0);
      const at = (pixels: number,last: number) => {
        const depth = 540*f.projection[5]*height/pixels;
        const z = (-depth-f.view[14]-0.5*height*f.view[6])/f.view[10];
        return detail(f,[0,0,z],height,last);
      };
      expect(at(185,0)).toBe(1);
      expect(at(207,1)).toBe(1);
      expect(at(207,0)).toBe(0);
      expect(at(100,0)).toBe(2);
      expect(at(110,2)).toBe(2);
      expect(at(110,1)).toBe(1);
      expect(at(125,2)).toBe(1);
    }
  }
});
