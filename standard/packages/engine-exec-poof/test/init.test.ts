/**
 * The backends' paths that need no GPU, on fake WebGL2 contexts and fake WebGPU devices: init answers, loss handling,
 * texture uploads level by level, the byte accounting, the viewport rule, init cleanup and error scopes. Node has no
 * DOM, no canvas and no GPU, so an absent API answers `api-unavailable` with a detail naming what is missing (an
 * exception is `init-failed`), and none may throw. The drawing itself is proven in a real browser by
 * `engine-trial/test/poofGl.test.ts`, `poofGpu.test.ts` and `poofWorld.test.ts`.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  defaultLights, defaultTints, BUSY_DETAIL, DESTROYED_IN_INIT, INITIALISING, NOT_INITIALISED, buildBoundary3Scene, buildProbeScene, buildSkinScene, frameViolation, emptyBatch, flatMaterial, identity, levelBytes, pms1Mesh, probeDestroyStep,
} from '@pof-std/engine-render3d';
import type { ResourceBatch, ResourceCommand, TextureCommand, TextureTarget, WorldChangeBatch } from '@pof-std/engine-render3d';
import { createPoofExecutor } from '../src/index.ts';

type FakeCanvas = HTMLCanvasElement;
type Method = (...a: never[]) => unknown;

/**
 * A minimal fake WebGL2 context: UPPER_CASE names are distinct constants, every call succeeds, readPixels writes
 * nothing (as on a lost context). It only needs to carry init through to a held context; `own` overrides methods.
 */
function fakeGl(own: Record<string, Method> = {}): Record<string, unknown> {
  const constants = new Map<string, number>();
  const constant = (name: string): number => {
    if (!constants.has(name)) constants.set(name, 0x1000 + constants.size);
    return constants.get(name)!;
  };
  const methods: Record<string, Method> = {
    isContextLost: () => false,
    checkFramebufferStatus: () => constant('FRAMEBUFFER_COMPLETE'),
    getParameter: () => 8,
    getExtension: () => null,
    getShaderInfoLog: () => '',
    getError: () => constant('NO_ERROR'),
    getProgramInfoLog: () => '',
    ...own,
  };
  return new Proxy({ canvas: { width: 256, height: 256 } }, {
    get(target, name) {
      if (typeof name !== 'string') return undefined;
      if (name in target) return (target as Record<string, unknown>)[name];
      if (/^[A-Z0-9_]+$/.test(name)) return constant(name);
      return methods[name] ?? (() => ({}));
    },
  }) as Record<string, unknown>;
}
const canvasWith = (getContext: () => unknown): FakeCanvas => ({ width: 256, height: 256, getContext }) as unknown as FakeCanvas;

/**
 * A fake WebGL2 context that records what it is asked: every GL object it creates and deletes, the calls named in
 * `RECORDED`, the extensions it was asked for, and `loseContext`. `extensions` are the ones it has; link number
 * `failLinkAt` fails. Every `getError` is counted (`errorChecks()`) and answers the next code of `errors`, a queue the
 * test may fill, or NO_ERROR when it is empty.
 */
const RECORDED = [
  'texStorage2D', 'compressedTexSubImage2D', 'texSubImage2D', 'texParameteri', 'drawElementsInstanced', 'bindSampler', 'samplerParameteri', 'bindTexture',
  'activeTexture', 'bindVertexArray', 'vertexAttribPointer', 'vertexAttribIPointer', 'samplerParameterf',
];
function recordingGl(o: { extensions?: string[]; failLinkAt?: number; maxTextureSize?: number; failSamplerAt?: number } = {}) {
  const calls: { name: string; args: unknown[] }[] = [];
  const created: object[] = [];
  const deleted: object[] = [];
  let links = 0;
  let lost = 0;
  const own: Record<string, Method> = {};
  for (const kind of ['Program', 'Shader', 'Buffer', 'Texture', 'Sampler', 'VertexArray', 'Framebuffer']) {
    own[`create${kind}`] = () => {
      const x = { kind, n: created.length };
      created.push(x);
      return x;
    };
    own[`delete${kind}`] = ((x: object) => {
      deleted.push(x);
    }) as Method;
  }
  let samplers = 0;
  const makeSampler = own.createSampler;
  own.createSampler = () => (++samplers === o.failSamplerAt ? null : makeSampler());
  own.getExtension = ((name: string) => {
    if (name === 'WEBGL_lose_context') return { loseContext: () => lost++ };
    return o.extensions?.includes(name) ? {} : null;
  }) as Method;
  own.getProgramParameter = () => ++links !== o.failLinkAt;
  own.getShaderParameter = () => true;
  own.getParameter = () => o.maxTextureSize ?? 4096;
  for (const name of RECORDED) {
    own[name] = ((...args: unknown[]) => {
      calls.push({ name, args });
    }) as Method;
  }
  let errorChecks = 0;
  const errors: number[] = [];
  own.getError = () => {
    errorChecks++;
    return errors.shift() ?? (gl.NO_ERROR as number);
  };
  const gl = fakeGl(own);
  return { gl, calls, created, deleted, lost: () => lost, c: (name: string) => gl[name] as number, errors, errorChecks: () => errorChecks };
}

/** Level byte arrays of `target` at `width` x `height`, `levels` of them, each filled with its level number. */
function levelsOf(target: TextureTarget, width: number, height: number, levels: number): Uint8Array[] {
  return Array.from({ length: levels }, (_, l) => new Uint8Array(levelBytes(target, width, height, l)).fill(l));
}
function texture(id: number, target: TextureTarget, width: number, height: number, levels: number, srgb = false): TextureCommand {
  return { op: 'createTexture', id, target, srgb, width, height, levels: levelsOf(target, width, height, levels) };
}
/**
 * A scene for the state filters: two quads (meshes 1 and 2), two textures, three materials (1 and 2 name texture 1 with
 * repeat, 3 names texture 2 with clamp) and the rows given as [mesh, material] pairs, one instance each.
 */
function filterScene(rows: readonly (readonly [number, number])[]): { resources: ResourceBatch; world: WorldChangeBatch } {
  const quad = (id: number) => pms1Mesh(id, [-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], [{ indices: [0, 1, 2, 0, 2, 3] }]);
  const material = (id: number, textureId: number, wrap: 'repeat' | 'clamp') => ({ ...flatMaterial(id, [255, 255, 255, 255]), textures: [textureId, 0, 0, 0, 0] as [number, number, number, number, number], wrap });
  const world = emptyBatch(1);
  world.create = {
    handles: Uint32Array.from(rows, (_, i) => i + 1), entityIds: Uint32Array.from(rows, (_, i) => 100 + i), meshes: Uint32Array.from(rows, (r) => r[0]),
    materials: Uint32Array.from(rows, (r) => r[1]), parts: new Uint32Array(rows.length), boundsRadii: new Float32Array(rows.length).fill(1), tints: defaultTints(rows.length), lights: defaultLights(rows.length),
    transforms: Float32Array.from(rows.flatMap(() => [...identity()])),
  };
  return {
    resources: { seq: 1, commands: [quad(1), quad(2), texture(1, 'rgba8', 2, 2, 1), texture(2, 'rgba8', 2, 2, 1), material(1, 1, 'repeat'), material(2, 1, 'repeat'), material(3, 2, 'clamp')] },
    world,
  };
}

/** A terrain mesh: three vertices of 20 bytes, two LODs of u32 indices (3 each). */
const TERRAIN: ResourceCommand = {
  op: 'createMesh', id: 1, layout: 'terrain', vertices: new Uint8Array(60),
  decode: { positionOffset: [0, 0, 0], positionScale: [1, 1, 1], uvOffset: [0, 0], uvScale: [1, 1] },
  lods: [{ indices: Uint32Array.of(0, 1, 2), parts: Uint32Array.of(0, 3) }, { indices: Uint32Array.of(0, 2, 1), parts: Uint32Array.of(0, 3) }],
};

