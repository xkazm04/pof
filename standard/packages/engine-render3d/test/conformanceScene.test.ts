/**
 * The conformance scenes are what they say, checked with the boundary's own rules (no executor here; the CPU
 * executor runs the whole sequence in `engine-exec-cpu/test/conformance.test.ts`, the harness in
 * `engine-trial/test/conformance.test.ts`).
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  CONFORMANCE_SIZE, FIXTURE_TEXELS, FIXTURE_TEXTURES, MID_TONE, NO_ROLE_COLOR, QUAD16_TEXELS, ROLE_FIXTURES, TEXTURE_ROLES, TEXTURE_TARGETS,
  WIDE_ID, buildConformanceScene, createRenderWorld, createResourceLedger, decodeFrame, encodeBatch, encodeFrame, encodeResources, levelBytes,
  planDraw, shade, zeroTextures, type ConformanceScene, type ConformanceView, type DrawnStep, type FixtureTexture, type ResourceBatch,
  type FrameRequest, type TextureCommand, type TextureRole,
} from '../src/index.ts';
import { entityAt } from './coverage.ts';
import { screenAreas } from './winding.ts';

const zero = (): ConformanceScene => buildConformanceScene(zeroTextures('rgba8'));

interface FixtureJson { descriptor: { width: number; height: number; transfer: string; levels: unknown[] }; rgb: unknown }
const FIXTURES = JSON.parse(
  readFileSync(new URL('../../engine-stream/test/fixtures/textures/fixtures.json', import.meta.url), 'utf8'),
) as Record<FixtureTexture, FixtureJson>;

/** Every view of the boundary-2 steps with the step data it is drawn from (the replacement applied for an `after`). */
function views(s: ConformanceScene): { step: string; data: DrawnStep; view: ConformanceView }[] {
  const out: { step: string; data: DrawnStep; view: ConformanceView }[] = [
    { step: 'lods-and-parts', data: s.lodsAndParts, view: s.lodsAndParts.view },
    { step: 'cull', data: s.cull, view: s.cull.view },
    { step: 'textured', data: s.textured, view: s.textured.view },
    ...s.roles.views.map((view) => ({ step: 'roles', data: s.roles, view })),
    { step: 'replace-texture', data: s.replaceTexture, view: s.replaceTexture.before },
    { step: 'replace-texture', data: s.replaceTexture, view: s.replaceTexture.after },
    { step: 'shared-texture-wraps', data: s.sharedTextureWraps, view: s.sharedTextureWraps.view },
    { step: 'failed-replace', data: s.failedReplace, view: s.failedReplace.before },
    { step: 'failed-replace', data: s.failedReplace, view: s.failedReplace.after },
    { step: 'viewport-differs', data: s.viewportDiffers, view: s.viewportDiffers.view },
    { step: 'viewport-limit', data: s.viewportLimit, view: s.viewportLimit.view },
    { step: 'forced-loss', data: s.forcedLoss, view: s.forcedLoss.view },
  ];
  return out;
}

const WHITE = [255, 255, 255];

