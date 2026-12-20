/**
 * The Rust/wgpu kernel (executor 3) on WebGPU and WebGL2 (as built at boundary version 2: see `STALE_UNTIL_TASK_13`), in installed Chrome on the machine's GPU
 * (a visible window), through the world harness. It needs a real GPU and a built kernel (`npm run trial:kernel`), so it
 * runs only with `POF_TRIAL_GPU=1` and `pkg/` present; the trial-world case also needs the cooked 1 km world and runs only
 * with `POF_TRIAL_WORLD=1` as well. Otherwise each case is skipped with its reason.
 *
 * The spec's rule for the kernel: it must pass on WebGPU; on WebGL2 (wgpu's GLES backend through naga) it is attempted,
 * and a case that fails there is a recorded finding, not a failure of the test (ruling R7). So the WebGPU cases assert.
 * The WebGL2 cases are attempted and recorded:
 *  - each attempt (a case, or in case a each texture target, `rgba8` attempted even when `auto` failed) is written as
 *    `{ case, api, target, outcome: 'pass' | 'fail', detail }` to `kernel-webgl2-outcomes.json`, under
 *    `POF_TRIAL_DUMP` when set and otherwise under the OS temp folder (its path is printed once);
 *  - outside any catch, the test asserts that every attempt produced a result object (the page answered, the probe
 *    gave a cell) and that the kernel module loaded (no not-built cell, no load failure, no stale build);
 *  - a page that never answers is recorded as a hang: the page wait (`PAGE_MS`) is shorter than every test timeout;
 *  - with `POF_TRIAL_KERNEL_GL_STRICT=1` a WebGL2 failure fails the test, as on WebGPU (still recorded).
 *
 * For each API:
 *  a. `mode=conformance`: all twenty-three steps pass, none is not run, and the texture steps compared real texels.
 *  b. The phase 1a probe still passes (`runMatrix`).
 *  c. `mode=views` on the mini world at the spawn and at a look down from 60 m above its centre: the ids and depth pass
 *     `compareCapture` with the starting thresholds against the CPU reference run in Node at the same pose, with the
 *     Node run's terrain ids; no coverage or lifecycle problem, and the runtime's ledger reconciles with the kernel's
 *     bytes.
 *  d. `mode=late&radii=0,0,0` on the mini world passes.
 *  e. `mode=views` on the trial world at `spawn-eye`, `cliff-top-oblique` and `town-centre-eye`: the run settles with no
 *     coverage or lifecycle problem and reconciles; its comparison with the committed reference is printed, not
 *     asserted (a later task calibrates the thresholds), with the kernel's stats after the settle. With
 *     `POF_TRIAL_DUMP=<dir>` each capture is also written there in the reference `.bin` layout, and its colour as raw
 *     RGBA (`.rgba`, 320 x 180).
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Browser, Page } from '@playwright/test';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { CameraPose } from '@pof-std/engine-stream';
import { LEVELS_V1 } from '@pof-std/engine-world';
import type { TrialHostState } from '../harness/host.ts';
import { CONFORMANCE_STEPS } from '../harness/conformance.ts';
import { compareCapture, type Comparison, type Thresholds } from '../src/compare.ts';
import { launchBrowser, runMatrix } from '../src/matrix.ts';
import {
  encodeReference, openReferenceWorld, readReference, referenceRig, terrainEntitiesOf, withGround, worldDirFromEnv, type ReferenceIndex,
} from '../src/references.ts';
import { startTrialServer, type TrialServer } from '../src/server.ts';
import { expectAllChecks } from './checks.ts';

const GPU = process.env.POF_TRIAL_GPU === '1';
const WORLD = process.env.POF_TRIAL_WORLD === '1';
const STRICT = process.env.POF_TRIAL_KERNEL_GL_STRICT === '1';
const DUMP = process.env.POF_TRIAL_DUMP;
const PKG = fileURLToPath(new URL('../../../kernels/poof-kernel/pkg/', import.meta.url));
const BUILT = existsSync(`${PKG}poof_kernel.js`) && existsSync(`${PKG}poof_kernel_bg.wasm`);
const NOT_BUILT = 'the kernel is not built (standard/kernels/poof-kernel/pkg/ is missing): run npm run trial:kernel';
const NEEDS_GPU = 'needs a real GPU and a visible Chrome window: set POF_TRIAL_GPU=1 to run it';
const NEEDS_WORLD = 'needs the cooked 1 km world as well: set POF_TRIAL_WORLD=1 (and POF_TRIAL_GPU=1) to run it';
/**
 * Ruling R9 of the phase 3 plan: from Task 8 the adapter speaks boundary version 3 and the built kernel, still at
 * boundary 2, is refused at init as a stale build until Task 13 rebuilds it. Every case of this file needs the kernel
 * drawing, so each is skipped with this reason in that window (`wgpu.test.ts` asserts the refusal itself, on both APIs).
 * Task 13 removes the skip in `needs` below and restores the cases: step a then expects the forty-three steps.
 */