describe('engine-exec-poof init without a GPU', () => {
  it('answers api-unavailable without a canvas and never throws', async () => {
    const r = await createPoofExecutor().init({ api: 'webgl2', width: 256, height: 256 });
    expect(r).toMatchObject({ ok: false, reason: 'api-unavailable' });
    expect(!r.ok && r.detail).toMatch(/canvas/);
  });

  it('answers api-unavailable when the canvas gives no WebGL2 context', async () => {
    const r = await createPoofExecutor().init({ api: 'webgl2', width: 256, height: 256, canvas: canvasWith(() => null) });
    expect(r).toMatchObject({ ok: false, reason: 'api-unavailable' });
    expect(!r.ok && r.detail).toMatch(/WebGL2 context/);
  });

  it('answers init-failed, not api-unavailable, when asking for the context throws', async () => {
    const canvas = canvasWith(() => {
      throw new Error('context creation exploded');
    });
    const r = await createPoofExecutor().init({ api: 'webgl2', width: 256, height: 256, canvas });
    expect(r).toMatchObject({ ok: false, reason: 'init-failed' });
    expect(!r.ok && r.detail).toMatch(/context creation exploded/);
  });

  it('answers api-unavailable for an api it does not draw, naming the api', async () => {
    const r = await createPoofExecutor().init({ api: 'cpu', width: 256, height: 256 });
    expect(r).toMatchObject({ ok: false, reason: 'api-unavailable' });
    expect(!r.ok && r.detail).toContain('cpu');
  });

  it('presentation: asks the context to multisample only for presentSamples 4, reports what it granted, counts the targets, and refuses any other count', async () => {
    const asked: unknown[] = [];
    // The context answers 4 for its own SAMPLES constant, as a multisampled default framebuffer does.
    const fake = (): Record<string, unknown> => {
      const gl: Record<string, unknown> = fakeGl({ getParameter: (p) => (p === gl.SAMPLES ? 4 : 4096) });
      return gl;
    };
    const open = async (presentSamples?: 1 | 4) => {
      const ex = createPoofExecutor();
      const canvas = canvasWith(((...args: unknown[]) => (asked.push(args[1]), fake())) as () => unknown);
      const r = await ex.init({ api: 'webgl2', width: 256, height: 256, canvas, ...(presentSamples ? { presentSamples } : {}) });
      return { ex, r };
    };
    const plain = await open();
    expect(plain.r.ok && plain.r.info.presentSamples).toBe(1);
    const hq = await open(4);
    expect(hq.r.ok && hq.r.info.presentSamples).toBe(4);
    expect(asked.map((a) => (a as WebGLContextAttributes).antialias)).toEqual([false, true]);
    // The multisampled colour and depth are counted: twice the depth estimate at four samples a pixel.
    const s = buildProbeScene();
    for (const { ex } of [plain, hq]) {
      expect((await ex.applyResources(s.resources)).ok).toBe(true);
      ex.applyWorld(s.world);
      ex.render({ ...s.frame, viewport: { width: 128, height: 64 } });
    }
    expect([plain.ex.stats().resourceBytes.presentTargetsGpu, hq.ex.stats().resourceBytes.presentTargetsGpu]).toEqual([128 * 64 * 4, 128 * 64 * 4 * 4 * 2]);
    const bad = await createPoofExecutor().init({ api: 'webgl2', width: 256, height: 256, canvas: canvasWith(fake), presentSamples: 2 as unknown as 4 });
    expect(bad).toEqual({ ok: false, reason: 'init-failed', detail: 'presentSamples must be 1 or 4, not 2' });
    for (const { ex } of [plain, hq]) ex.destroy();
  });

  it('after a context loss: isLost, capture rejects, applyResources fails, render draws nothing, the world and stats still answer', async () => {
    let lost = false;
    const fake = fakeGl({ isContextLost: () => lost, getParameter: () => 4096 });
    const ex = createPoofExecutor();
    const s = buildProbeScene();
    const canvas = canvasWith(() => fake);
    expect(await ex.init({ api: 'webgl2', width: 256, height: 256, canvas })).toMatchObject({ ok: true });
    expect((await ex.applyResources(s.resources)).ok).toBe(true);
    ex.applyWorld(s.world);
    expect(ex.render({ ...s.frame, viewport: { width: 128, height: 64 } })).toEqual({ drawn: true });
    expect([canvas.width, canvas.height]).toEqual([128, 64]); // render resized the canvas to the viewport
    expect(ex.stats().resourceBytes).toMatchObject({ presentTargetsGpu: 128 * 64 * 4, captureTargetsGpu: 0 });
    expect(ex.isLost()).toBe(false);
    lost = true;
    expect(ex.isLost()).toBe(true);
    await expect(ex.capture(s.frame)).rejects.toThrow(/context is lost/);
    expect(ex.render(s.frame)).toEqual({ drawn: false });
    expect(ex.stats().lastRenderError).toEqual({ frame: s.frame.frame, message: 'the WebGL2 context is lost' });
    expect(await ex.applyResources({ seq: 2, commands: [] })).toEqual({ ok: false, reason: 'failed', detail: 'the WebGL2 context is lost' });
    expect(ex.applyWorld(probeDestroyStep(s).world)).toEqual({ ok: true, revision: 2 });
    lost = false; // a context the browser restores does not make the executor un-lost
    expect(ex.isLost()).toBe(true);
    ex.destroy();
  });

  it('at boundary version 2: reports rgba8 alone without extensions, takes rgba8 textures, refuses a target it lacks, answers busy, and forceLoss loses the context', async () => {
    let loseCalls = 0;
    const fake = fakeGl({ getExtension: (name) => (name === 'WEBGL_lose_context' ? { loseContext: () => loseCalls++ } : null), getParameter: () => 4096 });
    const ex = createPoofExecutor();
    const r = await ex.init({ api: 'webgl2', width: 256, height: 256, canvas: canvasWith(() => fake) });
    expect(r).toMatchObject({ ok: true, info: { textureTargets: ['rgba8'], maxTextureSize: 4096 } });
    expect(r.ok && r.info.features).not.toContain('boundary-v1-drawing');
    const s = buildProbeScene();
    const first = ex.applyResources(s.resources);
    expect(await ex.applyResources({ seq: 2, commands: [] })).toEqual({ ok: false, reason: 'busy', detail: BUSY_DETAIL });
    expect(await first).toEqual({ ok: true, seq: 1 });
    const bc7 = await ex.applyResources({ seq: 2, commands: [texture(1, 'bc7', 8, 8, 1)] });
    expect(bc7).toMatchObject({ ok: false, reason: 'failed', detail: 'command 0: texture target bc7 is not supported by this executor' });
    expect(await ex.applyResources({ seq: 2, commands: [texture(1, 'rgba8', 2, 2, 1)] })).toEqual({ ok: true, seq: 2 });
    // A material naming a held texture is ready; once the texture is released its rows skip.
    const named = { ...flatMaterial(4, [255, 255, 255, 255]), textures: [1, 0, 0, 0, 0] as [number, number, number, number, number] };
    expect(await ex.applyResources({ seq: 3, commands: [named] })).toEqual({ ok: true, seq: 3 });
    ex.applyWorld(s.world);
    ex.render(s.frame);
    expect(ex.stats()).toMatchObject({ instances: 104, skippedInstances: 0, ignoredHandles: 0 });
    expect(await ex.applyResources({ seq: 4, commands: [{ op: 'release', kind: 'texture', id: 1 }] })).toEqual({ ok: true, seq: 4 });
    ex.render(s.frame);
    expect(ex.stats()).toMatchObject({ instances: 103, skippedInstances: 1, ignoredHandles: 0 });
    expect(ex.isLost()).toBe(false);
    ex.forceLoss();
    expect(loseCalls).toBe(1);
    expect(ex.isLost()).toBe(true);
    expect(ex.render({ ...s.frame, frame: 9 })).toEqual({ drawn: false });
    expect(ex.stats().lastRenderError).toEqual({ frame: 9, message: 'the WebGL2 context is lost' });
    await expect(ex.capture(s.frame)).rejects.toThrow(/lost/);
    ex.destroy();
    expect(() => ex.forceLoss()).toThrow(NOT_INITIALISED);
  });

  it('skins (character motion Task 10): reports the capability, has applyPoses, and takes a skin1 mesh', async () => {
    const fake = fakeGl({ getParameter: () => 4096 });
    const ex = createPoofExecutor();
    const r = await ex.init({ api: 'webgl2', width: 64, height: 64, canvas: canvasWith(() => fake) });
    expect(r.ok && r.info.capabilities).toEqual({ skinning: true });
    expect(typeof ex.applyPoses).toBe('function');
    const { skinned } = buildSkinScene().unsupported;
    expect(await ex.applyResources(skinned)).toEqual({ ok: true, seq: 1 });
    expect(ex.stats().appliedPoseSeq).toBe(0);
    ex.destroy();
  });

  it('before a successful init and after destroy every method but init and destroy fails with executor is not initialised', async () => {
    const ex = createPoofExecutor();
    const s = buildProbeScene();
    const check = async () => {
      for (const call of [() => ex.applyWorld(s.world), () => ex.applyPoses!(buildSkinScene().bend.pose), () => ex.render(s.frame), () => ex.stats(), () => ex.isLost()]) {
        expect(call).toThrow(NOT_INITIALISED);
      }
      await expect(ex.applyResources(s.resources)).rejects.toThrow(NOT_INITIALISED);
      await expect(ex.capture(s.frame)).rejects.toThrow(NOT_INITIALISED);
    };
    ex.destroy();
    await check();
    expect((await ex.init({ api: 'webgl2', width: 256, height: 256 })).ok).toBe(false); // no canvas: still uninitialised
    await check();
  });
});

