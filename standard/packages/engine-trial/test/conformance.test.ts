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
import type { ConformanceSample, ConformanceTextures, Executor, FixtureTexture } from '@pof-std/engine-render3d';
import {
  BOUNDARY_2_STEPS, BOUNDARY_3_STEPS, CONFORMANCE_STEPS, NOT_RUN_BOUNDARY_1, NOT_RUN_BOUNDARY_2, NOT_RUN_NO_SKINNING, NOT_RUN_SKINNING, PHASE_1A_STEPS, SKIN_STEPS,
  UNSUPPORTED_NOT_APPLICABLE, notRunFor, runConformance,
} from '../harness/conformance.ts';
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
/** The boundary-3 steps an executor that still draws as version 2 does not run: all but the two look refusals. */
const LIT_DRAWING = BOUNDARY_3_STEPS.filter((n) => n !== 'unknown-look' && n !== 'wrong-look-hash');
/** The boundary-3 steps the CPU reference cannot judge, with the feature that says so. */
const CPU_NOT_RUN = [['stylised-suppression', 'no-texture-levels'], ['shadow', 'no-shadow-map'], ['shadow-part', 'no-shadow-map'], ['water', 'no-texture-levels']];
/** The skinning steps that draw: an executor without the capability records them as not run, and runs `skin-unsupported`. */
const SKIN_DRAWING = SKIN_STEPS.filter((n) => n !== 'skin-unsupported');
const UNSKINNED: [string, string][] = SKIN_DRAWING.map((n) => [n, NOT_RUN_NO_SKINNING]);

