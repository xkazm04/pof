/**
 * The executor conformance sequence: the steps of the executor contract (`Executor` in `@pof-std/engine-render3d`),
 * run on a fresh executor of the cell's kind after the probe. Pure: no DOM is touched here; the caller makes the
 * executor and gives the init options (its canvas included). Every step is recorded, whatever the earlier ones
 * answered, and a step that throws is a failed step with the error as its detail.
 *
 * The first eleven steps (phase 1a) share one executor life. The twelve boundary-2 steps after them share no state:
 * each starts from a fresh init (destroy, then init with new options, so a new canvas when the caller makes one per
 * call) and applies its own batches from `buildConformanceScene`, so this file only applies and compares. For an
 * executor that reports `boundary-v1-drawing`, every boundary-2 step but `busy` and `forced-loss` is recorded as not
 * run (`notRun`), which is neither a pass nor a failure. When the scene's texels are not the fixtures'
 * (`realTexels` false), or the executor reports `no-textures` (the CPU reference, which draws flat colours), the five
 * texture steps check everything but the colours that need texels, and say so. The harness passes the fixtures' real
 * texels, decoded by the decode worker for the executor's target (`worldClient.ts`).
 *
 * The twenty boundary-3 steps after those (`conformanceBoundary3.ts`) are run the same way, each from a fresh init:
 * the lit fixtures, masked coverage, `setAttributes`, the shadow steps and the two look refusals. For an executor that
 * reports `boundary-v2-drawing` every one of them but the two refusals is recorded as not run with that reason, so the
 * twenty-three steps before them keep passing on every executor and a lit step starts to fail only when an executor
 * claims lit drawing. A step that needs a shadow map or texture levels is not run for the CPU reference, which reports
 * having none; any other executor that reports so fails the step.
 *
 * The seven skinning steps come last (`conformanceSkin.ts`), each from a fresh init. Skinning is a capability: an
 * executor that reports `capabilities.skinning` false records the six drawing steps as not run with that reason and runs
 * `skin-unsupported` (it must refuse a `skin1` mesh by name); one that reports it true runs the six and records
 * `skin-unsupported` as not run. The CPU reference, which has no shadow map, records `skin-shadow` as not run.
 */
import {
  CONFORMANCE_COLOR_TOLERANCE, CONFORMANCE_DEPTH_TOLERANCE, NOT_INITIALISED, TEXTURE_TARGETS, buildConformanceScene, buildSkinScene, zeroTextures,
} from '@pof-std/engine-render3d';
import type {
  Capture, ConformanceScene, ConformanceTextures, ConformanceView, DrawnStep, Executor, ExecutorInfo, ExecutorInit, FrameRequest,
  ResourceBytes,
} from '@pof-std/engine-render3d';
import { BOUNDARY_3_STEPS, boundary3Lacking, boundary3NotRun, boundary3Runs } from './conformanceBoundary3.ts';
import type { Boundary3StepName } from './conformanceBoundary3.ts';
import { SKIN_STEPS, skinLacking, skinNotRun, skinRuns } from './conformanceSkin.ts';
import type { SkinStepName } from './conformanceSkin.ts';

export { BOUNDARY_3_STEPS, NOT_RUN_BOUNDARY_2, notRunFor } from './conformanceBoundary3.ts';
export { NOT_RUN_NO_SKINNING, NOT_RUN_SKINNING, SKIN_STEPS } from './conformanceSkin.ts';

export interface ConformanceStep {
  name: string;
  ok: boolean;
  detail: string;
  /** The step was not run because the executor does not do yet what it checks; `ok` is true, and it is not a pass. */
  notRun?: true;
}

export const PHASE_1A_STEPS = [
  'not-initialised', 'seq-gap', 'unknown-id', 'bad-resource', 'revision-gap', 'missing-mesh', 'no-draw-list', 'mid-tone',
  'wide-id', 'second-init', 'destroy-then-use',
] as const;

export const BOUNDARY_2_STEPS = [
  'busy', 'refusal-order', 'lods-and-parts', 'cull', 'textured', 'roles', 'replace-texture', 'shared-texture-wraps', 'failed-replace',
  'viewport-differs', 'viewport-limit', 'forced-loss',
] as const;

/** The steps of boundary versions 1 and 2 come first, in the order phase 2 ran them; the version 3 steps follow, then skinning's. */
export const CONFORMANCE_STEPS = [...PHASE_1A_STEPS, ...BOUNDARY_2_STEPS, ...BOUNDARY_3_STEPS, ...SKIN_STEPS] as const;
type StepName = (typeof CONFORMANCE_STEPS)[number];

