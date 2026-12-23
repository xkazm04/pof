/** The roll's review page in headless Chromium, with films that a browser first refuses to play. */
import { readFileSync } from 'node:fs';
import { chromium } from '@playwright/test';
import { transformWithOxc } from 'vite';
import { expect, it } from 'vitest';

const file = (name: string) => readFileSync(new URL(`../harness/${name}`,import.meta.url),'utf8');

it('takes back the hint about blocked playback once the films play', async () => {
  const { code } = await transformWithOxc(file('rollReview.ts'),'rollReview.ts');
  const data = { hz:60, centres:Array.from({ length:101 },(_,i) => [0.9,i/20]), contact:Array(101).fill('None'), beats:[[0,'Approach'],[50,'Tuck']], passed:2, count:2 };
  const html = file('rollReview.html').replace('__ROLL_DATA__',() => JSON.stringify(data)).replace('__PLAYER__',() => code);
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    await page.addInitScript(() => {
      let blocked = true;
      HTMLMediaElement.prototype.play = () => blocked ? Promise.reject(new DOMException('blocked','NotAllowedError')) : Promise.resolve();
      Object.assign(window,{ allow:() => { blocked = false; } });
    });
    await page.route('http://review.test/**',route => route.request().url().endsWith('.html') ? route.fulfill({ contentType:'text/html', body:html }) : route.fulfill({ status:404, body:'' }));
    await page.goto('http://review.test/review.html');
    const message = page.locator('#message');
    await page.waitForFunction(() => document.getElementById('message')!.textContent !== '');
    expect(await message.textContent()).toContain('Open the film files directly');
    await page.evaluate(() => (window as unknown as { allow(): void }).allow());
    await page.click('#play');
    await page.waitForFunction(() => document.getElementById('play')!.textContent === 'Pause');
    expect(await message.textContent()).toBe('');
  } finally {
    await browser.close();
  }
}, 120_000);