describe('the conformance sequence', () => {
  it('names the eleven phase 1a steps, then the twelve boundary-2 steps, then the twenty boundary-3 steps, then the seven of skinning', () => {
    expect(CONFORMANCE_STEPS).toHaveLength(50);
    expect(CONFORMANCE_STEPS.slice(0, 11)).toEqual([...PHASE_1A_STEPS]);
    expect(CONFORMANCE_STEPS.slice(11, 23)).toEqual([
      'busy', 'refusal-order', 'lods-and-parts', 'cull', 'textured', 'roles', 'replace-texture', 'shared-texture-wraps', 'failed-replace',
      'viewport-differs', 'viewport-limit', 'forced-loss',
    ]);
    expect(BOUNDARY_2_STEPS).toEqual(CONFORMANCE_STEPS.slice(11, 23));
    expect(CONFORMANCE_STEPS.slice(23, 43)).toEqual([
      'lit-diffuse', 'lit-specular', 'lit-environment', 'lit-ambient', 'lit-emissive', 'lit-fog', 'lit-display-curve', 'stylised-bands', 'stylised-shade',
      'stylised-suppression', 'sun-visibility', 'row-tint', 'set-attributes', 'masked-coverage', 'debug-outputs', 'shadow', 'shadow-part', 'water', 'unknown-look',
      'wrong-look-hash',
    ]);
    expect(BOUNDARY_3_STEPS).toEqual(CONFORMANCE_STEPS.slice(23, 43));
    expect(CONFORMANCE_STEPS.slice(43)).toEqual(['skin-identity', 'skin-bend', 'skin-shared-mesh', 'skin-bounds', 'skin-shadow', 'skin-pose-refusals', 'skin-unsupported']);
    expect(SKIN_STEPS).toEqual(CONFORMANCE_STEPS.slice(43));
  });

  it('on the cpu reference with a canvas: the twenty-three steps of versions 1 and 2 run and pass, of the twenty of version 3 every one but the four it cannot judge, and of skinning\'s every one but the shadow and the refusal it has no reason to give', async () => {
    const steps = await runConformance(async () => createCpuExecutor(), CANVAS_INIT);
    expect(steps.map((s) => s.name)).toEqual([...CONFORMANCE_STEPS]);
    expect(steps).toHaveLength(50);
    expect(steps.filter((s) => !s.ok)).toEqual([]);
    expect(steps.slice(0, 23).filter((s) => s.notRun)).toEqual([]);
    // It has no shadow map and samples no texture level: those three steps are not run, each with its reason, never passed.
    expect(steps.filter((s) => s.notRun).map((s) => [s.name, s.detail])).toEqual([
      ...CPU_NOT_RUN.map(([name, feature]) => [name, notRunFor(feature)]), ['skin-shadow', notRunFor('no-shadow-map')], ['skin-unsupported', NOT_RUN_SKINNING],
    ]);
    expect(steps.find((s) => s.name === 'skin-pose-refusals')?.detail).toBe('refused: non-finite, non-finite, non-finite, negative-bounds, joint-count, not-skinned, stale-handle, duplicate-handle, seq-gap, malformed');
    // The two refusals name the look and the hashes; the wrong hash is the look's own under the shading rules before this build's, and is named as such.
    expect(steps.find((s) => s.name === 'unknown-look')?.detail).toMatch(/^look 'no-such-look' is not a look this executor was built with/);
    expect(steps.find((s) => s.name === 'wrong-look-hash')?.detail).toMatch(/^look 'realistic-v1' is not the definition this executor was built with: the frame names hash 0x[0-9a-f]{8}, which is this look under shading rules revision 1, this executor has 0x[0-9a-f]{8} under shading rules revision 2$/);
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

  it('fails the skinning step whose rule an executor breaks, and only that one', async () => {
    // Takes every pose and draws none of them: each step that looks at a posed row fails, the bind-pose ones pass.
    const ignoresPoses = (): Executor => {
      const ex = createCpuExecutor();
      return { ...ex, applyPoses: (b) => (ex.stats().appliedPoseSeq === b.seq - 1 ? ex.applyPoses!({ ...b, handles: new Uint32Array(0), jointCounts: new Uint16Array(0), matrices: new Float32Array(0), boundsRadii: new Float32Array(0) }) : ex.applyPoses!(b)) };
    };
    expect(await failed(ignoresPoses())).toEqual(['skin-bend', 'skin-shared-mesh', 'skin-bounds', 'skin-pose-refusals']);
    // Refuses nothing: the refusals step fails alone.
    const refusesNothing = (): Executor => {
      const ex = createCpuExecutor();
      return { ...ex, applyPoses: (b) => (b.seq === 1 || b.seq === 2 ? ex.applyPoses!(b) : { ok: true }) };
    };
    expect(await failed(refusesNothing())).toEqual(['skin-pose-refusals']);
    // Reads the weights wrongly: each skin1 mesh is re-weighted on its way in (the weights still total 255, so the rules
    // take it). Taking slot 0 alone, or swapping the weights of slots 0 and 1, fails the bend step's blended quad.
    const reweighs = (edit: (v: Uint8Array, at: number) => void): Executor => {
      const ex = createCpuExecutor();
      return {
        ...ex,
        applyResources: (b) => ex.applyResources({
          ...b,
          commands: b.commands.map((c) => {
            if (c.op !== 'createMesh' || c.layout !== 'skin1') return c;
            const vertices = c.vertices.slice();
            for (let at = 28; at < vertices.length; at += 32) edit(vertices, at);
            return { ...c, vertices };
          }),
        }),
      };
    };
    expect(await failed(reweighs((v, at) => v.set([255, 0, 0, 0], at)))).toEqual(['skin-bend']);
    // The swap also moves every rigid vertex's 255 to slot 1 (joint 0), so each step with a posed rigid row fails too.
    expect(await failed(reweighs((v, at) => v.set([v[at + 1], v[at]], at)))).toEqual(['skin-bend', 'skin-shared-mesh', 'skin-bounds', 'skin-pose-refusals']);
    // Says it cannot skin but takes a skin1 mesh all the same: it fails skin-unsupported, and its drawing steps are not run.
    const quietlySkins = (): Executor => {
      const ex = createCpuExecutor();
      return { ...ex, init: async (o) => { const r = await ex.init(o); return r.ok ? { ok: true, info: { ...r.info, capabilities: { skinning: false } } } : r; } };
    };
    const steps = await runConformance(async () => quietlySkins(), INIT);
    expect(steps.filter((s) => !s.ok).map((s) => s.name)).toEqual(['skin-unsupported']);
    expect(steps.find((s) => s.name === 'skin-unsupported')!.detail).toMatch(/^a skin1 mesh answered \{"ok":true,"seq":2\}, not failed naming unsupported-layout at command 1$/);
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
    // It draws no skin1 mesh: the skinning drawing steps are not run, and it refuses the skin1 mesh by name.
    expect(steps.filter((s) => s.notRun).map((s) => [s.name, s.detail])).toEqual(UNSKINNED);
    expect(steps.find((s) => s.name === 'skin-unsupported')).toEqual({ name: 'skin-unsupported', ok: true, detail: 'command 1: unsupported-layout: this executor does not draw skin1 meshes (capabilities.skinning is false)' });
    expect(steps.filter((s) => /not checked/.test(s.detail))).toEqual([]);
  });

  it('boundary-3: an executor that still draws as version 2 runs the two look refusals and records the other eighteen as not run, with the feature as the reason', async () => {
    const steps = await runConformance(async () => scripted({ features: ['boundary-v2-drawing'] }), CANVAS_INIT, () => fixtureTextures());
    expect(steps.filter((s) => !s.ok)).toEqual([]);
    expect(steps.filter((s) => s.notRun).map((s) => s.name)).toEqual([...LIT_DRAWING, ...SKIN_DRAWING]);
    expect(steps.filter((s) => s.notRun).every((s) => s.detail === (SKIN_DRAWING.includes(s.name as never) ? NOT_RUN_NO_SKINNING : NOT_RUN_BOUNDARY_2))).toBe(true);
    expect(NOT_RUN_BOUNDARY_2).toBe('not run: boundary-v2-drawing');
    // The twenty-three steps before them all ran, and so did the refusals.
    expect(steps.slice(0, 23).filter((s) => s.notRun)).toEqual([]);
    expect(steps.filter((s) => s.name === 'unknown-look' || s.name === 'wrong-look-hash').map((s) => [s.ok, s.notRun])).toEqual([[true, undefined], [true, undefined]]);
  });

  it('boundary-3: a step that needs a shadow map or texture levels is not run for the cpu reference when it reports having none', async () => {
    const none = await runConformance(async () => scripted({ features: ['no-shadow-map', 'no-texture-levels'] }), CANVAS_INIT, () => fixtureTextures());
    expect(none.filter((s) => s.notRun).map((s) => [s.name, s.detail])).toEqual([...CPU_NOT_RUN.map(([name, feature]) => [name, notRunFor(feature)]), ...UNSKINNED]);
    const noMap = await runConformance(async () => scripted({ features: ['no-shadow-map'] }), CANVAS_INIT, () => fixtureTextures());
    expect(noMap.filter((s) => s.notRun).map((s) => s.name)).toEqual(['shadow', 'shadow-part', 'water', ...SKIN_DRAWING]);
  });

  it('boundary-3: only the cpu reference may lack a shadow map or texture levels: any other executor that reports so fails those steps', async () => {
    for (const executor of ['poof', 'playcanvas', 'wgpu'] as const) {
      const steps = await runConformance(async () => scripted({ executor, features: ['no-shadow-map', 'no-texture-levels'] }), CANVAS_INIT, () => fixtureTextures());
      expect(steps.filter((s) => s.notRun).map((s) => [s.name, s.detail]), executor).toEqual(UNSKINNED);
      expect(steps.filter((s) => !s.ok).map((s) => [s.name, s.detail]), executor).toEqual(CPU_NOT_RUN.map(([name, feature]) => [
        name, `the ${executor} executor reports ${feature}: only the cpu reference may lack what a step needs`,
      ]));
    }
    // The window of an executor that still draws as version 2 is every executor's: the steps are not run, not failed.
    const drawing2 = await runConformance(async () => scripted({ executor: 'poof', features: ['boundary-v2-drawing', 'no-shadow-map'] }), CANVAS_INIT, () => fixtureTextures());
    expect(drawing2.filter((s) => !s.ok)).toEqual([]);
    expect(drawing2.filter((s) => s.notRun).map((s) => s.name)).toEqual([...LIT_DRAWING, ...SKIN_DRAWING]);
  });

  it('boundary-3: an executor that draws a look it was not built with fails the two refusals and no other step', async () => {
    const steps = await runConformance(async () => scripted({ drawsAnyLook: true }), CANVAS_INIT, () => fixtureTextures());
    expect(steps.filter((s) => !s.ok).map((s) => s.name)).toEqual(['unknown-look', 'wrong-look-hash']);
    expect(steps.find((s) => s.name === 'unknown-look')!.detail).toBe('render drew a frame whose look it was not built with');
  });

  it('boundary-3: an executor that reports no shadow pass for a frame with a shadow block fails the two shadow steps and no other', async () => {
    const steps = await runConformance(async () => scripted({ noShadowPass: true }), CANVAS_INIT, () => fixtureTextures());
    expect(steps.filter((s) => !s.ok).map((s) => s.name)).toEqual(['shadow', 'shadow-part']);
    expect(steps.find((s) => s.name === 'shadow')!.detail).toMatch(/^passes\.shadow is undefined, not 3 casters$/);
  });

  it('boundary-3: a lit colour seven off, a wrong depth and a wrong id each fail their step, naming the sample', async () => {
    const scene = buildConformanceScene(zeroTextures('rgba8'));
    const broken = (frame: number, at: number, edit: (p: ConformanceSample) => ConformanceSample) => {
      const table = samplesByFrame(scene);
      table.set(frame, table.get(frame)!.map((p, i) => (i === at ? edit(p) : p)));
      return runConformance(async () => scripted({}, table), CANVAS_INIT, () => fixtureTextures());
    };
    const failures = async (run: ReturnType<typeof broken>) => (await run).filter((s) => !s.ok).map((s) => [s.name, s.detail]);
    const diffuse = scene.boundary3.diffuse.views[0];
    const [r, g, b] = diffuse.samples[1].color;
    expect(await failures(broken(diffuse.frame.frame, 1, (p) => ({ ...p, color: [r - 7, g, b] })))).toEqual([
      ['lit-diffuse', `frame ${diffuse.frame.frame}: tilted, on a turned row colour ${r - 7},${g},${b}, not ${r},${g},${b} within 6`],
    ]);
    // Six off is inside the tolerance.
    expect(await failures(broken(diffuse.frame.frame, 1, (p) => ({ ...p, color: [r - 6, g, b] })))).toEqual([]);
    const cut = scene.boundary3.maskedCoverage.views[0];
    expect(await failures(broken(cut.frame.frame, 1, (p) => ({ ...p, depth: 0.4 })))).toEqual([
      ['masked-coverage', expect.stringMatching(/^the cut: alpha 0: cut, the quad behind shows depth 0\.4\d*, not 0\.6 within 0\.001$/)],
    ]);
    expect(await failures(broken(cut.frame.frame, 1, (p) => ({ ...p, entityId: 841 })))).toEqual([
      ['masked-coverage', 'the cut: alpha 0: cut, the quad behind shows entity 841, not 842'],
    ]);
    const after = scene.boundary3.setAttributes.after;
    expect(await failures(broken(after.frame.frame, 0, (p) => ({ ...p, color: [200, 200, 200] })))).toEqual([
      ['set-attributes', expect.stringMatching(/^after: left colour 200,200,200, not 200,/)],
    ]);
    const debug = scene.boundary3.debugOutputs.views[1];
    expect(await failures(broken(debug.frame.frame, 1, (p) => ({ ...p, color: [255, 255, 255] })))).toEqual([
      ['debug-outputs', `frame ${debug.frame.frame} (visibility): world-space normal, no ORM, row sun 128 colour 255,255,255, not 128,128,128 within 6`],
    ]);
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

  it('records the ten drawing steps, and every boundary-3 step, as not run for boundary-v1-drawing, whatever they would answer', async () => {
    const steps = await runConformance(async () => scripted({ features: ['boundary-v1-drawing'], releasesFirst: true, clampViewport: true }), INIT);
    expect(steps.filter((s) => !s.ok)).toEqual([]);
    expect(steps.filter((s) => s.notRun).map((s) => s.name)).toEqual([...DRAWING, ...BOUNDARY_3_STEPS, ...SKIN_DRAWING]);
    expect(steps.filter((s) => s.notRun).every((s) => s.detail === (SKIN_DRAWING.includes(s.name as never) ? NOT_RUN_NO_SKINNING : NOT_RUN_BOUNDARY_1))).toBe(true);
  });
});
