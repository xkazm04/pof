/**
 * Skinning in the owned renderer, the parts Node can check (the drawing itself is proven on a real GPU by
 * `engine-trial/test/poofSkin.test.ts`): the per-frame palette packing both backends share (`src/skin.ts`), the
 * skinned shader sources of both APIs (the delta form of the contract, so the identity palette is exact), and each
 * backend on a fake context: it states the capability, takes `skin1` and `applyPoses` under the shared pose rules,
 * uploads palettes only in a frame that draws a skinned row, and points each skinned instance at its row's palette.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  IDENTITY_PALETTE, PALETTE_FLOATS, buildProbeScene, buildSkinScene, createPoseTable, createRenderWorld, emptyBatch, identity, poseOf, skinJointCount,
} from '@pof-std/engine-render3d';
import type { DrawPlan, MeshCommand, RowPose } from '@pof-std/engine-render3d';
import { litVertexGlsl, litFragmentGlsl } from '../src/gl/litShaders.ts';
import { PMS1_VERTEX_SHADER, SKIN1_VERTEX_SHADER } from '../src/gl/shaders.ts';
import { PALETTE_UNIT, PALETTE_WIDTH, SKIN_LOC } from '../src/gl/skin.ts';
import { shadowVertexGlsl } from '../src/gl/shadowPass.ts';
import { litModuleWgsl } from '../src/gpu/litShaders.ts';
import { SKIN1_WGSL } from '../src/gpu/shaders.ts';
import { shadowModuleWgsl } from '../src/gpu/shadowPass.ts';
import { createPoofExecutor } from '../src/index.ts';
import { PALETTE_ROW_JOINTS, applyPosesTo, createPaletteStaging, packPalettes } from '../src/skin.ts';

/* ------------------------------------------------------------------------------------------- the palette packing */

interface Mesh { jointCount: number }

/** A plan of hand-made groups over a world of `rows` rows (handles 1..rows), each group's rows from instance `first`. */
function planOf(groups: { mesh: Mesh; rows: number[]; first: number }[], shadow?: { mesh: Mesh; rows: number[]; first: number }[]): DrawPlan<Mesh, { color: [number, number, number, number] }> {
  const material = { color: [255, 255, 255, 255] as [number, number, number, number] };
  const instances = groups.reduce((n, g) => n + g.rows.length, 0);
  return {
    groups: groups.map((g) => ({ ...g, lod: 0, part: 0, material })),
    instances, skipped: 0, ignored: 0,
    ...(shadow ? { shadow: { groups: shadow.map((g) => ({ ...g, lod: 0, part: 0, masked: false })), instances: shadow.reduce((n, g) => n + g.rows.length, 0) } } : {}),
  } as unknown as DrawPlan<Mesh, { color: [number, number, number, number] }>;
}

/** A world of `rows` rows, handles 1..rows, every row on mesh 1. */
function viewOf(rows: number) {
  const w = createRenderWorld(16);
  const b = emptyBatch(1);
  b.create = {
    handles: Uint32Array.from({ length: rows }, (_, i) => i + 1), entityIds: Uint32Array.from({ length: rows }, (_, i) => 100 + i), meshes: new Uint32Array(rows).fill(1),
    materials: new Uint32Array(rows).fill(1), parts: new Uint32Array(rows), boundsRadii: new Float32Array(rows).fill(1),
    transforms: Float32Array.from(Array.from({ length: rows }, () => [...identity()]).flat()), tints: new Uint8Array(rows * 4).fill(255), lights: new Uint8Array(rows * 2).fill(255),
  };
  expect(w.apply(b).ok).toBe(true);
  return w.view();
}

const pose = (jointCount: number, fill: number): RowPose => ({ jointCount, matrices: new Float32Array(jointCount * PALETTE_FLOATS).fill(fill), boundsRadius: 1 });
const paletteAt = (palettes: Float32Array, base: number, joints: number): number[] => Array.from(palettes.subarray(base * PALETTE_FLOATS, (base + joints) * PALETTE_FLOATS));
const identities = (joints: number): number[] => Array.from({ length: joints }, () => [...IDENTITY_PALETTE]).flat();

