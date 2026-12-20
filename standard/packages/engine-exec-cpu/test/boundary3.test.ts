/**
 * The CPU reference at boundary version 3: masked coverage in colour, id and depth; the fixtures' lit colour, term by
 * term, against the conformance scene's expectations; the frame rules; and what it marks as not judged.
 */
import { describe, expect, it } from 'vitest';
import {
  BOUNDARY_2_DRAWING, CONFORMANCE_COLOR_TOLERANCE, CONFORMANCE_DEPTH_TOLERANCE, CONFORMANCE_SIZE, NO_SHADOW_MAP, NO_TEXTURE_LEVELS, buildBoundary3Scene,
  defaultLights, defaultTints, emptyBatch, flatMaterial, frameViolation, identity, levelBytes, lookTo, maskedMaterial, ortho, perspective, pms1Mesh, rgba8Texture,
  translateScale, unlitFragment,
} from '@pof-std/engine-render3d';
import type { Capture, ConformanceView, DrawnStep, Executor, FrameRequest, LitStep, TextureCommand } from '@pof-std/engine-render3d';
import { CPU_UNSHADED, createCpuExecutor } from '../src/index.ts';

const INIT = { api: 'cpu', width: CONFORMANCE_SIZE, height: CONFORMANCE_SIZE } as const;
const scene = buildBoundary3Scene();

async function ready(d: DrawnStep): Promise<Executor> {
  const ex = createCpuExecutor();
  expect((await ex.init(INIT)).ok).toBe(true);
  expect(await ex.applyResources(d.resources)).toEqual({ ok: true, seq: 1 });
  expect(ex.applyWorld(d.world)).toEqual({ ok: true, revision: 1 });
  return ex;
}

/** What differs between a capture and a view, each sample's id, depth and colour (within `tolerance`). */
function differences(c: Capture, v: ConformanceView, tolerance = CONFORMANCE_COLOR_TOLERANCE): string[] {
  const off: string[] = [];
  for (const p of v.samples) {
    const i = p.y * c.width + p.x;
    if (c.entityIds[i] !== p.entityId) off.push(`${p.name}: entity ${c.entityIds[i]}, not ${p.entityId}`);
    if (p.depth !== undefined && Math.abs(c.depth[i] - p.depth) > CONFORMANCE_DEPTH_TOLERANCE) off.push(`${p.name}: depth ${c.depth[i]}, not ${p.depth}`);
    const got = [c.color[i * 4], c.color[i * 4 + 1], c.color[i * 4 + 2]];
    if (got.some((g, k) => Math.abs(g - p.color[k]) > tolerance)) off.push(`${p.name}: colour ${got.join(',')}, not ${p.color.join(',')}`);
  }
  return off;
}

const pixel = (c: Capture, x: number, y: number) => {
  const i = y * c.width + x;
  return { rgb: [c.color[i * 4], c.color[i * 4 + 1], c.color[i * 4 + 2]], id: c.entityIds[i], depth: c.depth[i] };
};

describe('cpu reference: what it says it is at version 3', () => {
  it('reports lit drawing without a shadow map and without texture levels, and no longer version 2 drawing', async () => {
    const ex = createCpuExecutor();
    const r = await ex.init(INIT);
    expect(r.ok && r.info.features).toEqual(expect.arrayContaining([NO_SHADOW_MAP, NO_TEXTURE_LEVELS, 'no-textures', 'lit-fixtures', 'masked-coverage']));
    expect(r.ok && r.info.features).not.toContain(BOUNDARY_2_DRAWING);
    expect(r.ok && r.info.maxAnisotropy).toBe(1); // it filters nothing
  });

  it('reports the last frame as one colour pass, omits the passes it does not run, and compiles no pipeline', async () => {
    const ex = await ready(scene.diffuse);
    expect(ex.stats().passes).toEqual({});
    expect(ex.stats().pipelines).toBe(0);
    await ex.capture(scene.diffuse.views[0].frame);
    const s = ex.stats();
    expect(s.passes).toEqual({ colour: { drawCalls: s.drawCalls, triangles: s.triangles, instances: s.instances } });
    expect(s.passes.colour).toEqual({ drawCalls: 2, triangles: 4, instances: 2 });
    expect('shadowMapGpu' in s.resourceBytes).toBe(false); // it has no shadow map to size
  });
});

