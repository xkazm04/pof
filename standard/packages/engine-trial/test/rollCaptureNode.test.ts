/** Opening the capture page: ready, or the page's own reason at once. Real headless Chromium, no server. */
import { chromium, type Browser } from '@playwright/test';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { openStage } from '../src/rollCaptureNode.ts';

let browser: Browser;
beforeAll(async () => { browser = await chromium.launch(); }, 60_000);
afterAll(async () => { await browser.close(); }, 60_000);

/** Opens a stage whose one script is `script` (undefined: the script answers 500); returns the error's text and the time. */
async function open(script?: string) {
  const page = await browser.newPage();
  await page.route('http://stage.test/**', route => route.request().url().endsWith('.html')
    ? route.fulfill({ contentType:'text/html', body:'<!doctype html><script type="module" src="./stage.js"></script>' })
    : script === undefined ? route.fulfill({ status:500, body:'' }) : route.fulfill({ contentType:'text/javascript', body:script }));
  const start = performance.now();
  const failure = await openStage(page,'http://stage.test/roll.html').then(() => undefined, (e: Error) => e.message);
  const ms = performance.now()-start;
  await page.close();
  return { failure, ms };
}

it('returns when the page has its stage', async () => {
  expect((await open('setTimeout(() => { window.courier = {}; }, 50)')).failure).toBeUndefined();
}, 60_000);

it('gives the reason of a page whose script throws, without waiting for the timeout', async () => {
  const { failure, ms } = await open('throw new Error("no paint")');
  expect(failure).toBe('the stage page failed: no paint');
  expect(ms).toBeLessThan(15_000);
}, 60_000);

it('names the script that did not load', async () => {
  const { failure, ms } = await open();
  expect(failure).toBe('the stage page failed: http://stage.test/stage.js answered 500');
  expect(ms).toBeLessThan(15_000);
}, 60_000);
