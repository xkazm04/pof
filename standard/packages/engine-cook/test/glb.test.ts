import { describe, expect, it } from 'vitest';
import { buildGlb, createGateLog, readGlb } from '../src/index.ts';
import type { SourceMesh } from '../src/index.ts';

const tri = (extra: Partial<SourceMesh['primitives'][number]> = {}): SourceMesh['primitives'][number] => ({
  slot: 'default',
  positions: new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]),
  normals: new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]),
  uvs: new Float32Array([0, 0, 1, 0, 0, 1]),
  indices: new Uint32Array([0, 1, 2]),
  ...extra,
});
const mesh = (name: string, ...p: SourceMesh['primitives']): SourceMesh => ({ name, primitives: p.length ? p : [tri()] });
const read = (bytes: Uint8Array) => {
  const log = createGateLog();
  return { meshes: readGlb(bytes, log, 'a.glb'), log };
};

describe('readGlb', () => {
  it('round-trips a plain mesh', () => {
    const { meshes, log } = read(buildGlb([mesh('M')]));
    expect(log.all()).toEqual([]);
    expect(meshes?.[0].name).toBe('M');
    expect(Array.from(meshes![0].primitives[0].positions)).toEqual([0, 0, 0, 1, 0, 0, 0, 1, 0]);
    expect(meshes![0].primitives[0].slot).toBe('default');
  });

  it('applies a node translation', () => {
    const { meshes } = read(buildGlb([mesh('M')], { translate: [10, 20, 30] }));
    expect(Array.from(meshes![0].primitives[0].positions)).toEqual([10, 20, 30, 11, 20, 30, 10, 21, 30]);
  });

  it('names a nested node by its path and keeps the material slot', () => {
    const { meshes } = read(buildGlb([mesh('Roof', tri({ slot: 'Thatch' }))], { parent: 'Tea_Inn' }));
    expect(meshes![0].name).toBe('Tea_Inn/Roof');
    expect(meshes![0].primitives[0].slot).toBe('Thatch');
  });

  it('treats an empty or whitespace-only material name as no name (slot default)', () => {
    for (const slot of ['', '   ']) {
      const { meshes, log } = read(buildGlb([mesh('M', tri({ slot }))]));
      expect(log.refused()).toBe(false);
      expect(meshes![0].primitives[0].slot).toBe('default');
    }
  });

  it('returns a Uint32Array for u8 and u16 indices', () => {
    for (const indexType of ['u8', 'u16', 'u32'] as const) {
      const { meshes } = read(buildGlb([mesh('M')], { indexType }));
      expect(meshes![0].primitives[0].indices).toBeInstanceOf(Uint32Array);
      expect(Array.from(meshes![0].primitives[0].indices)).toEqual([0, 1, 2]);
    }
  });

  it('converts normalised u16 vec3 colours to rgba with alpha 1', () => {
    const colors = new Float32Array([1, 0, 0, 1, 0, 1, 0, 1, 0, 0, 1, 1]);
    const { meshes } = read(buildGlb([mesh('M', tri({ colors }))]));
    expect(Array.from(meshes![0].primitives[0].colors!)).toEqual([1, 0, 0, 1, 0, 1, 0, 1, 0, 0, 1, 1]);
  });

  it('keeps the alpha of a vec4 colour', () => {
    const colors = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0]);
    const { meshes } = read(buildGlb([mesh('M', tri({ colors }))], { colorType: 'f32vec4' }));
    expect(meshes![0].primitives[0].colors![3]).toBe(0);
  });

  it('honours bufferView.byteStride', () => {
    const { meshes } = read(buildGlb([mesh('M')], { positionByteStride: 16 }));
    expect(Array.from(meshes![0].primitives[0].positions)).toEqual([0, 0, 0, 1, 0, 0, 0, 1, 0]);
  });

  it('warns for a primitive without UVs or normals and omits the arrays', () => {
    const { meshes, log } = read(buildGlb([mesh('M', tri({ uvs: undefined, normals: undefined }))]));
    expect(log.all().map((f) => [f.gate, f.state, f.subject])).toEqual([
      ['normal-missing', 'warn', 'a.glb#M'],
      ['uv-missing', 'warn', 'a.glb#M'],
    ]);
    expect(meshes![0].primitives[0].uvs).toBeUndefined();
    expect(meshes![0].primitives[0].normals).toBeUndefined();
  });

  it('gives a primitive without an index accessor sequential indices', () => {
    const bytes = buildGlb([mesh('M')], { json: (j) => void delete j.meshes[0].primitives[0].indices });
    expect(Array.from(read(bytes).meshes![0].primitives[0].indices)).toEqual([0, 1, 2]);
  });

  it('swaps winding on a mirrored node and keeps normals pointing out', () => {
    const { meshes } = read(buildGlb([mesh('M')], { scale: [-1, 1, 1] }));
    const p = meshes![0].primitives[0];
    expect(Array.from(p.indices)).toEqual([0, 2, 1]);
    expect(Array.from(p.positions).slice(3, 6)).toEqual([-1, 0, 0]);
    expect(Array.from(p.normals!).slice(0, 3)).toEqual([0, 0, 1]);
  });

  it('transforms normals by the inverse transpose and renormalises', () => {
    const n = new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0]);
    const { meshes } = read(buildGlb([mesh('M', tri({ normals: n }))], { scale: [1, 4, 1] }));
    expect(Array.from(meshes![0].primitives[0].normals!).slice(0, 3)).toEqual([0, 1, 0]);
    const diag = new Float32Array([1, 1, 0, 1, 1, 0, 1, 1, 0]);
    const out = read(buildGlb([mesh('M', tri({ normals: diag }))], { scale: [1, 4, 1] })).meshes![0].primitives[0].normals!;
    expect(out[0]).toBeCloseTo(Math.hypot(1, 0.25) ** -1, 5); // (1, 1/4) normalised
    expect(out[1]).toBeCloseTo(0.25 / Math.hypot(1, 0.25), 5);
  });

  it('returns one mesh per node using a shared glTF mesh', () => {
    const bytes = buildGlb([mesh('M')], {
      json: (j) => {
        j.nodes.push({ name: 'Copy', mesh: 0, translation: [5, 0, 0] });
        j.scenes[0].nodes.push(1);
      },
    });
    const { meshes } = read(bytes);
    expect(meshes!.map((m) => m.name)).toEqual(['M', 'Copy']);
    expect(meshes![1].primitives[0].positions[0]).toBe(5);
  });

  it('names an unnamed node node<index>', () => {
    const bytes = buildGlb([mesh('M')], { json: (j) => void delete j.nodes[0].name });
    expect(read(bytes).meshes![0].name).toBe('node0');
  });

  it('refuses a required extension', () => {
    const { meshes, log } = read(buildGlb([mesh('M')], { json: (j) => void (j.extensionsRequired = ['KHR_draco_mesh_compression']) }));
    expect(meshes).toBeUndefined();
    expect(log.all().filter((f) => f.state === 'refuse').map((f) => f.gate)).toEqual(['glb-extension']);
  });

  it('refuses meshopt-compressed buffer views and draco primitives', () => {
    const a = read(buildGlb([mesh('M')], { json: (j) => void (j.bufferViews[0].extensions = { EXT_meshopt_compression: {} }) }));
    expect(a.meshes).toBeUndefined();
    expect(a.log.all()[0].gate).toBe('glb-extension');
    const b = read(buildGlb([mesh('M')], { json: (j) => void (j.meshes[0].primitives[0].extensions = { KHR_draco_mesh_compression: {} }) }));
    expect(b.meshes).toBeUndefined();
    expect(b.log.all()[0].gate).toBe('glb-extension');
  });

  it('refuses a node listed twice as a child, promptly', () => {
    const bytes = buildGlb([mesh('M')], { json: (j) => {
      j.nodes.push({ name: 'P', children: [2, 2] }, { name: 'C' });
      j.scenes[0].nodes.push(1);
    },
    });
    const { meshes, log } = read(bytes);
    expect(meshes).toBeUndefined();
    expect(log.all().some((f) => f.gate === 'glb-container' && f.state === 'refuse')).toBe(true);
  });

  it('refuses a node that is its own descendant', () => {
    const bytes = buildGlb([mesh('M')], { json: (j) => void (j.nodes[0].children = [0]) });
    const { meshes, log } = read(bytes);
    expect(meshes).toBeUndefined();
    expect(log.all()[0].gate).toBe('glb-container');
  });

  it('refuses a truncated file, bad magic and a missing BIN chunk', () => {
    const bytes = buildGlb([mesh('M')]);
    const t = read(bytes.subarray(0, bytes.byteLength - 8));
    expect(t.meshes).toBeUndefined();
    expect(t.log.all().map((f) => [f.gate, f.state])).toEqual([['glb-container', 'refuse']]);
    const bad = bytes.slice();
    bad[0] = 0;
    expect(read(bad).log.all()[0].gate).toBe('glb-container');
    const jsonLen = new DataView(bytes.buffer).getUint32(12, true);
    const noBin = bytes.slice(0, 20 + jsonLen);
    new DataView(noBin.buffer).setUint32(8, noBin.byteLength, true);
    const r = read(noBin);
    expect(r.meshes).toBeUndefined();
    expect(r.log.all()[0].detail).toMatch(/BIN/);
    expect(read(new Uint8Array(4)).meshes).toBeUndefined();
  });

  it('refuses an accessor outside its buffer view', () => {
    const { meshes, log } = read(buildGlb([mesh('M')], { json: (j) => void (j.accessors[0].count = 100) }));
    expect(meshes).toBeUndefined();
    expect(log.all()[0]).toMatchObject({ gate: 'glb-accessor', state: 'refuse', subject: 'a.glb#M' });
  });

  it('refuses a sparse accessor', () => {
    const { meshes, log } = read(buildGlb([mesh('M')], { json: (j) => void (j.accessors[0].sparse = { count: 1 }) }));
    expect(meshes).toBeUndefined();
    expect(log.all()[0].gate).toBe('glb-accessor');
  });

  it('refuses a primitive mode other than triangles', () => {
    const { meshes, log } = read(buildGlb([mesh('M')], { json: (j) => void (j.meshes[0].primitives[0].mode = 1) }));
    expect(meshes).toBeUndefined();
    expect(log.all()[0].gate).toBe('glb-mode');
  });

  it('refuses a missing or non-finite position', () => {
    const missing = read(buildGlb([mesh('M')], { json: (j) => void delete j.meshes[0].primitives[0].attributes.POSITION }));
    expect(missing.log.all()[0].gate).toBe('glb-position');
    const nan = read(buildGlb([mesh('M', tri({ positions: new Float32Array([NaN, 0, 0, 1, 0, 0, 0, 1, 0]) }))]));
    expect(nan.meshes).toBeUndefined();
    expect(nan.log.all()[0].gate).toBe('glb-position');
  });

  it('logs every finding it reached before returning undefined', () => {
    const bytes = buildGlb([mesh('A'), mesh('B')], {
      json: (j) => {
        j.meshes[0].primitives[0].mode = 1;
        j.meshes[1].primitives[0].mode = 2;
      },
    });
    const { log } = read(bytes);
    expect(log.all().map((f) => f.subject)).toEqual(['a.glb#A', 'a.glb#B']);
  });
});
