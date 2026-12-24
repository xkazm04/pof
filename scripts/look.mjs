#!/usr/bin/env node
/**
 * One page of Poof, looked at the way a person would: a picture, what it says, and what is wrong with it, in a few lines.
 *
 *   npm run look -- <place> [--click <name>]... [--phone] [--game <id>] [--url <Poof>] [--text] [--write]
 *
 *   npm run look -- plan                       the plan of the newest throwaway Poof (`npm run try -- start`)
 *   npm run look -- weapons/pipeline:weapons.weapons-3 --phone
 *   npm run look -- hall --click "Next"        the picture is taken after the click; repeat it for more steps
 *   npm run look -- /voice
 *
 * `--click` takes the visible name of a button, link or tab, or a CSS selector that starts with `[`, `.` or `#`. `--text` prints all of
 * the page's words. A request that writes is stopped, also on a throwaway Poof: some buttons start a paid run or a Claude session.
 * `--write` lets writes through, on a throwaway Poof only. Exit code 1 when something is wrong with the page.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium } from '@playwright/test';
import { writeMarker } from './storage/scratch.mjs';
import { faultsOf, onlyReads, placeUrl, settled } from './floor/pageFaults.mjs';
import { tries } from './try.mjs';

const TEXT_SHOWN = 1500, LISTED = 8;
const args = process.argv.slice(2), clicks = [], opt = {};
let place;
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--click') clicks.push(args[++i]);
  else if (['--game', '--url'].includes(args[i])) opt[args[i].slice(2)] = args[++i];
  else if (['--phone', '--text', '--write'].includes(args[i])) opt[args[i].slice(2)] = true;
  else if (args[i].startsWith('--') || place !== undefined) { console.error(`look: ${args[i]} is not understood`); process.exit(2); }
  else place = args[i];
}
if (place === undefined || clicks.includes(undefined)) { console.error('usage: npm run look -- <plan|hall|room|room/kind:key|/page> [--click <name>]... [--phone] [--game <id>] [--url <Poof>] [--text] [--write]'); process.exit(2); }

const running = (await tries()).filter((t) => t.running), base = (opt.url ?? running[0]?.url ?? '').replace(/\/$/, ''), own = running.find((t) => t.url === base);
if (!base) { console.error('look: no throwaway Poof runs. Start one: npm run try -- start'); process.exit(1); }
if (opt.write && !own) { console.error(`look: --write is for a throwaway Poof, and ${base} is not one`); process.exit(1); }
const game = opt.game ?? own?.game;
if (!game) { console.error('look: which game? --game <id>'); process.exit(1); }
const url = place.startsWith('/') ? `${place}${place.includes('?') ? '&' : '?'}g=${encodeURIComponent(game)}` : placeUrl(game, place === 'plan' ? '' : place);

const wrong = [], stopped = [];
const browser = await chromium.launch(), [width, height] = opt.phone ? [390, 844] : [1440, 900];
const context = await browser.newContext({ viewport: { width, height }, hasTouch: !!opt.phone, reducedMotion: 'reduce' });
if (!opt.write) await onlyReads(context, (what) => stopped.push(what));
const page = await context.newPage();
page.on('pageerror', (e) => wrong.push(`error: ${e.message}`));
page.on('console', (m) => { if (m.type() === 'error' && !/ERR_FAILED/.test(m.text())) wrong.push(`console: ${m.text()}`); });
page.on('response', (r) => { if (r.status() >= 400) wrong.push(`${r.status()} ${r.request().method()} ${r.url().slice(base.length)}`); });

const from = Date.now(), answer = await page.goto(base + url, { timeout: 120_000 }).catch((e) => { wrong.push(e.message.split('\n')[0]); return null; });
if (answer && !await settled(page)) wrong.push('still loading after 30 s');
const ms = Date.now() - from;
for (const name of answer ? clicks : []) {
  const named = ['button', 'link', 'tab', 'menuitem', 'option', 'checkbox', 'radio'].map((role) => page.getByRole(role, { name }));
  const at = (/^[[.#]/.test(name) ? page.locator(name) : named.reduce((a, b) => a.or(b))).filter({ visible: true }).first();
  const failed = await at.click({ timeout: 5000 }).then(() => null, (e) => e.message.split('\n')[0]);
  if (failed) {
    const names = await page.getByRole('button').filter({ visible: true }).evaluateAll((l) => l.map((b) => (b.getAttribute('aria-label') ?? b.textContent ?? '').trim().slice(0, 40)).filter(Boolean));
    wrong.push(`could not click "${name}" (${failed}). Buttons here: ${[...new Set(names)].slice(0, 25).join(' | ')}`);
    break;
  }
  await page.waitForTimeout(300);
  await settled(page);
}
const { wider, faults } = await faultsOf(page);
if (wider > 0) wrong.push(`${wider} px wider than the screen`);
wrong.push(...faults.map((f) => `accessibility: ${f}`));

const home = path.join(os.tmpdir(), 'poof-look'), shot = path.join(home, `${new Date().toISOString().replace(/[:.]/g, '-')}-${place.replace(/[^a-z0-9]+/gi, '-').slice(0, 60)}${opt.phone ? '-phone' : ''}.png`);
fs.mkdirSync(home, { recursive: true });
writeMarker(home, { owner: 'poof', purpose: 'pictures of pages looked at', ttlDays: 2, createdBy: 'scripts/look.mjs' });
await page.screenshot({ path: shot });
const words = (await page.locator('body').innerText().catch(() => '')).replace(/[ \t]+/g, ' ').replace(/\s*\n\s*/g, ' | ').trim();
await browser.close();

const some = (list) => { const once = [...new Set(list.map((l) => l.replace(/\s+/g, ' ').slice(0, 300)))]; return [...once.slice(0, LISTED), ...(once.length > LISTED ? [`and ${once.length - LISTED} more`] : [])].map((l) => `  ${l}`).join('\n'); };
console.log(`${base}${url}  ${width} px  ${ms} ms\npicture ${shot}`);
console.log(wrong.length ? `wrong\n${some(wrong)}` : 'nothing wrong');
if (stopped.length) console.log(`stopped writes\n${some(stopped)}`);
console.log(`words\n${opt.text || words.length <= TEXT_SHOWN ? words : `${words.slice(0, TEXT_SHOWN)}\n(${words.length - TEXT_SHOWN} more characters: --text)`}`);
process.exitCode = wrong.length ? 1 : 0;
