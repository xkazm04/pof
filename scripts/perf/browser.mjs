#!/usr/bin/env node
/* eslint-disable no-console -- command-line tool; stdout is its interface. */
/**
 * What a page of Poof costs the browser, on a production build of a throwaway Poof filled by `seed.mjs`. One JSON line per
 * metric: `{ metric, feature, page, samples }`. It only looks: every request that is not a read is stopped.
 *
 *   node scripts/perf/browser.mjs --game <id> [--url http://localhost:3947] [--runs 20] [--passes 3] [--only plan,room] [--quiet 5]
 *
 *  startupMs         new browser context (empty cache) until the page shows its content and nothing says it is loading; `--runs`
 *  interactionP95Ms  the page's main step (a click in the plan or list) until the next paint, by Event Timing; `--runs`
 *  blockingMs        time over 50 ms of every long task from the start of the load; one per pass
 *  jankFrames        frames over 33.3 ms while the page scrolls or its main step runs; one per pass
 *  idleWakeups       animation frames and timers per second once the page is still, over `--quiet` seconds; one per pass
 *  idleRequests      requests per minute in the same time
 *  memoryMb          private memory of the page's own browser process, 4 s after it is ready, in a browser of its own; one per pass
 *  heapMb            JS heap after a forced collection; one per pass
 *  transferKb, domNodes  what one load brought and built; one per pass
 */
import { execFileSync } from 'node:child_process';
import { chromium } from '@playwright/test';

const args = process.argv.slice(2), opt = (name, or) => { const i = args.indexOf(name); return i < 0 ? or : args[i + 1]; };
const base = opt('--url', 'http://localhost:3947').replace(/\/$/, ''), game = opt('--game'), runs = Number(opt('--runs', '20')), passes = Number(opt('--passes', '3')), quiet = Number(opt('--quiet', '5')), only = opt('--only')?.split(',');
if (!game) { console.error('usage: node scripts/perf/browser.mjs --game <id> [--url <Poof>] [--runs 20] [--passes 3] [--only <page,...>] [--quiet 5]'); process.exit(2); }
const g = encodeURIComponent(game);
/** page -> [feature, address, what to click, or null when the page has no main step here] */
const PAGES = {
  plan: ['floor-plan-view', `/?g=${g}`, 'main [data-role^="l0-room"]'],
  room: ['floor-rooms', `/?g=${g}&at=weapons`, '[data-pick]'],
  record: ['floor-record-pages', `/?g=${g}&at=weapons/pipeline:weapons.weapons-3`, null],
  hall: ['floor-hall', `/?g=${g}&at=hall`, null],
  voice: ['voice-page', `/voice?g=${g}`, null],
  art: ['art-page', `/art?g=${g}`, null],
  sim: ['combat-lab-page', `/sim?g=${g}`, null],
  story: ['story-orrery', `/story?g=${g}`, null],
};
const watch = () => {
  const w = window; w.__p = { block: 0, raf: 0, timers: 0, events: [], frames: [] };
  new PerformanceObserver((l) => { for (const e of l.getEntries()) w.__p.block += Math.max(0, e.duration - 50); }).observe({ type: 'longtask', buffered: true });
  new PerformanceObserver((l) => { for (const e of l.getEntries()) if (e.interactionId) w.__p.events.push(e.duration); }).observe({ type: 'event', durationThreshold: 16, buffered: true });
  const raf = w.requestAnimationFrame.bind(w); w.__raf = raf;
  w.requestAnimationFrame = (cb) => { w.__p.raf++; return raf(cb); };
  for (const k of ['setTimeout', 'setInterval']) { const was = w[k].bind(w); w[k] = (cb, ms, ...a) => was(typeof cb === 'function' ? (...x) => { w.__p.timers++; cb(...x); } : cb, ms, ...a); }
};
const settled = (page) => page.waitForFunction(() => document.querySelector('h1, h2, [data-testid]') && !document.querySelector('[aria-busy="true"]') && document.querySelectorAll('body *').length > 60, null, { timeout: 60_000, polling: 'raf' });
const say = (metric, feature, page, samples) => samples.length && console.log(JSON.stringify({ metric, feature, page, samples: samples.map((x) => Number(x.toFixed(1))) }));

