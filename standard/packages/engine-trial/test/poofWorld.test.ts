/**
 * Poof's own renderer at boundary version 2 on WebGL2 and WebGPU, in installed Chrome on the machine's GPU (a visible
 * window), through the world harness. It needs a real GPU, so it runs only with `POF_TRIAL_GPU=1`; the trial-world case
 * also needs the cooked 1 km world and runs only with `POF_TRIAL_WORLD=1` as well. Otherwise each case is skipped with
 * its reason. For each API:
 *
 *  a. `mode=conformance`: the twenty-three steps of boundary versions 1 and 2 pass, none of them not run, and the texture
 *     steps compared real texels; of the nineteen version 3 steps the two look refusals pass and the other seventeen are
 *     not run (`boundary-v2-drawing`) until the lit drawing lands.
 *  b. The phase 1a probe still passes (`runMatrix`).
 *  c. `mode=views` on the mini world at the spawn and at a look down from 60 m above its centre: the ids and depth pass
 *     `compareCapture` with the starting thresholds against the CPU reference run in Node at the same pose (the pose the
 *     page echoes, so the lens is the same), with the Node run's terrain ids; no coverage or lifecycle problem, and the
 *     runtime's ledger reconciles with the executor's bytes.
 *  d. `mode=late&radii=0,0,0` on the mini world passes.
 *  e. `mode=views` on the trial world at `spawn-eye`, `cliff-top-oblique` and `town-centre-eye`: the run settles with no
 *     coverage or lifecycle problem and reconciles; its comparison with the committed reference is printed, not
 *     asserted (a later task calibrates the thresholds). With `POF_TRIAL_DUMP=<dir>` each capture is also written there
 *     in the reference `.bin` layout, for a look at where it differs.
 *  f. `mode=route&limit=5&passes=2` on the trial world passes: every pose of both passes matches its reference in the
 *     frame, pass 2's content high-water mark is within 2 % of pass 1's, and the release leaves nothing.
 *  g. `mode=timed&seconds=5` completes on the trial world, and `mode=present` at `cliff-top-oblique` answers.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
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
import { expectAllChecks, expectedNotRun } from './checks.ts';

const GPU = process.env.POF_TRIAL_GPU === '1';
const WORLD = process.env.POF_TRIAL_WORLD === '1';
const DUMP = process.env.POF_TRIAL_DUMP;
const NEEDS_GPU = 'needs a real GPU and a visible Chrome window: set POF_TRIAL_GPU=1 to run it';
const NEEDS_WORLD = 'needs the cooked 1 km world as well: set POF_TRIAL_WORLD=1 (and POF_TRIAL_GPU=1) to run it';
const MINI = fileURLToPath(new URL('../../engine-world/test/fixtures/mini-world/', import.meta.url));
const PHASE2 = fileURLToPath(new URL('../../../trials/phase2/', import.meta.url));
const THRESHOLDS = JSON.parse(readFileSync(join(PHASE2, 'thresholds.json'), 'utf8')) as Thresholds;
const TRIAL_VIEWS = ['spawn-eye', 'cliff-top-oblique', 'town-centre-eye'] as const;
const APIS = ['webgl2', 'webgpu'] as const;
const RESULT_MS = 300_000;
const TEXTURE_STEPS = ['textured', 'roles', 'replace-texture', 'shared-texture-wraps', 'failed-replace'];

interface Views { pose: CameraPose; width: number; height: number; entityIds: Uint32Array; depth: Float32Array; coverage: unknown[]; lifecycle: string[]; reconcile: { ledger: number; executor: number; equal: boolean } }

describe('engine-exec-poof at boundary version 2 (installed Chrome, real GPU)', () => {
  let browser: Browser | undefined;
  let mini: TrialServer | undefined;
  let trial: TrialServer | undefined;

  beforeAll(async () => {
    if (!GPU) return;
    mini = await startTrialServer({ worldDir: MINI });
    if (WORLD) trial = await startTrialServer({ worldDir: worldDirFromEnv() });
    browser = await launchBrowser('chrome-gpu', true);
  }, 120_000);

  afterAll(async () => {
    await browser?.close();
    await mini?.close();
    await trial?.close();
  }, 60_000);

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
          reconcile: v.stats.reconcile,
        };
      });
      const views = raw && {
        ...raw, entityIds: Uint32Array.from(raw.ids), depth: Float32Array.from(raw.depth),
      };
      return views ? { state, views } : { state };
    } finally {
      await page.close();
    }
  }

  const record = (label: string, c: Comparison): void => {
    process.stdout.write(`poof ${label}: ${JSON.stringify(c)}\n`);
  };

  for (const api of APIS) {
    describe(api, () => {
      it(`a. ${api}: mode=conformance passes the twenty-three steps of versions 1 and 2 with real texels and the two look refusals, in the first target and in rgba8; the other version 3 steps are not run`, async ({ skip }) => {
        if (!GPU) skip(NEEDS_GPU);
        for (const target of ['auto', 'rgba8']) {
          const { state } = await open(mini!, `mode=conformance&world=mini&executor=poof&api=${api}&target=${target}`);
          const r = state.world!;
          process.stdout.write(`poof ${api} conformance: target ${r.target}, info ${JSON.stringify(r.info)}\n`);
          process.stdout.write(`poof ${api} refusal-order: ${r.conformance!.find((x) => x.name === 'refusal-order')!.detail}\n`);
          expect([target, r.detail]).toEqual([target, '']);
          expect(r).toMatchObject({ mode: 'conformance', status: 'pass', decode: 'worker' });
          if (target === 'rgba8') expect(r.target).toBe('rgba8');
          expect(r.info!.features).not.toContain('boundary-v1-drawing');
          expect(r.conformance!.map((s) => s.name)).toEqual([...CONFORMANCE_STEPS]);
          expect(r.conformance!.filter((s) => !s.ok)).toEqual([]);
          // The twenty-three steps of boundary versions 1 and 2 all ran.
          expect(r.conformance!.slice(0, 23).filter((s) => s.notRun)).toEqual([]);
          // Boundary version 3: this executor still draws as version 2 until its lit drawing lands (the phase 3 plan's Task 10), so it runs the two
          // look refusals and records the other seventeen steps as not run, each with that reason.
          expect(r.info!.features).toContain('boundary-v2-drawing');
          expect(r.conformance!.filter((s) => s.notRun).map((s) => [s.name, s.detail])).toEqual(expectedNotRun(r.info!.features, r.info!.executor));
          expect(r.conformance!.filter((s) => s.notRun)).toHaveLength(17);
          process.stdout.write(`poof ${api} conformance (${target}): ${r.conformance!.filter((s) => s.ok && !s.notRun).length} passed, ${r.conformance!.filter((s) => s.notRun).length} not run (${[...new Set(r.conformance!.filter((s) => s.notRun).map((s) => s.detail))].join('; ')}), ${r.conformance!.filter((s) => !s.ok).length} failed\n`);
          // Real texels: no texture step says its colours were not checked.
          for (const name of TEXTURE_STEPS) expect([name, r.conformance!.find((s) => s.name === name)!.detail]).toEqual([name, '']);
        }
      }, RESULT_MS);

      it(`b. ${api}: the phase 1a probe still passes`, async ({ skip }) => {
        if (!GPU) skip(NEEDS_GPU);
        const r = await runMatrix({ browsers: ['chrome-gpu'], apis: [api], executors: ['poof'], headed: true });
        expect(r.cells).toHaveLength(1);
        expect(r.cells[0]).toMatchObject({ api, executor: 'poof', status: 'pass', failures: [] });
        expect(r.cells[0].stats).toMatchObject({ instances: 103, triangles: 206, skippedInstances: 0, appliedRevision: 2, appliedResourceSeq: 1 });
        expect(r.cells[0].stats!.resourceBytes).toMatchObject({ meshGpu: 96 + 12, textureGpu: 0 });
        expectAllChecks(r.cells[0]);
      }, RESULT_MS);

      it(`c. ${api}: mode=views on the mini world matches the Node CPU reference at the spawn and from above the centre`, async ({ skip }) => {
        if (!GPU) skip(NEEDS_GPU);
        const w = await openReferenceWorld(MINI);
        const above = await withGround(w, (ground) => ({ x: 32, y: ground(32, 32) + 60, z: 32, yaw: 0, pitch: -Math.PI / 2 + 0.01 }));
        const poses = [
          { label: 'spawn', query: 'view=spawn' },
          { label: 'above-centre', query: `x=${above.x}&y=${above.y}&z=${above.z}&yaw=${above.yaw}&pitch=${above.pitch}` },
        ];
        for (const p of poses) {
          const { state, views } = await open(mini!, `mode=views&world=mini&executor=poof&api=${api}&${p.query}`);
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
            record(`${api} mini ${p.label}`, c);
            expect(c.why).toEqual([]);
            expect(c.pass).toBe(true);
          } finally {
            await rig.close();
          }
        }
      }, RESULT_MS);

      it(`d. ${api}: mode=late on the mini world passes`, async ({ skip }) => {
        if (!GPU) skip(NEEDS_GPU);
        const { state } = await open(mini!, `mode=late&world=mini&executor=poof&api=${api}&radii=0,0,0`);
        const r = state.world!;
        expect(r.detail).toBe('');
        expect(r).toMatchObject({ mode: 'late', status: 'pass' });
        expect(r.late!.problems).toEqual([]);
      }, RESULT_MS);

      it(`e. ${api}: mode=views on the trial world settles cleanly at three views; the comparison is recorded`, async ({ skip }) => {
        if (!GPU) skip(NEEDS_GPU);
        if (!WORLD) skip(NEEDS_WORLD);
        const dir = worldDirFromEnv();
        const index = JSON.parse(readFileSync(join(dir, '.refs', 'levels-v1', 'index.json'), 'utf8')) as ReferenceIndex;
        for (const id of TRIAL_VIEWS) {
          const entry = index.entries.find((e) => e.id === id)!;
          const q = entry.pose;
          const { state, views } = await open(trial!, `mode=views&world=trial&executor=poof&api=${api}&x=${q.x}&y=${q.y}&z=${q.z}&yaw=${q.yaw}&pitch=${q.pitch}`);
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
          }
        }
      }, RESULT_MS * 3);

      it(`f. ${api}: mode=route with limit=5 and passes=2 on the trial world passes and releases to zero`, async ({ skip }) => {
        if (!GPU) skip(NEEDS_GPU);
        if (!WORLD) skip(NEEDS_WORLD);
        const { state } = await open(trial!, `mode=route&world=trial&executor=poof&api=${api}&limit=5&passes=2`);
        const r = state.world!;
        const route = r.route!;
        process.stdout.write(`poof ${api} route: ${JSON.stringify(route.passes.map((p) => ({ pass: p.pass, passed: p.passed, ledgerPeakTotal: p.ledgerPeakTotal, contentHighWater: p.contentHighWater, boundaries: p.boundaries })))}\n`);
        expect(r.detail).toBe('');
        expect(r).toMatchObject({ mode: 'route', status: 'pass' });
        expect(route.passes.map((p) => [p.passed, p.failed])).toEqual([[5, 0], [5, 0]]);
        expect(route.highWaterRatio).toBeLessThanOrEqual(1.02);
        // Five poses are not the whole route: the 2 % rule holds, but the run is no exit-check pass.
        expect(route.exitCheck).toEqual({ complete: false, twoPasses: true, highWaterWithin2Pct: true, reconciled: true, refusedAtCeiling: 0, pass: false });
        expect(route.release).toMatchObject({ liveReservations: 0, ledgerTotal: 0, meshGpu: 0, textureGpu: 0, zero: true });
      }, RESULT_MS);

      it(`g. ${api}: mode=timed for five seconds completes and mode=present answers on the trial world`, async ({ skip }) => {
        if (!GPU) skip(NEEDS_GPU);
        if (!WORLD) skip(NEEDS_WORLD);
        const t = (await open(trial!, `mode=timed&world=trial&executor=poof&api=${api}&seconds=5`)).state.world!;
        const { notes: _notes, parentCells, ...shown } = t.timed!;
        process.stdout.write(`poof ${api} timed: ${JSON.stringify({ ...shown, parentCells: { episodes: parentCells.episodes, cellFrames: parentCells.cellFrames } })}\n`);
        expect([t.status, t.detail]).toEqual(['pass', '']);
        expect(t.timed!.frames).toBeGreaterThan(1);
        expect(t.timed!.undrawnFrames).toBe(0);
        const p = (await open(trial!, `mode=present&world=trial&executor=poof&api=${api}&view=cliff-top-oblique&width=640&height=360`)).state.world!;
        expect([p.status, p.detail]).toEqual(['pass', '']);
        expect(p.present).toMatchObject({ view: 'cliff-top-oblique', width: 640, height: 360, drawn: true });
      }, RESULT_MS);
    });
  }
});
