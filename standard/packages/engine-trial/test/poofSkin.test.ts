/**
 * Skinning in Poof's own renderer (character motion Task 10), on WebGL2 and WebGPU in installed Chrome on the machine's
 * GPU (a visible window), through the world harness. It needs a real GPU, so it runs only with `POF_TRIAL_GPU=1`;
 * otherwise each case is skipped with its reason. For each API:
 *
 *  a. `mode=conformance`: Poof states `capabilities.skinning` and all fifty steps pass, the six skinning drawing steps
 *     among them (`skin-shadow` too, which the CPU reference cannot run), with `skin-unsupported` recorded as not run.
 *  b. `mode=skin-compare` (`harness/skinCompare.ts`): every frame of those six steps against the CPU reference over the
 *     whole capture: entity ids identical, depth within the conformance tolerance, colour within the conformance (lit)
 *     tolerance wherever the reference shades. The raised arm of the bounds step, whose rest-pose sphere is wholly
 *     outside the frustum, is drawn exactly where the reference draws it; in the rest pose nothing is.
 *  c. Frames with no actors draw what they drew before Task 10: `mode=conformance&digests=1` answers a digest of every
 *     capture of the sequence, and the captures of the forty-three boundary steps, lit and unlit, must be byte for byte
 *     those of the committed baseline `standard/trials/character/baselines/<api>.json`, written by `poofLit.test.ts` case c
 *     with `POF_TRIAL_DIGESTS` at the commit it names, before skinning, on the adapter it names.
 *     `POF_TRIAL_SKIN_BASELINE=<dir>` points at another directory of such files. A GPU's bytes are its own, so on an
 *     adapter other than the recorded one the case is skipped, saying which.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Browser, Page } from '@playwright/test';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CONFORMANCE_STEPS, NOT_RUN_SKINNING, SKIN_STEPS } from '../harness/conformance.ts';
import type { TrialWorldResult } from '../harness/world.ts';
import { launchBrowser } from '../src/matrix.ts';
import { startTrialServer, type TrialServer } from '../src/server.ts';

const GPU = process.env.POF_TRIAL_GPU === '1';
const NEEDS_GPU = 'needs a real GPU and a visible Chrome window: set POF_TRIAL_GPU=1 to run it';
/** The digests of a build before skinning: the committed ones, or the directory the variable names. */
const BASELINE = process.env.POF_TRIAL_SKIN_BASELINE || fileURLToPath(new URL('../../../trials/character/baselines/', import.meta.url));
const MINI = fileURLToPath(new URL('../../engine-world/test/fixtures/mini-world/', import.meta.url));
const APIS = ['webgl2', 'webgpu'] as const;
const RESULT_MS = 300_000;