describe('conformance scenes: the first eleven steps', () => {
  it('each resource batch meets or breaks the rule it is named for', () => {
    const s = zero();
    const l = createResourceLedger();
    const none = { mesh: [], material: [], texture: [] };
    expect(l.check(s.seqGap, none)).toMatchObject({ ok: false, reason: 'seq-gap' });
    expect(l.check(s.resources, none).ok).toBe(true);
    l.commit(s.resources);
    const held = { mesh: [1], material: [1, 2], texture: [] };
    expect(l.check(s.unknownRelease, held)).toMatchObject({ ok: false, reason: 'unknown-id' });
    expect(l.check(s.second, held).ok).toBe(true);
    l.commit(s.second);
    expect(l.check(s.badColour, held)).toMatchObject({ ok: false, reason: 'failed', detail: expect.stringMatching(/baseColor/) });
    expect(l.check(s.badIndex, held)).toMatchObject({ ok: false, reason: 'failed', detail: expect.stringMatching(/vertex count/) });
    // The bad colour cannot even be encoded; the bad index can, so the kernel must refuse it itself.
    expect(() => encodeResources(s.badColour)).toThrow(RangeError);
    expect(() => encodeResources(s.badIndex)).not.toThrow();
  });

  it('the world refuses the gap, applies revision 1, and plans what the steps expect', () => {
    const s = zero();
    const w = createRenderWorld(16);
    expect(w.apply(s.revisionGap)).toEqual({ ok: false, refusal: { reason: 'revision-gap', index: 0 } });
    expect(w.revision()).toBe(0);
    expect(w.apply(s.world)).toEqual({ ok: true, revision: 1 });
    expect(() => encodeBatch(s.world)).not.toThrow();
    const meshOf = (id: number) => (id === 1 ? { mesh: 'quad', lods: 1, parts: 1 } : undefined);
    const materialOf = (id: number) => (id === 1 || id === 2 ? { material: id, ready: true } : undefined);
    const plan = (f: typeof s.frame) => {
      const p = planDraw(w.view(), f, meshOf, materialOf);
      return { instances: p.instances, skippedInstances: p.skipped, drawCalls: p.groups.length, ignoredHandles: p.ignored };
    };
    expect(plan(s.frame)).toEqual(s.expect.all);
    expect(plan(s.subsetFrame)).toEqual(s.expect.subset);
    expect(plan(s.staleFrame)).toEqual(s.expect.stale);
    expect(s.expect.stale.ignoredHandles).toBe(1);
    expect(s.wideId.entityId).toBe(WIDE_ID);
    expect(WIDE_ID).toBeGreaterThan(2 ** 24);
    const mat = s.resources.commands.find((c) => c.op === 'createMaterial' && c.id === 1);
    expect(mat?.op === 'createMaterial' && mat.baseColor).toEqual([...MID_TONE]);
    expect(entityAt(s.resources, s.world, s.frame, s.midTone.x, s.midTone.y)).toBe(7);
    expect(entityAt(s.resources, s.world, s.frame, s.wideId.x, s.wideId.y)).toBe(WIDE_ID);
  });

  it('every quad is counter-clockwise seen from the camera (front-facing)', () => {
    const s = zero();
    const areas = screenAreas(s.resources, s.world, s.frame);
    expect(areas).toHaveLength(4); // A and B; M's mesh is never created
    expect(areas.every((a) => a > 0)).toBe(true);
  });

  it('its frames are the conformance size and survive the frame codec', () => {
    const s = zero();
    for (const f of [s.frame, s.subsetFrame, s.staleFrame]) {
      expect(f.viewport).toEqual({ width: CONFORMANCE_SIZE, height: CONFORMANCE_SIZE });
      expect(decodeFrame(encodeFrame(f)).ok).toBe(true);
    }
    expect('draw' in s.frame).toBe(false);
  });
});