describe('cpu reference: masked coverage', () => {
  it('cuts by the base colour\'s alpha in colour, id and depth alike, and lets the quad behind show', async () => {
    const s = scene.maskedCoverage;
    const ex = await ready(s);
    const c = await ex.capture(s.views[0].frame);
    expect(differences(c, s.views[0], 0)).toEqual([]);
    // The cut follows the texture's alpha edge, the middle of the quad: column 31 is the front quad, column 32 the one behind.
    expect([pixel(c, 31, 32).id, pixel(c, 32, 32).id]).toEqual([841, 842]);
    expect(pixel(c, 31, 32).depth).toBeCloseTo(0.4, 6);
    expect(pixel(c, 32, 32).depth).toBeCloseTo(0.6, 6);
    // render draws the same coverage: nothing throws and the frame counts both rows.
    expect(ex.render(s.views[0].frame)).toEqual({ drawn: true });
    expect(ex.stats()).toMatchObject({ instances: 2, skippedInstances: 0 });
  });

  it('covers everything where coverage disagrees with the texture: masked over alpha 255, opaque over alpha 0', async () => {
    const s = scene.maskedCoverage;
    const ex = await ready(s);
    const c = await ex.capture(s.views[1].frame);
    expect(differences(c, s.views[1], 0)).toEqual([]);
    for (let x = 0; x < 64; x++) expect(pixel(c, x, 32).id, `column ${x}`).toBe(x < 32 ? 843 : 844);
  });

  it('reads alpha with the material\'s uv and wrap, times the factor\'s and the tint\'s alpha', async () => {
    const ex = createCpuExecutor();
    await ex.init(INIT);
    // Texture 1: alpha 255 in column 0 and 0 in column 1, two texels wide. uv scale 2 repeats it twice across the quad.
    const stripes = rgba8Texture(1, 2, 2, true, (x) => [255, 255, 255, x === 0 ? 255 : 0]);
    const quad = pms1Mesh(1, [-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], [{ indices: [0, 1, 2, 0, 2, 3] }], [0, 1, 1, 1, 1, 0, 0, 0]);
    const repeat = { ...maskedMaterial(1, [255, 255, 255, 255], 1, 0.5), uv: [2, 1, 0, 0] as [number, number, number, number] };
    const clamp = { ...repeat, id: 2, wrap: 'clamp' as const };
    const faint = { ...maskedMaterial(3, [255, 255, 255, 100], 1, 0.5) }; // factor alpha 100 / 255 is below the cutoff everywhere
    expect((await ex.applyResources({ seq: 1, commands: [quad, stripes, repeat, clamp, faint] })).ok).toBe(true);
    const w = emptyBatch(1);
    w.create = {
      handles: Uint32Array.of(1, 2, 3, 4), entityIds: Uint32Array.of(11, 12, 13, 14), meshes: Uint32Array.of(1, 1, 1, 1), materials: Uint32Array.of(1, 2, 3, 1),
      parts: new Uint32Array(4), boundsRadii: new Float32Array(4), tints: Uint8Array.of(255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 100),
      lights: defaultLights(4), transforms: Float32Array.from([0, 1, 2, 3].flatMap(() => [...translateScale(0, 0, -5, 4)])),
    };
    expect(ex.applyWorld(w).ok).toBe(true);
    const frame = (n: number, handle: number): FrameRequest => ({
      frame: n, tick: n, alpha: 0, view: identity(), projection: ortho(-2, 2, -2, 2, 1, 11), viewport: { width: 64, height: 64 }, resetHistory: false,
      draw: { handles: Uint32Array.of(handle), lods: Uint8Array.of(0) },
    });
    const idsAt = async (n: number, handle: number): Promise<number[]> => {
      const c = await ex.capture(frame(n, handle));
      return [8, 24, 40, 56].map((x) => pixel(c, x, 32).id);
    };
    expect(await idsAt(1, 1)).toEqual([11, 0, 11, 0]); // repeat: opaque, cut, opaque, cut
    expect(await idsAt(2, 2)).toEqual([12, 0, 0, 0]); // clamp: beyond u = 1 the last column, which is cut
    expect(await idsAt(3, 3)).toEqual([0, 0, 0, 0]); // the factor's alpha
    expect(await idsAt(4, 4)).toEqual([0, 0, 0, 0]); // the row's tint alpha
  });

  it('reads alpha along v as well as along u: row 0 of the texture is v = 0, the top of a quad whose uv says so', async () => {
    const ex = createCpuExecutor();
    await ex.init(INIT);
    // Texture 1: two rows, the top one (row 0) opaque and the bottom one transparent. The quad's uv puts v = 0 at its top.
    const rows = rgba8Texture(1, 2, 2, true, (_x, y) => [255, 255, 255, y === 0 ? 255 : 0]);
    const quad = pms1Mesh(1, [-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], [{ indices: [0, 1, 2, 0, 2, 3] }], [0, 1, 1, 1, 1, 0, 0, 0]);
    const material = { ...maskedMaterial(1, [255, 255, 255, 255], 1, 0.5), wrap: 'clamp' as const };
    // The same texture under a uv offset of half a texture down: the transparent row moves to the top with clamp.
    const shifted = { ...material, id: 2, uv: [1, 1, 0, 0.5] as [number, number, number, number] };
    expect((await ex.applyResources({ seq: 1, commands: [quad, rows, material, shifted] })).ok).toBe(true);
    const w = emptyBatch(1);
    w.create = {
      handles: Uint32Array.of(1, 2), entityIds: Uint32Array.of(21, 22), meshes: Uint32Array.of(1, 1), materials: Uint32Array.of(1, 2), parts: new Uint32Array(2),
      boundsRadii: new Float32Array(2), tints: defaultTints(2), lights: defaultLights(2), transforms: Float32Array.from([...translateScale(0, 0, -5, 4), ...translateScale(0, 0, -5, 4)]),
    };
    expect(ex.applyWorld(w).ok).toBe(true);
    const frame = (n: number, handle: number): FrameRequest => ({
      frame: n, tick: n, alpha: 0, view: identity(), projection: ortho(-2, 2, -2, 2, 1, 11), viewport: { width: 64, height: 64 }, resetHistory: false,
      draw: { handles: Uint32Array.of(handle), lods: Uint8Array.of(0) },
    });
    const down = async (n: number, handle: number): Promise<number[]> => {
      const c = await ex.capture(frame(n, handle));
      return [8, 24, 40, 56].map((y) => pixel(c, 32, y).id);
    };
    expect(await down(1, 1)).toEqual([21, 21, 0, 0]); // the top half covered, the bottom half cut
    expect(await down(2, 2)).toEqual([0, 0, 0, 0]); // v + 0.5: the top half reads the transparent row, the bottom clamps to it
  });

  it('answers not judged for a masked row when projection x view cannot be inverted: it never guesses a coverage', async () => {
    const s = scene.maskedCoverage;
    const ex = await ready(s);
    const flat = { ...s.views[0].frame, frame: 77, projection: new Float32Array(16) };
    const why = 'projection x view of frame 77 cannot be inverted: the cpu reference cannot find what a pixel sees, so it cannot judge masked coverage or shade a lit frame';
    await expect(ex.capture(flat)).rejects.toThrow(why);
    expect(ex.render(flat)).toEqual({ drawn: false });
    expect(ex.stats().lastRenderError).toEqual({ frame: 77, message: why });
    // The same frame with only the opaque row listed needs no pixel rule and is drawn (nothing lands on screen).
    const back = s.views[0].frame.draw!.handles[1];
    expect((await ex.capture({ ...flat, frame: 78, draw: { handles: Uint32Array.of(back), lods: Uint8Array.of(0) } })).entityIds.every((id) => id === 0)).toBe(true);
  });

  it('follows the uv through perspective and the near clip: a ground quad that runs behind the camera', async () => {
    const ex = createCpuExecutor();
    await ex.init(INIT);
    // A 40 m ground square in the xz plane, wound to face up, alpha 255 where u < 0.5 (x < 0) and 0 elsewhere.
    const ground = pms1Mesh(1, [-20, 0, 20, 20, 0, 20, 20, 0, -20, -20, 0, -20], [{ indices: [0, 1, 2, 0, 2, 3] }], [0, 1, 1, 1, 1, 0, 0, 0]);
    const halves = rgba8Texture(1, 2, 1, true, (x) => [255, 255, 255, x === 0 ? 255 : 0]);
    expect((await ex.applyResources({ seq: 1, commands: [ground, halves, { ...maskedMaterial(1, [200, 100, 50, 255], 1, 0.5), wrap: 'clamp' }] })).ok).toBe(true);
    const w = emptyBatch(1);
    w.create = {
      handles: Uint32Array.of(1), entityIds: Uint32Array.of(7), meshes: Uint32Array.of(1), materials: Uint32Array.of(1), parts: new Uint32Array(1),
      boundsRadii: Float32Array.of(30), tints: defaultTints(1), lights: defaultLights(1), transforms: identity(),
    };
    expect(ex.applyWorld(w).ok).toBe(true);
    // The camera stands on the square, 2 m up, looking forward and down: the square reaches behind it and is clipped.
    const f: FrameRequest = {
      frame: 1, tick: 1, alpha: 0, view: lookTo([0, 2, 5], [0, -0.4, -1], [0, 1, 0]), projection: perspective(Math.PI / 2, 1, 0.1, 100),
      viewport: { width: 64, height: 64 }, resetHistory: false,
    };
    const c = await ex.capture(f);
    // Below the horizon the left half of the picture is ground with x < 0 (covered), the right half x > 0 (cut).
    for (const y of [40, 52, 63]) {
      expect([pixel(c, 4, y).id, pixel(c, 28, y).id, pixel(c, 35, y).id, pixel(c, 60, y).id], `row ${y}`).toEqual([7, 7, 0, 0]);
    }
    expect(pixel(c, 35, 52).depth).toBe(1); // a cut pixel writes no depth
  });

  it('refuses to judge a masked material whose base-colour texture it cannot decode, naming the texture and its target', async () => {
    const ex = createCpuExecutor();
    await ex.init(INIT);
    const quad = pms1Mesh(1, [-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], [{ indices: [0, 1, 2, 0, 2, 3] }], [0, 1, 1, 1, 1, 0, 0, 0]);
    const block: TextureCommand = { op: 'createTexture', id: 5, target: 'bc7', srgb: true, width: 4, height: 4, levels: [new Uint8Array(levelBytes('bc7', 4, 4, 0))] };
    expect((await ex.applyResources({ seq: 1, commands: [quad, block, maskedMaterial(1, [255, 255, 255, 255], 5, 0.5), { ...flatMaterial(2, [9, 9, 9, 255]), textures: [5, 0, 0, 0, 0] }] })).ok).toBe(true);
    const w = emptyBatch(1);
    w.create = {
      handles: Uint32Array.of(1, 2), entityIds: Uint32Array.of(7, 8), meshes: Uint32Array.of(1, 1), materials: Uint32Array.of(1, 2), parts: new Uint32Array(2),
      boundsRadii: new Float32Array(2), tints: defaultTints(2), lights: defaultLights(2), transforms: Float32Array.from([...translateScale(-1, 0, -5, 2), ...translateScale(1, 0, -5, 2)]),
    };
    ex.applyWorld(w);
    const f: FrameRequest = { frame: 3, tick: 3, alpha: 0, view: identity(), projection: ortho(-2, 2, -2, 2, 1, 11), viewport: { width: 64, height: 64 }, resetHistory: false };
    const why = 'masked material 1 cuts by the alpha of texture 5, which is in target bc7: the cpu reference decodes rgba8 only and cannot judge its coverage';
    await expect(ex.capture(f)).rejects.toThrow(why);
    expect(ex.render(f)).toEqual({ drawn: false });
    expect(ex.stats().lastRenderError).toEqual({ frame: 3, message: why });
    // The opaque material over the same texture needs no alpha: listed alone, it draws.
    const opaque = await ex.capture({ ...f, frame: 4, draw: { handles: Uint32Array.of(2), lods: Uint8Array.of(0) } });
    expect(pixel(opaque, 48, 32).id).toBe(8);
  });
});