describe('the palette packing both backends share', () => {
  it('writes nothing and answers 0 joints when the frame draws no skinned row', () => {
    const s = createPaletteStaging();
    const joints = packPalettes(viewOf(2), planOf([{ mesh: { jointCount: 0 }, rows: [0, 1], first: 0 }]), () => pose(2, 7), s);
    expect(joints).toBe(0);
    expect(s.palettes.length).toBe(0);
  });

  it('gives each skinned row its pose when it fits its mesh, the identity palette when it has none or its joint count no longer fits, and points every instance at its row', () => {
    const s = createPaletteStaging();
    const two: Mesh = { jointCount: 2 };
    const poses = new Map<number, RowPose>([[1, pose(2, 5)], [3, pose(3, 9)]]); // handle 3's pose is for a mesh of 3 joints
    const joints = packPalettes(viewOf(4), planOf([{ mesh: { jointCount: 0 }, rows: [3], first: 0 }, { mesh: two, rows: [0, 1, 2], first: 1 }]), (h) => poses.get(h), s);
    expect(joints).toBe(6);
    const bases = [s.bases[1], s.bases[2], s.bases[3]];
    expect(new Set(bases).size).toBe(3);
    expect(paletteAt(s.palettes, bases[0], 2)).toEqual(new Array(24).fill(5)); // handle 1: its own pose
    expect(paletteAt(s.palettes, bases[1], 2)).toEqual(identities(2)); // handle 2: no pose, the bind pose
    expect(paletteAt(s.palettes, bases[2], 2)).toEqual(identities(2)); // handle 3: a pose of another joint count, the bind pose
    // The palette array holds whole rows of the WebGL2 texture, so it can be uploaded as it is.
    expect(s.palettes.length % (PALETTE_ROW_JOINTS * PALETTE_FLOATS)).toBe(0);
  });

  it('gives a row drawn in the colour pass and in the shadow pass one palette, and a shadow instance its row\'s base after the colour instances', () => {
    const s = createPaletteStaging();
    const two: Mesh = { jointCount: 2 };
    const poses = new Map<number, RowPose>([[1, pose(2, 4)], [2, pose(2, 6)]]);
    const plan = planOf([{ mesh: two, rows: [0, 1], first: 0 }], [{ mesh: two, rows: [1], first: 0 }]);
    expect(packPalettes(viewOf(2), plan, (h) => poses.get(h), s)).toBe(4);
    expect(s.bases[2]).toBe(s.bases[1]); // shadow instance 0 sits at plan.instances + 0 = 2
    expect(paletteAt(s.palettes, s.bases[2], 2)).toEqual(new Array(24).fill(6));
  });

  it('applies a pose batch under the shared rules, resolving each handle to its row\'s skin1 joint count', () => {
    const view = viewOf(2);
    const poses = createPoseTable();
    const jointsOf = (mesh: number): number | undefined => (mesh === 1 ? 2 : undefined);
    expect(applyPosesTo(poses, poseOf(1, [{ handle: 1, joints: [IDENTITY_PALETTE, IDENTITY_PALETTE], radius: 1 }]), view, jointsOf)).toEqual({ ok: true });
    expect(applyPosesTo(poses, poseOf(2, [{ handle: 9, joints: [IDENTITY_PALETTE, IDENTITY_PALETTE], radius: 1 }]), view, jointsOf)).toEqual({ ok: false, refusal: { reason: 'stale-handle', index: 0 } });
    expect(applyPosesTo(poses, poseOf(2, [{ handle: 2, joints: [IDENTITY_PALETTE], radius: 1 }]), view, jointsOf)).toEqual({ ok: false, refusal: { reason: 'joint-count', index: 0 } });
    expect(applyPosesTo(poses, poseOf(2, [{ handle: 2, joints: [IDENTITY_PALETTE, IDENTITY_PALETTE], radius: 1 }]), view, () => undefined)).toEqual({ ok: false, refusal: { reason: 'not-skinned', index: 0 } });
    expect(poses.seq()).toBe(1);
  });

  it('looks up only the rows a pose batch names, however many the world holds', () => {
    const rows = 5000;
    const w = createRenderWorld(rows);
    const b = emptyBatch(1);
    b.create = {
      handles: Uint32Array.from({ length: rows }, (_, i) => i + 1), entityIds: new Uint32Array(rows), meshes: new Uint32Array(rows).fill(1),
      materials: new Uint32Array(rows).fill(1), parts: new Uint32Array(rows), boundsRadii: new Float32Array(rows).fill(1),
      transforms: new Float32Array(rows * 16), tints: new Uint8Array(rows * 4), lights: new Uint8Array(rows * 2),
    };
    expect(w.apply(b).ok).toBe(true);
    const poses = createPoseTable();
    const batch = poseOf(1, [{ handle: 7, joints: [IDENTITY_PALETTE], radius: 1 }, { handle: rows, joints: [IDENTITY_PALETTE], radius: 1 }]);
    const set = vi.spyOn(Map.prototype, 'set');
    let entries: number;
    try {
      expect(applyPosesTo(poses, batch, w.view(), () => 1)).toEqual({ ok: true });
      entries = set.mock.calls.length;
    } finally {
      set.mockRestore();
    }
    expect(entries).toBeLessThan(20);
  });
});

