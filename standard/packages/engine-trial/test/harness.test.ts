/**
 * The probe harness end to end, headless Chromium on SwiftShader only (no GPU, no visible window).
 */
import { chromium } from '@playwright/test';
import { GAME_FRAME_SANDBOX } from '@pof-std/engine-host';
import { describe, expect, it } from 'vitest';
import type { Browser } from '@playwright/test';
import { runBrowserCells, runMatrix, SWIFTSHADER_ARGS, type CellPlan } from '../src/matrix.ts';
import { startTrialServer } from '../src/server.ts';
import { expectAllChecks } from './checks.ts';

describe('engine-trial probe harness (headless Chromium, SwiftShader)', () => {
  it('runs the cpu executor inside the sandboxed frame and passes both checks', async () => {
    const r = await runMatrix({ browsers: ['chromium-swiftshader'], apis: ['cpu'], executors: ['cpu'] });
    expect(r.format).toBe('pof.trial-probe/1');
    expect(r.cells).toHaveLength(1);
    expect(r.cells[0]).toMatchObject({ browser: 'chromium-swiftshader', api: 'cpu', executor: 'cpu', status: 'pass', failures: [] });
    expect(r.cells[0].info).toMatchObject({ executor: 'cpu', api: 'cpu' });
    // Stats are read after the destroy step and the render step: 104 instances drawn first (checked in the frame), 103 after.
    expect(r.cells[0].stats).toMatchObject({ instances: 103, triangles: 206, drawCalls: 3, appliedRevision: 2, appliedResourceSeq: 1 });
    expect(r.cells[0].stats!.resourceBytes).toEqual({ meshCpu: 108, textureCpu: 0, worldCpu: 16384 * 94 });
    expectAllChecks(r.cells[0]);
    expect(r.cells[0].browserVersion).not.toBe('unmeasured');
    expect(r.cells[0].ms).toBeGreaterThan(0);
    expect(r.commit).toMatch(/^[0-9a-f]{40}$/);
    // Whatever this checkout holds: the paths are named, or none are.
    expect(Array.isArray(r.dirty)).toBe(true);
    expect(r.env).toEqual([]);
    expect(r.kernel).toBeUndefined();
    // SwiftShader is a software rasteriser, not the machine's GPU: a SwiftShader-only run leaves it unmeasured.
    expect(r.machine.gpu).toBe('unmeasured');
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

      // Forgeries reach a host whose frame has not answered (hang=1), so only the source and origin checks
      // stand between a forged result and `result`. Each forgery fails exactly one of the two checks.
      const forged = { ...result, status: 'pass', detail: 'forged' };
      const hung = await browser.newPage();
      await hung.goto(`${server.url}host.html?executor=cpu&api=cpu&hang=1`);
      const fromHost = await hung.evaluate((data) => {
        // Right origin, wrong source: the host window itself.
        window.dispatchEvent(new MessageEvent('message', { data, origin: 'null', source: window }));
        return { result: window.__trial!.result, ignored: window.__trial!.ignored };
      }, forged);
      expect(fromHost).toEqual({ result: undefined, ignored: 1 });
      const wrongOrigin = await hung.evaluate((data) => {
        // Right source, wrong origin: claims to be the frame but from a non-opaque origin.
        const frame = document.querySelector('iframe')!.contentWindow!;
        window.dispatchEvent(new MessageEvent('message', { data, origin: location.origin, source: frame }));
        return { result: window.__trial!.result, ignored: window.__trial!.ignored };
      }, forged);
      expect(wrongOrigin).toEqual({ result: undefined, ignored: 2 });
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
      // The healthy cell gets this limit too: 2 s was too little for a browser on a busy machine.
      cellTimeoutMs: 10_000,
      testHook: 'hang',
    });
    expect(r.cells.map((c) => [c.api, c.executor])).toEqual([['webgl2', 'poof'], ['cpu', 'cpu']]);
    expect(r.cells[0]).toMatchObject({ status: 'fail', detail: 'timeout' });
    expect(r.cells[1]).toMatchObject({ status: 'pass', failures: [] });
  }, 120_000);
});

describe('runBrowserCells: a browser, context or page failure never rejects the run', () => {
  const plan: CellPlan[] = [
    { browser: 'firefox', api: 'webgl2', executor: 'poof' },
    { browser: 'firefox', api: 'webgpu', executor: 'poof' },
    { browser: 'firefox', api: 'webgl2', executor: 'wgpu' },
  ];
  const run = { baseUrl: 'http://127.0.0.1:1/', timeoutMs: 1000, query: () => '' };
  const boom = (what: string) => async (): Promise<never> => {
    throw new Error(`${what} exploded\nsecond line`);
  };
  const fake = (o: { newContext: () => Promise<unknown>; connected?: () => boolean; close?: () => Promise<void> }): Browser =>
    ({ version: () => '1.0', isConnected: o.connected ?? (() => true), newContext: o.newContext, close: o.close ?? (async () => {}) }) as unknown as Browser;

  it('a context that cannot be created fails each cell with the step and the error, and is retried per cell', async () => {
    let attempts = 0;
    const r = await runBrowserCells(fake({ newContext: async () => { attempts++; throw new Error('context exploded'); }, close: boom('close') }), plan, run);
    expect(attempts).toBe(3);
    expect(r.cells.map((c) => [c.status, c.detail])).toEqual(plan.map(() => ['fail', 'newContext: context exploded']));
    expect(r.cells.map((c) => [c.api, c.executor, c.browserVersion])).toEqual(plan.map((c) => [c.api, c.executor, '1.0']));
  });

  it('a page that cannot be created fails that cell, and a browser that is gone fails the rest', async () => {
    let pages = 0;
    let connected = true;
    const context = {
      newPage: async () => {
        pages++;
        connected = false; // the browser dies with the failed page
        throw new Error('page exploded');
      },
      close: boom('context close'),
    };
    const r = await runBrowserCells(fake({ newContext: async () => context, connected: () => connected }), plan, run);
    expect(pages).toBe(1);
    expect(r.cells.map((c) => [c.status, c.detail])).toEqual([
      ['fail', 'newPage: page exploded'],
      ['fail', 'browser: disconnected'],
      ['fail', 'browser: disconnected'],
    ]);
  });
});
