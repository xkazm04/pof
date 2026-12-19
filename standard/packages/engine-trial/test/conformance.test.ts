/**
 * The conformance runner (`harness/conformance.ts`) in Node against the CPU reference, and against executors that
 * break one rule each, so the sequence is shown to bite. The boundary-2 drawing steps run on no in-tree executor
 * yet (the three GPU executors are not in this tree yet), so they are shown to bite on a scripted executor whose captures
 * are hand-built (`scriptedExecutor.ts`). The browser runs are in `harness.test.ts` and the executor-specific trial
 * tests.
 */
import { describe, expect, it } from 'vitest';
import { createCpuExecutor } from '@pof-std/engine-exec-cpu';
import {
  FIXTURE_TEXELS, FIXTURE_TEXTURES, QUAD16_TEXELS, buildConformanceScene, levelBytes, zeroTextures,
} from '@pof-std/engine-render3d';
import type { ConformanceTextures, Executor, FixtureTexture } from '@pof-std/engine-render3d';
import { BOUNDARY_2_STEPS, CONFORMANCE_STEPS, NOT_RUN_BOUNDARY_1, UNSUPPORTED_NOT_APPLICABLE, runConformance } from '../harness/conformance.ts';
import { createScriptedExecutor, samplesByFrame, type ScriptKnobs } from './scriptedExecutor.ts';

const INIT = { api: 'cpu', width: 64, height: 64 } as const;
const failed = async (ex: Executor) => (await runConformance(async () => ex, INIT)).filter((s) => !s.ok).map((s) => s.name);

/** rgba8 levels that hold the colours the fixtures are stated to hold (each level a box-filtered copy of level 0). */
function fixtureTextures(): ConformanceTextures {
  return {
    target: 'rgba8',
    levelsOf: (name: FixtureTexture) => {
      const f = FIXTURE_TEXTURES[name];
      return Array.from({ length: f.levels }, (_, l) => {
        const w = Math.max(1, f.width >> l);
        const h = Math.max(1, f.height >> l);
        const out = new Uint8Array(levelBytes('rgba8', f.width, f.height, l));
        for (let y = 0; y < h; y++) {
          for (let x = 0; x < w; x++) {
            const q = name === 'quad16' ? QUAD16_TEXELS[`${y < h / 2 ? 't' : 'b'}${x < w / 2 ? 'l' : 'r'}` as 'tl'] : FIXTURE_TEXELS[name];
            out.set([...q, 255], (y * w + x) * 4);
          }
        }
        return out;
      });
    },
  };
}

const TABLE = () => samplesByFrame(buildConformanceScene(zeroTextures('rgba8')));
const scripted = (k: ScriptKnobs = {}, table = TABLE()) => createScriptedExecutor(table, k);
const CANVAS_INIT = () => ({ ...INIT, canvas: { width: 64, height: 64 } as unknown as HTMLCanvasElement });
const DRAWING = BOUNDARY_2_STEPS.filter((n) => n !== 'busy' && n !== 'forced-loss');

