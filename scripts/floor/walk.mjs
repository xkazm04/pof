#!/usr/bin/env node
/* eslint-disable no-console -- command-line tool; stdout is its interface. */
/**
 * Walks every page of Poof that shows one game, wide (1440) and on a phone (390), and says what the owner gets there.
 * It only looks: every request that is not a read is stopped before it leaves the browser, so it is safe on a real game.
 *
 *   node scripts/floor/walk.mjs <gameId> [--url http://localhost:3001] [--out <folder for pictures>] [--quick]
 *
 * Prints the owner's numbers first (rooms with a fact, decisions with proof), then a line per page: how long it took, console errors, text wider than the screen, accessibility faults.
 * After the wide pages: how many things wait in the Hall, and how many of the first 20 can be answered there.
 * `--quick` walks the wide size only. Exit code 1 when a page fails.
 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { chromium } from '@playwright/test';
import { writeMarker } from '../storage/scratch.mjs';

const args = process.argv.slice(2), opt = (name, or) => { const i = args.indexOf(name); return i < 0 ? or : args[i + 1]; };
const game = args[0], base = opt('--url', 'http://localhost:3001').replace(/\/$/, ''), out = opt('--out');
if (!game || game.startsWith('-')) { console.error('usage: node scripts/floor/walk.mjs <gameId> [--url <Poof>] [--out <folder>] [--quick]'); process.exit(2); }
/** The accessibility checker comes with the lint rules of Next; without it the walk says that nothing measured it. */
const AXE = (() => { try { return createRequire(import.meta.url).resolve('axe-core/axe.min.js'); } catch { return null; } })();

/** An answer of Poof, or null with the reason printed: a part that does not answer is a finding, not a crash. */
async function read(what) {
  try {
    const r = await fetch(`${base}/api/games/${encodeURIComponent(game)}/${what}`, { signal: AbortSignal.timeout(120_000) }), body = await r.json();
    return body.success ? body.data : (console.log(`  ${what}: ${body.error}`), null);
  } catch (e) { console.log(`  ${what}: ${e.message}`); return null; }
}

const [plan, hall, directory, status] = await Promise.all(['floor', 'floor/hall', 'floor/directory', 'status'].map(read));
if (!plan) { console.error(`Poof at ${base} has no plan of "${game}". Is it running, and is the game added?`); process.exit(1); }

const known = plan.areas.filter((a) => a.metrics.some((m) => m.value !== undefined && m.value !== 0) || a.items?.length || a.roster?.length);
const settled = Object.values(status?.dimensions ?? {}).filter((d) => ['confirmed', 'locked', 'evidenced'].includes(d.state));
const waiting = [
  ...(hall?.decisions ?? []).filter((d) => ['open', 'asked', 'proposed'].includes(d.state)).map((d) => `decision:${d.id}`),
  ...(hall?.voice ?? []).filter((v) => v.state !== 'picked').map((v) => `voice:${v.id}`),
  ...(hall?.operations ?? []).map((o) => `operation:${o.id}`),
];
console.log(`${plan.meta.title}: ${known.length} of ${plan.areas.length} rooms show a fact; ${settled.filter((d) => d.state === 'evidenced').length} of ${settled.length} settled decisions carry proof`);

const at = (place) => `/?g=${encodeURIComponent(game)}${place ? `&at=${encodeURIComponent(place).replace(/%2F/g, '/').replace(/%3A/g, ':')}` : ''}`;
/** The first record of every kind, so each page of layer 2 is opened once. */
const records = new Map();
for (const [room, rows] of Object.entries(directory?.index ?? {})) for (const links of Object.values(rows)) for (const l of links) if (!records.has(l.kind)) records.set(l.kind, `${room}/${l.kind}:${l.key}`);
const pages = [
  ['start page', '/?g=no-such-game'], ['plan', at('')], ['hall', at('hall')],
  ...plan.areas.map((a) => [`room ${a.id}`, at(a.id)]), ...[...records].map(([kind, place]) => [`record ${kind}`, at(place)]),
  ...['voice', 'art', 'sim', 'story'].map((p) => [p, `/${p}?g=${encodeURIComponent(game)}`]),
];

const browser = await chromium.launch();
let bad = 0, stopped = 0;
if (out) { fs.mkdirSync(out, { recursive: true }); writeMarker(out, { owner: 'floor-walk', purpose: `pictures of ${game}`, ttlDays: 7, createdBy: 'scripts/floor/walk.mjs' }); }
for (const [size, width, height] of args.includes('--quick') ? [['wide', 1440, 900]] : [['wide', 1440, 900], ['phone', 390, 844]]) {
  const context = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce' });
  await context.route('**/*', (r) => { if (['GET', 'HEAD'].includes(r.request().method())) return r.continue(); stopped++; return r.abort(); });
  const page = await context.newPage(), errors = [];
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));
  page.on('response', (r) => { if (r.status() >= 500) errors.push(`${r.status()} ${new URL(r.url()).pathname}`); });
  await page.goto(base + at('')).catch(() => {}); // the first page of a cold server may take long; it is measured again below
  console.log(`\n${size} (${width} px)`);
  for (const [name, url] of pages) {
    errors.length = 0; const from = Date.now();
    const answer = await page.goto(base + url, { timeout: 120_000 }).catch((e) => ({ status: () => e.message.split('\n')[0] }));
    await page.waitForLoadState('networkidle', { timeout: 30_000 }).catch(() => {});
    await page.waitForFunction(() => document.querySelector('h1, h2, [data-testid]') && !document.querySelector('[aria-busy="true"]'), null, { timeout: 30_000 }).catch(() => errors.push('still loading after 30 s'));
    const ms = Date.now() - from;
    if (AXE) await page.addScriptTag({ path: AXE }).catch(() => {});
    const seen = await page.evaluate(async () => ({
      wider: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      faults: (await globalThis.axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'] })).violations.map((v) => `${v.id} at ${v.nodes[0].target}`),
    })).catch((e) => ({ wider: 0, faults: [`not measured: ${e.message.split('\n')[0]}`] }));
    const faults = [...(answer.status() === 200 ? [] : [`answer ${answer.status()}`]), ...errors, ...(seen.wider > 0 ? [`${seen.wider} px wider than the screen`] : []), ...seen.faults];
    if (faults.length) bad++;
    console.log(`  ${faults.length ? 'x' : 'ok'} ${name} (${ms} ms)${faults.map((f) => `\n      ${f}`).join('')}`);
    if (out) await page.screenshot({ path: path.join(out, `${size}-${name.replace(/[^a-z0-9]+/gi, '-')}.png`) });
  }
  if (size === 'wide') {
    await page.goto(base + at('hall')); await page.waitForTimeout(1500);
    const count = /For you\s*(\d+)/.exec(await page.locator('body').innerText().catch(() => ''))?.[1];
    if (count) console.log(`  the Hall says ${count} wait for the owner`);
    let answered = 0;
    for (const item of waiting.slice(0, 20)) {
      await page.goto(base + at(`hall/${item}`)); await page.waitForTimeout(800);
      if (!(await page.getByText(/cannot be \w+ (from|in) the Hall/).count())) answered++; else console.log(`  cannot be answered in the Hall: ${item}`);
    }
    if (waiting.length) console.log(`  ${answered} of the first ${Math.min(20, waiting.length)} waiting things can be answered in the Hall`);
  }
  await context.close();
}
await browser.close();
console.log(`\n${bad ? `${bad} pages with a fault` : 'Every page is fine'}${stopped ? `; ${stopped} writes were stopped` : ''}${out ? `; pictures in ${out}` : ''}`);
process.exit(bad ? 1 : 0);