/* --------------------------------------------------------------------------------------------------- the sources */

describe('the skinned shader sources', () => {
  it('WebGL2: palettes read from an RGBA32F texture with texelFetch in a highp sampler, three texels a joint, in the delta form', () => {
    for (const src of [SKIN1_VERTEX_SHADER, litVertexGlsl('skin1'), shadowVertexGlsl('skin1')]) {
      expect(src).toContain('uniform highp sampler2D u_palette;');
      expect(src).toMatch(/texelFetch\(u_palette/);
      expect(src).toContain(`layout(location = ${SKIN_LOC.palette}) in uint a_palette;`);
      expect(src).toContain(`layout(location = ${SKIN_LOC.joints}) in uvec4 a_joints;`);
      expect(src).toContain(`layout(location = ${SKIN_LOC.weights}) in vec4 a_weights;`);
      expect(src).toContain(`${PALETTE_WIDTH}`);
      // p + sum (w / 255) (P p - p): the weights arrive normalised; the identity palette adds exactly zero.
      expect(src).toMatch(/- p\)/);
      expect(src).toMatch(/return p \+ sum;/);
    }
    // The colour pass's two keep `invariant gl_Position`, as pms1's do (the shadow pass's has it in neither).
    for (const src of [SKIN1_VERTEX_SHADER, litVertexGlsl('skin1')]) expect(src).toContain('invariant gl_Position;');
    // The lit vertex skins the normal and the tangent by the rotations alone, then turns them by the row.
    expect(litVertexGlsl('skin1')).toContain('v_normal = turned(skinDirection(a_normal.xyz));');
    expect(litVertexGlsl('skin1')).toContain('v_tangent = vec4(turned(skinDirection(a_tangent.xyz)), a_tangent.w);');
    // The fragment stage of skin1 is pms1's: the same inputs, the same terms.
    for (const masked of [false, true]) expect(litFragmentGlsl({ look: 'realistic-v1', layout: 'skin1', masked, pass: 'capture' })).toBe(litFragmentGlsl({ look: 'realistic-v1', layout: 'pms1', masked, pass: 'capture' }));
  });

  it('WebGL2: the skinned variant is the plain pms1 one with the skinning added and nothing else changed', () => {
    const strip = (src: string): string => src
      .replace(/\/\/ skin begin[\s\S]*?\/\/ skin end\n/, '')
      .replace(/skinPoint\(((?:[^()]|\([^()]*\))*)\)/g, '$1').replace(/skinDirection\(((?:[^()]|\([^()]*\))*)\)/g, '$1').replace(/ *fetchJoints\(\);\n/g, '');
    expect(strip(SKIN1_VERTEX_SHADER)).toBe(PMS1_VERTEX_SHADER);
    expect(strip(litVertexGlsl('skin1'))).toBe(litVertexGlsl('pms1'));
    expect(strip(shadowVertexGlsl('skin1'))).toBe(shadowVertexGlsl('pms1'));
  });

  it('WebGPU: palettes in one read-only storage buffer at group 3, the palette base an instance attribute, in the delta form', () => {
    for (const src of [SKIN1_WGSL, litModuleWgsl({ look: 'stylised-v1', layout: 'skin1', masked: true, pass: 'present' }), shadowModuleWgsl('skin1', false)]) {
      expect(src).toContain('@group(3) @binding(0) var<storage, read> palette: array<vec4<f32>>;');
      expect(src).toContain(`@location(${SKIN_LOC.palette}) paletteBase: u32`);
      expect(src).toMatch(/- p\)/);
      expect(src).toMatch(/return p \+ sum;/);
    }
    expect(SKIN1_WGSL).toContain('fn vs_skin1(');
  });
});

/* ----------------------------------------------------------------------------------------- the backends, faked */