/** The detail of a boundary-2 step not run on an executor that still draws the phase 1a way. */
export const NOT_RUN_BOUNDARY_1 = 'not run: this executor still draws at boundary 1';
/** Added to the detail of a texture step whose colours were not compared because the texels are zero-filled. */
export const COLOURS_NOT_CHECKED = 'colours not checked: zero-filled texels';
/** Added to the detail of a texture step whose colours were not compared because the executor draws no textures. */
export const COLOURS_NOT_DRAWN = 'colours not checked: the executor draws no textures';
/** The detail of `refusal-order` on an executor that lists every texture target, so no target can be refused. */
export const UNSUPPORTED_NOT_APPLICABLE = 'unsupported-target case not applicable: every target is supported';
/** The targets `refusal-order` tries, in order, for its unsupported-target case: the first one the executor does not list. */
const UNSUPPORTED_CANDIDATES = ['bc7', 'astc4x4', 'etc2'] as const;
const NO_TEXTURES_FEATURE = 'no-textures';
const BOUNDARY_1_FEATURE = 'boundary-v1-drawing';
/** The boundary-2 steps that run whatever the executor draws: neither needs boundary-2 drawing. */
const RUN_AT_BOUNDARY_1: ReadonlySet<StepName> = new Set(['busy', 'forced-loss']);
const BOUNDARY_2: ReadonlySet<StepName> = new Set(BOUNDARY_2_STEPS);
const BOUNDARY_3: ReadonlySet<StepName> = new Set(BOUNDARY_3_STEPS);
const SKIN: ReadonlySet<StepName> = new Set(SKIN_STEPS);

const message = (e: unknown): string => (e instanceof Error ? e.message : String(e));
const json = (v: unknown): string => JSON.stringify(v);

/** Throws `want`'s message when `ok` is false. */
function expect(ok: boolean, want: string): asserts ok {
  if (!ok) throw new Error(want);
}

/** Every byte entry but wasmMemory, which a refused batch may grow by decoding it and which is not executor state. */
function owned(b: ResourceBytes): string {
  const { wasmMemory: _wasmMemory, ...rest } = b;
  return json(rest);
}

/** Zero-filled fixtures in the first target the executor takes, in the order a run prefers them. */
export function defaultTextures(info: ExecutorInfo): ConformanceTextures {
  return zeroTextures(TEXTURE_TARGETS.find((t) => info.textureTargets.includes(t)) ?? 'rgba8');
}

/**
 * What differs between a capture and a view: its size, then each sample's id (exact), its depth where the sample
 * states one, and its colour. A colour that needs texels (`needsTexels`) is compared only when `realTexels`; every other
 * colour always is.
 */
export function compareView(c: Capture, v: ConformanceView, realTexels: boolean): string[] {
  const { width, height } = v.frame.viewport;
  if (c.width !== width || c.height !== height || c.color.length !== width * height * 4 || c.entityIds.length !== width * height) {
    return [`the capture is ${c.width}x${c.height}, not ${width}x${height}`];
  }
  const off: string[] = [];
  for (const p of v.samples) {
    const i = p.y * width + p.x;
    if (c.entityIds[i] !== p.entityId) off.push(`${p.name} entity ${c.entityIds[i]}, not ${p.entityId}`);
    if (p.depth !== undefined && !(Math.abs(c.depth[i] - p.depth) <= CONFORMANCE_DEPTH_TOLERANCE)) off.push(`${p.name} depth ${c.depth[i]}, not ${p.depth} within ${CONFORMANCE_DEPTH_TOLERANCE}`);
    const got = [c.color[i * 4], c.color[i * 4 + 1], c.color[i * 4 + 2]];
    if ((realTexels || !p.needsTexels) && got.some((g, k) => Math.abs(g - p.color[k]) > CONFORMANCE_COLOR_TOLERANCE)) {
      off.push(`${p.name} colour ${got.join(',')}, not ${p.color.join(',')} within ${CONFORMANCE_COLOR_TOLERANCE}`);
    }
  }
  return off;
}

/**
 * Runs the sequence on `make()`'s executor; destroys it at the end, whatever happened. `init` is the init options, or
 * a function that makes them for each init (a new canvas each time). `textures` gives the scene's texture bytes once
 * the executor's info is known (default: `defaultTextures`).
 */
