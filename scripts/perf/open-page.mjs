#!/usr/bin/env node
/* eslint-disable no-console -- command-line tool; stdout is its interface. */
/**
 * What one open page costs the SERVER while nobody touches it: processor time and memory of the Poof process, and what the page
 * asks for. Four times of `--seconds` each, one JSON line per time: nothing open; the page open and nothing written; the page
 * open while ANOTHER game, then THIS game, gets a small write every 5 s (what agents at work look like). It WRITES to that Poof.
 *
 *   node scripts/perf/open-page.mjs --game <id> --other <another game id> --pid <the server's process id> [--at hall]
 *        [--url http://localhost:3947] [--seconds 60]
 */
import { execFileSync } from 'node:child_process';
import { chromium } from '@playwright/test';
import { appData, writeHeaders } from '../app.mjs';

const args = process.argv.slice(2), opt = (name, or) => { const i = args.indexOf(name); return i < 0 ? or : args[i + 1]; };
const base = opt('--url', 'http://localhost:3947').replace(/\/$/, ''), game = opt('--game'), other = opt('--other'), pid = Number(opt('--pid')), at = opt('--at'), seconds = Number(opt('--seconds', '60'));
if (!game || !other || !pid || new URL(base).port === '3001') { console.error('usage: node scripts/perf/open-page.mjs --game <id> --other <id> --pid <server process> [--at <place>] [--url <a throwaway Poof, never port 3001>] [--seconds 60]'); process.exit(2); }

/** Processor seconds used so far and memory in MB. */
function used() {
  const [cpu, mb] = process.platform === 'win32'
    ? execFileSync('powershell', ['-NoProfile', '-Command', `$p = Get-Process -Id ${pid}; [string]::Format([cultureinfo]::InvariantCulture, '{0} {1}', $p.CPU, $p.WorkingSet64 / 1MB)`], { encoding: 'utf8' }).trim().split(' ').map(Number)
    : (([time, kb]) => [time.split(/[:-]/).reduce((n, x) => n * 60 + Number(x), 0), Number(kb) / 1024])(execFileSync('ps', ['-o', 'time=,rss=', '-p', String(pid)], { encoding: 'utf8' }).trim().split(/\s+/));
  return { cpu, mb };
}
const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
let n = Date.now() % 1e6;
const write = (id) => appData(`${base}/api/games/${id}/status/write`, { method: 'POST', headers: writeHeaders(), body: JSON.stringify({ op: 'recordMetric', id: 'perf-touch', label: 'Touch', kind: 'perf', value: ++n, by: 'perf probe' }) });

async function measure(state, during) {
  const from = used(), t = performance.now(), asked = {};
  await during(asked, t + seconds * 1000);
  const to = used(), s = (performance.now() - t) / 1000;
  console.log(JSON.stringify({ state, page: at ?? 'plan', seconds: Math.round(s), cpuPercentOfOneCore: Number((100 * (to.cpu - from.cpu) / s).toFixed(1)), memoryMb: Math.round(to.mb), requestsPerMinute: Object.fromEntries(Object.entries(asked).map(([k, v]) => [k, Math.round(v * 60 / s)])) }));
}
await measure('nothing open', (_, end) => wait(end - performance.now()));
const browser = await chromium.launch(), page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
await page.goto(`${base}/?g=${encodeURIComponent(game)}${at ? `&at=${encodeURIComponent(at)}` : ''}`);
await wait(8000);
let count = null;
page.on('request', (r) => { if (!count) return; const k = `${r.method()} ${new URL(r.url()).pathname.replace(`/api/games/${game}/`, '')}`.replace(/files\/media.*/, 'files/media'); count[k] = (count[k] ?? 0) + 1; });
await measure('open, nothing written', async (asked, end) => { count = asked; await wait(end - performance.now()); });
for (const [state, id] of [['open, another game written every 5 s', other], ['open, this game written every 5 s', game]]) {
  await measure(state, async (asked, end) => { count = asked; while (performance.now() < end - 5000) { await write(id); await wait(5000); } });
}
await browser.close();