const browser = await chromium.launch({ args: ['--use-angle=d3d11', '--enable-precise-memory-info'] });
async function open(url) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await context.route('**/*', (r) => (['GET', 'HEAD'].includes(r.request().method()) || /files\/stamps$/.test(r.request().url()) ? r.continue() : r.abort()));
  await context.addInitScript(watch);
  const page = await context.newPage(), from = performance.now();
  await page.goto(base + url, { waitUntil: 'commit' });
  await settled(page);
  return { context, page, ms: performance.now() - from };
}
/** Private memory, in MB, of the page processes a browser started. */
function pageMemory(pid) {
  if (process.platform !== 'win32') {
    const rows = execFileSync('ps', ['-eo', 'ppid=,rss=,args='], { encoding: 'utf8' }).split('\n').map((l) => l.trim().split(/\s+/));
    return rows.filter(([ppid, , ...a]) => Number(ppid) === pid && a.includes('--type=renderer')).reduce((n, [, kb]) => n + Number(kb) / 1024, 0);
  }
  const out = execFileSync('powershell', ['-NoProfile', '-Command', `Get-CimInstance Win32_Process -Filter "ParentProcessId=${pid}" | Where-Object { $_.CommandLine -match '--type=renderer' } | ForEach-Object { [int]($_.PrivatePageCount / 1MB) }`], { encoding: 'utf8' });
  return out.split(/\s+/).filter(Boolean).reduce((n, mb) => n + Number(mb), 0);
}
async function memoryOf(url) {
  const server = await chromium.launchServer(), own = await chromium.connect(server.wsEndpoint());
  try {
    const page = await (await own.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
    await page.goto(base + url, { waitUntil: 'commit' });
    await settled(page);
    await page.waitForTimeout(4000);
    return pageMemory(server.process().pid);
  } finally { await own.close(); await server.close(); }
}
for (const [name, [feature, url, step]] of Object.entries(PAGES)) {
  if (only && !only.includes(name)) continue;
  try {
    const startup = [], clicks = [];
    for (let i = 0; i < runs; i++) {
      const { context, page, ms } = await open(url);
      startup.push(ms);
      if (step) {
        await page.waitForTimeout(400);
        const at = page.locator(step).nth(i % 5);
        if (await at.isVisible().catch(() => false)) {
          await page.evaluate(() => { window.__p.events = []; });
          await at.click({ timeout: 5000, force: true }).catch(() => {});
          await page.waitForTimeout(700);
          const worst = await page.evaluate(() => Math.max(0, ...window.__p.events)).catch(() => 0);
          if (worst) clicks.push(worst);
        }
      }
      await context.close();
    }
    say('startupMs', feature, name, startup);
    if (clicks.length) say('interactionP95Ms', feature, name, clicks);
    const block = [], jank = [], idle = [], asks = [], heap = [], memory = [], kb = [], nodes = [];
    for (let i = 0; i < passes; i++) {
      const { context, page } = await open(url), cdp = await context.newCDPSession(page);
      await page.waitForTimeout(1500);
      kb.push(await page.evaluate(() => performance.getEntriesByType('resource').reduce((n, e) => n + e.transferSize, 0) / 1024));
      jank.push(await page.evaluate(async () => {
        const box = [...document.querySelectorAll('body *')].filter((e) => e.scrollHeight > e.clientHeight + 200 && /auto|scroll/.test(getComputedStyle(e).overflowY)).sort((a, b) => b.scrollHeight - a.scrollHeight)[0] ?? document.scrollingElement;
        let slow = 0, last = performance.now();
        for (let f = 0; f < 120; f++) { box.scrollTop += 60; const t = await new Promise((r) => window.__raf(r)); if (t - last > 33.3) slow++; last = t; }
        box.scrollTop = 0; return slow;
      }));
      block.push(await page.evaluate(() => window.__p.block));
      await page.waitForTimeout(3000);
      let asked = 0; const count = () => { asked++; }; page.on('request', count);
      const before = await page.evaluate(() => window.__p.raf + window.__p.timers);
      await page.waitForTimeout(quiet * 1000);
      idle.push((await page.evaluate(() => window.__p.raf + window.__p.timers) - before) / quiet);
      asks.push(asked * 60 / quiet); page.off('request', count);
      nodes.push(await page.evaluate(() => document.querySelectorAll('*').length));
      await cdp.send('HeapProfiler.collectGarbage');
      heap.push(await page.evaluate(() => performance.memory.usedJSHeapSize / 1048576));
      await context.close();
      memory.push(await memoryOf(url));
    }
    for (const [m, s] of Object.entries({ blockingMs: block, jankFrames: jank, idleWakeups: idle, idleRequests: asks, memoryMb: memory, heapMb: heap, transferKb: kb, domNodes: nodes })) say(m, feature, name, s);
  } catch (e) { console.log(JSON.stringify({ feature, page: name, error: String(e.message).split('\n')[0] })); }
}
await browser.close();