describe('conformance scenes: the texture fixtures', () => {
  it('restates the sizes, transfers and colours fixtures.json states', () => {
    for (const name of Object.keys(FIXTURE_TEXTURES) as FixtureTexture[]) {
      const j = FIXTURES[name];
      expect(FIXTURE_TEXTURES[name]).toEqual({
        width: j.descriptor.width, height: j.descriptor.height, levels: j.descriptor.levels.length, srgb: j.descriptor.transfer === 'srgb',
      });
      if (name === 'quad16') expect(QUAD16_TEXELS).toEqual(j.rgb);
      else expect(FIXTURE_TEXELS[name]).toEqual(j.rgb);
    }
    expect(Object.keys(FIXTURES).sort()).toEqual(Object.keys(FIXTURE_TEXTURES).sort());
  });

  it('zeroTextures gives zero-filled levels of the levelBytes length in every target, and says the texels are not real', () => {
    for (const target of TEXTURE_TARGETS) {
      const t = zeroTextures(target);
      expect(t).toMatchObject({ target, realTexels: false });
      for (const name of Object.keys(FIXTURE_TEXTURES) as FixtureTexture[]) {
        const f = FIXTURE_TEXTURES[name];
        const levels = t.levelsOf(name);
        expect(levels.map((l) => l.length)).toEqual(Array.from({ length: f.levels }, (_, i) => levelBytes(target, f.width, f.height, i)));
        expect(levels.every((l) => l.every((b) => b === 0))).toBe(true);
      }
    }
    expect(zeroTextures('bc7').levelsOf('quad16').map((l) => l.length)).toEqual([256, 64, 16, 16, 16]);
  });

  it('builds its texture commands from the caller\'s levels, target and the fixtures\' sizes and transfers', () => {
    const levels = new Map<FixtureTexture, Uint8Array[]>();
    const t = { target: 'bc7' as const, levelsOf: (n: FixtureTexture) => levels.get(n) ?? (levels.set(n, zeroTextures('bc7').levelsOf(n)), levels.get(n)!) };
    const s = buildConformanceScene(t);
    expect(s.realTexels).toBe(true); // absent realTexels means the bytes are the fixtures'
    const textures = (b: ResourceBatch) => b.commands.filter((c): c is TextureCommand => c.op === 'createTexture');
    const [q] = textures(s.textured.resources);
    expect(q).toMatchObject({ target: 'bc7', srgb: true, width: 16, height: 16 });
    expect(q.levels).toBe(levels.get('quad16'));
    expect(textures(s.roles.resources).map((c) => [c.id, c.srgb, c.levels === levels.get(ROLE_FIXTURES[TEXTURE_ROLES[c.id - 1]])])).toEqual([
      [1, true, true], [2, false, true], [3, false, true], [4, true, true], [5, false, true],
    ]);
  });
});

