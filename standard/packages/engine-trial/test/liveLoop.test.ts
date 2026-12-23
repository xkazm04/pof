import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { afterEach, expect, it, vi } from 'vitest';
import { runFrames, showProblem } from '../src/liveLoop.ts';

afterEach(() => { vi.restoreAllMocks(); });

/** Runs the queued frames by hand, at most `limit`; returns how many ran. */
function drive(queue: ((now: number) => void)[], limit = 10) {
  let ran = 0;
  while (queue.length && ran < limit) queue.shift()!(16*ran++);
  return ran;
}

it('runs a frame after a frame until the page takes over by hand', () => {
  const queue: ((now: number) => void)[] = [];
  const stopped = vi.fn();
  let left = 4;
  queue.push(runFrames(() => --left > 0, stopped, f => queue.push(f)));
  expect(drive(queue)).toBe(4);
  expect(stopped).not.toHaveBeenCalled();
});

it('ends at a frame that cannot be drawn and says why', () => {
  vi.spyOn(console,'error').mockImplementation(() => {});
  const queue: ((now: number) => void)[] = [];
  const stopped = vi.fn();
  let n = 0;
  queue.push(runFrames(() => {
    if (++n === 3) throw new Error('the graphics context was lost');
    return true;
  }, stopped, f => queue.push(f)));
  expect(drive(queue)).toBe(3);
  expect(stopped.mock.calls).toEqual([['the graphics context was lost']]);
});

it('shows the reason inside the window, in the bar at the top', async () => {
  const html = readFileSync(fileURLToPath(new URL('../harness/live.html', import.meta.url)),'utf8')
    .replace('__DATA__','{}').replace('__CODE__','');
  const browser = await chromium.launch();
  try {
    for (const viewport of [{ width:1280,height:720 },{ width:390,height:700 }]) {
      const page = await browser.newPage({ viewport });
      await page.setContent(html);
      const text = 'The course could not start: this browser gives no WebGL2. Try another browser.';
      await page.evaluate(showProblem,text);
      const line = page.getByText(text);
      const box = (await line.boundingBox())!;
      expect(box.width).toBeGreaterThan(100);
      expect(box.y).toBeGreaterThanOrEqual(0);
      expect(box.y+box.height).toBeLessThanOrEqual(viewport.height);
      expect(box.x+box.width).toBeLessThanOrEqual(viewport.width);
      expect(await page.locator('footer').isVisible()).toBe(false);
      await page.close();
    }
  } finally {
    await browser.close();
  }
}, 120_000);
