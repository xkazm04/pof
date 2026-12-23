/**
 * The executor contract on the CPU reference: the lifecycle and loss rules of `Executor`, the shared draw order and
 * the tie rules (float32 depth, top-left fill), and `failed` meaning nothing changed.
 */
import { describe, expect, it } from 'vitest';
import {
  defaultLights, defaultTints, BUSY_DETAIL, NOT_INITIALISED, buildProbeScene, emptyBatch, flatMaterial, identity, ortho, pms1Mesh, probeDestroyStep, translateScale,
  type FrameRequest, type WorldChangeBatch,
} from '@pof-std/engine-render3d';
import { createCpuExecutor } from '../src/index.ts';
import { createTarget, drawTriangle } from '../src/raster.ts';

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

describe('cpu executor lifecycle', () => {
  it('before init and after destroy every method but init and destroy fails with executor is not initialised', async () => {
    const ex = createCpuExecutor();
    const s = buildProbeScene();
    const syncs = [() => ex.stats(), () => ex.isLost(), () => ex.forceLoss(), () => ex.applyWorld(s.world), () => ex.render(s.frame)];
    for (const call of syncs) expect(call).toThrow(NOT_INITIALISED);
    await expect(ex.applyResources(s.resources)).rejects.toThrow(NOT_INITIALISED);
    await expect(ex.capture(s.frame)).rejects.toThrow(NOT_INITIALISED);
    ex.destroy(); // safe before init
    expect((await ex.init(INIT)).ok).toBe(true);
    expect(ex.isLost()).toBe(false);
    ex.destroy();
    ex.destroy(); // and twice
    for (const call of syncs) expect(call).toThrow(NOT_INITIALISED);
    await expect(ex.capture(s.frame)).rejects.toThrow(NOT_INITIALISED);
  });

  it('init refuses a presentSamples other than 1 or 4, naming it, and stays uninitialised', async () => {
    for (const presentSamples of [2, 0, 1.5, '4']) {
      const ex = createCpuExecutor();
      expect(await ex.init({ ...INIT, presentSamples: presentSamples as 4 })).toEqual({ ok: false, reason: 'init-failed', detail: `presentSamples must be 1 or 4, not ${presentSamples}` });
      expect(() => ex.stats()).toThrow(NOT_INITIALISED);
    }
    const ex = createCpuExecutor();
    expect((await ex.init({ ...INIT, presentSamples: 4 })).ok).toBe(true); // allowed, and it still presents one sample a pixel
  });

  it('a second init answers already initialised and changes nothing; after destroy init starts from 0', async () => {
    const ex = createCpuExecutor();
    const s = buildProbeScene();
    expect((await ex.init({ api: 'cpu', width: 256, height: 256 })).ok).toBe(true);
    await ex.applyResources(s.resources);
    ex.applyWorld(s.world);
    expect(await ex.init({ api: 'cpu', width: 8, height: 8 })).toEqual({ ok: false, reason: 'init-failed', detail: 'already initialised' });
    expect(ex.stats()).toMatchObject({ appliedRevision: 1, appliedResourceSeq: 1 });
    ex.destroy();
    expect((await ex.init(INIT)).ok).toBe(true);
    expect(ex.stats()).toMatchObject({ appliedRevision: 0, appliedResourceSeq: 0, instances: 0 });
    expect(ex.applyWorld(s.world)).toEqual({ ok: true, revision: 1 }); // the world is fresh, so revision 1 applies again
  });

  it('honours ExecutorInit.capacity', async () => {
    const ex = createCpuExecutor();
    expect((await ex.init({ ...INIT, capacity: 2 })).ok).toBe(true);
    const b = emptyBatch(1);
    b.create = {
      handles: Uint32Array.of(1, 2, 3), entityIds: new Uint32Array(3), meshes: new Uint32Array(3), materials: new Uint32Array(3),
      parts: new Uint32Array(3), boundsRadii: new Float32Array(3), tints: defaultTints(3), lights: defaultLights(3), transforms: new Float32Array(48),
    };
    expect(ex.applyWorld(b)).toEqual({ ok: false, refusal: { reason: 'capacity', index: 2 } });
  });

  it('render draws into its own buffer with no canvas, answers drawn, and capture builds its target on first use', async () => {
    const ex = createCpuExecutor();
    const s = buildProbeScene();
    await ex.init({ api: 'cpu', width: 256, height: 256 });
    await ex.applyResources(s.resources);
    ex.applyWorld(s.world);
    expect(ex.render(s.frame)).toEqual({ drawn: true });
    expect(ex.stats()).toMatchObject({ instances: 104, triangles: 208, drawCalls: 4 });
    expect('lastRenderError' in ex.stats()).toBe(false);
    expect(ex.stats().resourceBytes).toEqual({ meshCpu: 96 + 12, textureCpu: 0, worldCpu: 16384 * (88 + 4 + 2) });
  });

  it('a refused batch, failed included, changes nothing and the same seq is still next', async () => {
    const ex = createCpuExecutor();
    const s = buildProbeScene();
    await ex.init({ api: 'cpu', width: 256, height: 256 });
    await ex.applyResources(s.resources);
    ex.applyWorld(s.world);
    const before = await ex.capture(s.frame);
    const bytes = ex.stats().resourceBytes;
    const bad = await ex.applyResources({
      seq: 2,
      commands: [
        { op: 'release', kind: 'material', id: 1 },
        pms1Mesh(1, [0, 0, 0, 1, 0, 0, 0, 1, 0], [{ indices: [0, 1, 3] }]),
      ],
    });
    expect(bad).toEqual({ ok: false, reason: 'failed', detail: 'command 1: LOD 0 index 3 at 2 is not below the vertex count 3' });
    expect(ex.stats()).toMatchObject({ appliedResourceSeq: 1, resourceBytes: bytes });
    expect(await ex.capture(s.frame)).toEqual(before);
    // A command a JavaScript caller shaped wrongly, and a number that overflows float32, are refused the same way:
    // `failed`, nothing changed, no throw out of applyResources.
    const malformed = await ex.applyResources({ seq: 2, commands: [{ op: 'release', kind: 'sampler', id: 1 } as never] });
    expect(malformed).toEqual({ ok: false, reason: 'failed', detail: 'command 0: malformed: release kind must be mesh, texture or material' });
    const m = pms1Mesh(9, [0, 0, 0, 1, 0, 0, 0, 1, 0], [{ indices: [0, 1, 2] }]);
    m.decode = { ...m.decode, positionScale: [1e39, 1, 1] };
    expect(await ex.applyResources({ seq: 2, commands: [m] })).toEqual({ ok: false, reason: 'failed', detail: 'command 0: decode must be ten finite numbers on pms1' });
    expect(ex.stats()).toMatchObject({ appliedResourceSeq: 1, resourceBytes: bytes });
    expect(await ex.applyResources({ seq: 2, commands: [] })).toEqual({ ok: true, seq: 2 });
  });
});