describe('conformance scenes: the boundary-2 steps', () => {
  it('every step\'s own batches are valid, and the refusals refuse for the reason the step names', () => {
    const s = zero();
    const none = { mesh: [], material: [], texture: [] };
    const limits = { maxTextureSize: 16 };
    const steps = [s.lodsAndParts, s.cull, s.textured, s.roles, s.replaceTexture, s.sharedTextureWraps, s.failedReplace, s.viewportDiffers, s.viewportLimit, s.forcedLoss];
    for (const d of steps) {
      expect(d.resources.seq).toBe(1);
      expect(createResourceLedger().check(d.resources, none, limits)).toMatchObject({ ok: true });
      expect(createRenderWorld(16).apply(d.world)).toEqual({ ok: true, revision: 1 });
      expect(() => encodeResources(d.resources)).not.toThrow();
    }
    const after = (b: ResourceBatch, next: ResourceBatch) => {
      const l = createResourceLedger();
      l.commit(b);
      return l.check(next, { mesh: [1], material: [1, 2], texture: [1] }, limits);
    };
    expect(after(s.replaceTexture.resources, s.replaceTexture.replace)).toMatchObject({ ok: true });
    expect(after(s.failedReplace.resources, s.failedReplace.replace)).toMatchObject({ ok: false, reason: 'failed', detail: expect.stringMatching(/level 0/) });
    expect(after(s.busy.first, s.busy.second)).toMatchObject({ ok: true });
    expect(createResourceLedger().check(s.busy.first, none)).toMatchObject({ ok: true });
    expect(createResourceLedger().check(s.refusalOrder.invalidFirst, none)).toMatchObject({ ok: false, reason: 'failed' });
    expect(createResourceLedger().check(s.refusalOrder.releaseFirst, none)).toMatchObject({ ok: false, reason: 'unknown-id' });
    // The unsupported-target case: the texture itself is valid; only the executor's list refuses it, in command order.
    for (const target of ['bc7', 'astc4x4', 'etc2'] as const) {
      const u = s.refusalOrder.unsupported(target);
      const others = { maxTextureSize: 64, textureTargets: (['bc7', 'astc4x4', 'etc2', 'rgba8'] as const).filter((t) => t !== target) };
      expect(createResourceLedger().check({ seq: 1, commands: [u.targetFirst.commands[0]] }, none, { maxTextureSize: 64 })).toMatchObject({ ok: true });
      expect(createResourceLedger().check(u.targetFirst, none, others)).toEqual({
        ok: false, reason: 'failed', detail: `command 0: texture target ${target} is not supported by this executor`,
      });
      expect(createResourceLedger().check(u.releaseFirst, none, others)).toMatchObject({ ok: false, reason: 'unknown-id' });
    }
    expect(after(s.forcedLoss.resources, s.forcedLoss.lostResources)).toMatchObject({ ok: true });
    const w = createRenderWorld(16);
    w.apply(s.forcedLoss.world);
    expect(w.apply(s.forcedLoss.lostWorld)).toEqual({ ok: true, revision: 2 });
  });

  it('every sample is inside its viewport and shows the entity the geometry puts there', () => {
    const all = views(zero());
    expect(all).toHaveLength(16);
    for (const { step, data, view } of all) {
      for (const p of view.samples) {
        expect(p.x >= 0 && p.x < view.frame.viewport.width && p.y >= 0 && p.y < view.frame.viewport.height, `${step} ${p.name}`).toBe(true);
        expect(entityAt(data.resources, data.world, view.frame, p.x, p.y), `${step} ${p.name}`).toBe(p.entityId);
      }
    }
  });

  it('gives every boundary-2 frame its own number and keeps it through the frame codec', () => {
    const frames = views(zero()).map((v) => v.view.frame);
    expect(new Set(frames.map((f) => f.frame)).size).toBe(frames.length);
    for (const f of frames) {
      const d = decodeFrame(encodeFrame(f));
      expect(d.ok && d.value.debugOutput).toEqual(f.debugOutput);
    }
  });

  it('cull: its back-facing quad is clockwise from the camera, every other quad of every step counter-clockwise', () => {
    const s = zero();
    for (const { step, data, view } of views(s)) {
      const areas = screenAreas(data.resources, data.world, view.frame);
      const back = step === 'cull' ? areas.slice(2) : [];
      const front = step === 'cull' ? areas.slice(0, 2) : areas;
      expect(front.length > 0 && front.every((a) => a > 0), step).toBe(true);
      expect(back.every((a) => a < 0), step).toBe(true);
    }
    expect(screenAreas(s.cull.resources, s.cull.world, s.cull.view.frame).filter((a) => a < 0)).toHaveLength(2);
    expect(s.cull.view.samples.map((p) => p.entityId)).toEqual([51, 0]); // something drawn, and the background where the back face is
  });

  it('lods-and-parts: four rows, one per LOD and part, a LOD past the last, and a row naming a missing part', () => {
    const s = zero().lodsAndParts;
    expect(Array.from(s.view.frame.draw!.lods)).toEqual([0, 0, 1, 5, 0]);
    expect(Array.from(s.world.create.parts)).toEqual([0, 1, 0, 1, 2]);
    const mesh = s.resources.commands[0];
    expect(mesh.op === 'createMesh' && mesh.lods.map((l) => Array.from(l.parts))).toEqual([[0, 6, 6, 6], [0, 6, 6, 6]]);
    const w = createRenderWorld(16);
    w.apply(s.world);
    const p = planDraw(w.view(), s.view.frame, () => ({ mesh: 1, lods: 2, parts: 2 }), () => ({ material: 1, ready: true }));
    expect({ instances: p.instances, skippedInstances: p.skipped }).toEqual(s.expect);
    expect(p.groups.map((g) => [g.lod, g.part])).toEqual([[0, 0], [0, 1], [1, 0], [1, 1]]);
  });

  it('textured: each quadrant sample is shade() of its quad16 texel with a white factor, away from the quadrant edges', () => {
    const s = zero().textured;
    const q = QUAD16_TEXELS;
    expect(s.view.samples.map((p) => [p.x, p.y, p.color])).toEqual([
      [16, 16, shade(q.tl, WHITE, undefined)], [48, 16, shade(q.tr, WHITE, undefined)],
      [16, 48, shade(q.bl, WHITE, undefined)], [48, 48, shade(q.br, WHITE, undefined)],
    ]);
    const mat = s.resources.commands.find((c) => c.op === 'createMaterial');
    expect(mat).toMatchObject({ baseColor: [255, 255, 255, 255], textures: [1, 0, 0, 0, 0] });
    // A 16-texel texture over 64 pixels: a sample at pixel 16 or 48 reads texel 4.125 or 12.125, at least 3 texels
    // from a quadrant edge, so bilinear filtering cannot reach across one.
    for (const p of s.view.samples) for (const c of [p.x, p.y]) expect(Math.abs(((c + 0.5) / 64) * 16 - 8)).toBeGreaterThanOrEqual(3);
  });

  it('roles: one view per role, its stored bytes where the material has it and 255, 0, 255 where it has none', () => {
    const s = zero().roles;
    const roleOf = (f: FrameRequest): TextureRole => (f.debugOutput?.kind === 'role' ? f.debugOutput.role : (undefined as never));
    expect(s.views.map((v) => roleOf(v.frame))).toEqual([...TEXTURE_ROLES]);
    for (const v of s.views) {
      expect(v.samples.map((p) => p.color)).toEqual([FIXTURE_TEXELS[ROLE_FIXTURES[roleOf(v.frame)]], NO_ROLE_COLOR]);
    }
    expect(s.resources.commands.filter((c) => c.op === 'createMaterial').map((c) => c.op === 'createMaterial' && c.textures)).toEqual([
      [1, 2, 3, 4, 5], [0, 0, 0, 0, 0],
    ]);
  });

  it('replace-texture changes both samples; failed-replace leaves both as they were', () => {
    const s = zero();
    const r = s.replaceTexture;
    const tint = [255, 160, 96];
    expect(r.before.samples.map((p) => p.color)).toEqual([shade(FIXTURE_TEXELS.base, WHITE, undefined), shade(FIXTURE_TEXELS.base, tint, undefined)]);
    expect(r.after.samples.map((p) => p.color)).toEqual([shade(FIXTURE_TEXELS.emissive, WHITE, undefined), shade(FIXTURE_TEXELS.emissive, tint, undefined)]);
    r.before.samples.forEach((p, i) => expect(Math.max(...p.color.map((c, k) => Math.abs(c - r.after.samples[i].color[k])))).toBeGreaterThan(6));
    const mats = r.resources.commands.filter((c) => c.op === 'createMaterial');
    expect(mats.map((c) => c.op === 'createMaterial' && c.textures[0])).toEqual([1, 1]); // the two materials share texture 1
    const f = s.failedReplace;
    expect(f.after.samples.map((p) => p.color)).toEqual(f.before.samples.map((p) => p.color));
    const [short] = f.replace.commands as TextureCommand[];
    expect(short.levels[0].length).toBe(levelBytes('rgba8', 8, 8, 0) - 1);
    expect(short.levels.slice(1).map((l) => l.length)).toEqual([1, 2, 3].map((l) => levelBytes('rgba8', 8, 8, l)));
  });

  it('marks exactly the texture-derived colours as needing texels; flat, background and 255, 0, 255 never do', () => {
    const s = zero();
    const needs = (v: ConformanceView) => v.samples.map((p) => p.needsTexels === true);
    expect(needs(s.textured.view)).toEqual([true, true, true, true]);
    expect(needs(s.sharedTextureWraps.view)).toEqual([true, true, true, true]);
    for (const v of s.roles.views) expect(needs(v)).toEqual([true, false]);
    for (const v of [s.replaceTexture.before, s.replaceTexture.after, s.failedReplace.before, s.failedReplace.after]) expect(needs(v)).toEqual([true, true]);
    for (const v of [s.lodsAndParts.view, s.cull.view, s.viewportDiffers.view, s.viewportLimit.view, s.forcedLoss.view]) {
      expect(needs(v).every((n) => !n)).toBe(true);
    }
  });

  it('shared-texture-wraps: one quad16 under a repeat and a clamp material of uv scale 2; each sample away from a quadrant edge', () => {
    const s = zero().sharedTextureWraps;
    const q = QUAD16_TEXELS;
    expect(s.view.samples.map((p) => [p.name, p.color])).toEqual([
      ['repeat at uv 1.25', shade(q.tl, WHITE, undefined)], ['clamp at uv 1.25', shade(q.tr, WHITE, undefined)],
      ['repeat at uv 0.25', shade(q.tl, WHITE, undefined)], ['clamp at uv 0.25', shade(q.tl, WHITE, undefined)],
    ]);
    const mats = s.resources.commands.filter((c) => c.op === 'createMaterial');
    expect(mats.map((c) => c.op === 'createMaterial' && [c.textures[0], c.uv, c.wrap])).toEqual([[1, [2, 2, 0, 0], 'repeat'], [1, [2, 2, 0, 0], 'clamp']]);
    expect(s.resources.commands.filter((c) => c.op === 'createTexture').map((c) => c.id)).toEqual([1]); // one texture, shared
    // Each half quad spans 32 pixels from x 0 or 32 and rows 16..48, uv 0..2: the material uv at each sample, then the
    // texel it reads under its wrap; at least 3 texels from a quadrant edge (texel 8) and inside the texture.
    for (const p of s.view.samples) {
      const repeat = p.entityId === 111;
      const u = ((p.x + 0.5 - (repeat ? 0 : 32)) / 32) * 2;
      const v = ((p.y + 0.5 - 16) / 32) * 2;
      expect(Math.abs(u - (p.name.includes('1.25') ? 1.25 : 0.25))).toBeLessThan(0.05);
      expect(Math.abs(v - 0.25)).toBeLessThan(0.05);
      const texel = (t: number): number => (repeat ? (t % 1) * 16 : Math.min(t, 1) * 16 - (t >= 1 ? 0.5 : 0));
      for (const c of [texel(u), texel(v)]) expect(Math.abs(c - 8)).toBeGreaterThanOrEqual(3);
    }
  });

  it('viewport-differs draws at 48 x 32; forced-loss and viewport-limit check a drawn sample', () => {
    const s = zero();
    expect(s.viewportDiffers.view.frame.viewport).toEqual({ width: 48, height: 32 });
    expect(s.viewportDiffers.view.samples.map((p) => p.entityId)).toEqual([91, 0, 0, 91]);
    expect(s.viewportLimit.view.samples[0].entityId).toBe(95);
    expect(s.forcedLoss.view.samples.map((p) => p.entityId)).toEqual([101, 0]);
    expect(s.forcedLoss.view.samples[0].color).toEqual(shade(undefined, MID_TONE, undefined));
    expect(s.forcedLoss.lostResources.seq).toBe(2);
    expect(s.realTexels).toBe(false);
  });
});

