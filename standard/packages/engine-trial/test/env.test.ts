/**
 * Environment probes inside the sandboxed game frame, headless Chromium on SwiftShader only (no GPU, no
 * visible window): what the opaque frame can reach, in both isolation variants.
 */
import { chromium } from '@playwright/test';
import { GAME_FRAME_SANDBOX } from '@pof-std/engine-host';
import { describe, expect, it } from 'vitest';
import { runEnvProbes } from '../src/envProbes.ts';
import { SWIFTSHADER_ARGS } from '../src/matrix.ts';
import { DIP_QUERY, DOCUMENT_ISOLATION_POLICY, startTrialServer } from '../src/server.ts';

const availability = (v: unknown): boolean =>
  v === 'yes' || v === 'no' || (typeof v === 'object' && v !== null && typeof (v as { error?: unknown }).error === 'string');

describe('environment probes (headless Chromium, SwiftShader)', () => {
  it('reports the sandboxed frame honestly in headless Chromium', async () => {
    const [plain, isolated, ...rest] = await runEnvProbes({ browsers: ['chromium-swiftshader'] });
    expect(rest).toEqual([]);
    expect(plain.origin).toBe('null');
    expect(isolated.origin).toBe('null');
    expect(plain.crossOriginIsolated).toBe(false);
    expect(plain.indexedDb).not.toBe('yes'); // the stage 1 finding: storage is denied in the opaque frame
    expect(isolated.sharedArrayBuffer).toBeDefined(); // recorded, not asserted either way: the trial finds this out

    expect([plain.isolation, isolated.isolation]).toEqual(['none', 'document-isolation-policy']);
    for (const r of [plain, isolated]) {
      expect(r.browser).toBe('chromium-swiftshader');
      expect(r.browserVersion).not.toBe('unmeasured');
      for (const k of ['sharedArrayBuffer', 'indexedDb', 'blobWorker', 'offscreenWebgl2InWorker', 'offscreenWebgpuInWorker'] as const) {
        expect(availability(r[k]), `${r.isolation} ${k}: ${JSON.stringify(r[k])}`).toBe(true);
      }
      // A refusal carries the browser's own message, never an empty string.
      if (typeof r.indexedDb === 'object') expect(r.indexedDb.error.trim()).not.toBe('');
      // A worker made from a Blob URL is the frame's own origin, so it runs even in the opaque frame.
      expect(r.blobWorker).toBe('yes');
      // SwiftShader serves WebGL2 to the frame.
      expect(r.webgl2).toMatchObject({ renderer: expect.stringMatching(/\S/) });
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

  it('a browser that cannot launch yields no records, and the run still resolves', async () => {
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
