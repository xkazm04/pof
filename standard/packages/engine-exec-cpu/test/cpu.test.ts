import { describe, expect, it } from 'vitest';
import {
  defaultLights, defaultTints, buildProbeScene, checkCapture, emptyBatch, flatMaterial, identity, levelBytes, lookTo, ortho, perspective, pms1Mesh, probeDestroyStep, translateScale,
} from '@pof-std/engine-render3d';
import type { FrameRequest, WorldChangeBatch } from '@pof-std/engine-render3d';
import { createCpuExecutor } from '../src/index.ts';

const INIT = { api: 'cpu', width: 16, height: 16 } as const;
const QUAD = [-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0];
const FRAME: FrameRequest = {
  frame: 1, tick: 1, alpha: 0, view: identity(), projection: ortho(-8, 8, -8, 8, 1, 11), viewport: { width: 16, height: 16 }, resetHistory: false,
};

/** One row per entry: [entity, mesh, material, part, x, y]; scale 4 at depth -5. */
function rows(list: [number, number, number, number, number, number][]): WorldChangeBatch {
  const w = emptyBatch(1);
  w.create = {
    handles: Uint32Array.from(list, (_, i) => i + 1), entityIds: Uint32Array.from(list, (r) => r[0]), meshes: Uint32Array.from(list, (r) => r[1]),
    materials: Uint32Array.from(list, (r) => r[2]), parts: Uint32Array.from(list, (r) => r[3]), boundsRadii: new Float32Array(list.length), tints: defaultTints(list.length), lights: defaultLights(list.length),
    transforms: Float32Array.from(list.flatMap((r) => [...translateScale(r[4], r[5], -5, 4)])),
  };
  return w;
}

async function ready() {
  const ex = createCpuExecutor();
  const s = buildProbeScene();
  expect((await ex.init({ api: 'cpu', width: 256, height: 256 })).ok).toBe(true);
  expect((await ex.applyResources(s.resources)).ok).toBe(true);
  return { ex, s };
}