describe('cpu executor at boundary version 2', () => {
  it('draws only the row\'s part of a two-part mesh, skips a part the mesh lacks, and counts ignored handles', async () => {
    const ex = createCpuExecutor();
    await ex.init(INIT);
    // Part 0 is the lower-left triangle of the quad, part 1 the upper-right.
    await ex.applyResources({ seq: 1, commands: [pms1Mesh(1, QUAD, [{ indices: [0, 1, 3, 1, 2, 3], parts: [0, 3, 3, 3] }]), flatMaterial(1, [255, 0, 0, 255])] });
    ex.applyWorld(rows([[10, 1, 1, 0, -4, 0], [20, 1, 1, 1, 4, 0], [30, 1, 1, 2, 0, 4]]));
    const c = await ex.capture({ ...FRAME, draw: { handles: Uint32Array.of(1, 2, 3, 77), lods: Uint8Array.of(0, 3, 0, 0) } });
    expect(ex.stats()).toMatchObject({ instances: 2, triangles: 2, drawCalls: 2, skippedInstances: 1, ignoredHandles: 1 });
    const id = (x: number, y: number) => c.entityIds[y * 16 + x];
    expect([id(3, 9), id(5, 7)]).toEqual([10, 0]); // row 10, part 0: lower left only (y grows downwards)
    expect([id(13, 7), id(11, 9)]).toEqual([20, 0]); // row 20, part 1: upper right only; its LOD 3 draws the only LOD
  });

  it('answers busy to an overlapping applyResources, and the first call still succeeds', async () => {
    const ex = createCpuExecutor();
    await ex.init(INIT);
    const first = ex.applyResources({ seq: 1, commands: [flatMaterial(1, [1, 2, 3, 255])] });
    const second = ex.applyResources({ seq: 2, commands: [flatMaterial(2, [1, 2, 3, 255])] });
    expect(await second).toEqual({ ok: false, reason: 'busy', detail: BUSY_DETAIL });
    expect(await first).toEqual({ ok: true, seq: 1 });
    expect(await ex.applyResources({ seq: 2, commands: [] })).toEqual({ ok: true, seq: 2 });
  });

  it('after forceLoss: isLost, render draws nothing and says why with the frame, capture rejects, applyResources fails; destroy and init recover', async () => {
    const ex = createCpuExecutor();
    const s = buildProbeScene();
    await ex.init({ api: 'cpu', width: 256, height: 256 });
    await ex.applyResources(s.resources);
    ex.applyWorld(s.world);
    ex.forceLoss();
    expect(ex.isLost()).toBe(true);
    expect(ex.render({ ...s.frame, frame: 7 })).toEqual({ drawn: false });
    expect(ex.stats().lastRenderError).toEqual({ frame: 7, message: expect.stringMatching(/lost/) });
    await expect(ex.capture(s.frame)).rejects.toThrow(/lost/);
    expect(await ex.applyResources({ seq: 2, commands: [] })).toMatchObject({ ok: false, reason: 'failed', detail: expect.stringMatching(/lost/) });
    expect(ex.applyWorld(probeDestroyStep(s).world)).toEqual({ ok: true, revision: 2 });
    ex.destroy();
    await ex.init({ api: 'cpu', width: 256, height: 256 });
    expect(ex.isLost()).toBe(false);
  });
});