describe('cpu reference: the fixtures\' lit colour', () => {
  const judged: [string, LitStep][] = [
    ['diffuse', scene.diffuse], ['specular', scene.specular], ['environment', scene.environment], ['ambient', scene.ambient], ['emissive', scene.emissive],
    ['fog', scene.fog], ['displayCurve', scene.displayCurve], ['stylisedBands', scene.stylisedBands], ['stylisedShade', scene.stylisedShade],
    ['sunVisibility', scene.sunVisibility], ['rowTint', scene.rowTint], ['debugOutputs', scene.debugOutputs],
  ];

  for (const [name, step] of judged) {
    it(`${name}: every sample's colour, id and depth, to within one byte of the expectation`, async () => {
      const ex = await ready(step);
      for (const v of step.views) expect(differences(await ex.capture(v.frame), v, 1), `frame ${v.frame.frame}`).toEqual([]);
    });
  }

  it('shows the sky where a lit frame draws nothing, black under a debug output, and black in an unlit frame', async () => {
    const ex = await ready(scene.rowTint);
    const view = scene.rowTint.views[0];
    const sky = view.samples.find((p) => p.entityId === 0)!;
    const c = await ex.capture(view.frame);
    expect(pixel(c, sky.x, sky.y)).toEqual({ rgb: [...sky.color], id: 0, depth: 1 });
    expect(pixel(c, 60, 60).rgb).toEqual([...sky.color]); // every ray of an orthographic frame sees the same sky
    expect(Math.max(...sky.color)).toBeGreaterThan(30);
    const debug = await ex.capture({ ...view.frame, frame: 901, debugOutput: { kind: 'ambient' } });
    expect(pixel(debug, sky.x, sky.y)).toEqual({ rgb: [0, 0, 0], id: 0, depth: 1 });
    const { lighting: _lighting, ...unlit } = view.frame;
    expect(pixel(await ex.capture({ ...unlit, frame: 902 }), sky.x, sky.y)).toEqual({ rgb: [0, 0, 0], id: 0, depth: 1 });
  });

  it('skips and counts a row that joins a tangent-space material to a terrain mesh, which has no tangent', async () => {
    const ex = createCpuExecutor();
    await ex.init(INIT);
    const f32 = new Float32Array([-1, -1, -5, 0, 1, 1, -1, -5, 1, 1, 1, 1, -5, 1, 0, -1, 1, -5, 0, 0]);
    const terrain = { op: 'createMesh' as const, id: 1, layout: 'terrain' as const, vertices: new Uint8Array(f32.buffer), decode: { positionOffset: [0, 0, 0] as [number, number, number], positionScale: [1, 1, 1] as [number, number, number], uvOffset: [0, 0] as [number, number], uvScale: [1, 1] as [number, number] }, lods: [{ indices: Uint16Array.of(0, 1, 2, 0, 2, 3), parts: Uint32Array.of(0, 6) }] };
    const normal = rgba8Texture(1, 2, 2, false, () => [128, 128, 255, 255]);
    const tangent = { ...flatMaterial(1, [9, 9, 9, 255]), textures: [0, 1, 0, 0, 0] as [number, number, number, number, number], normalSpace: 'tangent' as const };
    const world = { ...flatMaterial(2, [9, 9, 9, 255]), textures: [0, 1, 0, 0, 0] as [number, number, number, number, number], normalSpace: 'world' as const };
    expect((await ex.applyResources({ seq: 1, commands: [terrain, normal, tangent, world] })).ok).toBe(true);
    const w = emptyBatch(1);
    w.create = {
      handles: Uint32Array.of(1, 2), entityIds: Uint32Array.of(31, 32), meshes: Uint32Array.of(1, 1), materials: Uint32Array.of(1, 2), parts: new Uint32Array(2),
      boundsRadii: new Float32Array(2), tints: defaultTints(2), lights: defaultLights(2), transforms: Float32Array.from([...identity(), ...identity()]),
    };
    expect(ex.applyWorld(w).ok).toBe(true);
    const c = await ex.capture({ frame: 1, tick: 1, alpha: 0, view: identity(), projection: ortho(-2, 2, -2, 2, 1, 11), viewport: { width: 64, height: 64 }, resetHistory: false });
    expect(ex.stats()).toMatchObject({ instances: 1, skippedInstances: 1 });
    expect(pixel(c, 32, 32).id).toBe(32); // the world-space row draws; the tangent-space one does not
  });

  it('shades each pixel with its own view vector: the lobe\'s peak quad is not one flat colour', async () => {
    const ex = await ready(scene.specular);
    const c = await ex.capture(scene.specular.views[0].frame);
    // The sample pixel sits on the lobe's peak; fourteen pixels to its side the view has turned and the lobe has fallen.
    const a = pixel(c, 16, 32).rgb;
    const b = pixel(c, 2, 32).rgb;
    expect(Math.max(...a.map((v, i) => Math.abs(v - b[i])))).toBeGreaterThan(4);
  });

  it('marks what it cannot shade instead of inventing a colour: texture levels that differ, a frame with a shadow block', async () => {
    for (const step of [scene.stylisedSuppression, scene.shadow, scene.shadowPart]) {
      const ex = await ready(step);
      const v = step.views[0];
      const c = await ex.capture(v.frame);
      for (const p of v.samples) {
        const got = pixel(c, p.x, p.y);
        // Geometry is still judged: the id and the depth are right.
        expect([got.id, +got.depth.toFixed(3)], p.name).toEqual([p.entityId, +(p.depth as number).toFixed(3)]);
        expect(got.rgb, p.name).toEqual([CPU_UNSHADED[0], CPU_UNSHADED[1], CPU_UNSHADED[2]]);
      }
    }
    expect(CPU_UNSHADED).toEqual([255, 0, 255, 255]);
  });

  it('draws an unlit frame as before: the factor\'s bytes, and the factor times the tint for a tinted row', async () => {
    const s = scene.setAttributes;
    const ex = await ready(s);
    expect(differences(await ex.capture(s.before.frame), s.before, 0)).toEqual([]);
    expect(ex.applyWorld(s.unknownHandle)).toEqual({ ok: false, refusal: { reason: 'stale-handle', index: 1 } });
    expect(ex.stats().appliedRevision).toBe(1);
    expect(differences(await ex.capture(s.before.frame), s.before, 0)).toEqual([]);
    expect(ex.applyWorld(s.change)).toEqual({ ok: true, revision: 2 });
    const after = await ex.capture(s.after.frame);
    expect(differences(after, s.after, 0)).toEqual([]);
    const material = flatMaterial(1, [200, 200, 200, 255]);
    expect(pixel(after, 16, 32).rgb).toEqual(unlitFragment({ material, texels: {}, tint: [255, 160, 96, 255] }).color);
  });
});

