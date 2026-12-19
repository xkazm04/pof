/**
 * The Rust/wgpu kernel (executor 3) at boundary version 2 on WebGPU and WebGL2, in installed Chrome on the machine's GPU
 * (a visible window), through the world harness. It needs a real GPU and a built kernel (`npm run trial:kernel`), so it
 * runs only with `POF_TRIAL_GPU=1` and `pkg/` present; the trial-world case also needs the cooked 1 km world and runs only
 * with `POF_TRIAL_WORLD=1` as well. Otherwise each case is skipped with its reason.
 *
 * The spec's rule for the kernel: it must pass on WebGPU; on WebGL2 (wgpu's GLES backend through naga) it is attempted,
 * and a case that fails there is a recorded finding, not a failure of the test (ruling R7). So the WebGPU cases assert;
 * the WebGL2 cases run the same body, write `wgpu webgl2 <case>: pass` or `fail: <error>` to the output, and assert only
 * that the case produced a result. For each API:
 *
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
const DUMP = process.env.POF_TRIAL_DUMP;
const PKG = fileURLToPath(new URL('../../../kernels/poof-kernel/pkg/', import.meta.url));
const BUILT = existsSync(`${PKG}poof_kernel.js`) && existsSync(`${PKG}poof_kernel_bg.wasm`);
const NOT_BUILT = 'the kernel is not built (standard/kernels/poof-kernel/pkg/ is missing): run npm run trial:kernel';
const NEEDS_GPU = 'needs a real GPU and a visible Chrome window: set POF_TRIAL_GPU=1 to run it';
const NEEDS_WORLD = 'needs the cooked 1 km world as well: set POF_TRIAL_WORLD=1 (and POF_TRIAL_GPU=1) to run it';
const MINI = fileURLToPath(new URL('../../engine-world/test/fixtures/mini-world/', import.meta.url));
const PHASE2 = fileURLToPath(new URL('../../../trials/phase2/', import.meta.url));
const THRESHOLDS = JSON.parse(readFileSync(join(PHASE2, 'thresholds.json'), 'utf8')) as Thresholds;
const TRIAL_VIEWS = ['spawn-eye', 'cliff-top-oblique', 'town-centre-eye'] as const;
const APIS = ['webgpu', 'webgl2'] as const;
const RESULT_MS = 300_000;
const TEXTURE_STEPS = ['textured', 'roles', 'replace-texture', 'shared-texture-wraps', 'failed-replace'];

interface Views {
  pose: CameraPose; width: number; height: number; entityIds: Uint32Array; depth: Float32Array; color?: Uint8Array; coverage: unknown[]; lifecycle: string[];
  reconcile: { ledger: number; executor: number; equal: boolean };
}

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

/**
 * Runs `body` for `api`: on WebGPU as an ordinary assertion; on WebGL2 as an attempt whose outcome is written to the
 * output (ruling R7). Answers the outcome.
 */
async function attempt(api: (typeof APIS)[number], label: string, body: () => Promise<void>): Promise<string> {
  if (api === 'webgpu') {
    await body();
    return 'pass';
  }
  let outcome: string;
  try {
    await body();
    outcome = 'pass';
  } catch (e) {
    outcome = `fail: ${e instanceof Error ? e.message : String(e)}`.slice(0, 4000);
  }
  process.stdout.write(`wgpu webgl2 ${label}: ${outcome}\n`);
  expect(outcome).toMatch(/^(pass|fail: )/);
  return outcome;
}