const STALE_UNTIL_TASK_13: string = 'the built kernel is at boundary 2 and is refused at init as a stale build until the phase 3 plan\'s Task 13 rebuilds it for boundary version 3 (ruling R9)';
const MINI = fileURLToPath(new URL('../../engine-world/test/fixtures/mini-world/', import.meta.url));
const PHASE2 = fileURLToPath(new URL('../../../trials/phase2/', import.meta.url));
const THRESHOLDS = JSON.parse(readFileSync(join(PHASE2, 'thresholds.json'), 'utf8')) as Thresholds;
const TRIAL_VIEWS = ['spawn-eye', 'cliff-top-oblique', 'town-centre-eye'] as const;
const APIS = ['webgpu', 'webgl2'] as const;
type Api = (typeof APIS)[number];
/** How long a page may take to post its result; shorter than every test timeout below, so a hang is recorded. */
const PAGE_MS = 240_000;
const SLACK_MS = 60_000;
const TEXTURE_STEPS = ['textured', 'roles', 'replace-texture', 'shared-texture-wraps', 'failed-replace'];
const OUTCOMES = join(DUMP ?? tmpdir(), 'kernel-webgl2-outcomes.json');

interface Views {
  pose: CameraPose; width: number; height: number; entityIds: Uint32Array; depth: Float32Array; color?: Uint8Array; coverage: unknown[]; lifecycle: string[];
  reconcile: { ledger: number; executor: number; equal: boolean };
}

/** A result an attempt produced: the world frame's result or a probe cell. */
interface Produced { status: string; detail: string }

interface Outcome { case: string; api: Api; target: string; outcome: 'pass' | 'fail'; detail: string }
interface Attempt extends Outcome { produced: Produced[] }

/** Runs in the world frame (mode=services): opens the trial world at `pose`, settles, captures, and reads the kernel's own stats. */
const STATS_IN_FRAME = `async ({ api, pose }) => {
  const w = await import('/world.ts');
  const o = await w.openWorld(new URLSearchParams('executor=wgpu&api=' + api));
  try {
    o.runtime.setCamera(pose);
    await o.runtime.settle();
    const frame = o.runtime.frame({ width: 320, height: 180 }, { cull: true });
    await o.executor.capture(frame);
    return { info: o.info, stats: o.executor.stats(), reconcile: o.runtime.stats().reconcile, settled: o.runtime.trace().settled };
  } finally {
    await o.close();
  }
}`;

const recorded: Outcome[] = [];

/** Appends one WebGL2 outcome to the outcomes file (rewritten whole each time, so a later crash keeps the earlier ones). */
function record(o: Outcome): void {
  if (recorded.length === 0) process.stdout.write(`wgpu webgl2 outcomes: ${OUTCOMES}\n`);
  recorded.push(o);
  mkdirSync(join(OUTCOMES, '..'), { recursive: true });
  writeFileSync(OUTCOMES, `${JSON.stringify(recorded, null, 1)}\n`);
  process.stdout.write(`wgpu webgl2 ${o.case} (${o.target}): ${o.outcome}${o.detail === '' ? '' : `: ${o.detail.slice(0, 600)}`}\n`);
}

/** Why a produced result says the kernel module did not load, or undefined when it loaded. */
function notLoaded(p: Produced): string | undefined {
  if (p.status === 'not-built') return `not built: ${p.detail}`;
  if (/did not load|rebuild with npm run trial:kernel/.test(p.detail)) return p.detail;
  return undefined;
}

/**
 * Runs one attempt of `body`. On WebGPU it is an ordinary assertion (it throws). On WebGL2 the outcome is recorded and
 * returned with what it produced; `conclude` asserts on it outside any catch.
 */
