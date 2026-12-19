/**
 * Environment probes inside the sandboxed game frame, headless Chromium on SwiftShader only (no GPU, no
 * visible window): what the opaque frame can reach, in both isolation variants.
 */
import { chromium } from '@playwright/test';
import { GAME_FRAME_SANDBOX } from '@pof-std/engine-host';
import { describe, expect, it, vi } from 'vitest';
import { runEnvProbes } from '../src/envProbes.ts';
import { SWIFTSHADER_ARGS } from '../src/matrix.ts';
import { DIP_QUERY, DOCUMENT_ISOLATION_POLICY, startTrialServer } from '../src/server.ts';

// Counts trial servers started (the real ones still start), so a run can prove it started none.
vi.mock('../src/server.ts', async (load) => {
  const real = await load<typeof import('../src/server.ts')>();
  return { ...real, startTrialServer: vi.fn(real.startTrialServer) };
});

const isError = (v: unknown): boolean => typeof v === 'object' && v !== null && typeof (v as { error?: unknown }).error === 'string';
const plainAvailability = (v: unknown): boolean => v === 'yes' || v === 'no' || isError(v);
/** 'yes', `{ error }`, or `{ no }` with one of the reasons allowed for that probe: never a bare 'no'. */
const reasoned = (v: unknown, reasons: readonly string[]): boolean =>
  v === 'yes' || isError(v) || (typeof v === 'object' && v !== null && reasons.includes((v as { no?: string }).no ?? ''));
const isNo = (v: unknown, reasons: readonly string[]): boolean =>
  typeof v === 'object' && v !== null && reasons.includes((v as { no?: string }).no ?? '');

