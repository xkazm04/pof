import { expect, it } from 'vitest';
import { decodeResources, encodeResources, normalsOf, positionsOf, uvsOf } from '@pof-std/engine-render3d';
import { readKestrel } from '../src/kestrelGLB.ts';
import { importKestrel, quantised } from '../src/kestrelImport.ts';
import { REGIONS } from '../src/liveContract.ts';
import { surface } from '../src/liveSkin.ts';

// A triangle per tier. Deliberately put the boot before its parent
// in the node list, and images in a different order from texture roles.
function example(badBind = false) {
  const views: { buffer:number; byteOffset:number; byteLength:number }[] = [];
  const accessors: object[] = [];
  const bin: number[] = [];
  function bytes(data: Uint8Array) {
    const id = views.push({ buffer:0, byteOffset:bin.length, byteLength:data.length })-1;
    bin.push(...data);
    while (bin.length%4) bin.push(0);
    return id;
  }
  function field(type: string, count: number, data: Float32Array|Uint8Array|Uint16Array) {
    const componentType = data instanceof Float32Array ? 5126 : data instanceof Uint16Array ? 5123 : 5121;
    const bufferView = bytes(new Uint8Array(data.buffer));
    return accessors.push({ componentType,bufferView,type,count })-1;
  }
  const inverseBindMatrices = field('MAT4',2,new Float32Array([
    1,0,0,0, 0,1,0,0, 0,0,1,0, 0,-1,0,1,
    1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,badBind ? 0 : -0.1,1,
  ]));
  const indices = field('SCALAR',3,new Uint16Array([0,2,1]));
  const attributes = {
    POSITION:field('VEC3',3,new Float32Array([0,0,0.1, 0.16,0,0.1, 0,0,0.2])),
    NORMAL:field('VEC3',3,new Float32Array([0,1,0, 0,1,0, 0,1,0])),
    TANGENT:field('VEC4',3,new Float32Array([1,0,0,-1, 1,0,0,-1, 1,0,0,-1])),
    TEXCOORD_0:field('VEC2',3,new Float32Array([0,0, 1,0, 0,1])),
    WEIGHTS_0:field('VEC4',3,new Float32Array([1,0,0,0, 0.9,0.1,0,0, 1,0,0,0])),
    JOINTS_0:field('VEC4',3,new Uint8Array([1,0,0,0, 1,0,0,0, 1,0,0,0])),
  };
  const doc = {
    asset:{ version:'2.0' },
    nodes:[{ name:'Boot.R',translation:[0,-1,0.1] },{ name:'Pelvis',translation:[0,1,0],children:[0] },
      ...[0,1,2].map(mesh=>({ name:'Kestrel_LOD'+mesh,mesh,skin:0 }))],
    meshes:[0,1,2].map(()=>({ primitives:[{ indices,attributes,material:0 }] })),
    skins:[{ joints:[1,0],inverseBindMatrices }],
    materials:[{ normalTexture:{ index:2 },pbrMetallicRoughness:{ baseColorTexture:{ index:0 },metallicRoughnessTexture:{ index:1 } } }],
    textures:[2,1,0].map(source=>({ source })),
    images:[0,1,2].map(i=>({ bufferView:bytes(new Uint8Array([i])),mimeType:'image/png' })),
    buffers:[{ byteLength:bin.length }],bufferViews:views,accessors,
  };
  const text = JSON.stringify(doc);
  const json = new TextEncoder().encode(text.padEnd(Math.ceil(text.length/4)*4));
  const glb = new Uint8Array(28+json.length+bin.length);
  new Uint32Array(glb.buffer,0,5).set([0x46546c67,2,glb.length,json.length,0x4e4f534a]);
  glb.set(json,20);
  new Uint32Array(glb.buffer,20+json.length,2).set([bin.length,0x004e4942]);
  glb.set(bin,28+json.length);
  return glb;
}

it('keeps joint order, tangent sign, texture roles, winding and per-tier indices in a PRS3 roundtrip', () => {
  const { bones,mesh,region,images } = importKestrel(example(),'A');
  expect(bones[1].p).toEqual([-0.1,-1,0]);
  expect(bones[1].parent).toBe(0);
  expect(images.map(data=>data[0])).toEqual([2,0,1]);
  const decoded = decodeResources(encodeResources({ seq:1,commands:[mesh] }));
  if (!decoded.ok) throw new Error(decoded.reason);
  const m = decoded.value.commands[0];
  if (m.op!=='createMesh') throw new Error(m.op);
  const s = surface({ mesh:m,region,materials:[],textures:[] });
  expect(s.count).toBe(2);
  expect(s.bind.length).toBe(9);
  expect(positionsOf(m).length).toBe(27);
  expect(s.bind[0]).toBeCloseTo(-0.1);
  expect(s.bind[5]).toBeCloseTo(0.16);
  expect(normalsOf(m)?.[1]).toBe(1);
  expect(uvsOf(m)[2]).toBe(1);
  expect(new Int8Array(m.vertices.buffer,m.vertices.byteOffset+12,4)).toEqual(Int8Array.of(0,0,127,-127));
  expect(m.lods.map(l=>[...l.indices])).toEqual([[0,2,1],[3,5,4],[6,8,7]]);
  expect([...s.region].map(i=>REGIONS[i])).toEqual(['heelR','toeR','heelR']);
});

it('preserves the skin weight sum even for an even split', () => {
  expect(quantised([0.25,0.25,0.25,0.25],0)).toEqual([64,64,64,63]);
  expect(()=>quantised([0,0,0,0],0)).toThrow('weights');
});

it('rejects truncated binary chunks and mismatched rest frames', () => {
  expect(()=>readKestrel(example().subarray(0,-1))).toThrow('GLB');
  expect(()=>importKestrel(example(true),'A')).toThrow('bind');
});