async function attempt(api: Api, name: string, target: string, body: (produced: Produced[]) => Promise<void>): Promise<Attempt> {
  const produced: Produced[] = [];
  if (api === 'webgpu') {
    await body(produced);
    return { case: name, api, target, outcome: 'pass', detail: '', produced };
  }
  let outcome: Outcome;
  try {
    await body(produced);
    outcome = { case: name, api, target, outcome: 'pass', detail: '' };
  } catch (e) {
    outcome = { case: name, api, target, outcome: 'fail', detail: (e instanceof Error ? e.message : String(e)).slice(0, 4000) };
  }
  record(outcome);
  return { ...outcome, produced };
}

/** WebGL2: every attempt produced a result object and the kernel module loaded; with STRICT, every attempt passed. */
function conclude(api: Api, attempts: Attempt[]): void {
  if (api === 'webgpu') return;
  for (const a of attempts) {
    expect(a.produced.length, `${a.case} (${a.target}) produced no result object: ${a.detail}`).toBeGreaterThan(0);
    for (const p of a.produced) expect(notLoaded(p), `${a.case} (${a.target}): the kernel module did not load`).toBeUndefined();
  }
  if (STRICT) for (const a of attempts) expect([a.case, a.target, a.outcome, a.detail]).toEqual([a.case, a.target, 'pass', '']);
}

const title = (api: Api, text: string): string =>
  api === 'webgl2' ? `${text.replace(/^(\w)\. /, '$1. webgl2 (attempted and recorded): ')}` : text.replace(/^(\w)\. /, '$1. webgpu: ');