describe('cpu reference executor', () => {
  it('draws the probe scene exactly', async () => {
    const { ex, s } = await ready();
    expect(ex.applyWorld(s.world)).toEqual({ ok: true, revision: 1 });
    expect(checkCapture(await ex.capture(s.frame), s.samples)).toEqual([]);
    expect(ex.stats()).toMatchObject({
      instances: 104, triangles: 208, drawCalls: 4, skippedInstances: 0, appliedRevision: 1, appliedResourceSeq: 1,
    });
    expect(ex.stats().resourceBytes.meshCpu).toBeGreaterThan(0);
    expect('meshGpu' in ex.stats().resourceBytes).toBe(false);
  });

  it('reports itself as the cpu reference', async () => {
    const init = await createCpuExecutor().init({ api: 'cpu', width: 8, height: 8 });
    expect(init).toEqual({
      ok: true,
      info: {
        executor: 'cpu', api: 'cpu', adapter: 'cpu-reference',
        features: ['opaque-triangles', 'masked-coverage', 'flat-color', 'lit-fixtures', 'near-clip', 'back-face-cull', 'no-textures', 'no-shadow-map', 'no-texture-levels'],
        textureTargets: ['bc7', 'astc4x4', 'etc2', 'rgba8'], maxTextureSize: 8192, maxAnisotropy: 1, capabilities: { skinning: true },
      },
    });
  });

  it('reflects a destroy in the next capture', async () => {
    const { ex, s } = await ready();
    ex.applyWorld(s.world);
    const step = probeDestroyStep(s);
    expect(ex.applyWorld(step.world)).toEqual({ ok: true, revision: 2 });
    expect(checkCapture(await ex.capture(s.frame), step.samples)).toEqual([]);
  });

  it('draws every live instance when the frame has no draw list', async () => {
    const { ex, s } = await ready();
    ex.applyWorld(s.world);
    const { draw: _draw, ...open } = s.frame;
    expect(checkCapture(await ex.capture(open), s.samples)).toEqual([]);
    expect(ex.stats().instances).toBe(104);
    const one = { ...s.frame, draw: { handles: s.frame.draw!.handles.slice(0, 1), lods: new Uint8Array(1) } };
    await ex.capture(one);
    expect(ex.stats()).toMatchObject({ instances: 1, triangles: 2, drawCalls: 1 });
  });

  it('refuses any api but cpu, stays uninitialised after it, and refuses a resource seq gap', async () => {
    const ex = createCpuExecutor();
    const bad = await ex.init({ api: 'webgl2', width: 256, height: 256 });
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.reason).toBe('api-unavailable');
    const s = buildProbeScene();
    await expect(ex.applyResources({ ...s.resources, seq: 2 })).rejects.toThrow('executor is not initialised');
    expect((await ex.init({ api: 'cpu', width: 256, height: 256 })).ok).toBe(true);
    const gap = await ex.applyResources({ ...s.resources, seq: 2 });
    expect(gap.ok).toBe(false);
    if (!gap.ok) expect(gap.reason).toBe('seq-gap');
  });

  it('answers unknown-id for releasing an id it does not hold, and releases held ones', async () => {
    const { ex } = await ready();
    const unknown = await ex.applyResources({ seq: 2, commands: [{ op: 'release', kind: 'mesh', id: 77 }] });
    expect(unknown.ok).toBe(false);
    if (!unknown.ok) expect(unknown.reason).toBe('unknown-id');
    expect(ex.stats().appliedResourceSeq).toBe(1);
    expect(ex.stats().resourceBytes.meshCpu).toBe(108); // the probe quad: 4 vertices of 24 bytes and 6 16-bit indices
    expect(await ex.applyResources({ seq: 2, commands: [{ op: 'release', kind: 'material', id: 4 }] })).toEqual({ ok: true, seq: 2 });
    expect(ex.stats().resourceBytes.meshCpu).toBe(108); // a material holds no mesh bytes
    expect(await ex.applyResources({ seq: 3, commands: [{ op: 'release', kind: 'mesh', id: 1 }] })).toEqual({ ok: true, seq: 3 });
    expect(ex.stats().resourceBytes.meshCpu).toBe(0);
  });

  it('skips an instance whose mesh is not present and counts it', async () => {
    const { ex, s } = await ready();
    ex.applyWorld(s.world);
    const extra = emptyBatch(2);
    extra.create = {
      handles: new Uint32Array([200]), entityIds: new Uint32Array([999]), meshes: new Uint32Array([99]),
      materials: new Uint32Array([1]), parts: new Uint32Array(1), boundsRadii: new Float32Array([1]), tints: defaultTints(1), lights: defaultLights(1), transforms: s.world.create.transforms.slice(0, 16),
    };
    expect(ex.applyWorld(extra)).toEqual({ ok: true, revision: 2 });
    const frame = { ...s.frame, draw: { handles: new Uint32Array([...s.frame.draw!.handles, 200]), lods: new Uint8Array(105) } };
    expect(checkCapture(await ex.capture(frame), s.samples)).toEqual([]);
    expect(ex.stats()).toMatchObject({ skippedInstances: 1, instances: 104 });
  });
});

