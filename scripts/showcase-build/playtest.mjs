#!/usr/bin/env node
/**
 * Independent play test of the BUILT games, one at a time on an idle GPU: node playtest.mjs [--only id,id]   (serve.mjs must run on 4400)
 * Per game: (1) normal start with real input, (2) 30 s of autoplay with per-frame timing at 1920x1080, (3) a 24 s video at 1280x720.
 * Writes report/data/<id>.json, report/img/<id>-*.jpg, report/video/<id>.mp4. The lanes' own claims are not used here.
 */
import fs from 'node:fs'; import path from 'node:path'; import { createRequire } from 'node:module'; import { encodeCapture } from './film/encode-capture.cjs'; import { LANES } from './lanes.mjs';
const req = createRequire('C:/Users/kazda/kiro/pof/package.json'); const { chromium } = req('@playwright/test'); const sharp = req('sharp');
const out = 'C:/Users/kazda/kiro/poof-showcase/report'; for (const d of ['data', 'img', 'video']) fs.mkdirSync(path.join(out, d), { recursive: true });
const i = process.argv.indexOf('--only'); const only = i > 0 ? process.argv[i + 1].split(',') : null; const flags = ['--enable-unsafe-webgpu', '--use-angle=d3d11', '--ignore-gpu-blocklist', '--mute-audio', '--autoplay-policy=no-user-gesture-required'];
const state = (p) => p.evaluate(() => { try { return { s: window.__game?.state?.(), i: window.__game?.info?.(), ready: window.__game?.ready }; } catch (e) { return { err: String(e) }; } });
const watch = (p, errs) => { p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => m.type() === 'error' && errs.push(m.text())); p.on('response', (r) => r.status() >= 400 && errs.push(`${r.status()} ${r.url()}`)); };
const ready = (p) => p.waitForFunction(() => window.__game?.ready === true, null, { timeout: 60000 }).then(() => true, () => false);
for (const l of LANES) {
  if (only && !only.includes(l.id)) continue; const url = `http://127.0.0.1:4400/play/${l.id}/`; const d = { id: l.id, at: new Date().toISOString(), errors: [] };
  const b = await chromium.launch({ args: [...flags, '--disable-frame-rate-limit', '--disable-gpu-vsync'] });
  try {
    let p = await b.newPage({ viewport: { width: 1920, height: 1080 } }); watch(p, d.errors); const t0 = Date.now(); await p.goto(url); d.readyNormal = await ready(p); d.loadSeconds = +((Date.now() - t0) / 1000).toFixed(1); await p.waitForTimeout(1200);
    await sharp(await p.screenshot()).jpeg({ quality: 86 }).toFile(`${out}/img/${l.id}-title.jpg`); const before = await state(p); await p.mouse.click(960, 540); await p.keyboard.press('Enter'); await p.waitForTimeout(2500);
    for (const k of ['KeyW', 'ArrowUp', 'Space', 'Digit1', 'KeyD']) { await p.keyboard.down(k); await p.waitForTimeout(450); await p.keyboard.up(k); } for (const [x, y] of [[960, 700], [700, 560], [1200, 480]]) { await p.mouse.click(x, y); await p.waitForTimeout(400); }
    const after = await state(p); d.normal = { before: before.s, after: after.s, reacted: JSON.stringify(before.s) !== JSON.stringify(after.s) }; await sharp(await p.screenshot()).jpeg({ quality: 86 }).toFile(`${out}/img/${l.id}-normal.jpg`); await p.close();
    p = await b.newPage({ viewport: { width: 1920, height: 1080 } }); watch(p, d.errors); await p.goto(`${url}?autoplay=1`); d.readyAuto = await ready(p);
    await p.evaluate(() => { const a = window.__ft = []; let q = performance.now(); const f = (n) => { a.push(n - q); q = n; requestAnimationFrame(f); }; requestAnimationFrame(f); }); d.states = []; const s0 = Date.now(); let k = 0;
    for (const s of [3, 8, 13, 18, 23, 28]) { await p.waitForTimeout(Math.max(0, s * 1000 - (Date.now() - s0))); d.states.push({ s, ...(await state(p)) }); await sharp(await p.screenshot()).jpeg({ quality: 88 }).toFile(`${out}/img/${l.id}-a${k++}.jpg`); }
    d.frames = await p.evaluate(() => { const a = window.__ft.slice(30).filter((x) => x > 0).sort((x, y) => x - y); const q = (f) => +a[Math.floor((a.length - 1) * f)].toFixed(1); return { n: a.length, fps: +(1000 * a.length / a.reduce((x, y) => x + y, 0)).toFixed(0), p50: q(.5), p95: q(.95), p99: q(.99), max: q(1) }; }); await p.close();
  } catch (e) { d.crash = e.message.split('\n')[0]; } finally { await b.close().catch(() => {}); }
  try { const tmp = path.join(out, 'video', `_${l.id}`); fs.rmSync(tmp, { recursive: true, force: true }); const v = await chromium.launch({ args: flags }); const c = await v.newContext({ viewport: { width: 1280, height: 720 }, recordVideo: { dir: tmp, size: { width: 1280, height: 720 } } }); const t = Date.now(); const p = await c.newPage(); await p.goto(`${url}?autoplay=1`); await ready(p); const skip = (Date.now() - t) / 1000; await p.waitForTimeout(25000); await c.close(); await v.close();
    const w = path.join(tmp, fs.readdirSync(tmp)[0]); encodeCapture(tmp, path.join(out, 'video', `${l.id}.mp4`), ['-ss', String(Math.max(0, skip + .3)), '-i', w, '-t', '24', '-an', '-c:v', 'libx264', '-crf', '23', '-preset', 'fast', '-pix_fmt', 'yuv420p', '-movflags', '+faststart']); } catch (e) { d.videoError = e.message.split('\n')[0]; }
  d.errors = [...new Set(d.errors)].slice(0, 10); d.distMb = +(fs.readdirSync(`C:/Users/kazda/kiro/poof-showcase/games/${l.id}/dist`, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).reduce((n, e) => n + fs.statSync(path.join(e.parentPath, e.name)).size, 0) / 2 ** 20).toFixed(1);
  fs.writeFileSync(`${out}/data/${l.id}.json`, JSON.stringify(d, null, 1)); console.log(l.id, d.crash || '', d.videoError || '', 'ready', d.readyNormal, d.readyAuto, 'reacted', d.normal?.reacted, 'fps', d.frames?.fps, 'p95', d.frames?.p95, 'errors', d.errors.length, `${d.distMb} MB`);
}