/**
 * Each drawing step's samples tell a likely wrong drawing from the right one: drawn the wrong way (with `entityAt`'s
 * mistakes, a wrong crop, or a wrong colour rule), at least one sample of the step reads differently.
 */
describe('conformance scenes: every drawing step catches a wrong drawing', () => {
  type Pick = (x: number, y: number) => number;
  /** True when some sample's entity id differs from what the wrong drawing puts there. */
  const caught = (v: ConformanceView, wrong: Pick): boolean => v.samples.some((p) => wrong(p.x, p.y) !== p.entityId);
  const far = (a: readonly number[], b: readonly number[]): boolean => a.some((c, k) => Math.abs(c - b[k]) > 6);

  it('the right drawing reads exactly as every step expects (the baseline the mistakes are measured against)', () => {
    for (const { data, view } of views(zero())) expect(caught(view, (x, y) => entityAt(data.resources, data.world, view.frame, x, y))).toBe(false);
  });

  it('lods-and-parts: always LOD 0, always part 0, and the whole index buffer each read differently', () => {
    const d = zero().lodsAndParts;
    for (const mistake of [{ lod: 'always-0' }, { part: 'always-0' }, { part: 'whole-index-buffer' }] as const) {
      expect(caught(d.view, (x, y) => entityAt(d.resources, d.world, d.view.frame, x, y, mistake)), JSON.stringify(mistake)).toBe(true);
    }
  });

  it('cull: culling off and the wrong winding culled each read differently', () => {
    const d = zero().cull;
    for (const cull of ['off', 'front'] as const) {
      expect(caught(d.view, (x, y) => entityAt(d.resources, d.world, d.view.frame, x, y, { cull })), cull).toBe(true);
    }
  });

  it('viewport-differs: drawn at the 64 x 64 canvas size and read as its top-left or bottom-left 48 x 32, it reads differently', () => {
    const d = zero().viewportDiffers;
    const canvasFrame = { ...d.view.frame, viewport: { width: 64, height: 64 } };
    const crop = (dy: number): Pick => (x, y) => entityAt(d.resources, d.world, canvasFrame, x, y + dy);
    expect(caught(d.view, crop(0)), 'top-left crop').toBe(true);
    expect(caught(d.view, crop(64 - 32)), 'bottom-left crop (a GL origin slip)').toBe(true);
    // The step's first two samples alone did not catch the top-left crop (review finding 1)...
    expect(caught({ ...d.view, samples: d.view.samples.slice(0, 2) }, crop(0))).toBe(false);
    // ...the two separating samples each catch it on their own.
    for (const name of ['right of it', 'above the 64 x 64 one']) {
      const p = d.view.samples.find((q) => q.name === name)!;
      expect(crop(0)(p.x, p.y), name).not.toBe(p.entityId);
    }
  });

  it('textured: a texture mirrored in v or in u (a row-order or uv slip) shows another quadrant at every sample', () => {
    const q = QUAD16_TEXELS;
    const shaded = (t: readonly number[]) => shade(t, WHITE, undefined);
    const [tl, tr, bl, br] = zero().textured.view.samples.map((p) => p.color);
    for (const [right, mirroredV, mirroredU] of [[tl, q.bl, q.tr], [tr, q.br, q.tl], [bl, q.tl, q.br], [br, q.tr, q.bl]] as const) {
      expect(far(right, shaded(mirroredV)) && far(right, shaded(mirroredU))).toBe(true);
    }
  });

  it('roles: a wrong role, the shaded colour instead of the stored bytes, or a texel where the role is absent each read differently', () => {
    const s = zero().roles;
    const held = s.views.map((v) => v.samples[0].color);
    held.forEach((c, i) => held.forEach((o, j) => i !== j && expect(far(c, o), `${TEXTURE_ROLES[i]} vs ${TEXTURE_ROLES[j]}`).toBe(true)));
    // debugRole ignored: the frame is shaded as usual, the base texel times white.
    for (const v of s.views.slice(1)) expect(far(v.samples[0].color, shade(FIXTURE_TEXELS.base, WHITE, undefined))).toBe(true);
    // The absent role drawn as the flat white material, or as black, instead of 255, 0, 255.
    for (const v of s.views) expect(far(v.samples[1].color, [255, 255, 255]) && far(v.samples[1].color, [0, 0, 0])).toBe(true);
  });

  it('replace-texture and failed-replace: a replacement ignored, or a refused one applied, reads differently', () => {
    const s = zero();
    s.replaceTexture.after.samples.forEach((p, i) => expect(far(p.color, s.replaceTexture.before.samples[i].color)).toBe(true));
    // A refused replacement applied anyway would show the replacement's colours, as replace-texture's after does.
    s.failedReplace.after.samples.forEach((p, i) => expect(far(p.color, s.replaceTexture.after.samples[i].color)).toBe(true));
  });

  it('shared-texture-wraps: one wrap for both quads (repeat or clamp) reads differently at a uv 1.25 sample', () => {
    const [repeatFar, clampFar] = zero().sharedTextureWraps.view.samples;
    const shaded = (t: readonly number[]) => shade(t, WHITE, undefined);
    // Both drawn repeat: the clamp quad shows the top-left quadrant at uv 1.25. Both drawn clamp: the repeat quad shows the top-right.
    expect(far(clampFar.color, shaded(QUAD16_TEXELS.tl))).toBe(true);
    expect(far(repeatFar.color, shaded(QUAD16_TEXELS.tr))).toBe(true);
  });

  it('viewport-limit and forced-loss: nothing drawn (a lost or stuck executor) reads differently', () => {
    const s = zero();
    expect(caught(s.viewportLimit.view, () => 0)).toBe(true);
    expect(caught(s.forcedLoss.view, () => 0)).toBe(true);
    // forced-loss's replay drawn at the wrong place (the right half) reads differently too.
    const d = s.forcedLoss;
    expect(caught(d.view, (x, y) => entityAt(d.resources, d.world, d.view.frame, 63 - x, y))).toBe(true);
  });
});