describe('cpu reference: the frame rules', () => {
  it('refuses an unknown look and a wrong hash in the shared rule\'s words, draws nothing, and draws the valid frame after', async () => {
    for (const s of [scene.unknownLook, scene.wrongLookHash]) {
      const ex = await ready(s);
      const why = frameViolation(s.refused, { maxTextureSize: 8192 }) as string;
      expect(why).toMatch(/^look '/);
      expect(ex.render(s.refused)).toEqual({ drawn: false });
      expect(ex.stats().lastRenderError).toEqual({ frame: s.refused.frame, message: why });
      await expect(ex.capture(s.refused)).rejects.toThrow(why);
      expect(differences(await ex.capture(s.valid.frame), s.valid, 0)).toEqual([]);
      expect(ex.render(s.valid.frame)).toEqual({ drawn: true });
      expect('lastRenderError' in ex.stats()).toBe(false);
    }
  });

  it('refuses a shadow block without lighting, a list whose arrays disagree and a debug output without lighting, each as the shared rule says', async () => {
    const ex = await ready(scene.diffuse);
    const base = scene.unknownLook.valid.frame;
    const shadow = scene.shadow.views[0].frame.shadow!;
    const bad: FrameRequest[] = [
      { ...base, frame: 901, shadow },
      { ...base, frame: 902, draw: { handles: new Uint32Array(2), lods: new Uint8Array(1) } },
      { ...base, frame: 903, debugOutput: { kind: 'normal' } },
    ];
    for (const f of bad) {
      const why = frameViolation(f, { maxTextureSize: 8192 }) as string;
      expect(why).toBeDefined();
      expect(ex.render(f)).toEqual({ drawn: false });
      expect(ex.stats().lastRenderError).toEqual({ frame: f.frame, message: why });
      await expect(ex.capture(f)).rejects.toThrow(why);
    }
  });
});