describe('engine-exec-poof WebGL2 resources on a recording context', () => {
  it.each([false, true])('draws the inside of garments only when requested, doubleSidedSkin=%s', async doubleSidedSkin => {
    let culling = false;
    const draws: boolean[] = [], sources: string[] = [];
    const gl = fakeGl({
      getParameter: () => 4096,
      enable: (cap: number) => { if (cap === gl.CULL_FACE) culling = true; },
      disable: (cap: number) => { if (cap === gl.CULL_FACE) culling = false; },
      drawElementsInstanced: () => draws.push(culling),
      shaderSource: (_shader: unknown, source: string) => sources.push(source),
    });
    const ex = createPoofExecutor({ doubleSidedSkin });
    expect((await ex.init({ api: 'webgl2', width: 64, height: 64, canvas: canvasWith(() => gl) })).ok).toBe(true);
    const d = buildSkinScene().identity;
    expect((await ex.applyResources(d.resources)).ok).toBe(true);
    expect(ex.applyWorld(d.world).ok).toBe(true);
    const [bar, garment] = d.pairs[1];
    for (const f of [garment, bar]) {
      expect(ex.render(f)).toEqual({ drawn: true });
      await ex.capture(f);
    }
    expect(draws).toEqual([!doubleSidedSkin, !doubleSidedSkin, true, true]);
    expect(sources.filter(s => s.includes('!gl_FrontFacing'))).toHaveLength(doubleSidedSkin ? 2 : 0);
    ex.destroy();
  });

  it('uses the flat sky on lit render and capture only, keeping debug and unlit black', async () => {
    const clearColor = vi.fn(), clearBufferfv = vi.fn(), drawArrays = vi.fn();
    const gl = fakeGl({ clearColor, clearBufferfv, drawArrays, getParameter: () => 4096 });
    const setup = { api: 'webgl2', width: 64, height: 64, canvas: canvasWith(() => gl) } as const;
    for (const n of [-0.01, NaN, 1.01]) {
      const bad = createPoofExecutor({ skyClear: [1, n, 0] });
      expect(await bad.init(setup)).toMatchObject({ ok: false, reason: 'init-failed' });
    }
    const ex = createPoofExecutor({ skyClear: [0.2, 0.3, 0.8] });
    expect((await ex.init(setup)).ok).toBe(true);
    const d = buildBoundary3Scene().diffuse;
    expect((await ex.applyResources(d.resources)).ok).toBe(true);
    expect(ex.applyWorld(d.world).ok).toBe(true);
    const frame = d.views[0].frame;
    expect(ex.render(frame)).toEqual({ drawn: true });
    expect(clearColor).toHaveBeenLastCalledWith(0.2, 0.3, 0.8, 1);
    await ex.capture(frame);
    expect(clearBufferfv).toHaveBeenCalledWith(gl.COLOR, 0, [0.2, 0.3, 0.8, 1]);
    expect(drawArrays).not.toHaveBeenCalled();
    expect(ex.render({ ...frame, debugOutput: { kind: 'normal' } })).toEqual({ drawn: true });
    expect(clearColor).toHaveBeenLastCalledWith(0, 0, 0, 1);
    const { lighting: _lighting, ...plain } = frame;
    await ex.capture(plain);
    expect(clearBufferfv).toHaveBeenCalledWith(gl.COLOR, 0, [0, 0, 0, 1]);
    ex.destroy();
  });

  it('reports each compressed target whose extension is present', async () => {
    const all = recordingGl({ extensions: ['EXT_texture_compression_bptc', 'WEBGL_compressed_texture_astc', 'WEBGL_compressed_texture_etc'] });
    const r = await createPoofExecutor().init({ api: 'webgl2', width: 64, height: 64, canvas: canvasWith(() => all.gl) });
    expect(r).toMatchObject({ ok: true, info: { textureTargets: ['bc7', 'astc4x4', 'etc2', 'rgba8'] } });
    const etc = recordingGl({ extensions: ['WEBGL_compressed_texture_etc'] });
    const r2 = await createPoofExecutor().init({ api: 'webgl2', width: 64, height: 64, canvas: canvasWith(() => etc.gl) });
    expect(r2).toMatchObject({ ok: true, info: { textureTargets: ['etc2', 'rgba8'] } });
  });

  it('uploads every level with its own size into exactly that many levels, in the sRGB format when srgb, with TEXTURE_MAX_LEVEL the last level', async () => {
    const f = recordingGl({ extensions: ['EXT_texture_compression_bptc'] });
    const ex = createPoofExecutor();
    expect(await ex.init({ api: 'webgl2', width: 64, height: 64, canvas: canvasWith(() => f.gl) })).toMatchObject({ ok: true });
    f.calls.length = 0;
    expect(await ex.applyResources({ seq: 1, commands: [texture(1, 'bc7', 8, 8, 4, true), texture(2, 'rgba8', 4, 2, 3)] })).toEqual({ ok: true, seq: 1 });
    const T2D = f.c('TEXTURE_2D');
    const named = (n: string) => f.calls.filter((x) => x.name === n).map((x) => x.args.map((a) => (a instanceof Uint8Array ? `${a.length} bytes of ${a[0]}` : a)));
    expect(named('texStorage2D')).toEqual([[T2D, 4, 0x8e8d, 8, 8], [T2D, 3, 0x8058, 4, 2]]);
    expect(named('compressedTexSubImage2D')).toEqual([
      [T2D, 0, 0, 0, 8, 8, 0x8e8d, '64 bytes of 0'],
      [T2D, 1, 0, 0, 4, 4, 0x8e8d, '16 bytes of 1'],
      [T2D, 2, 0, 0, 2, 2, 0x8e8d, '16 bytes of 2'],
      [T2D, 3, 0, 0, 1, 1, 0x8e8d, '16 bytes of 3'],
    ]);
    const [RGBA, UB] = [f.c('RGBA'), f.c('UNSIGNED_BYTE')];
    expect(named('texSubImage2D')).toEqual([
      [T2D, 0, 0, 0, 4, 2, RGBA, UB, '32 bytes of 0'],
      [T2D, 1, 0, 0, 2, 1, RGBA, UB, '8 bytes of 1'],
      [T2D, 2, 0, 0, 1, 1, RGBA, UB, '4 bytes of 2'],
    ]);
    const maxLevel = named('texParameteri').filter((a) => a[1] === f.c('TEXTURE_MAX_LEVEL')).map((a) => a[2]);
    expect(maxLevel).toEqual([3, 2]);
    expect(ex.stats().resourceBytes).toMatchObject({ textureGpu: 64 + 16 * 3 + 32 + 8 + 4, meshGpu: 0 });
    ex.destroy();
  });

  it('counts meshGpu as vertex plus every LOD\'s index bytes and textureGpu as the level bytes held, after create, replace and release', async () => {
    const f = recordingGl();
    const ex = createPoofExecutor();
    expect(await ex.init({ api: 'webgl2', width: 64, height: 64, canvas: canvasWith(() => f.gl) })).toMatchObject({ ok: true });
    const s = buildProbeScene();
    expect(await ex.applyResources({ seq: 1, commands: [...s.resources.commands, texture(1, 'rgba8', 8, 8, 4)] })).toEqual({ ok: true, seq: 1 });
    // The probe quad: 4 vertices of 24 bytes, 6 u16 indices.
    expect(ex.stats().resourceBytes).toMatchObject({ meshGpu: 96 + 12, textureGpu: 256 + 64 + 16 + 4 });
    const before = f.deleted.length;
    expect(await ex.applyResources({ seq: 2, commands: [TERRAIN, texture(1, 'rgba8', 4, 4, 1)] })).toEqual({ ok: true, seq: 2 });
    expect(ex.stats().resourceBytes).toMatchObject({ meshGpu: 60 + 12 + 12, textureGpu: 64 });
    expect(f.deleted.length).toBeGreaterThan(before); // the replaced mesh and texture were deleted at commit
    // A refused batch changes nothing.
    expect(await ex.applyResources({ seq: 3, commands: [texture(2, 'rgba8', 4, 4, 1), { op: 'release', kind: 'mesh', id: 9 }] })).toMatchObject({ ok: false, reason: 'unknown-id' });
    expect(ex.stats().resourceBytes).toMatchObject({ meshGpu: 84, textureGpu: 64 });
    expect(await ex.applyResources({ seq: 3, commands: [{ op: 'release', kind: 'texture', id: 1 }, { op: 'release', kind: 'mesh', id: 1 }] })).toEqual({ ok: true, seq: 3 });
    expect(ex.stats().resourceBytes).toMatchObject({ meshGpu: 0, textureGpu: 0 });
    ex.destroy();
  });

  it('draws a row\'s part at its LOD with the index width it arrived with, and culls back faces', async () => {
    const f = recordingGl();
    const ex = createPoofExecutor();
    expect(await ex.init({ api: 'webgl2', width: 64, height: 64, canvas: canvasWith(() => f.gl) })).toMatchObject({ ok: true });
    const s = buildProbeScene();
    await ex.applyResources(s.resources);
    ex.applyWorld(s.world);
    f.calls.length = 0;
    ex.render(s.frame);
    const draws = f.calls.filter((x) => x.name === 'drawElementsInstanced').map((x) => x.args);
    // Materials 1, 2, 4, 3 in first-seen order; 6 u16 indices from offset 0 each.
    expect(draws).toEqual([1, 101, 1, 1].map((n) => [f.c('TRIANGLES'), 6, f.c('UNSIGNED_SHORT'), 0, n]));
    await ex.applyResources({ seq: 2, commands: [TERRAIN] });
    f.calls.length = 0;
    ex.render({ ...s.frame, draw: { handles: s.frame.draw!.handles, lods: new Uint8Array(s.frame.draw!.handles.length).fill(7) } });
    const terrain = f.calls.filter((x) => x.name === 'drawElementsInstanced').map((x) => x.args);
    expect(terrain[0]).toEqual([f.c('TRIANGLES'), 3, f.c('UNSIGNED_INT'), 0, 1]);
    ex.destroy();
  });

  it('at boundary version 3 it draws lit: no boundary-v2-drawing, its programs linked per variant and counted, and every frame rule', async () => {
    const f = recordingGl({ maxTextureSize: 512 });
    const ex = createPoofExecutor();
    const INIT3 = { api: 'webgl2' as const, width: 64, height: 64, canvas: canvasWith(() => f.gl) };
    const r = await ex.init(INIT3);
    expect(r.ok && r.info.features).not.toContain('boundary-v2-drawing');
    expect(r.ok && r.info.features).not.toContain('no-shadow-map');
    expect(r.ok && r.info.maxAnisotropy).toBe(1); // no EXT_texture_filter_anisotropic on this context
    const s = buildProbeScene();
    expect(ex.stats().passes).toEqual({}); // no frame yet
    expect(ex.stats().pipelines).toBe(4); // the unlit, opaque programs: two layouts, for the canvas and for a capture
    expect(await ex.applyResources(s.resources)).toEqual({ ok: true, seq: 1 });
    ex.applyWorld(s.world);
    expect(ex.render(s.frame)).toEqual({ drawn: true });
    const st = ex.stats();
    expect(st.passes).toEqual({ colour: { drawCalls: st.drawCalls, triangles: st.triangles, instances: st.instances } });
    expect(st.pipelines).toBe(4); // an unlit frame of opaque materials links nothing
    expect(st.resourceBytes.shadowMapGpu).toBe(0); // no frame with a shadow block yet
    // The look check and the other frame rules are the shared ones, in the shared words.
    const lit = buildBoundary3Scene();
    const max = r.ok ? r.info.maxTextureSize : 0;
    const refusedFrames = [
      { ...lit.unknownLook.refused, viewport: s.frame.viewport }, { ...lit.wrongLookHash.refused, viewport: s.frame.viewport },
      { ...s.frame, frame: 77, shadow: lit.shadow.views[0].frame.shadow! }, { ...s.frame, frame: 78, debugOutput: { kind: 'normal' as const } },
    ];
    for (const f of refusedFrames) {
      const why = frameViolation(f, { maxTextureSize: max }) as string;
      expect(why).toBeDefined();
      expect(ex.render(f)).toEqual({ drawn: false });
      expect(ex.stats().lastRenderError).toEqual({ frame: f.frame, message: why });
      await expect(ex.capture(f)).rejects.toThrow(why);
    }
    // A lit frame links its look's variant for the layout and pass it draws, and the look's sky for that pass, once.
    const diffuse = { ...lit.diffuse.views[0].frame, draw: undefined, viewport: s.frame.viewport };
    expect(ex.render(diffuse)).toEqual({ drawn: true });
    expect(ex.stats().lastRenderError).toBeUndefined();
    expect(ex.stats().pipelines).toBe(6);
    expect(ex.render({ ...diffuse, frame: diffuse.frame + 1 })).toEqual({ drawn: true });
    expect(ex.stats().pipelines).toBe(6);
    ex.destroy();
  });

  it('a frame with a shadow block draws the shadow map first: one depth texture made once per size, its casters with no face culled, the pass counted, its program linked once', async () => {
    const f = recordingGl();
    const ex = createPoofExecutor();
    expect((await ex.init({ api: 'webgl2', width: 64, height: 64, canvas: canvasWith(() => f.gl) })).ok).toBe(true);
    const d = buildBoundary3Scene().shadow;
    expect(await ex.applyResources(d.resources)).toEqual({ ok: true, seq: 1 });
    expect(ex.applyWorld(d.world).ok).toBe(true);
    const frame = d.views[0].frame;
    const depthMaps = () => f.calls.filter((x) => x.name === 'texStorage2D' && x.args[2] === f.c('DEPTH_COMPONENT32F'));
    const draws = () => f.calls.filter((x) => x.name === 'drawElementsInstanced').length;
    f.calls.length = 0;
    expect(ex.render(frame)).toEqual({ drawn: true });
    expect(depthMaps().map((x) => x.args.slice(1))).toEqual([[1, f.c('DEPTH_COMPONENT32F'), 64, 64]]);
    const st = ex.stats();
    // Three casters of one mesh, LOD and part, all opaque: one group. The colour pass draws the two receivers.
    expect(st.passes.shadow).toEqual({ drawCalls: 1, triangles: 6, instances: 3 });
    expect(st.passes.colour).toEqual({ drawCalls: st.drawCalls, triangles: st.triangles, instances: 2 });
    expect(st.resourceBytes.shadowMapGpu).toBe(64 * 64 * 4);
    // The look's surface variant, its sky and the opaque pms1 shadow program: three past the four of init.
    expect(st.pipelines).toBe(7);
    expect(draws()).toBe(3); // the shadow pass's one group, then the colour pass's two (one per material)
    // The same size again makes no map and links nothing; another size makes a new one and deletes the old.
    f.calls.length = 0;
    expect(ex.render({ ...frame, frame: frame.frame + 10 })).toEqual({ drawn: true });
    expect(depthMaps()).toEqual([]);
    expect(ex.stats().pipelines).toBe(7);
    const before = f.deleted.length;
    const bigger = { ...frame, frame: frame.frame + 11, shadow: { ...frame.shadow!, mapSize: 128, texelWorld: 4 / 128 } };
    expect(ex.render(bigger)).toEqual({ drawn: true });
    expect(depthMaps().map((x) => x.args.slice(3))).toEqual([[128, 128]]);
    expect(f.deleted.length).toBe(before + 2); // the old map's texture and framebuffer
    expect(ex.stats().resourceBytes.shadowMapGpu).toBe(128 * 128 * 4);
    // A frame without a shadow block runs no shadow pass and keeps the map.
    const { shadow: _s, ...plain } = frame;
    expect(ex.render({ ...plain, frame: frame.frame + 12 })).toEqual({ drawn: true });
    expect(ex.stats().passes.shadow).toBeUndefined();
    expect(ex.stats().resourceBytes.shadowMapGpu).toBe(128 * 128 * 4);
    ex.destroy();
  });

  it('a lit frame samples with min(look.anisotropy, the device limit) and an unlit one without anisotropy; each anisotropy has its own sampler pair', async () => {
    const f = recordingGl({ extensions: ['EXT_texture_filter_anisotropic'] });
    const ex = createPoofExecutor();
    const r = await ex.init({ api: 'webgl2', width: 64, height: 64, canvas: canvasWith(() => f.gl) });
    // The recording context answers 4096 for every limit, so the device's anisotropy limit is 4096 here.
    expect(r.ok && r.info.maxAnisotropy).toBe(4096);
    const lit = buildBoundary3Scene();
    const d = lit.diffuse;
    expect(await ex.applyResources(d.resources)).toEqual({ ok: true, seq: 1 });
    expect(ex.applyWorld(d.world).ok).toBe(true);
    const anisotropy = () => f.calls.filter((x) => x.name === 'samplerParameterf' && x.args[1] === 0x84fe).map((x) => x.args[2]);
    // Init made the unlit pair only, with no anisotropy set.
    expect(anisotropy()).toEqual([]);
    const { lighting: _lighting, ...unlit } = d.views[0].frame;
    expect(ex.render(unlit)).toEqual({ drawn: true });
    expect(anisotropy()).toEqual([]);
    const sampled = (): unknown[] => f.calls.filter((x) => x.name === 'bindSampler').map((x) => x.args[1]);
    const unlitSamplers = new Set(sampled());
    f.calls.length = 0;
    expect(ex.render(d.views[0].frame)).toEqual({ drawn: true });
    // The realistic look asks for 4: its repeat and clamp samplers are made with 4, the first time a lit frame draws.
    expect(anisotropy()).toEqual([4, 4]);
    expect(sampled().some((smp) => unlitSamplers.has(smp))).toBe(false);
    f.calls.length = 0;
    expect(ex.render({ ...d.views[0].frame, frame: 999 })).toEqual({ drawn: true });
    expect(anisotropy()).toEqual([]); // made once
    ex.destroy();
  });

  it('refuses a viewport side of 0 or above MAX_TEXTURE_SIZE: render answers drawn: false naming it, capture rejects, nothing is resized', async () => {
    const f = recordingGl({ maxTextureSize: 512 });
    const ex = createPoofExecutor();
    const canvas = canvasWith(() => f.gl);
    expect(await ex.init({ api: 'webgl2', width: 64, height: 64, canvas })).toMatchObject({ ok: true });
    const s = buildProbeScene();
    for (const viewport of [{ width: 0, height: 64 }, { width: 64, height: 513 }]) {
      expect(ex.render({ ...s.frame, frame: 7, viewport })).toEqual({ drawn: false });
      expect(ex.stats().lastRenderError).toEqual({ frame: 7, message: expect.stringMatching(/viewport/) });
      await expect(ex.capture({ ...s.frame, viewport })).rejects.toThrow(/viewport/);
      expect([canvas.width, canvas.height]).toEqual([256, 256]);
    }
    expect(ex.render({ ...s.frame, frame: 8, viewport: { width: 512, height: 512 } })).toEqual({ drawn: true });
    expect(ex.stats().lastRenderError).toBeUndefined();
    ex.destroy();
  });

  it('a target the context lacks is refused in command order (R28): failed before a release of an unknown id, unknown-id when swapped', async () => {
    const f = recordingGl(); // no compression extension: bc7 is not listed
    const ex = createPoofExecutor();
    expect(await ex.init({ api: 'webgl2', width: 64, height: 64, canvas: canvasWith(() => f.gl) })).toMatchObject({ ok: true, info: { textureTargets: ['rgba8'] } });
    const release = { op: 'release' as const, kind: 'mesh' as const, id: 9 };
    expect(await ex.applyResources({ seq: 1, commands: [texture(1, 'bc7', 4, 4, 1), release] })).toEqual({
      ok: false, reason: 'failed', detail: 'command 0: texture target bc7 is not supported by this executor',
    });
    expect(await ex.applyResources({ seq: 1, commands: [release, texture(1, 'bc7', 4, 4, 1)] })).toMatchObject({ ok: false, reason: 'unknown-id' });
    expect(f.calls.filter((x) => x.name === 'texStorage2D' && x.args[1] !== 1)).toEqual([]); // nothing was created for it
    expect(ex.stats()).toMatchObject({ appliedResourceSeq: 0, resourceBytes: { textureGpu: 0 } });
    ex.destroy();
  });

  it('binds a texture, a sampler and a vertex array only when it differs from what is bound, and re-points a mesh\'s instance attributes only when its offset changed', async () => {
    const f = recordingGl();
    const ex = createPoofExecutor();
    expect(await ex.init({ api: 'webgl2', width: 64, height: 64, canvas: canvasWith(() => f.gl) })).toMatchObject({ ok: true });
    const s = buildProbeScene();
    // Four groups in plan order: (mesh 1, material 1), (mesh 1, material 2), (mesh 2, material 2), (mesh 2, material 3).
    const four = filterScene([[1, 1], [1, 2], [2, 2], [2, 3]]);
    expect(await ex.applyResources(four.resources)).toEqual({ ok: true, seq: 1 });
    expect(ex.applyWorld(four.world).ok).toBe(true);
    const count = (name: string): number => f.calls.filter((x) => x.name === name).length;
    for (let frame = 1; frame <= 2; frame++) {
      f.calls.length = 0;
      expect(ex.render({ ...s.frame, frame, draw: undefined })).toEqual({ drawn: true });
      expect(count('drawElementsInstanced')).toBe(4);
      // The first group binds all five units (texture 1 and four blanks); material 2 changes nothing; material 3 changes unit 0.
      expect([frame, count('bindTexture'), count('activeTexture')]).toEqual([frame, 6, 6]);
      // Five samplers for the first group (repeat), five more when material 3 switches to clamp.
      expect([frame, count('bindSampler')]).toEqual([frame, 10]);
      // Mesh 1's vertex array, mesh 2's, and the unbind at the end.
      expect([frame, count('bindVertexArray')]).toEqual([frame, 3]);
      // Two groups share each vertex array at different instance offsets, so each group re-points it: 4 x (4 + 3), and 4 ids.
      expect([frame, count('vertexAttribPointer'), count('vertexAttribIPointer')]).toEqual([frame, 28, 4]);
    }
    ex.destroy();

    // One group per mesh: each vertex array keeps its instance offset from frame to frame, so the second frame points nothing.
    const g = recordingGl();
    const ex2 = createPoofExecutor();
    expect(await ex2.init({ api: 'webgl2', width: 64, height: 64, canvas: canvasWith(() => g.gl) })).toMatchObject({ ok: true });
    const two = filterScene([[1, 1], [2, 1]]);
    await ex2.applyResources(two.resources);
    ex2.applyWorld(two.world);
    const pointed = (): number => g.calls.filter((x) => x.name === 'vertexAttribPointer' || x.name === 'vertexAttribIPointer').length;
    g.calls.length = 0;
    ex2.render({ ...s.frame, frame: 1, draw: undefined });
    expect(pointed()).toBe(16); // per group: the four matrix columns, the factor, the row tint, the light sample and the entity id
    g.calls.length = 0;
    ex2.render({ ...s.frame, frame: 2, draw: undefined });
    expect(pointed()).toBe(0);
    // A capture between two frames draws the same groups at the same offsets: still nothing to re-point.
    await ex2.capture({ ...s.frame, draw: undefined });
    g.calls.length = 0;
    ex2.render({ ...s.frame, frame: 3, draw: undefined });
    expect(pointed()).toBe(0);
    ex2.destroy();
  });

  it('checks the GL error flag exactly once per resource batch, once per render and once per capture (R41)', async () => {
    const f = recordingGl();
    const ex = createPoofExecutor();
    expect(await ex.init({ api: 'webgl2', width: 64, height: 64, canvas: canvasWith(() => f.gl) })).toMatchObject({ ok: true });
    const s = buildProbeScene();
    const checksOf = async (run: () => unknown): Promise<number> => {
      const before = f.errorChecks();
      await run();
      return f.errorChecks() - before;
    };
    // One batch of a mesh, four materials and two textures: one check after all its uploads, not one per object.
    expect(await checksOf(() => ex.applyResources({ seq: 1, commands: [...s.resources.commands, texture(1, 'rgba8', 8, 8, 4), texture(2, 'rgba8', 4, 4, 1)] }))).toBe(1);
    ex.applyWorld(s.world);
    expect(await checksOf(() => ex.render(s.frame))).toBe(1);
    expect(await checksOf(() => ex.capture(s.frame))).toBe(1);
    // A batch the ledger refuses uploads nothing and checks nothing.
    expect(await checksOf(() => ex.applyResources({ seq: 9, commands: [] }))).toBe(0);
    ex.destroy();
  });

  it('a GL error after a batch\'s uploads fails the batch whole and deletes what it made; the flag is drained, so the next batch is judged alone', async () => {
    const f = recordingGl();
    const ex = createPoofExecutor();
    expect(await ex.init({ api: 'webgl2', width: 64, height: 64, canvas: canvasWith(() => f.gl) })).toMatchObject({ ok: true });
    const s = buildProbeScene();
    const made = f.created.length;
    const batch = { seq: 1, commands: [...s.resources.commands, texture(1, 'rgba8', 8, 8, 4)] };
    f.errors.push(0x0505, 0x0502); // OUT_OF_MEMORY, then INVALID_OPERATION: two flags were set
    expect(await ex.applyResources(batch)).toEqual({ ok: false, reason: 'failed', detail: 'GL error 0x505 while uploading the batch' });
    expect(f.errors).toEqual([]); // both flags were read
    expect(f.created.slice(made).filter((x) => !f.deleted.includes(x))).toEqual([]);
    expect(ex.stats()).toMatchObject({ appliedResourceSeq: 0, resourceBytes: { meshGpu: 0, textureGpu: 0 } });
    expect(await ex.applyResources(batch)).toEqual({ ok: true, seq: 1 });
    ex.destroy();
  });

  it('a GL error while drawing: render answers drawn: false naming it, capture rejects, and the next frame is judged alone', async () => {
    const f = recordingGl();
    const ex = createPoofExecutor();
    expect(await ex.init({ api: 'webgl2', width: 64, height: 64, canvas: canvasWith(() => f.gl) })).toMatchObject({ ok: true });
    const s = buildProbeScene();
    await ex.applyResources(s.resources);
    ex.applyWorld(s.world);
    f.errors.push(0x0502, 0x0501);
    expect(ex.render({ ...s.frame, frame: 4 })).toEqual({ drawn: false });
    expect(ex.stats().lastRenderError).toEqual({ frame: 4, message: 'GL error 0x502 while drawing to the canvas' });
    expect(ex.render({ ...s.frame, frame: 5 })).toEqual({ drawn: true });
    f.errors.push(0x0506);
    await expect(ex.capture(s.frame)).rejects.toThrow('capture failed: GL error 0x506 while drawing');
    await expect(ex.capture(s.frame)).resolves.toMatchObject({ width: 256, height: 256 });
    ex.destroy();
  });

  it('after a frame that ran out of memory the next frame makes its own instance buffer, shadow map and capture target, and draws', async () => {
    const f = recordingGl();
    const ex = createPoofExecutor();
    expect((await ex.init({ api: 'webgl2', width: 64, height: 64, canvas: canvasWith(() => f.gl) })).ok).toBe(true);
    const d = buildBoundary3Scene().shadow;
    expect(await ex.applyResources(d.resources)).toEqual({ ok: true, seq: 1 });
    expect(ex.applyWorld(d.world).ok).toBe(true);
    const frame = d.views[0].frame;
    const maps = () => f.calls.filter((x) => x.name === 'texStorage2D' && x.args[2] === f.c('DEPTH_COMPONENT32F')).length;
    const targets = () => f.calls.filter((x) => x.name === 'texStorage2D' && x.args[2] === f.c('RG32UI')).length;
    const buffersMade = () => f.created.filter((x) => (x as { kind: string }).kind === 'Buffer').length;
    expect(ex.render(frame)).toEqual({ drawn: true });
    const before = buffersMade();
    f.errors.push(0x0505); // OUT_OF_MEMORY: what the frame allocated may hold nothing
    expect(ex.render(frame)).toEqual({ drawn: false });
    expect(ex.stats().resourceBytes).toMatchObject({ instanceGpu: 0, shadowMapGpu: 0 });
    expect(maps()).toBe(1);
    expect(ex.render(frame)).toEqual({ drawn: true });
    expect([maps(), buffersMade() - before]).toEqual([2, 1]);
    await ex.capture(frame);
    f.errors.push(0x0505);
    await expect(ex.capture(frame)).rejects.toThrow(/0x505/);
    expect(targets()).toBe(1);
    await ex.capture(frame);
    expect(targets()).toBe(2);
    ex.destroy();
    expect(f.created.filter((x) => !f.deleted.includes(x))).toEqual([]);
  });

  it('a capture whose target cannot be made rejects, deletes what it made and leaves the error flag clean, so the next frame is judged alone', async () => {
    const f = recordingGl();
    const ex = createPoofExecutor();
    expect((await ex.init({ api: 'webgl2', width: 64, height: 64, canvas: canvasWith(() => f.gl) })).ok).toBe(true);
    const s = buildProbeScene();
    await ex.applyResources(s.resources);
    ex.applyWorld(s.world);
    expect(ex.render(s.frame)).toEqual({ drawn: true });
    const held = f.created.filter((x) => !f.deleted.includes(x) && (x as { kind: string }).kind === 'Texture').length;
    const texturesHeld = () => f.created.filter((x) => !f.deleted.includes(x) && (x as { kind: string }).kind === 'Texture').length;
    f.gl.checkFramebufferStatus = () => 0x8cd6;
    f.errors.push(0x0505);
    await expect(ex.capture(s.frame)).rejects.toThrow(/^capture failed: capture framebuffer .* is incomplete at 256x256/);
    expect(f.errors).toEqual([]);
    delete f.gl.checkFramebufferStatus;
    expect(ex.render({ ...s.frame, frame: 9 })).toEqual({ drawn: true });
    // The second of its three textures cannot be made: the first goes with it.
    const make = f.gl.createTexture as () => object;
    let asked = 0;
    f.gl.createTexture = () => (++asked === 2 ? null : make());
    await expect(ex.capture(s.frame)).rejects.toThrow('capture failed: createTexture returned null');
    f.gl.createTexture = make;
    expect(texturesHeld()).toBe(held);
    ex.destroy();
    expect(f.created.filter((x) => !f.deleted.includes(x))).toEqual([]);
  });

  it('a destroy in the same turn as init ends it: init answers the destroy, and every GL object and the context are released', async () => {
    const f = recordingGl();
    const ex = createPoofExecutor();
    const pending = ex.init({ api: 'webgl2', width: 64, height: 64, canvas: canvasWith(() => f.gl) });
    ex.destroy();
    expect(await pending).toEqual({ ok: false, reason: 'init-failed', detail: DESTROYED_IN_INIT });
    expect(f.created.filter((x) => !f.deleted.includes(x))).toEqual([]);
    expect(f.lost()).toBe(1);
    expect(() => ex.stats()).toThrow(NOT_INITIALISED);
  });

  it('names the instances and bytes a frame asked for when the context runs out of memory making room for them', async () => {
    const f = recordingGl();
    const ex = createPoofExecutor();
    expect((await ex.init({ api: 'webgl2', width: 64, height: 64, canvas: canvasWith(() => f.gl) })).ok).toBe(true);
    const s = buildProbeScene();
    await ex.applyResources(s.resources);
    ex.applyWorld(s.world);
    f.errors.push(f.c('OUT_OF_MEMORY'));
    expect(ex.render(s.frame)).toEqual({ drawn: false });
    expect(ex.stats().lastRenderError!.message).toMatch(/while drawing to the canvas: the frame's 104 instances asked for a buffer of 11264 bytes$/);
    expect(ex.render(s.frame)).toEqual({ drawn: true });
    f.errors.push(f.c('OUT_OF_MEMORY')); // nothing grew: the buffer is not the reason
    expect(ex.render(s.frame)).toEqual({ drawn: false });
    expect(ex.stats().lastRenderError!.message).toMatch(/while drawing to the canvas$/);
    ex.destroy();
  });

  it('a drawing buffer the browser made smaller than the frame is refused, naming both sizes, and nothing is drawn', async () => {
    const f = recordingGl();
    const ex = createPoofExecutor();
    expect((await ex.init({ api: 'webgl2', width: 64, height: 64, canvas: canvasWith(() => f.gl) })).ok).toBe(true);
    const s = buildProbeScene();
    await ex.applyResources(s.resources);
    ex.applyWorld(s.world);
    f.gl.drawingBufferWidth = 256;
    f.gl.drawingBufferHeight = 200;
    expect(ex.render({ ...s.frame, frame: 6 })).toEqual({ drawn: false });
    expect(ex.stats().lastRenderError).toEqual({ frame: 6, message: 'the browser gave the canvas a 256x200 drawing buffer for a 256x256 frame' });
    expect(f.calls.filter((x) => x.name === 'drawElementsInstanced')).toEqual([]);
    expect((await ex.capture(s.frame)).height).toBe(256); // a capture draws to its own target
    f.gl.drawingBufferHeight = 256;
    expect(ex.render({ ...s.frame, frame: 7 })).toEqual({ drawn: true });
    ex.destroy();
  });

  it('an init that fails creating its second sampler deletes the first', async () => {
    const f = recordingGl({ failSamplerAt: 2 });
    const r = await createPoofExecutor().init({ api: 'webgl2', width: 64, height: 64, canvas: canvasWith(() => f.gl) });
    expect(r).toMatchObject({ ok: false, reason: 'init-failed', detail: 'createSampler returned null' });
    expect(f.created.filter((x) => (x as { kind: string }).kind === 'Sampler')).toHaveLength(1);
    expect(f.created.filter((x) => !f.deleted.includes(x))).toEqual([]);
  });

  it('an init that fails part-way deletes every GL object it created and releases the context before answering', async () => {
    const f = recordingGl({ failLinkAt: 3 });
    const r = await createPoofExecutor().init({ api: 'webgl2', width: 64, height: 64, canvas: canvasWith(() => f.gl) });
    expect(r).toMatchObject({ ok: false, reason: 'init-failed', detail: expect.stringMatching(/link/) });
    expect(f.created.length).toBeGreaterThan(0);
    expect(f.created.filter((x) => !f.deleted.includes(x))).toEqual([]);
    expect(f.lost()).toBe(1);
  });

  it('destroy deletes every GL object and releases the context, so a page can make many executors in a row', async () => {
    const f = recordingGl();
    const ex = createPoofExecutor();
    expect(await ex.init({ api: 'webgl2', width: 64, height: 64, canvas: canvasWith(() => f.gl) })).toMatchObject({ ok: true });
    const s = buildProbeScene();
    await ex.applyResources({ seq: 1, commands: [...s.resources.commands, texture(1, 'rgba8', 4, 4, 3)] });
    ex.applyWorld(s.world);
    await ex.capture(s.frame);
    ex.destroy();
    expect(f.created.filter((x) => !f.deleted.includes(x))).toEqual([]);
    expect(f.lost()).toBe(1);
    ex.destroy(); // safe twice
    expect(f.lost()).toBe(1);
  });
});

/**
 * WebGPU without a GPU: `navigator.gpu` is stubbed per test and restored afterwards. The fake device is an object
 * whose every method succeeds and returns another such object, never thenable, with `lost` under the test's
 * control. It cannot draw, so these tests prove the paths around drawing: init answers, loss handling, uploads, error
 * scopes and the counting in `stats()`.
 */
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

interface FakeGpu {
  device: Anything;
  lose(message: string): void;
  calls: { pipelinesAsync: number; pipelinesSync: number };
  /** How many times the device was destroyed. */
  destroyed(): number;
  /** Error scopes pushed and popped so far. */
  scopes: { pushed: number; popped: number };
  textures: { descriptor: GPUTextureDescriptor; destroyed: boolean }[];
  writes: { mipLevel: number; bytes: number; layout: GPUTexelCopyBufferLayout; size: number[] }[];
  /** Every call on a render pass encoder, in order. */
  passCalls: { name: string; args: unknown[] }[];
  /** The label of every render pass begun, in order. */
  passLabels: string[];
  passClears: (GPUColor | undefined)[];
  /** The descriptors of the pipelines created at init (asynchronously), in order. */
  pipelines: GPURenderPipelineDescriptor[];
  /** The descriptors of the pipelines created during a frame (synchronously), in order. */
  framePipelines: GPURenderPipelineDescriptor[];
  /** The descriptors of the samplers created, in order. */
  samplers: GPUSamplerDescriptor[];
}

function fakeDevice(o: {
  pipeline?: Promise<unknown>; mapAsync?: () => Promise<void>; features?: string[]; pop?: (n: number) => Promise<GPUError | null>;
} = {}): FakeGpu {
  let lose!: (info: { reason: string; message: string }) => void;
  const lost = new Promise<{ reason: string; message: string }>((r) => (lose = r));
  const calls = { pipelinesAsync: 0, pipelinesSync: 0 };
  const scopes = { pushed: 0, popped: 0 };
  const textures: FakeGpu['textures'] = [];
  const writes: FakeGpu['writes'] = [];
  const passCalls: FakeGpu['passCalls'] = [];
  const passLabels: string[] = [];
  const passClears: (GPUColor | undefined)[] = [];
  const pipelines: GPURenderPipelineDescriptor[] = [];
  const framePipelines: GPURenderPipelineDescriptor[] = [];
  const samplers: GPUSamplerDescriptor[] = [];
  const pass = (): Anything => anything(Object.fromEntries(
    ['setPipeline', 'setBindGroup', 'setVertexBuffer', 'setIndexBuffer', 'drawIndexed', 'draw', 'end'].map((name) => [name, (...args: unknown[]) => {
      passCalls.push({ name, args });
    }]),
  ));
  let destroyed = 0;
  const device = anything({
    lost,
    features: new Set(o.features ?? []),
    limits: { maxTextureDimension2D: 8192 },
    destroy: () => {
      destroyed++;
    },
    queue: anything({
      writeTexture: (dst: { mipLevel: number }, data: Uint8Array, layout: GPUTexelCopyBufferLayout, size: number[]) => {
        writes.push({ mipLevel: dst.mipLevel, bytes: data.byteLength, layout, size: [...size] });
      },
    }),
    createRenderPipelineAsync: (d: GPURenderPipelineDescriptor) => {
      calls.pipelinesAsync++;
      pipelines.push(d);
      return o.pipeline ?? Promise.resolve(anything());
    },
    createCommandEncoder: () => anything({
      beginRenderPass: (d: GPURenderPassDescriptor) => {
        passLabels.push(d.label ?? '');
        passClears.push([...d.colorAttachments][0]?.clearValue);
        return pass();
      },
    }),
    createRenderPipeline: (d: GPURenderPipelineDescriptor) => {
      calls.pipelinesSync++;
      framePipelines.push(d);
      return anything({ label: d.label });
    },
    createSampler: (d: GPUSamplerDescriptor) => {
      samplers.push(d);
      return anything({ maxAnisotropy: d.maxAnisotropy });
    },
    createTexture: (descriptor: GPUTextureDescriptor) => {
      const t = { descriptor, destroyed: false };
      textures.push(t);
      return anything({ destroy: () => (t.destroyed = true) });
    },
    createBuffer: (d: { size: number }) =>
      anything({ size: d.size, mapAsync: o.mapAsync ?? (async () => {}), getMappedRange: () => new ArrayBuffer(d.size) }),
    pushErrorScope: () => {
      scopes.pushed++;
    },
    popErrorScope: () => {
      scopes.popped++;
      return o.pop ? o.pop(scopes.popped) : Promise.resolve(null);
    },
  });
  return { device, calls, lose: (message) => lose({ reason: 'unknown', message }), destroyed: () => destroyed, scopes, textures, writes, passCalls, passLabels, passClears, pipelines, framePipelines, samplers };
}

const gpuWith = (requestAdapter: () => Promise<unknown>) => ({ gpu: { requestAdapter } });
const adapterFor = (device: Anything | ((d?: GPUDeviceDescriptor) => Promise<Anything>), features: string[] = []) => ({
  info: { vendor: 'fake', architecture: 'test', device: '', description: 'Fake GPU' },
  features: new Set<string>(features),
  requestDevice: typeof device === 'function' ? device : async () => device,
});
/** A canvas whose webgpu context accepts everything (an `anything()` object). */
const gpuCanvas = (): FakeCanvas => canvasWith(() => anything());
const WEBGPU = { api: 'webgpu', width: 256, height: 256 } as const;
const tick = () => new Promise((r) => setTimeout(r, 0));

describe('engine-exec-poof WebGPU without a GPU', () => {
  it.each([false, true])('limits double sided pipelines to skinned rows, doubleSidedSkin=%s', async doubleSidedSkin => {
    const fake = fakeDevice();
    vi.stubGlobal('navigator', gpuWith(async () => adapterFor(fake.device)));
    const ex = createPoofExecutor({ doubleSidedSkin });
    expect((await ex.init({ ...WEBGPU, canvas: gpuCanvas() })).ok).toBe(true);
    const d = buildSkinScene().identity;
    expect((await ex.applyResources(d.resources)).ok).toBe(true);
    expect(ex.applyWorld(d.world).ok).toBe(true);
    const [bar, garment] = d.pairs[1];
    for (const f of [garment, bar]) {
      expect(ex.render(f)).toEqual({ drawn: true });
      await ex.capture(f);
    }
    const mode = doubleSidedSkin ? 'none' : 'back';
    const surfaces = fake.framePipelines.filter(p => p.primitive?.frontFace === 'ccw');
    expect(surfaces.map(p => p.primitive?.cullMode)).toEqual([mode, mode, 'back', 'back']);
    ex.destroy();
  });

  it('clears lit present and capture to the chosen sky and omits the sky triangle', async () => {
    const fake = fakeDevice();
    vi.stubGlobal('navigator', gpuWith(async () => adapterFor(fake.device)));
    const ex = createPoofExecutor({ skyClear: [0.1, 0.3, 1] });
    expect((await ex.init({ ...WEBGPU, presentSamples: 4, canvas: gpuCanvas() })).ok).toBe(true);
    const d = buildBoundary3Scene().diffuse;
    expect((await ex.applyResources(d.resources)).ok).toBe(true);
    expect(ex.applyWorld(d.world).ok).toBe(true);
    const frame = d.views[0].frame;
    expect(ex.render(frame)).toEqual({ drawn: true });
    await ex.capture(frame);
    expect(fake.passClears.slice(-2)).toEqual([[0.1, 0.3, 1, 1], [0.1, 0.3, 1, 1]]);
    expect(fake.passCalls.find(x => x.name === 'draw')).toBeUndefined();
    expect(ex.render({ ...frame, debugOutput: { kind: 'normal' } })).toEqual({ drawn: true });
    expect(fake.passClears.at(-1)).toEqual([0, 0, 0, 1]);
    ex.destroy();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('answers api-unavailable when navigator.gpu is missing or returns no adapter', async () => {
    vi.stubGlobal('navigator', {});
    const none = await createPoofExecutor().init(WEBGPU);
    expect(none).toMatchObject({ ok: false, reason: 'api-unavailable' });
    expect(!none.ok && none.detail).toMatch(/navigator\.gpu/);

    vi.stubGlobal('navigator', gpuWith(async () => null));
    const noAdapter = await createPoofExecutor().init(WEBGPU);
    expect(noAdapter).toMatchObject({ ok: false, reason: 'api-unavailable' });
    expect(!noAdapter.ok && noAdapter.detail).toMatch(/adapter/);

    vi.stubGlobal('navigator', gpuWith(async () => {
      throw new Error('adapter request exploded');
    }));
    const threw = await createPoofExecutor().init(WEBGPU);
    expect(threw).toMatchObject({ ok: false, reason: 'init-failed' }); // an exception is not an absent api
    expect(!threw.ok && threw.detail).toMatch(/adapter request exploded/);
  });

  it('answers init-failed when the device cannot be created', async () => {
    vi.stubGlobal('navigator', gpuWith(async () => adapterFor(async () => {
      throw new Error('device request refused');
    })));
    const r = await createPoofExecutor().init(WEBGPU);
    expect(r).toMatchObject({ ok: false, reason: 'init-failed' });
    expect(!r.ok && r.detail).toMatch(/device request refused/);
  });

  it('answers init-failed with the loss message when the device is lost during init, and does not hang', async () => {
    const fake = fakeDevice({ pipeline: new Promise(() => {}) }); // pipeline creation never settles
    vi.stubGlobal('navigator', gpuWith(async () => adapterFor(fake.device)));
    const pending = createPoofExecutor().init(WEBGPU);
    await tick();
    fake.lose('driver reset during init');
    const r = await pending;
    expect(r).toMatchObject({ ok: false, reason: 'init-failed' });
    expect(!r.ok && r.detail).toMatch(/driver reset during init/);
    expect(fake.scopes.pushed).toBe(fake.scopes.popped);
  });

  it('reports the presentation samples it was asked for: 1 by default, 4 for the high-quality desktop profile', async () => {
    for (const presentSamples of [undefined, 4] as const) {
      const fake = fakeDevice();
      vi.stubGlobal('navigator', gpuWith(async () => adapterFor(fake.device)));
      const r = await createPoofExecutor().init({ ...WEBGPU, ...(presentSamples ? { presentSamples } : {}) });
      expect(r.ok && r.info.presentSamples).toBe(presentSamples ?? 1);
    }
  });

  it('after a frame the device refused the next frame makes its own instance buffer, depth buffer, shadow map and capture targets', async () => {
    let refuse = false;
    const fake = fakeDevice({ pop: () => Promise.resolve(refuse ? ({ message: 'allocation failed' } as GPUError) : null) });
    vi.stubGlobal('navigator', gpuWith(async () => adapterFor(fake.device)));
    const ex = createPoofExecutor();
    expect((await ex.init({ ...WEBGPU, canvas: gpuCanvas() })).ok).toBe(true);
    const d = buildBoundary3Scene().shadow;
    expect(await ex.applyResources(d.resources)).toEqual({ ok: true, seq: 1 });
    expect(ex.applyWorld(d.world).ok).toBe(true);
    const frame = d.views[0].frame;
    const made = (label: string) => fake.textures.filter((t) => t.descriptor.label === label);
    refuse = true;
    ex.render(frame);
    await tick();
    expect(ex.stats().lastRenderError).toEqual({ frame: frame.frame, message: 'render: allocation failed' });
    expect(ex.stats().resourceBytes).toMatchObject({ instanceGpu: 0, presentTargetsGpu: 0, shadowMapGpu: 0 });
    refuse = false;
    expect(ex.render(frame)).toEqual({ drawn: true });
    await tick();
    expect(ex.stats().lastRenderError).toBeUndefined();
    expect(made('poof present depth').map((t) => t.destroyed)).toEqual([true, false]);
    expect(made('poof shadow map').map((t) => t.destroyed)).toEqual([true, false]);
    refuse = true;
    await expect(ex.capture(frame)).rejects.toThrow('capture failed: allocation failed');
    refuse = false;
    await ex.capture(frame);
    expect(made('poof entity ids').map((t) => t.destroyed)).toEqual([true, false]);
    ex.destroy();
  });

  it('a second init while the first has not settled is refused and makes no device; a destroy before it settles ends it and leaves nothing alive', async () => {
    for (const during of ['adapter', 'pipelines'] as const) {
      let settle = (_: unknown): void => {};
      const held = new Promise((r) => (settle = r));
      const fake = fakeDevice(during === 'pipelines' ? { pipeline: held } : {});
      let devices = 0;
      vi.stubGlobal('navigator', gpuWith(async () => {
        if (during === 'adapter') await held;
        return adapterFor(async () => {
          devices++;
          return fake.device;
        });
      }));
      const ex = createPoofExecutor();
      const first = ex.init({ ...WEBGPU, canvas: gpuCanvas() });
      await tick();
      expect(await Promise.race([ex.init({ ...WEBGPU, canvas: gpuCanvas() }), tick().then(() => 'still waiting')])).toEqual({ ok: false, reason: 'init-failed', detail: INITIALISING });
      ex.destroy();
      settle(anything());
      expect(await first).toEqual({ ok: false, reason: 'init-failed', detail: DESTROYED_IN_INIT });
      expect(devices - fake.destroyed()).toBeLessThanOrEqual(0); // every device made was destroyed
      expect(() => ex.stats()).toThrow(NOT_INITIALISED);
      expect((await ex.init({ ...WEBGPU, canvas: gpuCanvas() })).ok).toBe(true);
      ex.destroy();
    }
  });

  it('a frame over the device\'s buffer limit is refused whole with the count, the bytes and the limit, and the next frame that fits draws', async () => {
    const fake = fakeDevice();
    fake.device.limits = { maxTextureDimension2D: 8192, maxBufferSize: 150 * 88 };
    const sizes: number[] = [];
    const make = fake.device.createBuffer as (d: { size: number; label?: string }) => unknown;
    fake.device.createBuffer = (d: { size: number; label?: string }) => {
      if (d.label === 'poof instances') sizes.push(d.size);
      return make(d);
    };
    vi.stubGlobal('navigator', gpuWith(async () => adapterFor(fake.device)));
    const ex = createPoofExecutor();
    expect((await ex.init({ ...WEBGPU, canvas: gpuCanvas() })).ok).toBe(true);
    const s = buildProbeScene();
    await ex.applyResources(s.resources);
    ex.applyWorld(s.world);
    const many = (n: number) => ({ ...s.frame, frame: n, draw: { handles: Uint32Array.from({ length: n }, () => s.frame.draw!.handles[0]), lods: new Uint8Array(n) } });
    const why = 'the frame\'s 151 instances need 13288 bytes, over the instance buffer limit of 13200 bytes';
    fake.passLabels.length = 0;
    expect(ex.render(many(151))).toEqual({ drawn: false });
    expect(ex.stats().lastRenderError).toEqual({ frame: 151, message: why });
    await expect(ex.capture(many(151))).rejects.toThrow(`capture failed: ${why}`);
    expect(fake.passLabels).toEqual([]);
    expect(ex.render(many(150))).toEqual({ drawn: true }); // fits, although the next power of two does not
    expect(ex.stats().instances).toBe(150);
    expect(Math.max(...sizes)).toBeLessThanOrEqual(150 * 88);
    ex.destroy();
  });

  it('a render the device had no memory for says so under its frame number, as a capture does', async () => {
    const fake = fakeDevice();
    const scopes: GPUErrorFilter[] = [];
    let starved = false;
    fake.device.pushErrorScope = (filter: GPUErrorFilter) => scopes.push(filter);
    // An out-of-memory error reaches only a scope opened for it; no other scope sees it.
    fake.device.popErrorScope = async () => (scopes.pop() === 'out-of-memory' && starved ? ({ message: 'not enough memory' } as GPUError) : null);
    vi.stubGlobal('navigator', gpuWith(async () => adapterFor(fake.device)));
    const ex = createPoofExecutor();
    expect((await ex.init({ ...WEBGPU, canvas: gpuCanvas() })).ok).toBe(true);
    const s = buildProbeScene();
    await ex.applyResources(s.resources);
    ex.applyWorld(s.world);
    starved = true;
    ex.render({ ...s.frame, frame: 12 });
    await tick();
    expect(ex.stats().lastRenderError).toEqual({ frame: 12, message: 'render: not enough memory' });
    await expect(ex.capture(s.frame)).rejects.toThrow('capture failed: not enough memory');
    expect(scopes).toEqual([]);
    ex.destroy();
  });

  it('requests each compressed feature the adapter offers and reports a target only when the device has it', async () => {
    const fake = fakeDevice({ features: ['texture-compression-bc'] });
    let asked: GPUDeviceDescriptor | undefined;
    vi.stubGlobal('navigator', gpuWith(async () => adapterFor(async (d?: GPUDeviceDescriptor) => {
      asked = d;
      return fake.device;
    }, ['texture-compression-bc', 'texture-compression-astc', 'shader-f16'])));
    const r = await createPoofExecutor().init(WEBGPU);
    expect(asked?.requiredFeatures).toEqual(['texture-compression-bc', 'texture-compression-astc']);
    // The device granted bc only.
    expect(r).toMatchObject({ ok: true, info: { textureTargets: ['bc7', 'rgba8'] } });
    expect(r.ok && r.info.features).not.toContain('boundary-v1-drawing');
  });

  it('reports the adapter, creates its four pipelines (two layouts, capture and present) asynchronously at init, and none per frame', async () => {
    const fake = fakeDevice();
    vi.stubGlobal('navigator', gpuWith(async () => adapterFor(fake.device)));
    const ex = createPoofExecutor();
    const r = await ex.init({ ...WEBGPU, canvas: gpuCanvas() });
    expect(r).toMatchObject({ ok: true, info: { executor: 'poof', api: 'webgpu', adapter: 'Fake GPU', textureTargets: ['rgba8'] } });
    const s = buildProbeScene();
    expect(await ex.applyResources(s.resources)).toEqual({ ok: true, seq: 1 });
    ex.applyWorld(s.world);
    for (let i = 0; i < 3; i++) expect(ex.render(s.frame)).toEqual({ drawn: true });
    await ex.capture(s.frame);
    expect(fake.calls).toEqual({ pipelinesAsync: 4, pipelinesSync: 0 });
    expect(await ex.init(WEBGPU)).toEqual({ ok: false, reason: 'init-failed', detail: 'already initialised' });
    ex.destroy();
  });

  it('sets a vertex buffer, an index buffer and a bind group only when it differs from what the pass has', async () => {
    const fake = fakeDevice();
    vi.stubGlobal('navigator', gpuWith(async () => adapterFor(fake.device)));
    const ex = createPoofExecutor();
    expect(await ex.init({ ...WEBGPU, canvas: gpuCanvas() })).toMatchObject({ ok: true });
    const s = buildProbeScene();
    // Four groups in plan order: (mesh 1, material 1), (mesh 1, material 2), (mesh 2, material 2), (mesh 2, material 3).
    const four = filterScene([[1, 1], [1, 2], [2, 2], [2, 3]]);
    expect(await ex.applyResources(four.resources)).toEqual({ ok: true, seq: 1 });
    expect(ex.applyWorld(four.world).ok).toBe(true);
    for (let frame = 1; frame <= 2; frame++) {
      fake.passCalls.length = 0;
      expect(ex.render({ ...s.frame, frame, draw: undefined })).toEqual({ drawn: true });
      const named = (name: string) => fake.passCalls.filter((x) => x.name === name).map((x) => x.args);
      expect(named('drawIndexed')).toHaveLength(4);
      // Slot 1 (the instances) once, slot 0 once per mesh; one index buffer per mesh.
      expect(named('setVertexBuffer').map((a) => a[0])).toEqual([1, 0, 0]);
      expect(named('setIndexBuffer')).toHaveLength(2);
      // Group 0 (the frame) once; group 1 once per material; group 2 (a pms1 mesh's decode) once per mesh.
      expect(named('setBindGroup').map((a) => a[0])).toEqual([0, 1, 2, 1, 2, 1]);
      expect(fake.passCalls.at(-1)!.name).toBe('end');
    }
    ex.destroy();
  });

  it('presents in the canvas\'s preferred format when the browser names one, and captures in rgba8unorm either way', async () => {
    for (const preferred of ['bgra8unorm', undefined] as const) {
      const fake = fakeDevice();
      const gpu = gpuWith(async () => adapterFor(fake.device)).gpu as Record<string, unknown>;
      if (preferred !== undefined) gpu.getPreferredCanvasFormat = () => preferred;
      vi.stubGlobal('navigator', { gpu });
      const configured: GPUCanvasConfiguration[] = [];
      const canvas = canvasWith(() => anything({ configure: (c: GPUCanvasConfiguration) => configured.push(c) }));
      const ex = createPoofExecutor();
      expect(await ex.init({ ...WEBGPU, canvas })).toMatchObject({ ok: true });
      const present = preferred ?? 'rgba8unorm';
      expect(configured.map((c) => [c.format, c.alphaMode])).toEqual([[present, 'opaque']]);
      const targets = fake.pipelines.map((d) => [d.label, [...d.fragment!.targets].map((t) => t!.format)]);
      expect(targets).toEqual([
        ['poof unlit/pms1/opaque/capture', ['rgba8unorm', 'r32uint']], ['poof unlit/terrain/opaque/capture', ['rgba8unorm', 'r32uint']],
        ['poof unlit/pms1/opaque/present', [present]], ['poof unlit/terrain/opaque/present', [present]],
      ]);
      ex.destroy();
    }
  });

  it('counts what it drew: grouped by mesh and material, skipping instances without resources, ignoring dead handles', async () => {
    const fake = fakeDevice();
    vi.stubGlobal('navigator', gpuWith(async () => adapterFor(fake.device)));
    const ex = createPoofExecutor();
    expect(await ex.init({ ...WEBGPU, canvas: gpuCanvas() })).toMatchObject({ ok: true });
    const s = buildProbeScene();
    await ex.applyResources(s.resources);
    ex.applyWorld(s.world);
    expect(ex.render(s.frame)).toEqual({ drawn: true });
    expect(ex.stats()).toMatchObject({ drawCalls: 4, instances: 104, triangles: 208, skippedInstances: 0, appliedResourceSeq: 1 });

    // A gap and an unknown release are refused and change nothing.
    expect(await ex.applyResources({ seq: 3, commands: [] })).toMatchObject({ ok: false, reason: 'seq-gap' });
    const refused = await ex.applyResources({
      seq: 2, commands: [{ op: 'release', kind: 'material', id: 4 }, { op: 'release', kind: 'mesh', id: 99 }],
    });
    expect(refused).toMatchObject({ ok: false, reason: 'unknown-id' });
    ex.render(s.frame);
    expect(ex.stats()).toMatchObject({ drawCalls: 4, instances: 104, skippedInstances: 0, appliedResourceSeq: 1 });

    // Without material 4, entity 104 is skipped and counted.
    expect(await ex.applyResources({ seq: 2, commands: [{ op: 'release', kind: 'material', id: 4 }] })).toEqual({ ok: true, seq: 2 });
    ex.render(s.frame);
    expect(ex.stats()).toMatchObject({ drawCalls: 3, instances: 103, triangles: 206, skippedInstances: 1 });

    // A destroyed handle still in the draw list is ignored, not counted; without a list every live instance draws.
    ex.applyWorld(probeDestroyStep(s).world);
    ex.render(s.frame);
    // Entity 101 was material 1's only instance, so its group (and draw call) goes too.
    expect(ex.stats()).toMatchObject({ drawCalls: 2, instances: 102, triangles: 204, skippedInstances: 1, appliedRevision: 2 });
    const subset = s.frame.draw!.handles.slice(1, 11);
    ex.render({ ...s.frame, draw: { handles: subset, lods: new Uint8Array(subset.length) } });
    expect(ex.stats()).toMatchObject({ drawCalls: 2, instances: 9, skippedInstances: 1 });
    ex.render({ ...s.frame, draw: undefined });
    expect(ex.stats()).toMatchObject({ drawCalls: 2, instances: 102, skippedInstances: 1 });
    expect(ex.stats().resourceBytes).toEqual({
      meshGpu: 96 + 12, meshCpu: 0, textureGpu: 0, textureCpu: 0, instanceGpu: 128 * 88, instanceCpu: 128 * 88, worldCpu: 16384 * 94,
      presentTargetsGpu: 256 * 256 * 4, captureTargetsGpu: 0, // no capture yet: its targets do not exist
      shadowMapGpu: 0, // no frame with a shadow block yet
    });
    ex.destroy();
  });

  it('uploads every level with its own layout into a texture of exactly that many levels, in the sRGB format when srgb', async () => {
    const fake = fakeDevice({ features: ['texture-compression-bc'] });
    vi.stubGlobal('navigator', gpuWith(async () => adapterFor(fake.device, ['texture-compression-bc'])));
    const ex = createPoofExecutor();
    expect(await ex.init(WEBGPU)).toMatchObject({ ok: true, info: { textureTargets: ['bc7', 'rgba8'] } });
    const at = fake.textures.length;
    const writesAt = fake.writes.length; // init wrote the 1 x 1 blank texture
    expect(await ex.applyResources({ seq: 1, commands: [texture(1, 'bc7', 8, 8, 4, true), texture(2, 'rgba8', 4, 2, 3)] })).toEqual({ ok: true, seq: 1 });
    const made = fake.textures.slice(at).map((t) => t.descriptor);
    expect(made.map((d) => [d.format, d.mipLevelCount, d.size])).toEqual([['bc7-rgba-unorm-srgb', 4, [8, 8]], ['rgba8unorm', 3, [4, 2]]]);
    expect(fake.writes.slice(writesAt).map((w) => [w.mipLevel, w.bytes, w.layout.bytesPerRow, w.layout.rowsPerImage, w.size])).toEqual([
      [0, 64, 32, 2, [8, 8]], [1, 16, 16, 1, [4, 4]], [2, 16, 16, 1, [4, 4]], [3, 16, 16, 1, [4, 4]],
      [0, 32, 16, 2, [4, 2]], [1, 8, 8, 1, [2, 1]], [2, 4, 4, 1, [1, 1]],
    ]);
    expect(ex.stats().resourceBytes).toMatchObject({ textureGpu: 112 + 44 });
    // A target the device lacks is refused, and nothing changes.
    expect(await ex.applyResources({ seq: 2, commands: [texture(3, 'astc4x4', 8, 8, 1)] })).toMatchObject({
      ok: false, reason: 'failed', detail: 'command 0: texture target astc4x4 is not supported by this executor',
    });
    expect(ex.stats().resourceBytes).toMatchObject({ textureGpu: 156 });
    ex.destroy();
  });

  it('counts meshGpu and textureGpu exactly after create, replace and release, and destroys what it replaced', async () => {
    const fake = fakeDevice();
    vi.stubGlobal('navigator', gpuWith(async () => adapterFor(fake.device)));
    const ex = createPoofExecutor();
    expect(await ex.init(WEBGPU)).toMatchObject({ ok: true });
    const s = buildProbeScene();
    expect(await ex.applyResources({ seq: 1, commands: [...s.resources.commands, texture(1, 'rgba8', 8, 8, 4)] })).toEqual({ ok: true, seq: 1 });
    expect(ex.stats().resourceBytes).toMatchObject({ meshGpu: 108, textureGpu: 340 });
    const first = fake.textures[fake.textures.length - 1];
    expect(await ex.applyResources({ seq: 2, commands: [TERRAIN, texture(1, 'rgba8', 4, 4, 1)] })).toEqual({ ok: true, seq: 2 });
    expect(ex.stats().resourceBytes).toMatchObject({ meshGpu: 84, textureGpu: 64 });
    expect(first.destroyed).toBe(true);
    expect(await ex.applyResources({ seq: 3, commands: [{ op: 'release', kind: 'texture', id: 1 }, { op: 'release', kind: 'mesh', id: 1 }] })).toEqual({ ok: true, seq: 3 });
    expect(ex.stats().resourceBytes).toMatchObject({ meshGpu: 0, textureGpu: 0 });
    ex.destroy();
  });

  it('at boundary version 3 it draws lit: no boundary-v2-drawing, its pipelines built per variant and counted, and every frame rule', async () => {
    const fake = fakeDevice();
    vi.stubGlobal('navigator', gpuWith(async () => adapterFor(fake.device)));
    const ex = createPoofExecutor();
    const INIT3 = { ...WEBGPU, canvas: gpuCanvas() };
    const r = await ex.init(INIT3);
    expect(r.ok && r.info.features).not.toContain('boundary-v2-drawing');
    expect(r.ok && r.info.features).not.toContain('no-shadow-map');
    expect(r.ok && r.info.maxAnisotropy).toBe(16);
    const s = buildProbeScene();
    expect(ex.stats().passes).toEqual({}); // no frame yet
    expect(ex.stats().pipelines).toBe(4); // the unlit, opaque pipelines: two layouts, for the canvas and for a capture
    expect(await ex.applyResources(s.resources)).toEqual({ ok: true, seq: 1 });
    ex.applyWorld(s.world);
    expect(ex.render(s.frame)).toEqual({ drawn: true });
    const st = ex.stats();
    expect(st.passes).toEqual({ colour: { drawCalls: st.drawCalls, triangles: st.triangles, instances: st.instances } });
    expect(st.pipelines).toBe(4); // an unlit frame of opaque materials builds nothing
    expect(st.resourceBytes.shadowMapGpu).toBe(0); // no frame with a shadow block yet
    // The look check and the other frame rules are the shared ones, in the shared words.
    const lit = buildBoundary3Scene();
    const max = r.ok ? r.info.maxTextureSize : 0;
    const refusedFrames = [
      { ...lit.unknownLook.refused, viewport: s.frame.viewport }, { ...lit.wrongLookHash.refused, viewport: s.frame.viewport },
      { ...s.frame, frame: 77, shadow: lit.shadow.views[0].frame.shadow! }, { ...s.frame, frame: 78, debugOutput: { kind: 'normal' as const } },
    ];
    for (const f of refusedFrames) {
      const why = frameViolation(f, { maxTextureSize: max }) as string;
      expect(why).toBeDefined();
      expect(ex.render(f)).toEqual({ drawn: false });
      expect(ex.stats().lastRenderError).toEqual({ frame: f.frame, message: why });
      await expect(ex.capture(f)).rejects.toThrow(why);
    }
    // A lit frame builds its look's variant for the layout and pass it draws, and the look's sky for that pass, once;
    // the sky is drawn first, three vertices from no buffer.
    const diffuse = { ...lit.diffuse.views[0].frame, draw: undefined, viewport: s.frame.viewport };
    fake.passCalls.length = 0;
    expect(ex.render(diffuse)).toEqual({ drawn: true });
    expect(ex.stats().lastRenderError).toBeUndefined();
    expect(ex.stats().pipelines).toBe(6);
    expect(fake.framePipelines.map((d) => d.label)).toEqual(['poof realistic-v1/sky/present', 'poof realistic-v1/pms1/opaque/present']);
    const first = fake.passCalls.findIndex((x) => x.name === 'draw');
    expect(fake.passCalls[first].args).toEqual([3]);
    expect(first).toBeLessThan(fake.passCalls.findIndex((x) => x.name === 'drawIndexed'));
    expect(ex.render({ ...diffuse, frame: diffuse.frame + 1 })).toEqual({ drawn: true });
    expect(ex.stats().pipelines).toBe(6);
    // A lit frame samples with min(look.anisotropy, 16): the realistic look asks for 4.
    expect(fake.samplers.map((d) => d.maxAnisotropy)).toEqual([1, 1, 4, 4]);
    ex.destroy();
  });

  it('a frame with a shadow block draws the shadow map first, in its own pass: one depth32float texture made once per size, its casters with no face culled, the pass counted, its pipeline built once', async () => {
    const fake = fakeDevice();
    vi.stubGlobal('navigator', gpuWith(async () => adapterFor(fake.device)));
    const ex = createPoofExecutor();
    expect((await ex.init({ ...WEBGPU, width: 64, height: 64, canvas: gpuCanvas() })).ok).toBe(true);
    const d = buildBoundary3Scene().shadow;
    expect(await ex.applyResources(d.resources)).toEqual({ ok: true, seq: 1 });
    expect(ex.applyWorld(d.world).ok).toBe(true);
    const frame = d.views[0].frame;
    const maps = () => fake.textures.filter((t) => t.descriptor.label === 'poof shadow map');
    fake.passLabels.length = 0;
    await ex.capture(frame);
    expect(fake.passLabels).toEqual(['poof shadow pass', 'poof capture pass']);
    expect(maps().map((t) => [t.descriptor.format, t.descriptor.size])).toEqual([['depth32float', [64, 64]]]);
    const st = ex.stats();
    expect(st.passes.shadow).toEqual({ drawCalls: 1, triangles: 6, instances: 3 });
    expect(st.passes.colour).toEqual({ drawCalls: st.drawCalls, triangles: st.triangles, instances: 2 });
    expect(st.resourceBytes.shadowMapGpu).toBe(64 * 64 * 4);
    // The opaque pms1 caster: no fragment stage, no face culled, depth only.
    const shadow = fake.framePipelines.find((p) => p.label === 'poof shadow/pms1/opaque')!;
    expect([shadow.fragment, shadow.primitive?.cullMode, shadow.depthStencil?.format]).toEqual([undefined, 'none', 'depth32float']);
    // The casters' instances follow the colour pass's two in the shared buffer.
    expect(fake.passCalls.filter((x) => x.name === 'drawIndexed').map((x) => x.args)).toEqual([[6, 3, 0, 0, 2], [6, 1, 0, 0, 0], [6, 1, 0, 0, 1]]);
    const built = ex.stats().pipelines;
    await ex.capture({ ...frame, frame: frame.frame + 10 });
    expect([maps().length, ex.stats().pipelines]).toEqual([1, built]);
    await ex.capture({ ...frame, frame: frame.frame + 11, shadow: { ...frame.shadow!, mapSize: 128, texelWorld: 4 / 128 } });
    expect(maps().map((t) => [t.descriptor.size, t.destroyed])).toEqual([[[64, 64], true], [[128, 128], false]]);
    const { shadow: _s, ...plain } = frame;
    fake.passLabels.length = 0;
    await ex.capture({ ...plain, frame: frame.frame + 12 });
    expect(fake.passLabels).toEqual(['poof capture pass']);
    expect(ex.stats().passes.shadow).toBeUndefined();
    ex.destroy();
    expect(maps()[1].destroyed).toBe(true);
  });

  it('refuses a viewport side of 0 or above maxTextureDimension2D: render answers drawn: false naming it, capture rejects', async () => {
    const fake = fakeDevice();
    vi.stubGlobal('navigator', gpuWith(async () => adapterFor(fake.device)));
    const ex = createPoofExecutor();
    expect(await ex.init({ ...WEBGPU, canvas: gpuCanvas() })).toMatchObject({ ok: true });
    const s = buildProbeScene();
    for (const viewport of [{ width: 0, height: 64 }, { width: 8193, height: 64 }]) {
      expect(ex.render({ ...s.frame, frame: 3, viewport })).toEqual({ drawn: false });
      expect(ex.stats().lastRenderError).toEqual({ frame: 3, message: expect.stringMatching(/viewport/) });
      await expect(ex.capture({ ...s.frame, viewport })).rejects.toThrow(/viewport/);
    }
    ex.destroy();
  });

  it('after a device loss: isLost, capture rejects, applyResources fails, render draws nothing, world and stats answer', async () => {
    const fake = fakeDevice();
    vi.stubGlobal('navigator', gpuWith(async () => adapterFor(fake.device)));
    const ex = createPoofExecutor();
    expect(await ex.init({ ...WEBGPU, canvas: gpuCanvas() })).toMatchObject({ ok: true });
    const s = buildProbeScene();
    await ex.applyResources(s.resources);
    ex.applyWorld(s.world);
    expect(ex.isLost()).toBe(false);
    fake.lose('device removed');
    await tick();
    expect(ex.isLost()).toBe(true);
    await expect(ex.capture(s.frame)).rejects.toThrow(/device is lost: device removed/);
    expect(await ex.applyResources({ seq: 2, commands: [] })).toMatchObject({ ok: false, reason: 'failed', detail: expect.stringMatching(/lost: device removed/) });
    expect(ex.render(s.frame)).toEqual({ drawn: false });
    expect(ex.stats()).toMatchObject({ appliedResourceSeq: 1, lastRenderError: { frame: s.frame.frame, message: expect.stringMatching(/lost/) } });
    expect(ex.applyWorld(probeDestroyStep(s).world)).toEqual({ ok: true, revision: 2 });
    ex.destroy();
  });

  it('render without a canvas answers drawn: false and says why', async () => {
    const fake = fakeDevice();
    vi.stubGlobal('navigator', gpuWith(async () => adapterFor(fake.device)));
    const ex = createPoofExecutor();
    expect(await ex.init(WEBGPU)).toMatchObject({ ok: true });
    expect(ex.render(buildProbeScene().frame)).toEqual({ drawn: false });
    expect(ex.stats().lastRenderError).toEqual({ frame: 1, message: expect.stringMatching(/no canvas/) });
    ex.destroy();
  });

  it('at boundary version 2: answers busy, and forceLoss destroys the device', async () => {
    const fake = fakeDevice();
    vi.stubGlobal('navigator', gpuWith(async () => adapterFor(fake.device)));
    const ex = createPoofExecutor();
    const r = await ex.init({ ...WEBGPU, canvas: gpuCanvas() });
    expect(r).toMatchObject({ ok: true, info: { textureTargets: ['rgba8'], maxTextureSize: 8192 } });
    const s = buildProbeScene();
    const first = ex.applyResources(s.resources);
    expect(await ex.applyResources({ seq: 2, commands: [] })).toEqual({ ok: false, reason: 'busy', detail: BUSY_DETAIL });
    expect(await first).toEqual({ ok: true, seq: 1 });
    ex.applyWorld(s.world);
    const stale = { ...s.frame, draw: { handles: Uint32Array.of(...s.frame.draw!.handles, 999_999), lods: new Uint8Array(105) } };
    ex.render(stale);
    expect(ex.stats()).toMatchObject({ instances: 104, skippedInstances: 0, ignoredHandles: 1 });
    ex.forceLoss();
    expect(fake.destroyed()).toBe(1);
    expect(ex.isLost()).toBe(true);
    expect(ex.render({ ...s.frame, frame: 5 })).toEqual({ drawn: false });
    expect(ex.stats().lastRenderError).toEqual({ frame: 5, message: 'the WebGPU device is lost: forceLoss() destroyed the device' });
    await expect(ex.capture(s.frame)).rejects.toThrow(/lost/);
    expect(await ex.applyResources({ seq: 2, commands: [] })).toMatchObject({ ok: false, reason: 'failed', detail: expect.stringMatching(/lost/) });
    ex.destroy();
  });

  it('a GPU error while creating a batch fails it and changes nothing', async () => {
    const fake = fakeDevice({ pop: (n) => Promise.resolve(n === 3 ? ({ message: 'out of memory' } as GPUError) : null) }); // init pops one
    vi.stubGlobal('navigator', gpuWith(async () => adapterFor(fake.device)));
    const ex = createPoofExecutor();
    expect(await ex.init(WEBGPU)).toMatchObject({ ok: true });
    const s = buildProbeScene();
    expect(await ex.applyResources(s.resources)).toEqual({
      ok: false, reason: 'failed', detail: "a GPU error while creating the batch's objects: out of memory",
    });
    expect(ex.stats()).toMatchObject({ appliedResourceSeq: 0, resourceBytes: { meshGpu: 0 } });
    expect(await ex.applyResources(s.resources)).toEqual({ ok: true, seq: 1 });
    ex.destroy();
  });

  it('a rejected popErrorScope that is not a loss fails the batch and is reported in lastRenderError for the frame it belongs to', async () => {
    let reject = false;
    const fake = fakeDevice({ pop: () => (reject ? Promise.reject(new Error('OperationError: no error scope')) : Promise.resolve(null)) });
    vi.stubGlobal('navigator', gpuWith(async () => adapterFor(fake.device)));
    const ex = createPoofExecutor();
    expect(await ex.init({ ...WEBGPU, canvas: gpuCanvas() })).toMatchObject({ ok: true });
    const s = buildProbeScene();
    expect(await ex.applyResources(s.resources)).toEqual({ ok: true, seq: 1 });
    ex.applyWorld(s.world);
    reject = true;
    expect(await ex.applyResources({ seq: 2, commands: [flatMaterial(9, [1, 2, 3, 255])] })).toMatchObject({
      ok: false, reason: 'failed', detail: expect.stringMatching(/popErrorScope rejected: OperationError: no error scope/),
    });
    expect(ex.render({ ...s.frame, frame: 12 })).toEqual({ drawn: true });
    await tick();
    expect(ex.stats().lastRenderError).toEqual({ frame: 12, message: expect.stringMatching(/popErrorScope rejected: OperationError/) });
    await expect(ex.capture(s.frame)).rejects.toThrow(/popErrorScope rejected/);
    ex.destroy();
  });

  it('a target the device lacks is refused in command order (R28): failed before a release of an unknown id, unknown-id when swapped', async () => {
    const fake = fakeDevice({ features: ['texture-compression-astc'] }); // granted astc only: bc7 is not listed
    vi.stubGlobal('navigator', gpuWith(async () => adapterFor(fake.device, ['texture-compression-astc'])));
    const ex = createPoofExecutor();
    expect(await ex.init(WEBGPU)).toMatchObject({ ok: true, info: { textureTargets: ['astc4x4', 'rgba8'] } });
    const at = fake.textures.length;
    const release = { op: 'release' as const, kind: 'mesh' as const, id: 9 };
    expect(await ex.applyResources({ seq: 1, commands: [texture(1, 'bc7', 4, 4, 1), release] })).toEqual({
      ok: false, reason: 'failed', detail: 'command 0: texture target bc7 is not supported by this executor',
    });
    expect(await ex.applyResources({ seq: 1, commands: [release, texture(1, 'bc7', 4, 4, 1)] })).toMatchObject({ ok: false, reason: 'unknown-id' });
    expect(fake.textures.length).toBe(at); // nothing was created for it
    expect(await ex.applyResources({ seq: 1, commands: [texture(1, 'astc4x4', 4, 4, 1)] })).toEqual({ ok: true, seq: 1 });
    ex.destroy();
  });

  it('a late GPU error of frame N is kept only while no newer render has been issued', async () => {
    const pending: ((e: GPUError | null) => void)[] = [];
    let hold = false;
    const fake = fakeDevice({ pop: () => (hold ? new Promise((r) => pending.push(r)) : Promise.resolve(null)) });
    vi.stubGlobal('navigator', gpuWith(async () => adapterFor(fake.device)));
    const ex = createPoofExecutor();
    expect(await ex.init({ ...WEBGPU, canvas: gpuCanvas() })).toMatchObject({ ok: true });
    const s = buildProbeScene();
    await ex.applyResources(s.resources);
    ex.applyWorld(s.world);
    // A frame has two scopes (memory and validation): one catches the error, the other nothing.
    const late = (message: string) => pending.splice(0).forEach((settle, i) => settle(i === 0 ? ({ message } as GPUError) : null));
    // Frame 12's error arrives after frame 13 rendered cleanly: it does not reappear.
    hold = true;
    expect(ex.render({ ...s.frame, frame: 12 })).toEqual({ drawn: true });
    hold = false;
    expect(ex.render({ ...s.frame, frame: 13 })).toEqual({ drawn: true });
    late('frame 12 went wrong');
    await tick();
    expect(ex.stats().lastRenderError).toBeUndefined();
    // Frame 14's error arrives after frame 15 was refused: frame 15's reason stays.
    hold = true;
    ex.render({ ...s.frame, frame: 14 });
    hold = false;
    expect(ex.render({ ...s.frame, frame: 15, viewport: { width: 0, height: 64 } })).toEqual({ drawn: false });
    late('frame 14 went wrong');
    await tick();
    expect(ex.stats().lastRenderError).toEqual({ frame: 15, message: expect.stringMatching(/viewport/) });
    // With no newer render, frame 16's error is kept under frame 16.
    hold = true;
    ex.render({ ...s.frame, frame: 16 });
    late('frame 16 went wrong');
    await tick();
    expect(ex.stats().lastRenderError).toEqual({ frame: 16, message: 'render: frame 16 went wrong' });
    hold = false;
    ex.destroy();
  });

  it('a throw between pushing and popping error scopes leaves no scope pushed', async () => {
    const fake = fakeDevice();
    vi.stubGlobal('navigator', gpuWith(async () => adapterFor(fake.device)));
    const ex = createPoofExecutor();
    expect(await ex.init({ ...WEBGPU, canvas: gpuCanvas() })).toMatchObject({ ok: true });
    const s = buildProbeScene();
    await ex.applyResources(s.resources);
    ex.applyWorld(s.world);
    fake.device.createCommandEncoder = () => {
      throw new Error('encoder exploded');
    };
    await expect(ex.capture(s.frame)).rejects.toThrow(/encoder exploded/);
    expect(fake.scopes.pushed).toBe(fake.scopes.popped);
    expect(ex.render({ ...s.frame, frame: 4 })).toEqual({ drawn: false });
    expect(ex.stats().lastRenderError).toEqual({ frame: 4, message: expect.stringMatching(/encoder exploded/) });
    expect(fake.scopes.pushed).toBe(fake.scopes.popped);
    ex.destroy();
  });

  it('a capture waiting on readback rejects when the device is lost instead of hanging', async () => {
    const fake = fakeDevice({ mapAsync: () => new Promise(() => {}) }); // the readback never maps
    vi.stubGlobal('navigator', gpuWith(async () => adapterFor(fake.device)));
    const ex = createPoofExecutor();
    expect(await ex.init(WEBGPU)).toMatchObject({ ok: true });
    const s = buildProbeScene();
    await ex.applyResources(s.resources);
    ex.applyWorld(s.world);
    const pending = ex.capture(s.frame);
    await tick();
    fake.lose('lost while mapping');
    await expect(pending).rejects.toThrow(/lost while mapping/);
    ex.destroy();
  });
});