export async function runConformance(
  make: () => Promise<Executor>, init: ExecutorInit | (() => ExecutorInit), textures: (info: ExecutorInfo) => ConformanceTextures = defaultTextures,
): Promise<ConformanceStep[]> {
  const steps: ConformanceStep[] = [];
  const options = typeof init === 'function' ? init : () => init;
  let s: ConformanceScene = buildConformanceScene(zeroTextures('rgba8'));
  const ex = await make();
  let initFailure: string | undefined = 'init was not called';
  let info: ExecutorInfo | undefined;
  let current: ExecutorInit = options();
  const step = async (name: StepName, run: () => Promise<string | void> | string | void): Promise<void> => {
    try {
      if (name !== 'not-initialised' && initFailure !== undefined) throw new Error(`not run: ${initFailure}`);
      if ((BOUNDARY_3.has(name) || (BOUNDARY_2.has(name) && !RUN_AT_BOUNDARY_1.has(name))) && info?.features.includes(BOUNDARY_1_FEATURE)) {
        steps.push({ name, ok: true, notRun: true, detail: NOT_RUN_BOUNDARY_1 });
        return;
      }
      const skipped = BOUNDARY_3.has(name) && info ? boundary3NotRun(name as Boundary3StepName, info, s.boundary3) : undefined;
      if (skipped !== undefined) {
        steps.push({ name, ok: true, notRun: true, detail: skipped });
        return;
      }
      // Only the cpu reference may lack what a step needs: any other executor that says so fails the step.
      const lacks = BOUNDARY_3.has(name) && info ? boundary3Lacking(name as Boundary3StepName, info, s.boundary3) : undefined;
      if (lacks !== undefined) throw new Error(lacks);
      // Skinning is a capability: the executor's own statement decides which of its steps run.
      const unskinned = SKIN.has(name) && info ? skinNotRun(name as SkinStepName, info) : undefined;
      if (unskinned !== undefined) {
        steps.push({ name, ok: true, notRun: true, detail: unskinned });
        return;
      }
      const skinLacks = SKIN.has(name) && info ? skinLacking(name as SkinStepName, info) : undefined;
      if (skinLacks !== undefined) throw new Error(skinLacks);
      steps.push({ name, ok: true, detail: (await run()) ?? '' });
    } catch (e) {
      steps.push({ name, ok: false, detail: message(e) });
    }
  };
  const throwsNotInitialised = (call: () => unknown, what: string): void => {
    let thrown: unknown;
    try {
      call();
    } catch (e) {
      thrown = e;
    }
    expect(thrown !== undefined, `${what} did not throw`);
    expect(message(thrown) === NOT_INITIALISED, `${what} threw '${message(thrown)}', not '${NOT_INITIALISED}'`);
  };
  /** The message a promise rejects with, or undefined when it resolves. */
  const rejection = async (p: () => Promise<unknown>): Promise<string | undefined> => {
    try {
      await p();
      return undefined;
    } catch (e) {
      return message(e);
    }
  };

  // Boundary-2 helpers: a fresh life, a fresh life with a step's resources and world, and a capture compared with a view.
  const fresh = async (): Promise<ExecutorInfo> => {
    ex.destroy();
    current = options();
    const r = await ex.init(current);
    expect(r.ok, `the step's fresh init failed: ${json(r)}`);
    return r.info;
  };
  const setUp = async (d: DrawnStep): Promise<ExecutorInfo> => {
    const i = await fresh();
    const r = await ex.applyResources(d.resources);
    expect(r.ok, `the step's resources answered ${json(r)}`);
    const w = ex.applyWorld(d.world);
    expect(w.ok, `the step's world answered ${json(w)}`);
    return i;
  };
  const look = async (v: ConformanceView, realTexels: boolean, label = ''): Promise<Capture> => {
    const c = await ex.capture(v.frame);
    const off = compareView(c, v, realTexels);
    expect(off.length === 0, `${label}${off.join('; ')}`);
    return c;
  };
  /** Whether the colours that need texels are compared: real texels, and an executor that draws textures. */
  const texels = (): boolean => s.realTexels && info?.features.includes(NO_TEXTURES_FEATURE) !== true;
  /** The step's detail when its colours could not be checked. */
  const texelNote = (): string => (!s.realTexels ? COLOURS_NOT_CHECKED : texels() ? '' : COLOURS_NOT_DRAWN);

  try {
    await step('not-initialised', () => throwsNotInitialised(() => ex.stats(), 'stats() before init'));
    // Init is between the steps, not one of them: if it fails, every later step records why it did not run.
    try {
      const r = await ex.init(current);
      if (r.ok) {
        info = r.info;
        s = buildConformanceScene(textures(r.info));
      }
      initFailure = r.ok ? undefined : `init failed: ${r.reason}: ${r.detail}`;
    } catch (e) {
      initFailure = `init threw: ${message(e)}`;
    }
    await step('seq-gap', async () => {
      const gap = await ex.applyResources(s.seqGap);
      expect(!gap.ok && gap.reason === 'seq-gap', `seq 2 first answered ${json(gap)}, not seq-gap`);
      const one = await ex.applyResources(s.resources);
      expect(one.ok && one.seq === 1, `seq 1 then answered ${json(one)}`);
    });
    await step('unknown-id', async () => {
      const r = await ex.applyResources(s.unknownRelease);
      expect(!r.ok && r.reason === 'unknown-id', `a release of mesh 77 answered ${json(r)}, not unknown-id`);
      expect(ex.stats().appliedResourceSeq === 1, `the refused batch moved the seq to ${ex.stats().appliedResourceSeq}`);
      const two = await ex.applyResources(s.second);
      expect(two.ok && two.seq === 2, `seq 2 after the refusal answered ${json(two)}`);
    });
    await step('bad-resource', async () => {
      const before = owned(ex.stats().resourceBytes);
      const colour = await ex.applyResources(s.badColour);
      expect(!colour.ok && colour.reason === 'failed', `a baseColor of 256 answered ${json(colour)}, not failed`);
      const index = await ex.applyResources(s.badIndex);
      expect(!index.ok && index.reason === 'failed', `an index past the vertex count answered ${json(index)}, not failed`);
      const after = ex.stats();
      expect(after.appliedResourceSeq === 2, `the refused batches moved the seq to ${after.appliedResourceSeq}`);
      expect(owned(after.resourceBytes) === before, `the refused batches changed resourceBytes: ${before} -> ${owned(after.resourceBytes)}`);
      return `${colour.detail}; ${index.detail}`;
    });
    await step('revision-gap', () => {
      const r = ex.applyWorld(s.revisionGap);
      expect(!r.ok && r.refusal.reason === 'revision-gap', `revision 2 first answered ${json(r)}, not revision-gap`);
      expect(ex.stats().appliedRevision === 0, `the world moved to revision ${ex.stats().appliedRevision}`);
    });
    let capture: Capture | undefined;
    await step('missing-mesh', async () => {
      const r = ex.applyWorld(s.world);
      expect(r.ok, `revision 1 answered ${json(r)}`);
      capture = await ex.capture(s.frame);
      const skipped = ex.stats().skippedInstances;
      expect(skipped === 1, `skippedInstances is ${skipped}, not 1`);
    });
    await step('no-draw-list', async () => {
      const pick = () => {
        const t = ex.stats();
        return { instances: t.instances, skippedInstances: t.skippedInstances, drawCalls: t.drawCalls, ignoredHandles: t.ignoredHandles };
      };
      expect(capture !== undefined, 'no capture of the open frame');
      const all = pick();
      expect(json(all) === json(s.expect.all), `without a list: ${json(all)}, not ${json(s.expect.all)}`);
      await ex.capture(s.subsetFrame);
      const subset = pick();
      expect(json(subset) === json(s.expect.subset), `a strict subset: ${json(subset)}, not ${json(s.expect.subset)}`);
      await ex.capture(s.staleFrame);
      const stale = pick();
      expect(json(stale) === json(s.expect.stale), `with a stale handle: ${json(stale)}, not ${json(s.expect.stale)}`);
    });
    await step('mid-tone', () => {
      const c = capture;
      expect(c !== undefined, 'no capture of the open frame');
      const p = s.midTone.y * c.width + s.midTone.x;
      const got = Array.from(c.color.subarray(p * 4, p * 4 + 4));
      expect(json(got) === json(s.midTone.color), `colour at (${s.midTone.x}, ${s.midTone.y}) is ${got.join(',')}, not ${s.midTone.color.join(',')}`);
    });
    await step('wide-id', () => {
      const c = capture;
      expect(c !== undefined, 'no capture of the open frame');
      const got = c.entityIds[s.wideId.y * c.width + s.wideId.x];
      expect(got === s.wideId.entityId, `entity id at (${s.wideId.x}, ${s.wideId.y}) is ${got}, not ${s.wideId.entityId}`);
    });
    await step('second-init', async () => {
      const r = await ex.init(current);
      expect(!r.ok && r.reason === 'init-failed' && r.detail === 'already initialised', `a second init answered ${json(r)}`);
    });
    await step('destroy-then-use', () => {
      ex.destroy();
      throwsNotInitialised(() => ex.stats(), 'stats() after destroy');
    });

    // Boundary version 2. Each step below starts with a fresh init; none depends on another.
    await step('busy', async () => {
      await fresh();
      const first = ex.applyResources(s.busy.first);
      const second = ex.applyResources(s.busy.second);
      const [a, b] = await Promise.all([first, second]);
      expect(!b.ok && b.reason === 'busy', `the overlapping call answered ${json(b)}, not busy`);
      expect(a.ok && a.seq === 1, `the first call answered ${json(a)}`);
      expect(ex.stats().appliedResourceSeq === 1, `after the busy answer the seq is ${ex.stats().appliedResourceSeq}, not 1`);
      const again = await ex.applyResources(s.busy.second);
      expect(again.ok && again.seq === 2, `seq 2 sent again after the busy answer answered ${json(again)}`);
    });
    await step('refusal-order', async () => {
      const i = await fresh();
      const a = await ex.applyResources(s.refusalOrder.invalidFirst);
      expect(!a.ok && a.reason === 'failed', `a bad material before a release of an unknown id answered ${json(a)}, not failed`);
      const b = await ex.applyResources(s.refusalOrder.releaseFirst);
      expect(!b.ok && b.reason === 'unknown-id', `the release first answered ${json(b)}, not unknown-id`);
      expect(ex.stats().appliedResourceSeq === 0, `the refused batches moved the seq to ${ex.stats().appliedResourceSeq}`);
      // A target the executor does not list is a broken rule like any other: the first in command order wins.
      const missing = UNSUPPORTED_CANDIDATES.find((t) => !i.textureTargets.includes(t));
      if (missing === undefined) return UNSUPPORTED_NOT_APPLICABLE;
      const u = s.refusalOrder.unsupported(missing);
      const c = await ex.applyResources(u.targetFirst);
      expect(!c.ok && c.reason === 'failed' && c.detail.includes(missing), `a ${missing} texture (not listed) before a release of an unknown id answered ${json(c)}, not failed naming ${missing}`);
      const d = await ex.applyResources(u.releaseFirst);
      expect(!d.ok && d.reason === 'unknown-id', `the release before the ${missing} texture answered ${json(d)}, not unknown-id`);
      expect(ex.stats().appliedResourceSeq === 0, `the refused batches moved the seq to ${ex.stats().appliedResourceSeq}`);
      return `unsupported-target case: ${missing} first answered failed (${c.ok ? '' : c.detail}); the release first answered unknown-id`;
    });
    await step('lods-and-parts', async () => {
      const d = s.lodsAndParts;
      await setUp(d);
      await look(d.view, true);
      const t = ex.stats();
      const got = { instances: t.instances, skippedInstances: t.skippedInstances };
      expect(json(got) === json(d.expect), `stats ${json(got)}, not ${json(d.expect)}`);
    });
    await step('cull', async () => {
      await setUp(s.cull);
      await look(s.cull.view, true);
    });
    await step('textured', async () => {
      await setUp(s.textured);
      await look(s.textured.view, texels());
      return texelNote();
    });
    await step('roles', async () => {
      await setUp(s.roles);
      for (const v of s.roles.views) await look(v, texels(), `debugRole ${v.frame.debugOutput?.kind === 'role' ? v.frame.debugOutput.role : ''}: `);
      return texelNote();
    });
    await step('replace-texture', async () => {
      const d = s.replaceTexture;
      await setUp(d);
      await look(d.before, texels(), 'before: ');
      const r = await ex.applyResources(d.replace);
      expect(r.ok && r.seq === 2, `the replacement answered ${json(r)}`);
      await look(d.after, texels(), 'after: ');
      return texelNote();
    });
    await step('shared-texture-wraps', async () => {
      const d = s.sharedTextureWraps;
      await setUp(d);
      await look(d.view, texels());
      return texelNote();
    });
    await step('failed-replace', async () => {
      const d = s.failedReplace;
      await setUp(d);
      const before = await look(d.before, texels(), 'before: ');
      const r = await ex.applyResources(d.replace);
      expect(!r.ok && r.reason === 'failed', `a level one byte short answered ${json(r)}, not failed`);
      expect(ex.stats().appliedResourceSeq === 1, `the refused replacement moved the seq to ${ex.stats().appliedResourceSeq}`);
      const after = await look(d.after, texels(), 'after: ');
      // Unchanged against the capture before, which holds whatever the texels are.
      const moved = d.after.samples.filter((p) => {
        const i = (p.y * after.width + p.x) * 4;
        return [0, 1, 2].some((k) => Math.abs(after.color[i + k] - before.color[i + k]) > CONFORMANCE_COLOR_TOLERANCE);
      });
      expect(moved.length === 0, `the refused replacement changed ${moved.map((p) => p.name).join(', ')}`);
      return texelNote();
    });
    await step('viewport-differs', async () => {
      const d = s.viewportDiffers;
      await setUp(d);
      await look(d.view, true);
      const canvas = current.canvas;
      if (!canvas) return 'no canvas: the presented size was not checked';
      const r = ex.render(d.view.frame);
      expect(r.drawn, `render answered drawn: false: ${ex.stats().lastRenderError?.message ?? 'no reason given'}`);
      const { width, height } = d.view.frame.viewport;
      expect(canvas.width === width && canvas.height === height, `render left the canvas at ${canvas.width}x${canvas.height}, not ${width}x${height}`);
    });
    await step('viewport-limit', async () => {
      const d = s.viewportLimit;
      const { maxTextureSize } = await setUp(d);
      const sides = [{ width: 0, height: d.view.frame.viewport.height }, { width: d.view.frame.viewport.width, height: maxTextureSize + 1 }];
      for (const [k, viewport] of sides.entries()) {
        const f: FrameRequest = { ...d.view.frame, frame: d.view.frame.frame + 1 + k, viewport };
        const what = `viewport ${viewport.width}x${viewport.height}`;
        expect(!ex.render(f).drawn, `render drew a ${what}`);
        const e = ex.stats().lastRenderError;
        expect(e !== undefined && e.frame === f.frame && /viewport/.test(e.message), `render of a ${what}: lastRenderError is ${json(e)}`);
        const why = await rejection(() => ex.capture(f));
        expect(why !== undefined && /viewport/.test(why), `capture of a ${what} ${why === undefined ? 'resolved' : `rejected with '${why}'`}`);
      }
      // A valid frame afterwards draws, and a clean render clears the error.
      await look(d.view, true, 'the valid frame after: ');
      const r = ex.render(d.view.frame);
      expect(r.drawn || current.canvas === undefined, `render of the valid frame after answered drawn: false`);
      if (r.drawn) expect(ex.stats().lastRenderError === undefined, `a clean render left lastRenderError ${json(ex.stats().lastRenderError)}`);
    });
    await step('forced-loss', async () => {
      const d = s.forcedLoss;
      await setUp(d);
      await look(d.view, true, 'before the loss: ');
      ex.forceLoss();
      expect(ex.isLost(), 'isLost() is false after forceLoss()');
      expect(!ex.render(d.view.frame).drawn, 'render drew after the loss');
      const e = ex.stats().lastRenderError;
      expect(e !== undefined && e.frame === d.view.frame.frame, `render after the loss: lastRenderError is ${json(e)}`);
      const why = await rejection(() => ex.capture(d.view.frame));
      expect(why !== undefined && /lost/.test(why), `capture after the loss ${why === undefined ? 'resolved' : `rejected with '${why}'`}`);
      const a = await ex.applyResources(d.lostResources);
      expect(!a.ok && a.reason === 'failed' && /lost/.test(a.detail), `applyResources after the loss answered ${json(a)}`);
      const w = ex.applyWorld(d.lostWorld);
      expect(w.ok, `applyWorld after the loss answered ${json(w)}`);
      // Recovery is the caller's: destroy, init, replay.
      await setUp(d);
      expect(!ex.isLost(), 'isLost() is still true after destroy, init and the replay');
      await look(d.view, true, 'after the replay: ');
    });

    // Boundary version 3. Each step starts with a fresh init; none depends on another.
    const runs = boundary3Runs({
      ex, scene: () => s.boundary3, setUp, rejection, hasCanvas: () => current.canvas !== undefined,
      look: (v, label) => look(v, true, label),
    });
    for (const name of BOUNDARY_3_STEPS) await step(name, runs[name]);

    // Skinning. Each step starts with a fresh init; none depends on another.
    const skin = buildSkinScene();
    const skinned = skinRuns({ ex, scene: () => skin, setUp, look: (v, label) => look(v, true, label) });
    for (const name of SKIN_STEPS) await step(name, skinned[name]);
  } finally {
    try {
      ex.destroy();
    } catch {
      // A throwing destroy does not change the steps already recorded.
    }
  }
  return steps;
}