describe('the conformance sequence', () => {
  it('names the eleven phase 1a steps, then the twelve boundary-2 steps', () => {
    expect(CONFORMANCE_STEPS).toHaveLength(23);
    expect(CONFORMANCE_STEPS.slice(11)).toEqual([
      'busy', 'refusal-order', 'lods-and-parts', 'cull', 'textured', 'roles', 'replace-texture', 'shared-texture-wraps', 'failed-replace',
      'viewport-differs', 'viewport-limit', 'forced-loss',
    ]);
    expect(BOUNDARY_2_STEPS).toEqual(CONFORMANCE_STEPS.slice(11));
  });

  it('on the cpu reference with a canvas: all twenty-three steps run and pass, none marked not run, no step skipped but the texel colours', async () => {
    const steps = await runConformance(async () => createCpuExecutor(), CANVAS_INIT);
    expect(steps.map((s) => s.name)).toEqual([...CONFORMANCE_STEPS]);
    expect(steps).toHaveLength(23);
    expect(steps.filter((s) => !s.ok)).toEqual([]);
    expect(steps.filter((s) => s.notRun)).toEqual([]);
    expect(steps.find((s) => s.name === 'bad-resource')?.detail).toMatch(/baseColor.*; .*vertex count/);
    // The reference holds no texels, so the five texture steps skip only the colours that need them, and say so.
    for (const name of ['textured', 'roles', 'replace-texture', 'shared-texture-wraps', 'failed-replace']) expect(steps.find((s) => s.name === name)?.detail).toContain('colours not checked');
    expect(steps.find((s) => s.name === 'viewport-differs')?.detail).not.toContain('no canvas'); // the presented size was checked
    // The reference takes all four targets, so no target can be refused.
    expect(steps.find((s) => s.name === 'refusal-order')?.detail).toBe(UNSUPPORTED_NOT_APPLICABLE);
  });

  it('fails the step whose rule an executor breaks, and only that one', async () => {
    const lenient = (): Executor => {
      const ex = createCpuExecutor();
      let ready = false;
      return { ...ex, init: async (o) => { const r = await ex.init(o); ready ||= r.ok; return r; }, stats: () => (ready ? ex.stats() : ({} as never)) };
    };
    expect(await failed(lenient())).toEqual(['not-initialised']); // after destroy the real executor throws again

    const reinit = (): Executor => {
      const ex = createCpuExecutor();
      return { ...ex, init: async (o) => { ex.destroy(); return ex.init(o); } };
    };
    expect(await failed(reinit())).toEqual(['second-init']);

    const wraps = (): Executor => {
      const ex = createCpuExecutor();
      return {
        ...ex,
        capture: async (f) => {
          const c = await ex.capture(f);
          for (let p = 0; p < c.color.length; p += 4) c.color[p] = Math.min(255, c.color[p] + 1); // one step off in red
          return c;
        },
      };
    };
    expect(await failed(wraps())).toEqual(['mid-tone']);

    const neverBusy = (): Executor => {
      const ex = createCpuExecutor();
      // Queues an overlapping call behind the first instead of answering busy.
      const queued = async (b: Parameters<Executor['applyResources']>[0]) => {
        for (;;) {
          const r = await ex.applyResources(b);
          if (r.ok || r.reason !== 'busy') return r;
          await new Promise((done) => setTimeout(done, 0));
        }
      };
      return { ...ex, applyResources: queued };
    };
    expect(await failed(neverBusy())).toEqual(['busy']);

    const keepsDrawing = (): Executor => {
      const ex = createCpuExecutor();
      return { ...ex, forceLoss: () => {} };
    };
    expect(await failed(keepsDrawing())).toEqual(['forced-loss']);
  });

  it('records every later step as not run when init fails', async () => {
    const steps = await runConformance(async () => createCpuExecutor(), { ...INIT, api: 'webgl2' });
    expect(steps[0]).toMatchObject({ name: 'not-initialised', ok: true });
    expect(steps.slice(1).every((s) => !s.ok && /^not run: init failed: api-unavailable: /.test(s.detail))).toBe(true);
    expect(steps).toHaveLength(CONFORMANCE_STEPS.length);
  });
});