type Method = (...a: never[]) => unknown;

/** A fake WebGL2 context: UPPER_CASE names are distinct constants, every call succeeds, the calls named in `recorded` are kept. */
function fakeGl() {
  const constants = new Map<string, number>();
  const constant = (name: string): number => {
    if (!constants.has(name)) constants.set(name, 0x1000 + constants.size);
    return constants.get(name)!;
  };
  const calls: { name: string; args: unknown[] }[] = [];
  const recorded = ['texStorage2D', 'texSubImage2D', 'bindTexture', 'activeTexture', 'vertexAttribIPointer', 'vertexAttribPointer', 'drawElementsInstanced', 'uniform1i', 'bufferData'];
  let n = 0;
  const methods: Record<string, Method> = {
    isContextLost: () => false,
    checkFramebufferStatus: () => constant('FRAMEBUFFER_COMPLETE'),
    getParameter: () => 4096,
    getExtension: () => null,
    getShaderInfoLog: () => '',
    getProgramInfoLog: () => '',
    getShaderParameter: () => true,
    getProgramParameter: () => true,
    getError: () => constant('NO_ERROR'),
    getUniformLocation: ((_p: unknown, name: string) => ({ name })) as Method,
  };
  for (const kind of ['Program', 'Shader', 'Buffer', 'Texture', 'Sampler', 'VertexArray', 'Framebuffer']) methods[`create${kind}`] = () => ({ kind, n: n++ });
  for (const name of recorded) methods[name] = ((...args: unknown[]) => void calls.push({ name, args })) as Method;
  const gl = new Proxy({ canvas: { width: 64, height: 64 } }, {
    get(target, name) {
      if (typeof name !== 'string') return undefined;
      if (name in target) return (target as Record<string, unknown>)[name];
      if (/^[A-Z0-9_]+$/.test(name)) return constant(name);
      return methods[name] ?? (() => ({}));
    },
  }) as Record<string, unknown>;
  return { gl, calls, c: (name: string) => gl[name] as number, named: (name: string) => calls.filter((x) => x.name === name).map((x) => x.args) };
}
const canvasWith = (getContext: () => unknown) => ({ width: 64, height: 64, getContext }) as unknown as HTMLCanvasElement;

/** The bend step's scene and frames: a two-joint bar and a blended quad, both `skin1`. */
const bend = () => buildSkinScene().bend;
/** A frame that draws the probe scene's rows only (no skinned row). */
const probe = () => buildProbeScene();