describe('engine-exec-poof skinning (installed Chrome, real GPU)', () => {
  let browser: Browser | undefined;
  let mini: TrialServer | undefined;

  beforeAll(async () => {
    if (!GPU) return;
    mini = await startTrialServer({ worldDir: MINI });
    browser = await launchBrowser('chrome-gpu', true);
  }, 120_000);

  afterAll(async () => {
    await browser?.close();
    await mini?.close();
  }, 60_000);

  /** Opens the host page on `query`, waits for the world frame's one result and answers it. */
  async function open(query: string): Promise<TrialWorldResult> {
    const page: Page = await browser!.newPage({ viewport: { width: 400, height: 260 } });
    try {
      await page.goto(`${mini!.url}host.html?${query}`);
      await page.waitForFunction(() => window.__trial?.world !== undefined, null, { timeout: RESULT_MS });
      return await page.evaluate(() => window.__trial!.world!);
    } finally {
      await page.close();
    }
  }

  for (const api of APIS) {
    describe(api, () => {
      it(`a. ${api}: poof states skinning and passes all fifty conformance steps, the six skinning drawing steps among them`, async ({ skip }) => {
        if (!GPU) skip(NEEDS_GPU);
        const r = await open(`mode=conformance&world=mini&executor=poof&api=${api}`);
        const steps = r.conformance!;
        for (const s of steps.filter((x) => (SKIN_STEPS as readonly string[]).includes(x.name))) {
          process.stdout.write(`poof ${api} step ${s.name}: ${s.notRun ? 'not run' : s.ok ? 'pass' : 'FAIL'}${s.detail === '' ? '' : ` (${s.detail})`}\n`);
        }
        expect(r.info!.capabilities).toEqual({ skinning: true });
        expect(steps.map((s) => s.name)).toEqual([...CONFORMANCE_STEPS]);
        expect(steps.filter((s) => !s.ok).map((s) => [s.name, s.detail])).toEqual([]);
        expect(steps.filter((s) => s.notRun).map((s) => [s.name, s.detail])).toEqual([['skin-unsupported', NOT_RUN_SKINNING]]);
        const ran = steps.filter((s) => (SKIN_STEPS as readonly string[]).includes(s.name) && !s.notRun).map((s) => s.name);
        expect(ran).toEqual(SKIN_STEPS.filter((n) => n !== 'skin-unsupported'));
      }, RESULT_MS);

      it(`b. ${api}: every skinning frame against the CPU reference: ids identical, depth and colour within the tolerances, the raised arm never culled`, async ({ skip }) => {
        if (!GPU) skip(NEEDS_GPU);
        const r = await open(`mode=skin-compare&world=mini&executor=poof&api=${api}`);
        const c = r.skinCompare;
        expect(c, r.detail).toBeDefined();
        for (const f of c!.frames) {
          process.stdout.write(`poof ${api} ${f.step} ${f.label}: ids ${f.idDiff}, depth over ${f.depthOver} (max ${f.maxDepth.toExponential(2)}), colour over ${f.colourOver} of ${f.colourCompared} (max ${f.maxColour}), drawn ${f.drawn} / reference ${f.referenceDrawn}${f.examples.length ? `; ${f.examples.join('; ')}` : ''}\n`);
        }
        for (const b of c!.blend) process.stdout.write(`poof ${api} bend ${b.sample}: depth ${b.depth}, expected ${b.expected}, error ${b.error.toExponential(2)} of tolerance ${b.tolerance}\n`);
        expect(r.status, r.detail).toBe('pass');
        expect(c!.frames.map((f) => [f.step, f.label, f.idDiff, f.depthOver, f.colourOver])).toEqual(c!.frames.map((f) => [f.step, f.label, 0, 0, 0]));
        // Every step drew something somewhere, and each lit frame was colour-compared somewhere.
        expect(new Set(c!.frames.map((f) => f.step))).toEqual(new Set(SKIN_STEPS.filter((n) => n !== 'skin-unsupported')));
        const rest = c!.frames.find((f) => f.step === 'skin-bounds' && f.label === 'the rest pose')!;
        const raised = c!.frames.find((f) => f.step === 'skin-bounds' && f.label === 'the raised arm')!;
        expect([rest.drawn, rest.referenceDrawn]).toEqual([0, 0]);
        expect(raised.drawn).toBeGreaterThan(20);
        expect(raised.drawn).toBe(raised.referenceDrawn);
        expect(c!.blend).toHaveLength(3);
        for (const b of c!.blend) expect(b.error).toBeLessThanOrEqual(b.tolerance);
      }, RESULT_MS);

      it(`c. ${api}: frames with no actors draw byte for byte what they drew before skinning, lit and unlit`, async ({ skip }) => {
        if (!GPU) skip(NEEDS_GPU);
        const want = JSON.parse(readFileSync(join(BASELINE, `${api}.json`), 'utf8')) as { commit?: string; adapter?: string; conformance: string[] };
        const r = await open(`mode=conformance&digests=1&world=mini&executor=poof&api=${api}`);
        const adapter = r.info?.adapter ?? '';
        if (want.adapter !== undefined && adapter !== want.adapter) skip(`the baseline was captured on '${want.adapter}', this run is on '${adapter}': a GPU's bytes are its own`);
        const got = r.captureDigests ?? [];
        process.stdout.write(`poof ${api}: ${got.length} captures now, ${want.conformance.length} in the baseline written at ${want.commit ?? 'an unrecorded commit'}\n`);
        // The boundary steps come first in the sequence and draw no skinned row: their captures, in order, are the baseline's.
        expect(want.conformance.length).toBeGreaterThan(40);
        expect(got.slice(0, want.conformance.length)).toEqual(want.conformance);
        // The captures after them are the skinning steps', which a build before Task 10 did not run on Poof.
        expect(got.length).toBeGreaterThan(want.conformance.length);
      }, RESULT_MS);
    });
  }
});
