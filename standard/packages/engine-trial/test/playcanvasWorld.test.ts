/**
 * PlayCanvas behind the render boundary at version 2 on WebGL2 and WebGPU, in installed Chrome on the machine's GPU (a
 * visible window), through the world harness. It needs a real GPU, so it runs only with `POF_TRIAL_GPU=1`; the
 * trial-world case also needs the cooked 1 km world and runs only with `POF_TRIAL_WORLD=1` as well. Otherwise each case
 * is skipped with its reason. For each API:
 *
 *  a. `mode=conformance`: the twenty-three steps of boundary versions 1 and 2 pass, none of them not run, and the texture
 *     steps compared real texels; of the twenty version 3 steps the two look refusals pass and the other eighteen are
 *     not run (`boundary-v2-drawing`) until the lit drawing lands.
 *  b. The phase 1a probe still passes (`runMatrix`).
 *  c. `mode=views` on the mini world at the spawn and at a look down from 60 m above its centre: the ids and depth pass
 *     `compareCapture` with the starting thresholds against the CPU reference run in Node at the same pose, with the
 *     Node run's terrain ids; no coverage or lifecycle problem, and the runtime's ledger reconciles with the executor's
 *     bytes.
 *  d. `mode=late&radii=0,0,0` on the mini world passes.
 *  e. `mode=views` on the trial world at `spawn-eye`, `cliff-top-oblique` and `town-centre-eye`: the run settles with no
 *     coverage or lifecycle problem and reconciles; its comparison with the committed reference is printed, not
 *     asserted (a later task calibrates the thresholds). With `POF_TRIAL_DUMP=<dir>` each capture is also written there
 *     in the reference `.bin` layout, and its colour as raw RGBA (`.rgba`, 320 x 180).
 *  f. The `release-sources` configuration (`executorConfig=release-sources`): after the mini world settles PlayCanvas
 *     holds no texture source (`textureCpu` 0), the views still match the reference and the ledger reconciles under the
 *     retention the harness derives from the feature string; in the stock configuration `textureCpu` equals `textureGpu`.
 *  g. Wrap variants (ruling R29): a texture named under both wraps gets a second copy, counted in `textureGpu` and
 *     `textureVariantGpu` and dropped when no held material needs it; with `release-sources` a conflict in the
 *     texture's own batch is served and a later one answers failed naming the texture.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Browser, Page } from '@playwright/test';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { ResourceBytes } from '@pof-std/engine-render3d';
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
const RELEASE = 'executorConfig=release-sources';

interface Views {
  pose: CameraPose; width: number; height: number; entityIds: Uint32Array; depth: Float32Array; color?: Uint8Array; coverage: unknown[]; lifecycle: string[];
  reconcile: { ledger: number; executor: number; equal: boolean };
}

/** What the services-mode run reads from the executor itself after the mini world settles. */
interface Held { features: string[]; resourceBytes: ResourceBytes; reconcile: { ledger: number; executor: number; equal: boolean }; settled: boolean }

/** Runs in the world frame (mode=services): opens the world with the frame's own query, settles at `pose`, reads the executor. */
const HELD_IN_FRAME = `async ({ api, pose }) => {
  const w = await import('/world.ts');
  const o = await w.openWorld(new URLSearchParams('executor=playcanvas&api=' + api));
  try {
    o.runtime.setCamera(pose);
    await o.runtime.settle();
    const frame = o.runtime.frame({ width: 320, height: 180 }, { cull: true });
    await o.executor.capture(frame);
    return { features: o.info.features, resourceBytes: o.executor.stats().resourceBytes, reconcile: o.runtime.stats().reconcile, settled: o.runtime.trace().settled };
  } finally {
    await o.close();
  }
}`;

const PACKAGES = fileURLToPath(new URL('../../', import.meta.url)).replace(/\\/g, '/');