describe('environment probes (headless Chromium, SwiftShader)', () => {
  it('reports the sandboxed frame honestly in headless Chromium', async () => {
    const [plain, isolated, ...rest] = await runEnvProbes({ browsers: ['chromium-swiftshader'] });
    expect(rest).toEqual([]);
    expect(plain.origin).toBe('null');
    expect(isolated.origin).toBe('null');
    expect(plain.crossOriginIsolated).toBe(false);
    expect(plain.indexedDb).not.toBe('yes'); // the stage 1 finding: storage is denied in the opaque frame
    // The isolated variant keeps the frame opaque and still without storage.
    expect(isolated.indexedDb).not.toBe('yes');
    expect(typeof isolated.indexedDb === 'object' && isolated.indexedDb.error.trim()).toBeTruthy();
    expect(isolated.sharedArrayBuffer).toBeDefined(); // recorded, not asserted either way: the trial finds this out

    expect([plain.isolation, isolated.isolation]).toEqual(['none', 'document-isolation-policy']);
    for (const r of [plain, isolated]) {
      expect(r.browser).toBe('chromium-swiftshader');
      expect(r.browserVersion).not.toBe('unmeasured');
      for (const k of ['sharedArrayBuffer', 'indexedDb', 'blobWorker'] as const) {
        expect(plainAvailability(r[k]), `${r.isolation} ${k}: ${JSON.stringify(r[k])}`).toBe(true);
      }
      expect(reasoned(r.offscreenWebgl2InWorker, ['no-offscreen-canvas', 'no-context']), JSON.stringify(r.offscreenWebgl2InWorker)).toBe(true);
      expect(reasoned(r.offscreenWebgpuInWorker, ['api-absent', 'no-offscreen-canvas', 'no-adapter', 'no-context']), JSON.stringify(r.offscreenWebgpuInWorker)).toBe(true);
      // The frame's WebGPU is either measured or absent for a recorded reason.
      expect(typeof r.webgpu === 'object' && ('vendor' in r.webgpu || 'error' in r.webgpu || isNo(r.webgpu, ['api-absent', 'no-adapter'])), JSON.stringify(r.webgpu)).toBe(true);
      expect(typeof r.secureContext).toBe('boolean');
      expect(typeof r.workerSecureContext).toBe('boolean');
      // Software rendering offers no WebGPU adapter to the frame, and the probe says which step said no.
      expect(r.webgpu).not.toBe('no');
      // A refusal carries the browser's own message, never an empty string.
      if (typeof r.indexedDb === 'object') expect(r.indexedDb.error.trim()).not.toBe('');
      // A worker made from a Blob URL is the frame's own origin, so it runs even in the opaque frame.
      expect(r.blobWorker).toBe('yes');
      // SwiftShader serves WebGL2 to the frame.
      expect(r.webgl2).toMatchObject({ renderer: expect.stringMatching(/\S/) });
      // The texture targets, independent of any executor: rgba8 always with a WebGL2 context, WebGPU measured or 'no-adapter'.
      const t = r.textureTargets;
      expect(t !== undefined && !('error' in t), JSON.stringify(t)).toBe(true);
      if (t !== undefined && !('error' in t)) {
        expect(t.webgl2).toContain('rgba8');
        expect(t.webgpu === 'no-adapter' || t.webgpu.includes('rgba8')).toBe(true);
      }
    }
    // Without cross-origin isolation the constructor is withheld: shared memory is absent, not an error.
    expect(plain.sharedArrayBuffer).toBe('no');
  }, 120_000);

  it('a probe that hangs is cut off at its own timeout, and one that throws hides none of the others', async () => {
    const [plain] = await runEnvProbes({
      browsers: ['chromium-swiftshader'],
      isolations: ['none'],
      testHook: { hang: 'indexedDb', throw: 'blobWorker' },
    });
    expect(plain.indexedDb).toEqual({ error: 'timeout' });
    expect(plain.blobWorker).toEqual({ error: 'test hook: blobWorker threw' });
    expect(plain.origin).toBe('null');
    expect(plain.sharedArrayBuffer).toBe('no');
    expect(plain.webgl2).toMatchObject({ renderer: expect.stringMatching(/\S/) });
  }, 120_000);

  it('a browser that cannot launch yields no records, starts no server, and the run still resolves', async () => {
    vi.mocked(startTrialServer).mockClear();
    const errors: unknown[] = [];
    const r = await runEnvProbes({
      browsers: ['chromium-swiftshader'],
      launcher: async () => {
        throw new Error('launch exploded');
      },
      onError: (browser, e) => errors.push([browser, e instanceof Error ? e.message : String(e)]),
    });
    expect(r).toEqual([]);
    expect(errors).toEqual([['chromium-swiftshader', 'launch exploded']]);
    expect(startTrialServer).not.toHaveBeenCalled();
  });

  it('the isolated variant adds Document-Isolation-Policy and leaves the sandbox exactly as it was', async () => {
    const server = await startTrialServer();
    const browser = await chromium.launch({ args: SWIFTSHADER_ARGS });
    try {
      const plain = await fetch(`${server.url}frame.html?probe=env`);
      expect(plain.headers.get('content-security-policy')).toBe('sandbox allow-scripts');
      expect(plain.headers.get('document-isolation-policy')).toBeNull();

      const isolated = await fetch(`${server.url}frame.html?probe=env&${DIP_QUERY}`);
      expect(isolated.headers.get('content-security-policy')).toBe('sandbox allow-scripts');
      expect(isolated.headers.get('document-isolation-policy')).toBe(DOCUMENT_ISOLATION_POLICY);
      expect(DOCUMENT_ISOLATION_POLICY).toBe('isolate-and-credentialless');

      // Only the host and frame documents carry the variant; an unknown value requests nothing.
      const other = await fetch(`${server.url}frame.html?probe=env&isolation=allow-same-origin`);
      expect(other.headers.get('content-security-policy')).toBe('sandbox allow-scripts');
      expect(other.headers.get('document-isolation-policy')).toBeNull();
      const host = await fetch(`${server.url}host.html?probe=env&${DIP_QUERY}`);
      expect(host.headers.get('document-isolation-policy')).toBeNull();
      expect(host.headers.get('content-security-policy')).toBeNull();

      const page = await browser.newPage();
      await page.goto(`${server.url}host.html?probe=env&${DIP_QUERY}`);
      await page.waitForFunction(() => window.__trial?.env !== undefined, null, { timeout: 60_000 });
      expect(await page.evaluate(() => document.querySelector('iframe')?.getAttribute('sandbox'))).toBe(GAME_FRAME_SANDBOX);
      expect(await page.evaluate(() => window.__trial!.env!.probes.origin)).toBe('null');
    } finally {
      await browser.close();
      await server.close();
    }
  }, 120_000);
});