describe('cpu executor: the rules it shares with every executor (full reference)', () => {
  const lookDown = (fovY = Math.PI / 3, w = 320, h = 180) => ({
    view: lookTo([0, 1.7, 0], [0, 0, -1], [0, 1, 0]), projection: perspective(fovY, w / h, 0.1, 1000), viewport: { width: w, height: h },
  });
  const frameOf = (c: { view: Float32Array; projection: Float32Array; viewport: { width: number; height: number } }): FrameRequest => ({
    frame: 1, tick: 1, alpha: 0, resetHistory: false, ...c,
  });

  it('a ground quad passing under the camera fills the bottom rows', async () => {
    const ex = createCpuExecutor();
    await ex.init({ api: 'cpu', width: 320, height: 180 });
    // 100 m square at y = 0, counter-clockwise seen from above (+y); part of it is behind the eye.
    const g = [-50, 0, 50, 50, 0, 50, 50, 0, -50, -50, 0, -50];
    await ex.applyResources({ seq: 1, commands: [pms1Mesh(1, g, [{ indices: [0, 1, 2, 0, 2, 3] }]), flatMaterial(1, [10, 200, 30, 255])] });
    const w = emptyBatch(1);
    w.create = {
      handles: Uint32Array.of(1), entityIds: Uint32Array.of(77), meshes: Uint32Array.of(1), materials: Uint32Array.of(1), parts: new Uint32Array(1),
      boundsRadii: new Float32Array(1), tints: defaultTints(1), lights: defaultLights(1), transforms: translateScale(0, 0, 0, 1),
    };
    ex.applyWorld(w);
    const c = await ex.capture(frameOf(lookDown()));
    for (const row of [179, 178]) for (let x = 0; x < 320; x++) expect(c.entityIds[row * 320 + x]).toBe(77);
    expect(c.entityIds[0]).toBe(0); // the sky
    expect(Array.from(c.color.subarray(179 * 320 * 4, 179 * 320 * 4 + 4))).toEqual([10, 200, 30, 255]);
    expect(c.depth[179 * 320 + 160]).toBeLessThan(1);
  });

  it('culls a back-facing triangle and draws the same one wound the other way', async () => {
    const ex = createCpuExecutor();
    await ex.init(INIT);
    await ex.applyResources({
      seq: 1,
      commands: [pms1Mesh(1, QUAD, [{ indices: [0, 1, 2] }]), pms1Mesh(2, QUAD, [{ indices: [0, 2, 1] }]), flatMaterial(1, [255, 0, 0, 255])],
    });
    ex.applyWorld(rows([[10, 1, 1, 0, -4, 0], [20, 2, 1, 0, 4, 0]]));
    const c = await ex.capture(FRAME);
    expect([c.entityIds[9 * 16 + 4], c.entityIds[9 * 16 + 12]]).toEqual([10, 0]);
  });

  it('draws the LOD and part the frame names', async () => {
    const ex = createCpuExecutor();
    await ex.init(INIT);
    // LOD 0 is the whole quad in two parts; LOD 1 only the lower-left triangle.
    const m = pms1Mesh(1, QUAD, [{ indices: [0, 1, 3, 1, 2, 3], parts: [0, 3, 3, 3] }, { indices: [0, 1, 3, 0, 1, 3], parts: [0, 3, 3, 3] }]);
    await ex.applyResources({ seq: 1, commands: [m, flatMaterial(1, [255, 0, 0, 255])] });
    ex.applyWorld(rows([[10, 1, 1, 1, -4, 0], [20, 1, 1, 1, 4, 0]]));
    const c = await ex.capture({ ...FRAME, draw: { handles: Uint32Array.of(1, 2), lods: Uint8Array.of(0, 1) } });
    const id = (x: number, y: number) => c.entityIds[y * 16 + x];
    expect([id(5, 7), id(3, 9)]).toEqual([10, 0]); // LOD 0, part 1: upper right
    expect([id(13, 7), id(11, 9)]).toEqual([0, 20]); // LOD 1, part 1: the lower left again
    expect(ex.stats()).toMatchObject({ instances: 2, drawCalls: 2, triangles: 2 });
  });

  it('skips a row whose material names an absent texture, and draws it once the texture is held', async () => {
    const ex = createCpuExecutor();
    await ex.init(INIT);
    const named = { ...flatMaterial(1, [9, 9, 9, 255]), textures: [3, 0, 0, 0, 0] as [number, number, number, number, number] };
    await ex.applyResources({ seq: 1, commands: [pms1Mesh(1, QUAD, [{ indices: [0, 1, 2, 0, 2, 3] }]), named] });
    ex.applyWorld(rows([[10, 1, 1, 0, 0, 0]]));
    await ex.capture(FRAME);
    expect(ex.stats()).toMatchObject({ instances: 0, skippedInstances: 1 });
    const texture = { op: 'createTexture' as const, id: 3, target: 'rgba8' as const, srgb: true, width: 4, height: 4, levels: [new Uint8Array(levelBytes('rgba8', 4, 4, 0))] };
    expect(await ex.applyResources({ seq: 2, commands: [texture] })).toEqual({ ok: true, seq: 2 });
    const c = await ex.capture(FRAME);
    expect(ex.stats()).toMatchObject({ instances: 1, skippedInstances: 0 });
    expect(c.entityIds[8 * 16 + 8]).toBe(10);
    expect(Array.from(c.color.subarray((8 * 16 + 8) * 4, (8 * 16 + 8) * 4 + 4))).toEqual([9, 9, 9, 255]); // the factor: the reference holds no texels
    const d = await ex.capture({ ...FRAME, debugOutput: { kind: 'role', role: 'baseColor' } });
    expect(Array.from(d.color.subarray((8 * 16 + 8) * 4, (8 * 16 + 8) * 4 + 4))).toEqual([0, 0, 0, 255]); // a texture there, texel unknown
    const e = await ex.capture({ ...FRAME, debugOutput: { kind: 'role', role: 'normal' } });
    expect(Array.from(e.color.subarray((8 * 16 + 8) * 4, (8 * 16 + 8) * 4 + 4))).toEqual([255, 0, 255, 255]); // no texture in that role
  });

  it('answers a viewport side of 0 or above maxTextureSize with drawn false and viewport in the error; a later frame clears it', async () => {
    const ex = createCpuExecutor();
    await ex.init(INIT);
    for (const [i, viewport] of [{ width: 0, height: 16 }, { width: 16, height: 8193 }].entries()) {
      const f = { ...FRAME, frame: 5 + i, viewport };
      expect(ex.render(f)).toEqual({ drawn: false });
      expect(ex.stats().lastRenderError).toEqual({ frame: 5 + i, message: expect.stringContaining('viewport') });
      await expect(ex.capture(f)).rejects.toThrow(/viewport/);
    }
    expect(ex.render(FRAME)).toEqual({ drawn: true });
    expect('lastRenderError' in ex.stats()).toBe(false);
    // A fractional side is refused as the GPU executors refuse it (the reference used to rasterise it with a fractional width).
    for (const [i, viewport] of [{ width: 16.5, height: 16 }, { width: 16, height: 0.5 }, { width: Number.NaN, height: 16 }].entries()) {
      const f = { ...FRAME, frame: 20 + i, viewport };
      expect(ex.render(f)).toEqual({ drawn: false });
      expect(ex.stats().lastRenderError).toEqual({ frame: 20 + i, message: expect.stringContaining('viewport') });
      await expect(ex.capture(f)).rejects.toThrow(/viewport/);
    }
    expect(ex.render(FRAME)).toEqual({ drawn: true });
  });

  it('accepts all four texture targets and reports bytes: textureCpu is the level sum, no GPU entries', async () => {
    const ex = createCpuExecutor();
    const r = await ex.init(INIT);
    expect(r.ok && r.info.textureTargets).toEqual(['bc7', 'astc4x4', 'etc2', 'rgba8']);
    const bc = { op: 'createTexture' as const, id: 1, target: 'bc7' as const, srgb: false, width: 8, height: 8, levels: [new Uint8Array(levelBytes('bc7', 8, 8, 0))] };
    expect(await ex.applyResources({ seq: 1, commands: [bc] })).toEqual({ ok: true, seq: 1 });
    expect(ex.stats().resourceBytes).toEqual({ meshCpu: 0, textureCpu: 64, worldCpu: 16384 * (88 + 4 + 2) }); // each row: 88 bytes as in version 2, a tint and a light sample
  });

  it('draws a 1000 x 1000 grid ground plane (2,000,000 triangles) at 320 x 180', async () => {
    const n = 1000;
    const stride = n + 1;
    const vertices = new Uint8Array(stride * stride * 20);
    const dv = new DataView(vertices.buffer);
    for (let j = 0; j <= n; j++) {
      for (let i = 0; i <= n; i++) {
        const o = (j * stride + i) * 20;
        dv.setFloat32(o, -50 + i * 0.1, true);
        dv.setFloat32(o + 8, -50 + j * 0.1, true);
      }
    }
    const indices = new Uint32Array(n * n * 6);
    let k = 0;
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const a = j * stride + i;
        // Counter-clockwise seen from above: +x right, +z towards the viewer when the camera looks down -z.
        indices.set([a, a + stride, a + stride + 1, a, a + stride + 1, a + 1], k);
        k += 6;
      }
    }
    const mesh = {
      op: 'createMesh' as const, id: 1, layout: 'terrain' as const, vertices,
      decode: { positionOffset: [0, 0, 0], positionScale: [1, 1, 1], uvOffset: [0, 0], uvScale: [1, 1] } as never,
      lods: [{ indices, parts: Uint32Array.of(0, indices.length) }],
    };
    const ex = createCpuExecutor();
    await ex.init({ api: 'cpu', width: 320, height: 180 });
    expect(await ex.applyResources({ seq: 1, commands: [mesh, flatMaterial(1, [90, 90, 90, 255])] })).toEqual({ ok: true, seq: 1 });
    const w = emptyBatch(1);
    w.create = {
      handles: Uint32Array.of(1), entityIds: Uint32Array.of(4242), meshes: Uint32Array.of(1), materials: Uint32Array.of(1), parts: new Uint32Array(1),
      boundsRadii: new Float32Array(1), tints: defaultTints(1), lights: defaultLights(1), transforms: translateScale(0, 0, 0, 1),
    };
    ex.applyWorld(w);
    const t0 = performance.now();
    const c = await ex.capture(frameOf(lookDown()));
    const ms = Math.round(performance.now() - t0);
    console.info(`cpu reference: ${indices.length / 3} triangles at 320x180 in ${ms} ms`);
    expect(ex.stats().triangles).toBe(2_000_000);
    for (let x = 0; x < 320; x++) expect(c.entityIds[179 * 320 + x]).toBe(4242);
  }, 120_000);
});

