#!/usr/bin/env node
/**
 * Look at your own game. Opens a URL in headless Chromium on the real GPU (WebGL2 and WebGPU), waits for window.__game.ready,
 * saves PNGs at the given seconds after ready, prints console errors, game state, draw info and frame rate.
 *   node tools/shot.mjs --url "http://127.0.0.1:PORT/?autoplay=1" --at 2,6,10 --out shots/r1 [--size 1920x1080] [--keys "KeyW@1:2,Space@4:0.1"] [--click "960,540@3"]
 * --keys: code@start:duration in seconds. Exits 1 on page errors, when never ready, or when a frame is blank.
 * fps is uncapped but nine other lanes share this GPU, so treat it as a lower bound.
 */
import fs from 'node:fs'; import path from 'node:path'; import { createRequire } from 'node:module'; import { pathToFileURL } from 'node:url'; import { take } from './slots.mjs';
// Poof's own checkout, for Playwright and the storage rule: POOF_REPO, else tools/poof.json (written when this kit was set up).
const poof = process.env.POOF_REPO || JSON.parse(fs.readFileSync(new URL('./poof.json', import.meta.url), 'utf8')).repo;
const { chromium } = createRequire(path.join(poof, 'package.json'))('@playwright/test');
const a = process.argv.slice(2); const opt = (k, d) => { const i = a.indexOf(`--${k}`); return i >= 0 ? a[i + 1] : d; };
const url = opt('url'); const at = opt('at', '2,6,10').split(',').map(Number).sort((x, y) => x - y); const out = path.resolve(opt('out', 'shots')); const [w, h] = opt('size', '1920x1080').split('x').map(Number);
fs.mkdirSync(out, { recursive: true }); await take('capture', 4, 4);
const b = await chromium.launch({ args: ['--enable-unsafe-webgpu', '--use-angle=d3d11', '--ignore-gpu-blocklist', '--disable-frame-rate-limit', '--disable-gpu-vsync', '--autoplay-policy=no-user-gesture-required', '--mute-audio'] });
const hard = setTimeout(() => { console.error('capture timed out'); process.exit(1); }, 240000);
let bad = 0;
try {
  const p = await b.newPage({ viewport: { width: w, height: h } }); const errors = [];
  p.on('pageerror', (e) => errors.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  p.on('requestfailed', (r) => errors.push(`request failed ${r.url()}`));
  const t0 = Date.now(); await p.goto(url, { waitUntil: 'domcontentloaded' });
  const ready = await p.waitForFunction(() => window.__game?.ready === true, null, { timeout: 90000 }).then(() => true, () => false);
  console.log(`ready: ${ready} after ${((Date.now() - t0) / 1000).toFixed(1)} s`); if (!ready) bad = 1;
  const s0 = Date.now(); const jobs = [];
  for (const k of (opt('keys', '') || '').split(',').filter(Boolean)) { const [, c, s, d] = k.match(/^(\w+)@([\d.]+):([\d.]+)$/); jobs.push((async () => { await p.waitForTimeout(s * 1000); await p.keyboard.down(c); await p.waitForTimeout(d * 1000); await p.keyboard.up(c); })()); }
  const ck = opt('click'); if (ck) { const [, x, y, s] = ck.match(/^(\d+),(\d+)@([\d.]+)$/); jobs.push((async () => { await p.waitForTimeout(s * 1000); await p.mouse.click(+x, +y); })()); }
  for (const s of at) {
    await p.waitForTimeout(Math.max(0, s * 1000 - (Date.now() - s0))); const f = path.join(out, `t${String(s).padStart(3, '0')}.png`);
    const buf = await p.screenshot({ path: f, timeout: 60000 }); const st = await p.evaluate(() => { try { return { state: window.__game.state(), info: window.__game.info?.() }; } catch (e) { return String(e); } });
    if (buf.length < 30000) { bad = 1; console.log(`BLANK? ${f} is only ${buf.length} bytes`); } console.log(`${f} ${JSON.stringify(st).slice(0, 500)}`);
  }
  await Promise.all(jobs);
  const fps = await p.evaluate(() => new Promise((r) => { const t = []; const f = (n) => { t.push(n); if (n - t[0] < 3000) requestAnimationFrame(f); else { const d = t.slice(1).map((x, i) => x - t[i]).sort((x, y) => x - y); r({ fps: +(1000 * d.length / (t.at(-1) - t[0])).toFixed(1), p95ms: +d[Math.floor(d.length * .95)].toFixed(1) }); } }; requestAnimationFrame(f); }));
  console.log(`fps (shared GPU) ${JSON.stringify(fps)}`); if (errors.length) { bad = 1; console.log(`ERRORS (${errors.length}):\n${[...new Set(errors)].slice(0, 12).join('\n').slice(0, 3000)}`); }
} finally { clearTimeout(hard); await b.close().catch(() => {}); }
// Ring buffer (Poof storage rule): keep the newest POOF_SHOTS_KEEP runs (default 12) under shots/, plus runs with a .keep
// or named as shots/<run> in STATE.md, ASSETS.md, KNOWHOW.md or REPORT.json. 3,600 frames a lane once filled 84 GB.
try {
  const { capRuns } = await import(pathToFileURL(path.join(poof, 'scripts', 'storage', 'scratch.mjs')).href);
  const cited = ["STATE.md", "ASSETS.md", "KNOWHOW.md", "REPORT.json"].map((n) => path.resolve(n));
  const gone = capRuns(path.dirname(out), { keepNewest: Number(process.env.POOF_SHOTS_KEEP ?? 12), citedIn: cited }).filter((r) => r.verdict === "removed");
  if (gone.length) console.log(`shots: pruned ${gone.length} older run(s) (keep newest ${process.env.POOF_SHOTS_KEEP ?? 12}; .keep or cite a run to hold it)`);
} catch (e) { console.log(`shots: cap skipped (${e.message})`); }
process.exit(bad);