/** Runs in a page of the trial server: drives the executor directly through the variant cases (plain JavaScript). */
const VARIANTS_IN_PAGE = `async ({ api, base, releaseSources }) => {
  const pc = await import('/@fs/' + base + 'engine-exec-playcanvas/src/index.ts');
  const r3 = await import('/@fs/' + base + 'engine-render3d/src/index.ts');
  const tex = (id) => ({ op: 'createTexture', id, target: 'rgba8', srgb: false, width: 4, height: 4, levels: [new Uint8Array(64), new Uint8Array(16), new Uint8Array(4)] });
  const mat = (id, texture, wrap) => ({ ...r3.flatMaterial(id, [255, 255, 255, 255]), textures: [texture, 0, 0, 0, 0], wrap });
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  document.body.appendChild(canvas);
  const ex = pc.createPlayCanvasExecutor({ releaseSources });
  const init = await ex.init({ canvas, api, width: 64, height: 64 });
  if (!init.ok) return { init };
  const pick = () => { const b = ex.stats().resourceBytes; return { textureGpu: b.textureGpu, textureCpu: b.textureCpu, textureVariantGpu: b.textureVariantGpu }; };
  const out = { features: init.info.features, steps: [] };
  const step = async (name, commands) => {
    const r = await ex.applyResources({ seq: ex.stats().appliedResourceSeq + 1, commands });
    out.steps.push({ name, result: r.ok ? 'ok' : r.reason + ': ' + r.detail, bytes: pick() });
  };
  await step('one wrap', [tex(1), mat(1, 1, 'repeat')]);
  await step('a later batch names it under the other wrap', [mat(2, 1, 'clamp')]);
  await step('the clamp material released', [{ op: 'release', kind: 'material', id: 2 }]);
  await step("both wraps in the texture's own batch", [tex(2), mat(3, 2, 'repeat'), mat(4, 2, 'clamp')]);
  await step('the texture released', [{ op: 'release', kind: 'texture', id: 2 }]);
  ex.destroy();
  return out;
}`;