describe('engine-exec-wgpu: the kernel at boundary version 2 (installed Chrome, real GPU)', () => {
  let browser: Browser | undefined;
  let mini: TrialServer | undefined;
  let trial: TrialServer | undefined;

  beforeAll(async () => {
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
  };

  /** Opens the host page on `query` and waits for the world frame's one result; the views' buffers are copied out. */
  async function open(server: TrialServer, query: string): Promise<{ state: TrialHostState; views?: Views }> {
    const page: Page = await browser!.newPage({ viewport: { width: 400, height: 260 } });
    try {
      await page.goto(`${server.url}host.html?${query}`);
      await page.waitForFunction(() => window.__trial?.world !== undefined, null, { timeout: RESULT_MS });
      const state = await page.evaluate(() => {
        const t = window.__trial!;
        const { world, ...rest } = t;
        const { views: _views, ...result } = world!;
        return { ...rest, world: result } as TrialHostState;
      });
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
      await page.waitForFunction(() => window.__trial?.world !== undefined, null, { timeout: RESULT_MS });
      const frame = page.frames().find((f) => f.url().includes('/world.html'));
      if (!frame) throw new Error('no world frame');
      // A string, not a function: vitest would rewrite a function's import() into its own loader.
      return await frame.evaluate(`(${STATS_IN_FRAME})(${JSON.stringify({ api, pose })})`);
    } finally {
      await page.close();
    }
  }

  const record = (label: string, c: Comparison): void => {
    process.stdout.write(`wgpu ${label}: ${JSON.stringify(c)}\n`);
  };

  for (const api of APIS) {
    describe(api, () => {
      it(`a. ${api}: mode=conformance passes all twenty-three steps with real texels, in the first target and in rgba8`, async ({ skip }) => {
        needs(skip);
        await attempt(api, 'a. conformance', async () => {
          for (const target of ['auto', 'rgba8']) {
            const { state } = await open(mini!, `mode=conformance&world=mini&executor=wgpu&api=${api}&target=${target}`);
            const r = state.world!;
            process.stdout.write(`wgpu ${api} conformance: target ${r.target}, info ${JSON.stringify(r.info)}\n`);
            process.stdout.write(`wgpu ${api} steps (${target}): ${JSON.stringify(r.conformance?.map((s) => (s.ok && !s.notRun ? s.name : `${s.name} ${s.notRun ? 'NOT RUN' : 'FAIL'}: ${s.detail}`)))}\n`);
            expect(r.info?.features ?? []).not.toContain('boundary-v1-drawing');
            expect([target, r.detail]).toEqual([target, '']);
            expect(r).toMatchObject({ mode: 'conformance', status: 'pass', decode: 'worker' });
            if (target === 'rgba8') expect(r.target).toBe('rgba8');
            expect(r.conformance!.map((s) => s.name)).toEqual([...CONFORMANCE_STEPS]);
            expect(r.conformance!.filter((s) => !s.ok || s.notRun)).toEqual([]);
            // Real texels: no texture step says its colours were not checked.
            for (const name of TEXTURE_STEPS) expect([name, r.conformance!.find((s) => s.name === name)!.detail]).toEqual([name, '']);
          }
        });
      }, RESULT_MS);

      it(`b. ${api}: the phase 1a probe still passes`, async ({ skip }) => {
        needs(skip);
        await attempt(api, 'b. probe', async () => {
          const r = await runMatrix({ browsers: ['chrome-gpu'], apis: [api], executors: ['wgpu'], headed: true });
          expect(r.cells).toHaveLength(1);
          process.stdout.write(`wgpu ${api} probe cell: ${JSON.stringify({ ...r.cells[0], failures: r.cells[0].failures.slice(0, 5) })}\n`);
          expect(r.cells[0]).toMatchObject({ api, executor: 'wgpu', status: 'pass', failures: [] });
          expect(r.cells[0].stats).toMatchObject({ instances: 103, triangles: 206, skippedInstances: 0, appliedRevision: 2, appliedResourceSeq: 1 });
          expect(r.cells[0].stats!.resourceBytes).toMatchObject({ meshGpu: 96 + 12, meshCpu: 0, textureGpu: 0, textureCpu: 0 });
          expectAllChecks(r.cells[0]);
        });
      }, RESULT_MS);

      it(`c. ${api}: mode=views on the mini world matches the Node CPU reference at the spawn and from above the centre`, async ({ skip }) => {
        needs(skip);
        await attempt(api, 'c. mini views', async () => {
          const w = await openReferenceWorld(MINI);
          const above = await withGround(w, (ground) => ({ x: 32, y: ground(32, 32) + 60, z: 32, yaw: 0, pitch: -Math.PI / 2 + 0.01 }));
          const poses = [
            { label: 'spawn', query: 'view=spawn' },
            { label: 'above-centre', query: `x=${above.x}&y=${above.y}&z=${above.z}&yaw=${above.yaw}&pitch=${above.pitch}` },
          ];
          for (const p of poses) {
            const { state, views } = await open(mini!, `mode=views&world=mini&executor=wgpu&api=${api}&${p.query}`);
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
              record(`${api} mini ${p.label} (reconcile ${JSON.stringify(views!.reconcile)})`, c);
              expect(c.why.filter((x) => !x.startsWith('note:'))).toEqual([]);
              expect(c.pass).toBe(true);
            } finally {
              await rig.close();
            }
          }
        });
      }, RESULT_MS);

      it(`d. ${api}: mode=late on the mini world passes`, async ({ skip }) => {
        needs(skip);
        await attempt(api, 'd. late', async () => {
          const { state } = await open(mini!, `mode=late&world=mini&executor=wgpu&api=${api}&radii=0,0,0`);
          const r = state.world!;
          expect(r.detail).toBe('');
          expect(r).toMatchObject({ mode: 'late', status: 'pass' });
          expect(r.late!.problems).toEqual([]);
        });
      }, RESULT_MS);

      it(`e. ${api}: mode=views on the trial world settles cleanly at three views; the comparison is recorded`, async ({ skip }) => {
        needs(skip, true);
        await attempt(api, 'e. trial views', async () => {
          const dir = worldDirFromEnv();
          const index = JSON.parse(readFileSync(join(dir, '.refs', 'levels-v1', 'index.json'), 'utf8')) as ReferenceIndex;
          for (const id of TRIAL_VIEWS) {
            const entry = index.entries.find((e) => e.id === id)!;
            const q = entry.pose;
            const colour = DUMP ? '&colour=1' : '';
            const { state, views } = await open(trial!, `mode=views&world=trial&executor=wgpu&api=${api}&x=${q.x}&y=${q.y}&z=${q.z}&yaw=${q.yaw}&pitch=${q.pitch}${colour}`);
            expect([id, state.world!.detail]).toEqual([id, '']);
            expect(state.world).toMatchObject({ mode: 'views', status: 'pass' });
            expect(views!.coverage).toEqual([]);
            expect(views!.lifecycle).toEqual([]);
            expect(views!.reconcile.equal).toBe(true);
            const ref = readReference(new Uint8Array(readFileSync(join(dir, '.refs', 'levels-v1', entry.file))), index.size);
            const c = compareCapture(ref, views!, { near: q.near, far: q.far }, THRESHOLDS, new Set(entry.terrainEntities));
            record(`${api} trial ${id} (page pose ${JSON.stringify(views!.pose)}, reconcile ${JSON.stringify(views!.reconcile)})`, c);
            if (DUMP) {
              mkdirSync(DUMP, { recursive: true });
              writeFileSync(join(DUMP, `${api}-${id}.bin`), encodeReference(views!));
              writeFileSync(join(DUMP, `${api}-${id}.json`), JSON.stringify({ pose: views!.pose, comparison: c, reconcile: views!.reconcile }, null, 1));
              if (views!.color) writeFileSync(join(DUMP, `${api}-${id}.rgba`), views!.color);
            }
            if (id === 'cliff-top-oblique') process.stdout.write(`wgpu ${api} trial stats after the settle: ${JSON.stringify(await kernelStats(api, views!.pose))}\n`);
          }
        });
      }, RESULT_MS * 4);
    });
  }
});
