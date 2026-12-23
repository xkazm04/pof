#!/usr/bin/env node
/**
 * Look at your starter running in the Poof light player. The player page hosts the game in a sandboxed
 * iframe, so this waits for window.__game.ready INSIDE that frame, clicks the frame to give it focus, sends
 * keys, saves PNGs at the given seconds after ready, and prints page errors, the game state and frame rate.
 *   node tools/shot.mjs --url http://127.0.0.1:PORT/ --at 2,8,20 --out shots/r1 [--size 1280x720]
 *        [--keys "ArrowRight@1:2,Space@4:0.1"] [--click "640,360@3"]
 * --keys: code@start:duration in seconds; --click: x,y@second (page coordinates).
 * Exits 1 on page errors, when never ready, or when a frame looks blank. Other lanes share the GPU.
 */
import fs from 'node:fs'; import path from 'node:path'; import { createRequire } from 'node:module'; import { pathToFileURL } from 'node:url'; import { take } from './slots.mjs';
// Poof's own checkout, for Playwright and the storage rule: POOF_REPO, else tools/poof.json (written when this kit was set up).
const poof = process.env.POOF_REPO || JSON.parse(fs.readFileSync(new URL('./poof.json', import.meta.url), 'utf8')).repo;
const { chromium } = createRequire(path.join(poof, 'package.json'))('@playwright/test');
const a = process.argv.slice(2); const opt = (k, d) => { const i = a.indexOf(`--${k}`); return i >= 0 ? a[i + 1] : d; };
const url = opt('url'); const at = opt('at', '2,8,20').split(',').map(Number).sort((x, y) => x - y);
const out = path.resolve(opt('out', 'shots')); const [w, h] = opt('size', '1280x720').split('x').map(Number);
if (!url) { console.error('--url is required'); process.exit(2); }
fs.mkdirSync(out, { recursive: true }); await take('capture', 4, 4);
const b = await chromium.launch({ args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required', '--mute-audio'] });
const hard = setTimeout(() => { console.error('capture timed out'); process.exit(1); }, 240000);
let bad = 0;
try {
  const p = await b.newPage({ viewport: { width: w, height: h } }); const errors = [];
  p.on('pageerror', (e) => errors.push(e.message)); p.on('console', (m) => { if (m.type() === 'error' && !/47321|pof-bridge/.test(m.text())) errors.push(m.text()); });
  const t0 = Date.now(); await p.goto(url, { waitUntil: 'domcontentloaded' });
  let game = null;
  for (let i = 0; i < 90 && !game; i++) {
    for (const f of p.frames()) { if (f === p.mainFrame()) continue; const ok = await f.evaluate(() => window.__game?.ready === true).catch(() => false); if (ok) { game = f; break; } }
    if (!game) await p.waitForTimeout(1000);
  }
  console.log(`ready: ${!!game} after ${((Date.now() - t0) / 1000).toFixed(1)} s`); if (!game) bad = 1;
  const el = await p.$('iframe'); if (el) { const bb = await el.boundingBox(); if (bb) await p.mouse.click(bb.x + bb.width / 2, bb.y + bb.height / 2); }
  const s0 = Date.now(); const jobs = [];
  for (const k of (opt('keys', '') || '').split(',').filter(Boolean)) { const [, c, s, d] = k.match(/^(\w+)@([\d.]+):([\d.]+)$/); jobs.push((async () => { await p.waitForTimeout(s * 1000); await p.keyboard.down(c); await p.waitForTimeout(d * 1000); await p.keyboard.up(c); })()); }
  const ck = opt('click'); if (ck) { const [, x, y, s] = ck.match(/^(\d+),(\d+)@([\d.]+)$/); jobs.push((async () => { await p.waitForTimeout(s * 1000); await p.mouse.click(+x, +y); })()); }
  for (const s of at) {
    await p.waitForTimeout(Math.max(0, s * 1000 - (Date.now() - s0))); const f = path.join(out, `t${String(s).padStart(3, '0')}.png`);
    const buf = await p.screenshot({ path: f, timeout: 60000 });
    const st = game ? await game.evaluate(() => { try { return window.__game.state(); } catch (e) { return String(e); } }).catch((e) => String(e)) : null;
    if (buf.length < 20000) { bad = 1; console.log(`BLANK? ${f} is only ${buf.length} bytes`); } console.log(`${f} ${JSON.stringify(st).slice(0, 500)}`);
  }
  await Promise.all(jobs);
  if (game) { const fps = await game.evaluate(() => new Promise((r) => { const t = []; const f = (n) => { t.push(n); if (n - t[0] < 3000) requestAnimationFrame(f); else { const d = t.slice(1).map((x, i) => x - t[i]).sort((x, y) => x - y); r({ fps: +(1000 * d.length / (t.at(-1) - t[0])).toFixed(1), p95ms: +d[Math.floor(d.length * .95)].toFixed(1) }); } }; requestAnimationFrame(f); })).catch((e) => String(e)); console.log(`fps (shared GPU) ${JSON.stringify(fps)}`); }
  if (errors.length) { bad = 1; console.log(`ERRORS (${errors.length}):\n${[...new Set(errors)].slice(0, 12).join('\n').slice(0, 3000)}`); }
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