describe('cpu executor rules every later comparison rests on', () => {
  /** One terrain-layout quad, local x and z 0..32, every vertex at height 45.538. */
  function terrainQuad(id: number) {
    const vertices = new Uint8Array(4 * 20);
    const dv = new DataView(vertices.buffer);
    [[0, 0], [32, 0], [32, 32], [0, 32]].forEach(([x, z], i) => {
      dv.setFloat32(i * 20, x, true);
      dv.setFloat32(i * 20 + 4, 45.538, true);
      dv.setFloat32(i * 20 + 8, z, true);
    });
    return {
      op: 'createMesh' as const, id, layout: 'terrain' as const, vertices,
      decode: { positionOffset: [0, 0, 0], positionScale: [1, 1, 1], uvOffset: [0, 0], uvScale: [1, 1] } as never,
      // Counter-clockwise seen from above (+y).
      lods: [{ indices: Uint16Array.of(0, 2, 1, 0, 3, 2), parts: Uint32Array.of(0, 6) }],
    };
  }

  /** Two quads side by side whose shared edge is at world x = -480 (plus `gap` for the second); the rows both span, as a list of ids. */
  async function sideBySide(gap: number): Promise<{ ids: number[]; both: number }> {
    const ex = createCpuExecutor();
    await ex.init({ api: 'cpu', width: 320, height: 180 });
    await ex.applyResources({ seq: 1, commands: [terrainQuad(1), flatMaterial(1, [200, 100, 50, 255])] });
    const w = emptyBatch(1);
    w.create = {
      handles: Uint32Array.of(1, 2), entityIds: Uint32Array.of(11, 22), meshes: Uint32Array.of(1, 1), materials: Uint32Array.of(1, 1), parts: new Uint32Array(2),
      boundsRadii: new Float32Array(2), tints: defaultTints(2), lights: defaultLights(2), transforms: Float32Array.from([...translateScale(-512, 0, 0, 1), ...translateScale(-480 + gap, 0, 0, 1)]),
    };
    ex.applyWorld(w);
    // Eye 1.5 m over the surface, 8 m beyond the quads' near side, looking across the shared edge, nearly flat.
    const c = await ex.capture({
      frame: 1, tick: 1, alpha: 0, resetHistory: false, view: lookTo([-480, 47.038, 40], [0, -0.02, -1], [0, 1, 0]),
      projection: perspective(0.4, 320 / 180, 0.1, 1000), viewport: { width: 320, height: 180 },
    });
    // The band: the columns astride the edge, on every row where the quads are drawn well to both sides of it.
    const rowsDrawn: number[] = [];
    for (let y = 0; y < 180; y++) if (c.entityIds[y * 320 + 120] !== 0 && c.entityIds[y * 320 + 200] !== 0) rowsDrawn.push(y);
    const ids: number[] = [];
    for (let y = rowsDrawn[0]; y <= rowsDrawn[rowsDrawn.length - 1]; y++) ids.push(c.entityIds[y * 320 + 159], c.entityIds[y * 320 + 160]);
    return { ids, both: rowsDrawn.length };
  }

  it('two meshes that share an edge in float32 world space leave no gap along it (D6)', async () => {
    const { ids, both } = await sideBySide(0);
    expect(both).toBeGreaterThan(10);
    expect(ids.every((id) => id === 11 || id === 22)).toBe(true);
    expect(new Set(ids)).toEqual(new Set([11, 22]));
  });

  it('and the test can fail: a gap of 0.01 m between them shows background in that band (1e-3 m is below a pixel here and does not)', async () => {
    const { ids } = await sideBySide(0.01);
    expect(ids.includes(0)).toBe(true);
  });

  it('draws nothing beyond the far plane: ids 0 and depth 1 there, depth below 1 and the id before it', async () => {
    const ex = createCpuExecutor();
    await ex.init({ api: 'cpu', width: 64, height: 64 });
    // A ground quad from 5 m to 105 m ahead; far is 50 m.
    const g = [-20, 0, -5, 20, 0, -5, 20, 0, -105, -20, 0, -105];
    await ex.applyResources({ seq: 1, commands: [pms1Mesh(1, g, [{ indices: [0, 1, 2, 0, 2, 3] }]), flatMaterial(1, [10, 200, 30, 255])] });
    const w = emptyBatch(1);
    w.create = {
      handles: Uint32Array.of(1), entityIds: Uint32Array.of(9), meshes: Uint32Array.of(1), materials: Uint32Array.of(1), parts: new Uint32Array(1),
      boundsRadii: new Float32Array(1), tints: defaultTints(1), lights: defaultLights(1), transforms: translateScale(0, 0, 0, 1),
    };
    ex.applyWorld(w);
    const c = await ex.capture({
      frame: 1, tick: 1, alpha: 0, resetHistory: false, view: lookTo([0, 5, 0], [0, -0.1, -1], [0, 1, 0]),
      projection: perspective(1, 1, 0.1, 50), viewport: { width: 64, height: 64 },
    });
    let near = 0;
    for (let p = 0; p < 64 * 64; p++) {
      if (c.entityIds[p] === 9) {
        near++;
        expect(c.depth[p]).toBeLessThan(1);
      } else {
        expect(c.entityIds[p]).toBe(0);
        expect(c.depth[p]).toBe(1);
      }
    }
    expect(near).toBeGreaterThan(100); // the near part is drawn
    expect(c.entityIds[40 * 64 + 32]).toBe(9);
    expect(c.entityIds[30 * 64 + 32]).toBe(0); // on the ground, 50 to 105 m out: beyond far, kept empty
  });
});