describe('engine-exec-playcanvas at boundary version 2 (installed Chrome, real GPU)', () => {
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

  async function variants(api: string, releaseSources: boolean): Promise<{ features: string[]; steps: { name: string; result: string; bytes: Record<string, number> }[] }> {
    const page: Page = await browser!.newPage({ viewport: { width: 400, height: 260 } });
    try {
      await page.goto(`${mini!.url}host.html`);
      // A string, not a function: vitest would rewrite a function's import() into its own loader.
      return (await page.evaluate(`(${VARIANTS_IN_PAGE})(${JSON.stringify({ api, base: PACKAGES, releaseSources })})`)) as never;
    } finally {
      await page.close();
    }
  }

  /** Settles the mini world at `pose` in a services-mode frame and reads the executor's own counts. */
  async function held(api: string, extra: string, pose: CameraPose): Promise<Held> {
    const page: Page = await browser!.newPage({ viewport: { width: 400, height: 260 } });
    try {
      await page.goto(`${mini!.url}host.html?mode=services&world=mini${extra}`);
      await page.waitForFunction(() => window.__trial?.world !== undefined, null, { timeout: RESULT_MS });
      const frame = page.frames().find((f) => f.url().includes('/world.html'));
      if (!frame) throw new Error('no world frame');
      // A string, not a function: vitest would rewrite a function's import() into its own loader.
      return (await frame.evaluate(`(${HELD_IN_FRAME})(${JSON.stringify({ api, pose })})`)) as Held;
    } finally {
      await page.close();
    }
  }

  const record = (label: string, c: Comparison): void => {
    process.stdout.write(`playcanvas ${label}: ${JSON.stringify(c)}\n`);
  };

  /** Case c on the mini world for both poses, optionally with an executor configuration; answers the spawn pose the page used. */
  async function miniViews(api: string, extra: string): Promise<CameraPose> {
    const w = await openReferenceWorld(MINI);
    const above = await withGround(w, (ground) => ({ x: 32, y: ground(32, 32) + 60, z: 32, yaw: 0, pitch: -Math.PI / 2 + 0.01 }));
    const poses = [
      { label: 'spawn', query: 'view=spawn' },
      { label: 'above-centre', query: `x=${above.x}&y=${above.y}&z=${above.z}&yaw=${above.yaw}&pitch=${above.pitch}` },
    ];
    let spawn: CameraPose | undefined;
    for (const p of poses) {
      const { state, views } = await open(mini!, `mode=views&world=mini&executor=playcanvas&api=${api}&${p.query}${extra}`);
      expect([p.label, state.world!.detail]).toEqual([p.label, '']);
      expect(state.world).toMatchObject({ mode: 'views', status: 'pass' });
      expect(views!.coverage).toEqual([]);
      expect(views!.lifecycle).toEqual([]);
      expect(views!.reconcile.equal).toBe(true);
      if (p.label === 'spawn') spawn = views!.pose;
      const rig = await referenceRig(w, LEVELS_V1, state.world!.target!);
      try {
        const shot = await rig.shoot(`mini-${p.label}`, views!.pose);
        const c = compareCapture(shot.capture, views!, { near: views!.pose.near, far: views!.pose.far }, THRESHOLDS, new Set(terrainEntitiesOf(shot.trace)));
        record(`${api} mini ${p.label}${extra === '' ? '' : ` (${extra.slice(1)})`}`, c);
        expect(c.why).toEqual([]);
        expect(c.pass).toBe(true);
      } finally {
        await rig.close();
      }
    }
    return spawn!;
  }

  for (const api of APIS) {
    describe(api, () => {
      it(`a. ${api}: mode=conformance passes the twenty-three steps of versions 1 and 2 with real texels and the two look refusals, in the first target and in rgba8; the other version 3 steps are not run`, async ({ skip }) => {
        if (!GPU) skip(NEEDS_GPU);
        for (const target of ['auto', 'rgba8']) {
          const { state } = await open(mini!, `mode=conformance&world=mini&executor=playcanvas&api=${api}&target=${target}`);
          const r = state.world!;
          process.stdout.write(`playcanvas ${api} conformance: target ${r.target}, info ${JSON.stringify(r.info)}\n`);
          process.stdout.write(`playcanvas ${api} refusal-order: ${r.conformance?.find((x) => x.name === 'refusal-order')?.detail}\n`);
          expect(r.info!.features).not.toContain('boundary-v1-drawing');
          expect([target, r.detail]).toEqual([target, '']);
          expect(r).toMatchObject({ mode: 'conformance', status: 'pass', decode: 'worker' });
          if (target === 'rgba8') expect(r.target).toBe('rgba8');
          expect(r.conformance!.map((s) => s.name)).toEqual([...CONFORMANCE_STEPS]);
          expect(r.conformance!.filter((s) => !s.ok)).toEqual([]);
          // The twenty-three steps of boundary versions 1 and 2 all ran.
          expect(r.conformance!.slice(0, 23).filter((s) => s.notRun)).toEqual([]);
          // Boundary version 3: this executor still draws as version 2 until its lit drawing lands (the phase 3 plan's Task 13), so it runs the two
          // look refusals and records the other eighteen steps as not run, each with that reason.
          expect(r.info!.features).toContain('boundary-v2-drawing');
          expect(r.conformance!.filter((s) => s.notRun).map((s) => [s.name, s.detail])).toEqual(expectedNotRun(r.info!.features, r.info!.executor));
          // The eighteen, and the six skinning drawing steps (it reports no skinning; it runs skin-unsupported).
          expect(r.conformance!.filter((s) => s.notRun)).toHaveLength(18 + 6);
          process.stdout.write(`playcanvas ${api} conformance (${target}): ${r.conformance!.filter((s) => s.ok && !s.notRun).length} passed, ${r.conformance!.filter((s) => s.notRun).length} not run (${[...new Set(r.conformance!.filter((s) => s.notRun).map((s) => s.detail))].join('; ')}), ${r.conformance!.filter((s) => !s.ok).length} failed\n`);
          // Real texels: no texture step says its colours were not checked.
          for (const name of TEXTURE_STEPS) expect([name, r.conformance!.find((s) => s.name === name)!.detail]).toEqual([name, '']);
        }
      }, RESULT_MS);

      it(`b. ${api}: the phase 1a probe still passes`, async ({ skip }) => {
        if (!GPU) skip(NEEDS_GPU);
        const r = await runMatrix({ browsers: ['chrome-gpu'], apis: [api], executors: ['playcanvas'], headed: true });
        expect(r.cells).toHaveLength(1);
        expect(r.cells[0]).toMatchObject({ api, executor: 'playcanvas', status: 'pass', failures: [] });
        expect(r.cells[0].stats).toMatchObject({ instances: 103, triangles: 206, skippedInstances: 0, appliedRevision: 2, appliedResourceSeq: 1 });
        // The probe quad as it arrived (4 pms1 vertices of 24 bytes, 6 u16 indices), and PlayCanvas's CPU copy of both buffers.
        expect(r.cells[0].stats!.resourceBytes).toMatchObject({ meshGpu: 96 + 12, meshCpu: 96 + 12, textureGpu: 0, textureCpu: 0 });
        expectAllChecks(r.cells[0]);
      }, RESULT_MS);

      it(`c. ${api}: mode=views on the mini world matches the Node CPU reference at the spawn and from above the centre`, async ({ skip }) => {
        if (!GPU) skip(NEEDS_GPU);
        await miniViews(api, '');
      }, RESULT_MS);

      it(`d. ${api}: mode=late on the mini world passes`, async ({ skip }) => {
        if (!GPU) skip(NEEDS_GPU);
        const { state } = await open(mini!, `mode=late&world=mini&executor=playcanvas&api=${api}&radii=0,0,0`);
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
          const colour = DUMP ? '&colour=1' : '';
          const { state, views } = await open(trial!, `mode=views&world=trial&executor=playcanvas&api=${api}&x=${q.x}&y=${q.y}&z=${q.z}&yaw=${q.yaw}&pitch=${q.pitch}${colour}`);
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
        }
      }, RESULT_MS * 3);

      it(`f. ${api}: with ${RELEASE} PlayCanvas holds no texture source, the views still pass and the ledger reconciles; stock holds them all`, async ({ skip }) => {
        if (!GPU) skip(NEEDS_GPU);
        const spawn = await miniViews(api, `&${RELEASE}`);
        const released = await held(api, `&${RELEASE}`, spawn);
        process.stdout.write(`playcanvas ${api} release-sources held: ${JSON.stringify(released)}\n`);
        expect(released.settled).toBe(true);
        expect(released.features).toContain('release-sources');
        expect(released.resourceBytes.textureGpu).toBeGreaterThan(0);
        expect(released.resourceBytes.textureCpu).toBe(0);
        expect(released.resourceBytes.meshCpu).toBe(released.resourceBytes.meshGpu); // vertex and index copies are not released
        expect(released.reconcile.equal).toBe(true);
        const stock = await held(api, '', spawn);
        process.stdout.write(`playcanvas ${api} stock held: ${JSON.stringify(stock)}\n`);
        expect(stock.features).not.toContain('release-sources');
        expect(stock.resourceBytes.textureGpu).toBeGreaterThan(0);
        expect(stock.resourceBytes.textureCpu).toBe(stock.resourceBytes.textureGpu);
        expect(stock.resourceBytes.meshCpu).toBe(stock.resourceBytes.meshGpu);
        expect(stock.reconcile.equal).toBe(true);
      }, RESULT_MS);

      it(`g. ${api}: a texture named under both wraps gets a counted wrap variant; release-sources serves it only in the texture's own batch`, async ({ skip }) => {
        if (!GPU) skip(NEEDS_GPU);
        const T = 64 + 16 + 4; // one 4 x 4 rgba8 texture of three levels
        const stock = await variants(api, false);
        process.stdout.write(`playcanvas ${api} variants stock: ${JSON.stringify(stock)}\n`);
        expect(stock.features).toContain('wrap-per-texture');
        expect(stock.steps).toEqual([
          { name: 'one wrap', result: 'ok', bytes: { textureGpu: T, textureCpu: T, textureVariantGpu: 0 } },
          { name: 'a later batch names it under the other wrap', result: 'ok', bytes: { textureGpu: 2 * T, textureCpu: 2 * T, textureVariantGpu: T } },
          { name: 'the clamp material released', result: 'ok', bytes: { textureGpu: T, textureCpu: T, textureVariantGpu: 0 } },
          { name: 'both wraps in the texture\'s own batch', result: 'ok', bytes: { textureGpu: 3 * T, textureCpu: 3 * T, textureVariantGpu: T } },
          { name: 'the texture released', result: 'ok', bytes: { textureGpu: T, textureCpu: T, textureVariantGpu: 0 } },
        ]);
        const released = await variants(api, true);
        process.stdout.write(`playcanvas ${api} variants release-sources: ${JSON.stringify(released)}\n`);
        expect(released.features).toEqual(expect.arrayContaining(['wrap-per-texture', 'release-sources']));
        expect(released.steps).toEqual([
          { name: 'one wrap', result: 'ok', bytes: { textureGpu: T, textureCpu: 0, textureVariantGpu: 0 } },
          {
            name: 'a later batch names it under the other wrap',
            result: 'failed: texture 1: release-sources: cannot make a wrap variant of a texture whose source was released',
            bytes: { textureGpu: T, textureCpu: 0, textureVariantGpu: 0 },
          },
          // Refused, so seq 2 is sent again by the next step: the release of a material never created is unknown-id.
          { name: 'the clamp material released', result: 'unknown-id: release of material 2, which is not held', bytes: { textureGpu: T, textureCpu: 0, textureVariantGpu: 0 } },
          { name: 'both wraps in the texture\'s own batch', result: 'ok', bytes: { textureGpu: 3 * T, textureCpu: 0, textureVariantGpu: T } },
          { name: 'the texture released', result: 'ok', bytes: { textureGpu: T, textureCpu: 0, textureVariantGpu: 0 } },
        ]);
      }, RESULT_MS);
    });
  }
});