describe('the boundary-2 steps on a scripted executor (hand-built captures)', () => {
  it('pass, every one run, with real texels and a canvas', async () => {
    const steps = await runConformance(async () => scripted(), CANVAS_INIT, () => fixtureTextures());
    expect(steps.map((s) => s.name)).toEqual([...CONFORMANCE_STEPS]);
    expect(steps.filter((s) => !s.ok)).toEqual([]);
    expect(steps.filter((s) => s.notRun)).toEqual([]);
    expect(steps.filter((s) => /not checked/.test(s.detail))).toEqual([]);
  });

  it('check every colour with real texels; with zero-filled texels skip the colours that need them and say so', async () => {
    const table = TABLE();
    const tex = table.get(buildConformanceScene(zeroTextures('rgba8')).textured.view.frame.frame)!;
    tex[0] = { ...tex[0], color: [tex[0].color[0] + 7, tex[0].color[1], tex[0].color[2]] };
    const real = await runConformance(async () => scripted({}, table), INIT, () => fixtureTextures());
    expect(real.filter((s) => !s.ok).map((s) => s.name)).toEqual(['textured']);
    expect(real.find((s) => s.name === 'textured')?.detail).toMatch(/top-left colour/);
    const zero = await runConformance(async () => scripted({}, table), INIT);
    expect(zero.filter((s) => !s.ok)).toEqual([]);
    for (const name of ['textured', 'roles', 'replace-texture', 'shared-texture-wraps', 'failed-replace']) {
      expect(zero.find((s) => s.name === name)?.detail).toContain('colours not checked: zero-filled texels');
    }
    expect(zero.find((s) => s.name === 'cull')?.detail).not.toContain('not checked');
  });

  it('shared-texture-wraps: one wrap for both quads (the clamp quad drawn repeat) fails that step alone, with real texels', async () => {
    const table = TABLE();
    const v = buildConformanceScene(zeroTextures('rgba8')).sharedTextureWraps.view;
    const samples = table.get(v.frame.frame)!;
    const clamp = samples.findIndex((p) => p.name === 'clamp at uv 1.25');
    samples[clamp] = { ...samples[clamp], color: samples.find((p) => p.name === 'repeat at uv 1.25')!.color }; // the top-left quadrant
    const steps = await runConformance(async () => scripted({}, table), INIT, () => fixtureTextures());
    expect(steps.filter((s) => !s.ok).map((s) => s.name)).toEqual(['shared-texture-wraps']);
    expect(steps.find((s) => s.name === 'shared-texture-wraps')?.detail).toMatch(/clamp at uv 1.25 colour/);
  });

  it('check 255, 0, 255 for an absent role even with zero-filled texels: a wrong one fails roles alone', async () => {
    const table = TABLE();
    const v = buildConformanceScene(zeroTextures('rgba8')).roles.views[2];
    const samples = table.get(v.frame.frame)!;
    const absent = samples.findIndex((p) => p.name.endsWith('absent'));
    samples[absent] = { ...samples[absent], color: [255, 255, 255] }; // the flat white material, not the no-role colour
    const steps = await runConformance(async () => scripted({}, table), INIT); // zeroTextures: realTexels false
    expect(steps.filter((s) => !s.ok).map((s) => s.name)).toEqual(['roles']);
    expect(steps.find((s) => s.name === 'roles')?.detail).toMatch(/debugRole orm: orm absent colour 255,255,255, not 255,0,255/);
  });

  it('fail at a wrong sample: each drawing step fails alone when one of its pixels is off', async () => {
    const s = buildConformanceScene(zeroTextures('rgba8'));
    const frameOf: Record<string, number> = {
      'lods-and-parts': s.lodsAndParts.view.frame.frame, cull: s.cull.view.frame.frame, textured: s.textured.view.frame.frame,
      roles: s.roles.views[3].frame.frame, 'replace-texture': s.replaceTexture.after.frame.frame,
      'shared-texture-wraps': s.sharedTextureWraps.view.frame.frame, 'failed-replace': s.failedReplace.after.frame.frame,
      'viewport-differs': s.viewportDiffers.view.frame.frame, 'viewport-limit': s.viewportLimit.view.frame.frame, 'forced-loss': s.forcedLoss.view.frame.frame,
    };
    for (const [step, frame] of Object.entries(frameOf)) {
      const table = TABLE();
      const samples = table.get(frame)!;
      const last = samples.length - 1;
      samples[last] = { ...samples[last], entityId: samples[last].entityId + 1000 };
      const steps = await runConformance(async () => scripted({}, table), INIT, () => fixtureTextures());
      expect(steps.filter((x) => !x.ok).map((x) => x.name), step).toEqual([step]);
    }
  });

  it('fail at a broken rule: each knob fails only the step that checks it', async () => {
    const run = async (k: ScriptKnobs, init: Parameters<typeof runConformance>[1] = INIT) =>
      (await runConformance(async () => scripted(k), init, () => fixtureTextures())).filter((s) => !s.ok).map((s) => s.name);
    expect(await run({ neverBusy: true })).toEqual(['busy']);
    expect(await run({ releasesFirst: true })).toEqual(['refusal-order']);
    expect(await run({ acceptShortLevels: true })).toEqual(['failed-replace']);
    expect(await run({ clampViewport: true })).toEqual(['viewport-limit']);
    expect(await run({ applyAfterLoss: true })).toEqual(['forced-loss']);
    expect(await run({ keepCanvasSize: true }, CANVAS_INIT)).toEqual(['viewport-differs']);
    expect(await run({ keepCanvasSize: true })).toEqual([]); // without a canvas there is no backing store to check
  });

  it('refusal-order: a texture target the executor does not list is refused in command order, or the case is not applicable when it lists all four', async () => {
    const detailOf = async (k: ScriptKnobs) => (await runConformance(async () => scripted(k), INIT, () => fixtureTextures())).find((s) => s.name === 'refusal-order')!;
    // rgba8 alone: bc7 is the first target it lacks.
    expect(await detailOf({})).toEqual({
      name: 'refusal-order', ok: true,
      detail: 'unsupported-target case: bc7 first answered failed (command 0: texture target bc7 is not supported by this executor); the release first answered unknown-id',
    });
    expect((await detailOf({ textureTargets: ['bc7', 'astc4x4', 'rgba8'] })).detail).toMatch(/^unsupported-target case: etc2 first answered failed/);
    expect(await detailOf({ textureTargets: ['bc7', 'astc4x4', 'etc2', 'rgba8'] })).toEqual({ name: 'refusal-order', ok: true, detail: UNSUPPORTED_NOT_APPLICABLE });
    // An executor that leaves its list out of the check accepts the texture and answers unknown-id for the release: refusal-order fails, alone.
    const wrong = await runConformance(async () => scripted({ ignoreTargets: true }), INIT, () => fixtureTextures());
    expect(wrong.filter((x) => !x.ok).map((x) => x.name)).toEqual(['refusal-order']);
    expect(wrong.find((x) => x.name === 'refusal-order')!.detail).toMatch(/a bc7 texture \(not listed\) before a release of an unknown id answered .*unknown-id.*, not failed naming bc7/);
  });

  it('records the ten drawing steps as not run for boundary-v1-drawing, whatever they would answer', async () => {
    const steps = await runConformance(async () => scripted({ features: ['boundary-v1-drawing'], releasesFirst: true, clampViewport: true }), INIT);
    expect(steps.filter((s) => !s.ok)).toEqual([]);
    expect(steps.filter((s) => s.notRun).map((s) => s.name)).toEqual(DRAWING);
  });
});
