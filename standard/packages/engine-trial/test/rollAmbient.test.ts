import type { SkinnedMesh } from '@pof-std/engine-character';
import { describe,expect,it } from 'vitest';
import { diffuse, occlusion, shadeColours } from '../src/rollAmbient.ts';

function tent() {
  const mesh: SkinnedMesh = {
    // A small horizontal triangle under a broad roof 10 mm above it.
    positions: Float32Array.of(0,0,0, 0,0,0.005, 0.005,0,0, -1,0.01,-1, 0,0.01,1, 1,0.01,-1),
    normals: Float32Array.from({ length:18 },(_,i)=>i%3===1 ? 1 : 0),
    labels: new Uint8Array(6),
    groups: [{ name:'face', first:0,count:6 }],
    joints: new Uint8Array(24), weights: new Uint8Array(24), uvs: new Float32Array(12),
    indices: Uint32Array.of(0,1,2,3,4,5),
  };
  return mesh;
}

describe('local occlusion from the courier mesh',()=>{
  it('respects reach and leaves the top side open',()=>{
    const mesh = tent(), shade = occlusion(mesh);
    expect(occlusion(mesh,64,0.009)).toEqual(new Float32Array(6));
    expect(occlusion(mesh)).toEqual(shade);
    expect(shade[0]).toBeGreaterThan(0.5);
    expect(shade[0]).toBeLessThan(0.85);
    expect(shade.slice(3)).toEqual(new Float32Array(3));
  });

  it('carries occlusion across smooth neighbours only and preserves the alpha byte',()=>{
    const mesh = tent();
    mesh.normals.set([1,0,0],6);
    const shade = diffuse(mesh,Float32Array.of(0,1,0,0,0,0));
    expect(shade[0]).toBeGreaterThan(0);
    expect(shade[2]).toBe(0);
    expect(shade[3]).toBe(0);
    const base = new Uint8Array(24).fill(200);
    const colors = shadeColours(mesh,base,shade);
    expect(colors[0]).toBeLessThan(200);
    expect(colors[0]).toBeGreaterThan(colors[1]);
    expect(colors[3]).toBe(200);
    expect(base[0]).toBe(200);
  });
});
