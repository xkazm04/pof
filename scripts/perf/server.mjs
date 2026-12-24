#!/usr/bin/env node
/* eslint-disable no-console -- command-line tool; stdout is its interface. */
/**
 * What the Floor Plan's reads cost the server, on a throwaway Poof filled by `seed.mjs`. One JSON line per series:
 * `{ metric, feature, mode, samples }` in milliseconds. It WRITES to that Poof (one small fact before each `rebuilt` sample).
 *
 *   node scripts/perf/server.mjs --game <id> [--other <another game id>] [--url http://localhost:3947] [--runs 20] [--only plan,room]
 *
 *  kept     nothing changed since the last read
 *  rebuilt  the same game got one write just before
 *  foreign  ANOTHER game got one write just before (needs --other): the read itself has nothing new to say
 *  beside   how long the cheapest read (the theme) waits while a rebuild runs: the server answers on one thread
 */
import { appData, writeHeaders } from '../app.mjs';

const args = process.argv.slice(2), opt = (name, or) => { const i = args.indexOf(name); return i < 0 ? or : args[i + 1]; };
const base = opt('--url', 'http://localhost:3947').replace(/\/$/, ''), game = opt('--game'), other = opt('--other'), runs = Number(opt('--runs', '20')), only = opt('--only')?.split(',');
if (!game || new URL(base).port === '3001') { console.error('usage: node scripts/perf/server.mjs --game <id> [--other <id>] [--url <a throwaway Poof, never port 3001>] [--runs 20] [--only <read,...>]'); process.exit(2); }

const READS = {
  plan: ['floor-plan-view', 'floor'], directory: ['floor-shell-find', 'floor/directory'], room: ['floor-rooms', 'floor/l1/weapons'],
  record: ['floor-record-pages', 'floor/l2/pipeline/weapons.weapons-3'], hall: ['floor-hall', 'floor/hall'], status: ['game-facts', 'status'],
};
const get = async (what) => { const t = performance.now(), r = await fetch(`${base}/api/games/${game}/${what}`); await r.arrayBuffer(); if (!r.ok) throw new Error(`${what} answered ${r.status}`); return performance.now() - t; };
let n = Date.now() % 1e6;
const touch = (id) => appData(`${base}/api/games/${id}/status/write`, { method: 'POST', headers: writeHeaders(), body: JSON.stringify({ op: 'recordMetric', id: 'perf-touch', label: 'Touch', kind: 'perf', value: ++n, by: 'perf probe' }) });
const say = (feature, read, mode, samples) => {
  const s = [...samples].sort((a, b) => a - b), at = (q) => Number(s[Math.ceil(q * s.length) - 1].toFixed(1));
  console.log(JSON.stringify({ metric: 'p95Ms', feature, read, mode, p50: at(0.5), p95: at(0.95), samples: samples.map((x) => Number(x.toFixed(1))) }));
};

for (const [read, [feature, what]] of Object.entries(READS)) {
  if (only && !only.includes(read)) continue;
  const kept = [], rebuilt = [], foreign = [];
  await get(what);
  for (let i = 0; i < runs; i++) kept.push(await get(what));
  for (let i = 0; i < runs; i++) { await touch(game); rebuilt.push(await get(what)); }
  if (other) for (let i = 0; i < runs; i++) { await touch(other); foreign.push(await get(what)); }
  say(feature, read, 'kept', kept); say(feature, read, 'rebuilt', rebuilt); if (other) say(feature, read, 'foreign', foreign);
}
if (!only || only.includes('beside')) {
  const alone = [], beside = [];
  for (let i = 0; i < runs; i++) alone.push(await get('floor/theme'));
  for (let i = 0; i < runs; i++) { await touch(game); const slow = get('floor/directory'); await new Promise((r) => setTimeout(r, 25)); beside.push(await get('floor/theme')); await slow; }
  say('floor-read-core', 'theme', 'alone', alone); say('floor-read-core', 'theme', 'beside', beside);
}