describe('the WebGL2 backend skins', () => {
  it('states the capability, takes skin1 and applyPoses under the shared rules, and reports the applied pose seq', async () => {
    const f = fakeGl();
    const ex = createPoofExecutor();
    const r = await ex.init({ api: 'webgl2', width: 64, height: 64, canvas: canvasWith(() => f.gl) });
    expect(r.ok && r.info.capabilities).toEqual({ skinning: true });
    const d = buildSkinScene().poseRefusals;
    expect(await ex.applyResources(d.resources)).toEqual({ ok: true, seq: 1 });
    expect(ex.applyWorld(d.world)).toMatchObject({ ok: true });
    expect(ex.applyPoses!(d.pose)).toEqual({ ok: true });
    expect(ex.stats().appliedPoseSeq).toBe(1);
    expect(ex.applyWorld(d.destroy)).toMatchObject({ ok: true });
    for (const refused of d.refused) expect([refused.name, ex.applyPoses!(refused.batch)]).toEqual([refused.name, { ok: false, refusal: { reason: refused.reason, index: refused.index } }]);
    expect(ex.stats().appliedPoseSeq).toBe(1);
    // Poses are data: a lost context still takes them.
    ex.forceLoss();
    expect(ex.applyPoses!(d.next)).toEqual({ ok: true });
    expect(ex.stats().appliedPoseSeq).toBe(2);
    ex.destroy();
  });

  it('a frame with no skinned row touches no palette; one with skinned rows uploads RGBA32F rows of palettes at unit 6 and points each skinned instance at its base', async () => {
    const f = fakeGl();
    const ex = createPoofExecutor();
    await ex.init({ api: 'webgl2', width: 64, height: 64, canvas: canvasWith(() => f.gl) });
    const p = probe();
    await ex.applyResources(p.resources);
    ex.applyWorld(p.world);
    f.calls.length = 0;
    expect(ex.render(p.frame)).toEqual({ drawn: true });
    const RGBA32F = f.c('RGBA32F');
    expect(f.named('texStorage2D').filter((a) => a[2] === RGBA32F)).toEqual([]);
    expect(f.named('activeTexture').filter((a) => a[0] === f.c('TEXTURE0') + PALETTE_UNIT)).toEqual([]);
    expect(f.named('vertexAttribIPointer').filter((a) => a[0] === SKIN_LOC.palette)).toEqual([]);
    // The probe's 104 rows in an instance buffer of 128: no palette bytes on top.
    expect([ex.stats().resourceBytes.instanceGpu, ex.stats().resourceBytes.instanceCpu]).toEqual([128 * 88, 128 * 88]);
    ex.destroy();

    const g = fakeGl();
    const sk = createPoofExecutor();
    await sk.init({ api: 'webgl2', width: 64, height: 64, canvas: canvasWith(() => g.gl) });
    const d = bend();
    await sk.applyResources(d.resources);
    sk.applyWorld(d.world);
    expect(sk.applyPoses!(d.pose)).toEqual({ ok: true });
    g.calls.length = 0;
    expect(sk.render(d.bent.frame)).toEqual({ drawn: true });
    const T2D = g.c('TEXTURE_2D');
    expect(g.named('texStorage2D').filter((a) => a[2] === g.c('RGBA32F'))).toEqual([[T2D, 1, g.c('RGBA32F'), PALETTE_WIDTH, 1]]);
    const uploads = g.named('texSubImage2D').filter((a) => a[7] === g.c('FLOAT'));
    expect(uploads.map((a) => a.slice(0, 8))).toEqual([[T2D, 0, 0, 0, PALETTE_WIDTH, 1, g.c('RGBA'), g.c('FLOAT')]]);
    // Two rows of two joints each: the bar's palette (identity, then the bend) and the blended quad's.
    const data = uploads[0][8] as Float32Array;
    expect(Array.from(data.subarray(0, 4 * PALETTE_FLOATS))).toEqual(Array.from(d.pose.matrices));
    // Each skinned group's instances are pointed at the bases buffer from their first instance on (WebGL2 has no base instance).
    const pointed = g.named('vertexAttribIPointer').filter((a) => a[0] === SKIN_LOC.palette);
    expect(pointed.every((a) => a[1] === 1 && a[2] === g.c('UNSIGNED_INT') && a[3] === 4)).toBe(true);
    // Two skinned groups (the bar's mesh, then the blended quad's), one row each: the second group's bases start at
    // instance 1, so its pointer's byte offset is 1 x 4.
    expect(pointed.map((a) => a[4])).toEqual([0, 4]);
    expect(g.named('activeTexture').some((a) => a[0] === g.c('TEXTURE0') + PALETTE_UNIT)).toBe(true);
    // The palette texture and the bases are counted as per-frame instance data.
    expect(sk.stats().resourceBytes.instanceGpu).toBeGreaterThan(64 * 88);
    sk.destroy();
  });
});

/* ------------------------------------------------------------------------------------------------- WebGPU, faked */

type Anything = Record<string, unknown>;
function anything(own: Anything = {}): Anything {
  return new Proxy(own, {
    get(t, name) {
      if (typeof name !== 'string' || name === 'then') return undefined;
      if (name in t) return t[name];
      return () => anything();
    },
  });
}

function fakeDevice() {
  const passCalls: { name: string; args: unknown[] }[] = [];
  const framePipelines: GPURenderPipelineDescriptor[] = [];
  const buffers: { label?: string; size: number; usage: number }[] = [];
  const writes: { buffer: Anything; bytes: number; data: unknown }[] = [];
  const layouts: GPUBindGroupLayoutDescriptor[] = [];
  const pass = (): Anything => anything(Object.fromEntries(
    ['setPipeline', 'setBindGroup', 'setVertexBuffer', 'setIndexBuffer', 'drawIndexed', 'draw', 'end'].map((name) => [name, (...args: unknown[]) => void passCalls.push({ name, args })]),
  ));
  const device = anything({
    lost: new Promise(() => {}),
    features: new Set(),
    limits: { maxTextureDimension2D: 8192 },
    queue: anything({
      writeBuffer: (buffer: Anything, _offset: number, data: ArrayBufferView | ArrayBuffer, dataOffset?: number, size?: number) => void writes.push({ buffer, bytes: size ?? data.byteLength, data: dataOffset === undefined ? data : { data, dataOffset } }),
    }),
    createRenderPipelineAsync: () => Promise.resolve(anything()),
    createRenderPipeline: (d: GPURenderPipelineDescriptor) => {
      framePipelines.push(d);
      return anything({ label: d.label });
    },
    createCommandEncoder: () => anything({ beginRenderPass: () => pass() }),
    createBindGroupLayout: (d: GPUBindGroupLayoutDescriptor) => {
      layouts.push(d);
      return anything({ label: d.label });
    },
    createBuffer: (d: { label?: string; size: number; usage: number }) => {
      buffers.push(d);
      return anything({ label: d.label, size: d.size, mapAsync: async () => {}, getMappedRange: () => new ArrayBuffer(d.size) });
    },
    pushErrorScope: () => {},
    popErrorScope: () => Promise.resolve(null),
  });
  return { device, passCalls, framePipelines, buffers, writes, layouts };
}

