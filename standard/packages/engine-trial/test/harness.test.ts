/**
 * The probe harness end to end, headless Chromium on SwiftShader only (no GPU, no visible window).
 */
import { chromium } from '@playwright/test';
import { GAME_FRAME_SANDBOX } from '@pof-std/engine-host';
import { describe, expect, it } from 'vitest';
import { runMatrix, SWIFTSHADER_ARGS } from '../src/matrix.ts';
import { startTrialServer } from '../src/server.ts';

describe('engine-trial probe harness (headless Chromium, SwiftShader)', () => {
  it('runs the cpu executor inside the sandboxed frame and passes both checks', async () => {
    const r = await runMatrix({ browsers: ['chromium-swiftshader'], apis: ['cpu'], executors: ['cpu'] });
    expect(r.format).toBe('pof.trial-probe/1');
    expect(r.cells).toHaveLength(1);
    expect(r.cells[0]).toMatchObject({ browser: 'chromium-swiftshader', api: 'cpu', executor: 'cpu', status: 'pass', failures: [] });
    expect(r.cells[0].info).toMatchObject({ executor: 'cpu', api: 'cpu' });
    // Second check ran after the destroy step: 104 instances drawn first, 103 after.
    expect(r.cells[0].stats).toMatchObject({ instances: 103, appliedRevision: 2, appliedResourceSeq: 1 });
    expect(r.cells[0].browserVersion).not.toBe('unmeasured');
    expect(r.cells[0].ms).toBeGreaterThan(0);
    expect(r.commit).toMatch(/^[0-9a-f]{40}$/);
    expect(r.env).toEqual([]);
    expect(r.kernel).toBeUndefined();
    expect(r.machine.gpu.length).toBeGreaterThan(0);
  }, 120_000);

  it('the frame really is sandboxed: its origin is opaque', async () => {
    const server = await startTrialServer();
    const browser = await chromium.launch({ args: SWIFTSHADER_ARGS });
    try {
      const frameRes = await fetch(`${server.url}frame.html?executor=cpu&api=cpu`);
      expect(frameRes.headers.get('content-security-policy')).toBe('sandbox allow-scripts');
      const moduleRes = await fetch(`${server.url}frame.ts`, { headers: { Origin: 'null' } });
      expect(moduleRes.headers.get('access-control-allow-origin')).toBe('*');

      const page = await browser.newPage();
      await page.goto(`${server.url}host.html?executor=cpu&api=cpu`);
      await page.waitForFunction(() => window.__trial?.result !== undefined, null, { timeout: 60_000 });
      const sandbox = await page.evaluate(() => document.querySelector('iframe')?.getAttribute('sandbox'));
      expect(sandbox).toBe(GAME_FRAME_SANDBOX);
      const result = await page.evaluate(() => window.__trial!.result!);
      expect(result.origin).toBe('null');
      expect(result.status).toBe('pass');

      // A message that does not come from the frame is ignored, even when it looks like a result.
      await page.evaluate(() => window.postMessage({ ...window.__trial!.result!, status: 'fail', detail: 'forged' }, '*'));
      await page.waitForFunction(() => (window.__trial?.ignored ?? 0) > 0, null, { timeout: 10_000 });
      expect(await page.evaluate(() => window.__trial!.result!.status)).toBe('pass');
    } finally {
      await browser.close();
      await server.close();
    }
  }, 120_000);

  it('an executor that is not registered is not-built, not a failure of the run', async () => {
    const r = await runMatrix({ browsers: ['chromium-swiftshader'], apis: ['cpu'], executors: ['cpu'], testHook: 'registry-empty' });
    expect(r.cells).toHaveLength(1);
    expect(r.cells[0]).toMatchObject({ executor: 'cpu', status: 'not-built', detail: 'executor not registered', failures: [] });
  }, 120_000);

  it('an init that never settles becomes fail/timeout and the next cell still runs', async () => {
    const r = await runMatrix({
      browsers: ['chromium-swiftshader'],
      apis: ['webgl2', 'cpu'],
      executors: ['poof', 'cpu'],
      cellTimeoutMs: 2000,
      testHook: 'hang',
    });
    expect(r.cells.map((c) => [c.api, c.executor])).toEqual([['webgl2', 'poof'], ['cpu', 'cpu']]);
    expect(r.cells[0]).toMatchObject({ status: 'fail', detail: 'timeout' });
    expect(r.cells[1]).toMatchObject({ status: 'pass', failures: [] });
  }, 120_000);
});