describe('engine-exec-wgpu: the kernel at boundary version 2 (installed Chrome, real GPU)', () => {
  let browser: Browser | undefined;
  let mini: TrialServer | undefined;
  let trial: TrialServer | undefined;

  beforeAll(async () => {
    // R9: nothing is launched while every case is skipped until Task 13.
    if (STALE_UNTIL_TASK_13 !== '') return;
    if (!GPU || !BUILT) return;
    mini = await startTrialServer({ worldDir: MINI });
    if (WORLD) trial = await startTrialServer({ worldDir: worldDirFromEnv() });
    browser = await launchBrowser('chrome-gpu', true);
  }, 120_000);

  afterAll(async () => {
    await browser?.close();
    await mini?.close();
    await trial?.close();
  }, 60_000);

  const needs = (skip: (why: string) => void, world = false): void => {
    if (!GPU) skip(NEEDS_GPU);
    if (!BUILT) skip(NOT_BUILT);
    if (world && !WORLD) skip(NEEDS_WORLD);
    skip(STALE_UNTIL_TASK_13);
  };

  /**
   * Opens the host page on `query` and waits up to PAGE_MS for the world frame's one result (a longer wait throws, naming
   * the hang); the result goes into `produced`, the views' buffers are copied out.
   */
  async function open(server: TrialServer, query: string, produced: Produced[]): Promise<{ state: TrialHostState; views?: Views }> {
    const page: Page = await browser!.newPage({ viewport: { width: 400, height: 260 } });
    try {
      await page.goto(`${server.url}host.html?${query}`);
      try {
        await page.waitForFunction(() => window.__trial?.world !== undefined, null, { timeout: PAGE_MS });
      } catch {
        throw new Error(`hang: the page posted no result within ${PAGE_MS} ms (${query})`);
      }
      const state = await page.evaluate(() => {
        const t = window.__trial!;
        const { world, ...rest } = t;
        const { views: _views, ...result } = world!;
        return { ...rest, world: result } as TrialHostState;
      });
      if (state.world) produced.push({ status: state.world.status, detail: state.world.detail });
      const raw = await page.evaluate(() => {
        const v = window.__trial!.world!.views;
        if (!v) return undefined;
        return {
          pose: v.pose, width: v.width, height: v.height, ids: Array.from(v.entityIds), depth: Array.from(v.depth), coverage: v.coverage, lifecycle: v.lifecycle,
          reconcile: v.stats.reconcile, color: v.color ? Array.from(v.color) : undefined,
        };
      });
      const views = raw && {
        ...raw, entityIds: Uint32Array.from(raw.ids), depth: Float32Array.from(raw.depth), color: raw.color ? Uint8Array.from(raw.color) : undefined,
      };
      return views ? { state, views } : { state };
    } finally {
      await page.close();
    }
  }

  /** Settles the trial world at `pose` in a services-mode frame and reads the kernel's own stats. */
  async function kernelStats(api: string, pose: CameraPose): Promise<unknown> {
    const page: Page = await browser!.newPage({ viewport: { width: 400, height: 260 } });
    try {
      await page.goto(`${trial!.url}host.html?mode=services&world=trial`);
      await page.waitForFunction(() => window.__trial?.world !== undefined, null, { timeout: PAGE_MS });
      const frame = page.frames().find((f) => f.url().includes('/world.html'));
      if (!frame) throw new Error('no world frame');
      // A string, not a function: vitest would rewrite a function's import() into its own loader.
      return await frame.evaluate(`(${STATS_IN_FRAME})(${JSON.stringify({ api, pose })})`);
    } finally {
      await page.close();
    }
  }

  const print = (label: string, c: Comparison): void => {
    process.stdout.write(`wgpu ${label}: ${JSON.stringify(c)}\n`);
  };

  for (const api of APIS) {
    describe(api, () => {
      it(title(api, 'a. mode=conformance passes all twenty-three steps with real texels, in the first target and in rgba8'), async ({ skip }) => {
        needs(skip);
        const attempts: Attempt[] = [];
        for (const target of ['auto', 'rgba8']) {
          attempts.push(await attempt(api, 'a. conformance', target, async (produced) => {
            const { state } = await open(mini!, `mode=conformance&world=mini&executor=wgpu&api=${api}&target=${target}`, produced);
            const r = state.world!;
            process.stdout.write(`wgpu ${api} conformance: target ${r.target}, info ${JSON.stringify(r.info)}\n`);
            expect(Array.isArray(r.conformance), `no conformance steps: ${r.detail}`).toBe(true);
            process.stdout.write(`wgpu ${api} steps (${target}): ${JSON.stringify(r.conformance!.map((s) => (s.ok && !s.notRun ? s.name : `${s.name} ${s.notRun ? 'NOT RUN' : 'FAIL'}: ${s.detail}`)))}\n`);
            expect(r.info?.features ?? []).not.toContain('boundary-v1-drawing');
            expect([target, r.detail]).toEqual([target, '']);
            expect(r).toMatchObject({ mode: 'conformance', status: 'pass', decode: 'worker' });
            if (target === 'rgba8') expect(r.target).toBe('rgba8');
            expect(r.conformance!.map((s) => s.name)).toEqual([...CONFORMANCE_STEPS]);
            expect(r.conformance!.filter((s) => !s.ok || s.notRun)).toEqual([]);
            // Real texels: no texture step says its colours were not checked.
            for (const name of TEXTURE_STEPS) expect([name, r.conformance!.find((s) => s.name === name)!.detail]).toEqual([name, '']);
          }));
        }
        conclude(api, attempts);
      }, 2 * PAGE_MS + SLACK_MS);

      it(title(api, 'b. the phase 1a probe still passes'), async ({ skip }) => {
        needs(skip);
        conclude(api, [await attempt(api, 'b. probe', 'auto', async (produced) => {
          const r = await runMatrix({ browsers: ['chrome-gpu'], apis: [api], executors: ['wgpu'], headed: true });
          expect(r.cells).toHaveLength(1);
          produced.push({ status: r.cells[0].status, detail: r.cells[0].detail });
          process.stdout.write(`wgpu ${api} probe cell: ${JSON.stringify({ ...r.cells[0], failures: r.cells[0].failures.slice(0, 5) })}\n`);
          expect(r.cells[0]).toMatchObject({ api, executor: 'wgpu', status: 'pass', failures: [] });
          expect(r.cells[0].stats).toMatchObject({ instances: 103, triangles: 206, skippedInstances: 0, appliedRevision: 2, appliedResourceSeq: 1 });
          expect(r.cells[0].stats!.resourceBytes).toMatchObject({ meshGpu: 96 + 12, meshCpu: 0, textureGpu: 0, textureCpu: 0 });
          expectAllChecks(r.cells[0]);
        })]);
      }, PAGE_MS + SLACK_MS);

      it(title(api, 'c. mode=views on the mini world matches the Node CPU reference at the spawn and from above the centre'), async ({ skip }) => {
        needs(skip);
        conclude(api, [await attempt(api, 'c. mini views', 'auto', async (produced) => {
          const w = await openReferenceWorld(MINI);
          const above = await withGround(w, (ground) => ({ x: 32, y: ground(32, 32) + 60, z: 32, yaw: 0, pitch: -Math.PI / 2 + 0.01 }));
          const poses = [
            { label: 'spawn', query: 'view=spawn' },
            { label: 'above-centre', query: `x=${above.x}&y=${above.y}&z=${above.z}&yaw=${above.yaw}&pitch=${above.pitch}` },
          ];
          for (const p of poses) {
            const { state, views } = await open(mini!, `mode=views&world=mini&executor=wgpu&api=${api}&${p.query}`, produced);
            expect([p.label, state.world!.detail]).toEqual([p.label, '']);
            expect(state.world).toMatchObject({ mode: 'views', status: 'pass' });
            expect(views!.coverage).toEqual([]);
            expect(views!.lifecycle).toEqual([]);
            expect(views!.reconcile.equal).toBe(true);
            // The CPU reference in Node at exactly the pose the page used, on a fresh runtime, the page's target.
            const rig = await referenceRig(w, LEVELS_V1, state.world!.target!);
            try {
              const shot = await rig.shoot(`mini-${p.label}`, views!.pose);
              const c = compareCapture(shot.capture, views!, { near: views!.pose.near, far: views!.pose.far }, THRESHOLDS, new Set(terrainEntitiesOf(shot.trace)));
              print(`${api} mini ${p.label} (reconcile ${JSON.stringify(views!.reconcile)})`, c);
              expect(c.why).toEqual([]);
              expect(c.pass).toBe(true);
            } finally {
              await rig.close();
            }
          }
        })]);
      }, 2 * PAGE_MS + SLACK_MS);

      it(title(api, 'd. mode=late on the mini world passes'), async ({ skip }) => {
        needs(skip);
        conclude(api, [await attempt(api, 'd. late', 'auto', async (produced) => {
          const { state } = await open(mini!, `mode=late&world=mini&executor=wgpu&api=${api}&radii=0,0,0`, produced);
          const r = state.world!;
          expect(r.detail).toBe('');
          expect(r).toMatchObject({ mode: 'late', status: 'pass' });
          expect(r.late!.problems).toEqual([]);
        })]);
      }, PAGE_MS + SLACK_MS);

      it(title(api, 'e. mode=views on the trial world settles cleanly at three views; the comparison is recorded'), async ({ skip }) => {
        needs(skip, true);
        conclude(api, [await attempt(api, 'e. trial views', 'auto', async (produced) => {
          const dir = worldDirFromEnv();
          const index = JSON.parse(readFileSync(join(dir, '.refs', 'levels-v1', 'index.json'), 'utf8')) as ReferenceIndex;
          for (const id of TRIAL_VIEWS) {
            const entry = index.entries.find((e) => e.id === id)!;
            const q = entry.pose;
            const colour = DUMP ? '&colour=1' : '';
            const { state, views } = await open(trial!, `mode=views&world=trial&executor=wgpu&api=${api}&x=${q.x}&y=${q.y}&z=${q.z}&yaw=${q.yaw}&pitch=${q.pitch}${colour}`, produced);
            expect([id, state.world!.detail]).toEqual([id, '']);
            expect(state.world).toMatchObject({ mode: 'views', status: 'pass' });
            expect(views!.coverage).toEqual([]);
            expect(views!.lifecycle).toEqual([]);
            expect(views!.reconcile.equal).toBe(true);
            const ref = readReference(new Uint8Array(readFileSync(join(dir, '.refs', 'levels-v1', entry.file))), index.size);
            const c = compareCapture(ref, views!, { near: q.near, far: q.far }, THRESHOLDS, new Set(entry.terrainEntities));
            print(`${api} trial ${id} (page pose ${JSON.stringify(views!.pose)}, reconcile ${JSON.stringify(views!.reconcile)})`, c);
            if (DUMP) {
              mkdirSync(DUMP, { recursive: true });
              writeFileSync(join(DUMP, `${api}-${id}.bin`), encodeReference(views!));
              writeFileSync(join(DUMP, `${api}-${id}.json`), JSON.stringify({ pose: views!.pose, comparison: c, reconcile: views!.reconcile }, null, 1));
              if (views!.color) writeFileSync(join(DUMP, `${api}-${id}.rgba`), views!.color);
            }
            if (id === 'cliff-top-oblique') process.stdout.write(`wgpu ${api} trial stats after the settle: ${JSON.stringify(await kernelStats(api, views!.pose))}\n`);
          }
        })]);
      }, 4 * PAGE_MS + SLACK_MS);
    });
  }
});