describe('the WebGPU backend skins', () => {
  afterEach(() => vi.unstubAllGlobals());

  async function opened() {
    const fake = fakeDevice();
    vi.stubGlobal('navigator', { gpu: { requestAdapter: async () => ({ info: { description: 'Fake GPU' }, features: new Set(), requestDevice: async () => fake.device }) } });
    const ex = createPoofExecutor();
    const r = await ex.init({ api: 'webgpu', width: 64, height: 64, canvas: canvasWith(() => anything()) });
    return { fake, ex, r };
  }

  it('states the capability and takes skin1 and applyPoses', async () => {
    const { ex, r } = await opened();
    expect(r.ok && r.info.capabilities).toEqual({ skinning: true });
    const d = bend();
    expect(await ex.applyResources(d.resources)).toEqual({ ok: true, seq: 1 });
    ex.applyWorld(d.world);
    expect(ex.applyPoses!(d.pose)).toEqual({ ok: true });
    expect(ex.stats().appliedPoseSeq).toBe(1);
    ex.destroy();
  });

  it('a frame with no skinned row sets no palette; a skinned group draws through a skin1 pipeline with its palette at group 3 and its bases as vertex buffer 2', async () => {
    const storage = (b: { usage: number }[]) => b.filter((x) => (x.usage & 0x80) !== 0);
    const plain = await opened();
    const p = probe();
    await plain.ex.applyResources(p.resources);
    plain.ex.applyWorld(p.world);
    plain.ex.render(p.frame);
    expect(plain.fake.passCalls.filter((c) => c.name === 'setBindGroup' && c.args[0] === 3)).toEqual([]);
    expect(plain.fake.passCalls.filter((c) => c.name === 'setVertexBuffer' && c.args[0] === 2)).toEqual([]);
    expect(storage(plain.fake.buffers)).toEqual([]);
    expect(plain.fake.framePipelines).toEqual([]);
    plain.ex.destroy();

    const { fake, ex } = await opened();
    const d = bend();
    expect(d.resources.commands.filter((c): c is MeshCommand => c.op === 'createMesh').map(skinJointCount)).toEqual([2, 2]);
    await ex.applyResources(d.resources);
    ex.applyWorld(d.world);
    expect(ex.applyPoses!(d.pose)).toEqual({ ok: true });
    ex.render(d.bent.frame);
    const skinPipeline = fake.framePipelines.find((x) => String(x.label).includes('skin1'));
    expect(skinPipeline?.vertex.entryPoint).toBe('vs_skin1');
    const vb = [...(skinPipeline?.vertex.buffers ?? [])] as GPUVertexBufferLayout[];
    expect(vb.map((b) => [b.arrayStride, b.stepMode])).toEqual([[32, 'vertex'], [88, 'instance'], [4, 'instance']]);
    expect(storage(fake.buffers).length).toBe(1);
    // Two skinned groups (two meshes): the palette group and the bases are set once in the pass.
    expect(fake.passCalls.filter((c) => c.name === 'setBindGroup' && c.args[0] === 3).length).toBe(1);
    expect(fake.passCalls.filter((c) => c.name === 'setVertexBuffer' && c.args[0] === 2).length).toBe(1);
    // The four joints of the two rows, as the pose gave them, written to the storage buffer.
    const paletteWrite = fake.writes.find((w) => (w.buffer as { label?: string }).label === 'poof palettes');
    expect(paletteWrite?.bytes).toBe(4 * PALETTE_FLOATS * 4);
    ex.destroy();
  });
});