describe('cpu executor tie rules', () => {
  it('draws in the plan group order: at equal depth the instance of the first group wins, not the first row', async () => {
    const ex = createCpuExecutor();
    await ex.init(INIT);
    const quad = (id: number) => pms1Mesh(id, QUAD, [{ indices: [0, 1, 2, 0, 2, 3] }]);
    await ex.applyResources({
      seq: 1,
      commands: [quad(1), quad(2), flatMaterial(1, [255, 0, 0, 255]), flatMaterial(2, [0, 0, 255, 255])],
    });
    // Rows: A (mesh 1, far left), B (mesh 2), C (mesh 1). B and C cover the same pixels at the same depth.
    // Groups: (mesh 1: A, C), then (mesh 2: B). C is drawn before B, so C wins although B is the earlier row.
    const w: WorldChangeBatch = emptyBatch(1);
    w.create = {
      handles: Uint32Array.of(1, 2, 3), entityIds: Uint32Array.of(10, 20, 30), meshes: Uint32Array.of(1, 2, 1), materials: Uint32Array.of(1, 2, 1),
      parts: new Uint32Array(3), boundsRadii: new Float32Array(3), tints: defaultTints(3), lights: defaultLights(3), transforms: Float32Array.from([...translateScale(-6, 6, -5, 2), ...translateScale(2, 0, -5, 4), ...translateScale(2, 0, -5, 4)]),
    };
    expect(ex.applyWorld(w).ok).toBe(true);
    const c = await ex.capture(FRAME);
    expect(c.entityIds[8 * 16 + 10]).toBe(30);
    expect(ex.stats().drawCalls).toBe(2);
  });

  it('a pixel centre exactly on a shared edge belongs to one triangle whatever the draw order (top-left rule)', () => {
    // A 4x4 square split along its diagonal, which runs through the pixel centres (0.5, 0.5) .. (3.5, 3.5).
    const ids = (order: 'upper-first' | 'lower-first'): number[] => {
      const t = createTarget(4, 4, true);
      const upper = () => drawTriangle(t, 0, 0, 0.5, 4, 0, 0.5, 4, 4, 0.5, [255, 0, 0, 255], 1);
      const lower = () => drawTriangle(t, 0, 0, 0.5, 4, 4, 0.5, 0, 4, 0.5, [0, 255, 0, 255], 2);
      if (order === 'upper-first') { upper(); lower(); } else { lower(); upper(); }
      return Array.from(t.entityIds!);
    };
    const a = ids('upper-first');
    expect(ids('lower-first')).toEqual(a);
    expect(a.every((id) => id === 1 || id === 2)).toBe(true); // every pixel covered once, no gap
    expect([0, 5, 10, 15].map((p) => a[p])).toEqual([1, 1, 1, 1]); // the diagonal is the upper triangle's left edge
  });

  it('covers exactly the pixels its three edge functions say, wherever the triangle lies', () => {
    const W = 48;
    const H = 32;
    let seed = 20261223;
    const random = (): number => (seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff) / 0x80000000;
    /** Every pixel of the target asked, with the fill rule spelled out: a centre on an edge is inside on a top or a left edge only. */
    const covered = (v: readonly (readonly [number, number])[]): number[] => {
      const area = (v[1][0] - v[0][0]) * (v[2][1] - v[0][1]) - (v[1][1] - v[0][1]) * (v[2][0] - v[0][0]);
      const [a, b, c] = area < 0 ? [v[0], v[2], v[1]] : v;
      const out: number[] = [];
      for (let p = 0; p < W * H; p++) {
        const x = (p % W) + 0.5;
        const y = Math.floor(p / W) + 0.5;
        const inside = ([[b, c], [c, a], [a, b]] as const).every(([s, e]) => {
          const side = (e[0] - s[0]) * (y - s[1]) - (e[1] - s[1]) * (x - s[0]);
          return side > 0 || (side === 0 && ((e[1] === s[1] && e[0] > s[0]) || e[1] < s[1]));
        });
        if (inside) out.push(p);
      }
      return out;
    };
    let drawn = 0;
    for (let i = 0; i < 3000; i++) {
      // Small and large, on and off the target, with vertices on pixel centres (ties), and some very far away.
      const size = [4, 40, 400, 1e7, 1e12][i % 5];
      const at = (n: number): number => {
        const c = random() * n + (random() - 0.5) * size;
        return i % 2 === 0 ? c : Math.round(c) + 0.5;
      };
      const v = [0, 1, 2].map(() => [at(W), at(H)] as const);
      const t = createTarget(W, H, true);
      drawTriangle(t, v[0][0], v[0][1], 0.5, v[1][0], v[1][1], 0.5, v[2][0], v[2][1], 0.5, [255, 0, 0, 255], 1);
      const got = Array.from(t.entityIds!.keys()).filter((p) => t.entityIds![p] === 1);
      expect(got, JSON.stringify(v)).toEqual(covered(v));
      drawn += got.length;
    }
    expect(drawn).toBeGreaterThan(100_000);
  });

  it('stores depth as float32: a later triangle nearer only below float32 precision does not win', () => {
    const t = createTarget(2, 2, true);
    drawTriangle(t, 0, 0, 0.5, 2, 0, 0.5, 0, 2, 0.5, [255, 0, 0, 255], 1);
    drawTriangle(t, 0, 0, 0.5 - 1e-12, 2, 0, 0.5 - 1e-12, 0, 2, 0.5 - 1e-12, [0, 255, 0, 255], 2);
    expect(t.entityIds![0]).toBe(1);
    drawTriangle(t, 0, 0, 0.25, 2, 0, 0.25, 0, 2, 0.25, [0, 0, 255, 255], 3);
    expect(t.entityIds![0]).toBe(3);
    expect(t.depth[0]).toBe(0.25);
  });
});
